"""Bounded literal extraction. Never render templates or import the inspected modules."""

import ast
import re
from bisect import bisect_right
from pathlib import PurePosixPath

from .base import _URL_PASSWORD, FileEntry, RawFinding, Snapshot, plausible_secret
from .data import airflow as airflow_rules
from .data import columns, costs, glue, governance, lake, legacy_etl, platforms, redshift, streaming
from .data import spark as spark_rules
from .metadata import Row, clean, valid

LIMIT = 2000


def literal(value: object) -> str:
    if isinstance(value, ast.Constant):
        value = value.value
    if (
        isinstance(value, (int, str))
        and re.fullmatch(r"[\w./:@* +,-]{1,140}", str(value))
        and clean(str(value)) == str(value)
    ):
        return str(value)
    return ""


class Scan:
    def __init__(self) -> None:
        self.items: list[Row] = []
        self.edges: list[Row] = []
        self.rules: dict[str, RawFinding] = {}
        self.truncated = False
        self.models: dict[str, Row] = {}
        self.tested: set[str] = set()
        self.references: set[str] = set()
        self.root = ""
        self.file: FileEntry
        self.starts: list[int] = []

    def line(self, pos: int) -> int:
        return bisect_right(self.starts, pos)

    def evidence(self, line: int) -> Row:
        return dict(path=clean(self.file.path), line=line, source=self.file.source_id)

    def item(self, tech: str, name: str, line: int, detail: str = "", *, job: bool = False) -> None:
        if len(self.items) >= LIMIT:
            self.truncated = True
            return
        self.items.append(dict(tech=tech, name=clean(name), detail=clean(detail), job=job, **self.evidence(line)))

    def edge(self, job: str, action: str, kind: str, name: str, line: int) -> None:
        if not literal(name) or "@" in name or ("://" in name and kind != "file"):
            return
        if len(self.edges) >= LIMIT:
            self.truncated = True
            return
        self.edges.append(
            dict(
                job=clean(job),
                action=action,
                kind=kind,
                name=name,
                project=clean(self.root) if kind == "model" else "",
                **self.evidence(line),
            )
        )

    def issue(
        self,
        key: str,
        line: int,
        title: str,
        why: str,
        fix: str,
        severity: str = "medium",
        area: str = "performance",
        ev: Row | None = None,
    ) -> None:
        finding = self.rules.setdefault(
            key, RawFinding(area, severity, title, why, fix, "data." + key, confidence=0.85)
        )
        if len(finding.evidence) < 50:
            finding.evidence.append(dict(type="code", verified=True, **(ev or self.evidence(line))))
        else:
            self.truncated = True


def mask(m: re.Match[str]) -> str:
    return re.sub(r"[^\n]", " ", m[0])


def schema(s: Scan, text: str) -> None:
    section = model = ""
    level = 0
    tests = -1
    for line, raw in enumerate(text.splitlines(), 1):
        content = raw.split("#")[0].strip()
        if not content:
            continue
        indent = len(raw) - len(raw.lstrip())
        if indent == 0 and not content.startswith("-"):
            section = content.partition(":")[0]
            model = ""
        if section not in ("models", "sources"):
            continue
        if tests >= 0:
            if indent > tests and content.startswith("-") and model:
                test = literal(content[1:].strip().partition(":")[0])
                if test:
                    s.item("dbt test", model, line, test)
                    s.tested.add(s.root + model)
            elif indent <= tests:
                tests = -1
        if m := re.match(r"""-\s*name:\s*['"]?([\w.-]+)""", content):
            if not model or indent <= level:
                model = literal(m[1])
                level = indent
                tests = -1
                if section == "sources":
                    s.item("dbt source", model, line)
            elif section == "sources":
                s.item("dbt source", model + "." + literal(m[1]), line)
        if section == "models" and model and re.match(r"(data_)?tests:", content):
            tests = indent
            for name in re.findall(r"(?:^|\[|,)\s*([\w.]+)", content.partition(":")[2]):
                if literal(name):
                    s.tested.add(s.root + model)
                    s.item("dbt test", model, line, name)


def sql(s: Scan, text: str, model: bool, owner: str = "", start: int = 1) -> None:
    text = re.sub(r"--[^\n]*|/\*.*?(?:\*/|$)|\{#.*?#\}", mask, text, flags=re.S)
    name = PurePosixPath(s.file.path).stem
    job = owner or ("dbt " if model else "SQL ") + name
    starts = [0] + [m.end() for m in re.finditer("\n", text)]

    def at(pos: int) -> int:
        return start - 1 + bisect_right(starts, pos)

    first = re.search(r"\S", text)
    if not first:
        return
    line = at(first.start())
    mat = re.search(r"""\bmaterialized\s*=\s*['"](\w+)""", text)
    if not owner:
        s.item("dbt" if model else "SQL", job, line, literal(mat[1]) if mat else "", job=True)
    if model:
        s.models[s.root + name] = s.evidence(line)
        s.edge(job, "writes", "model", name, line)
    for m in re.finditer(r"""\b(ref|source)\s*\(\s*['"]([\w.-]+)['"](?:\s*,\s*['"]([\w.-]+)['"])?""", text):
        ref = m[1] == "ref"
        target = (m[3] or m[2]) if ref else ".".join(filter(None, m.groups()[1:]))
        if ref:
            s.references.add(s.root + target)
        s.edge(job, "reads", "model" if ref else "table", target, at(m.start()))
    text = re.sub(r"\{[{%].*?[}%]\}|'(?:''|[^'])*'", lambda m: "?" + mask(m)[1:], text, flags=re.S)
    for m in re.finditer(
        r'(?i)\b(from|join|insert\s+(?:overwrite\s+table|into)|create\s+(?:or\s+replace\s+)?(?:table|view)|update|delete\s+from)\s+[`"]?([\w.]+)',
        text,
    ):
        s.edge(job, "reads" if m[1].lower() in ("from", "join") else "writes", "table", m[2], at(m.start()))
    for pattern, key, title, why, fix in [
        (
            r"select\s+(?:distinct\s+)?(?:\w+\.)?\*",
            "star",
            "SELECT * reads every column",
            "New columns can change the output and increase reads.",
            "List the columns you need.",
        ),
        (
            r"cross\s+join",
            "cross",
            "Cross join pairs every row",
            "The result can grow very quickly.",
            "Join on matching keys or check both input sizes.",
        ),
        (
            r"(?:where|and|or)\s+(?:date|year|lower|upper|cast|trim)\s*\(",
            "filter",
            "Function on a filter may prevent index use",
            "The database may scan every row.",
            "Compare the original column with a range or use an expression index.",
        ),
    ]:
        for m in re.finditer(r"(?i)\b" + pattern, text):
            s.issue(key, at(m.start()), title, why, fix)
    for m in re.finditer(r'(?i)\b(?:delete\s+from|update\s+[\w."`]+\s+set)\b[^;]*', text):
        if not re.search(r"(?i)\bwhere\b", re.sub(r"\([^()]*\)", "", m[0])):
            s.issue(
                "where",
                at(m.start()),
                "Write without WHERE",
                "This statement can change every row.",
                "Add a WHERE condition and preview matching rows first.",
                "high",
                "bugs",
            )


def airflow(s: Scan, tree: ast.Module, configs: dict[str, Row]) -> None:
    tasks: dict[str, Row] = {}
    aliases: dict[str, str] = {}
    defaults: Row = {}
    dag = ""

    def label(n: ast.AST) -> str:
        return getattr(n, "id", getattr(n, "attr", ""))

    def dependency(a: str, b: str, line: int) -> None:
        if a and b:
            s.item("Airflow dependency", dag, line, f"{aliases.get(a, a)} → {aliases.get(b, b)}")

    nodes = sorted(ast.walk(tree), key=lambda n: getattr(n, "lineno", 0))
    dag_names = {id(d): fn.name for fn in nodes if isinstance(fn, ast.FunctionDef) for d in fn.decorator_list}
    for n in nodes:
        if isinstance(n, ast.FunctionDef):
            for d in n.decorator_list:
                if isinstance(d, ast.Name) and d.id == "dag":
                    dag = n.name
                    defaults = {}
                    s.item("Airflow", dag, d.lineno, "@dag", job=True)
                if label(d.func if isinstance(d, ast.Call) else d) == "task":
                    tasks[n.name] = {k.arg: k.value for k in d.keywords if k.arg} if isinstance(d, ast.Call) else {}
                    s.item("Airflow task", n.name, d.lineno, "@task")
        if (
            isinstance(n, ast.Call)
            and isinstance(n.func, ast.Attribute)
            and n.args
            and n.func.attr in ("set_upstream", "set_downstream")
        ):
            for other in n.args[0].elts if isinstance(n.args[0], ast.List) else [n.args[0]]:
                up, down = label(n.func.value), label(other)
                if n.func.attr == "set_upstream":
                    up, down = down, up
                dependency(up, down, n.lineno)
        if isinstance(n, ast.Call):
            op = label(n.func)
            args: Row = {k.arg: k.value for k in n.keywords if k.arg}
            if op in ("DAG", "dag"):
                dag = literal(args.get("dag_id", n.args[0] if n.args else "")) or dag_names.get(id(n), "DAG")
                defaults = configs.get(label(args.get("default_args", n)), {})
                if isinstance(arg := args.get("default_args"), ast.Dict):
                    defaults = mapping(arg)
                args = {**defaults, **args}
            elif op.endswith(("Operator", "Sensor")) or op in tasks or op in ("expand", "expand_kwargs"):
                task_name = label(n.func.value) if isinstance(n.func, ast.Attribute) and op.startswith("expand") else op
                args = {**defaults, **tasks.get(task_name, {}), **args}
            else:
                continue
            details = [op]
            if op not in ("DAG", "dag") and dag:
                details.append("DAG " + dag)
            for k in ("schedule", "schedule_interval", "retries", "sla", "catchup", "start_date"):
                if k in args:
                    val = args[k]
                    desc = literal(val)
                    if isinstance(val, ast.Call) and label(val.func) in ("timedelta", "datetime", "date"):
                        desc = (
                            label(val.func)
                            + "("
                            + ", ".join(
                                [literal(v) for v in val.args] + [f"{p.arg}={literal(p.value)}" for p in val.keywords]
                            )
                            + ")"
                        )
                    details.append(f"{k}: {desc or 'expression'}")
            is_dag = op in ("DAG", "dag")
            s.item(
                "Airflow" if is_dag else "Airflow task",
                dag if is_dag else literal(args.get("task_id")) or label(getattr(n.func, "value", n)) or op,
                n.lineno,
                ", ".join(details),
                job=is_dag,
            )
            query = args.get("sql")
            if dag and isinstance(query, ast.Constant) and isinstance(query.value, str):
                # Escaped newlines do not correspond to physical evidence lines.
                if query.value.count("\n") == (query.end_lineno or query.lineno) - query.lineno:
                    sql(s, query.value, False, dag, query.lineno)
            if not is_dag and ("retries" not in args or literal(args["retries"]) == "0"):
                s.issue(
                    "retry",
                    n.lineno,
                    "Check task retries",
                    "No positive retry count is visible here. A temporary outage could stop this task.",
                    "Check inherited settings and set retries with a delay for safe operations.",
                    area="bugs",
                )
            if is_dag and literal(args.get("catchup")) == "True" and "start_date" in args:
                s.issue(
                    "catchup",
                    n.lineno,
                    "Check the backfill period",
                    "Catchup can schedule many past runs from the start date.",
                    "Limit active runs or disable catchup if old intervals are unnecessary.",
                )
        if isinstance(n, ast.Assign) and isinstance(n.value, ast.Call):
            call = n.value
            target = label(n.targets[0])
            aliases[target] = literal(next((k.value for k in call.keywords if k.arg == "task_id"), None)) or target
            if label(call.func) in tasks or label(call.func) in ("expand", "expand_kwargs"):
                fn = label(call.func.value) if isinstance(call.func, ast.Attribute) else label(call.func)
                aliases[target] = literal(tasks.get(fn, {}).get("task_id")) or fn
                for arg in [*call.args, *(k.value for k in call.keywords)]:
                    if label(arg) in aliases:
                        dependency(label(arg), target, call.lineno)
        if isinstance(n, ast.BinOp) and isinstance(n.op, (ast.LShift, ast.RShift)):
            left = n.left.right if isinstance(n.left, ast.BinOp) else n.left
            a, b = (left, n.right) if isinstance(n.op, ast.RShift) else (n.right, left)
            for x in a.elts if isinstance(a, ast.List) else [a]:
                if not label(x):
                    continue
                for y in b.elts if isinstance(b, ast.List) else [b]:
                    if len(s.items) >= LIMIT:
                        s.truncated = True
                        return
                    dependency(label(x), label(y), n.lineno)


def mapping(n: ast.Dict) -> Row:
    return {literal(k): v for k, v in zip(n.keys, n.values, strict=True) if literal(k)}


def kafka(s: Scan, tree: ast.Module, configs: dict[str, Row]) -> None:
    seen_calls: set[int] = set()
    clients: dict[str, str] = {}
    for node in sorted(ast.walk(tree), key=lambda n: getattr(n, "lineno", 0)):
        call = node.value if isinstance(node, ast.Assign) else node if isinstance(node, ast.Call) else None
        if not isinstance(call, ast.Call):
            continue
        op = getattr(call.func, "id", getattr(call.func, "attr", ""))
        if op in ("KafkaConsumer", "Consumer", "KafkaProducer", "Producer", "AIOKafkaConsumer", "AIOKafkaProducer"):
            if isinstance(node, ast.Call) and id(call) in seen_calls:
                continue
            seen_calls.add(id(call))
            producer = op.endswith("Producer")
            var = getattr(node.targets[0], "id", "") if isinstance(node, ast.Assign) else ""
            job = "Kafka " + ("producer" if producer else "consumer") + " " + (var or str(call.lineno))
            clients[var] = job
            args: Row = {}
            for arg in [*call.args, *(k.value for k in call.keywords if not k.arg)]:
                if isinstance(arg, ast.Dict):
                    args.update(mapping(arg))
                elif isinstance(arg, ast.Name):
                    args.update(configs.get(arg.id, {}))
                elif not producer:
                    s.edge(job, "reads", "topic", literal(arg), arg.lineno)
            args.update({k.arg: k.value for k in call.keywords if k.arg})
            settings = {k.replace("_", "."): v for k, v in args.items()}
            keys = ("enable.idempotence",) if producer else ("group.id", "enable.auto.commit")
            s.item(
                "Kafka",
                job,
                call.lineno,
                ", ".join(f"{key}: {literal(settings[key]) or 'expression'}" for key in keys if key in settings),
                job=True,
            )
            auto = settings.get("enable.auto.commit")
            if not producer and auto is not None and literal(auto).lower() == "true":
                s.issue(
                    "commit",
                    auto.lineno,
                    "Automatic offset commits enabled",
                    "Offsets may advance before processing finishes. A crash can skip records.",
                    "Disable auto-commit and commit after successful processing.",
                    "high",
                    "bugs",
                )
            if producer and (
                "enable.idempotence" not in settings or literal(settings["enable.idempotence"]).lower() == "false"
            ):
                s.issue(
                    "idempotence",
                    call.lineno,
                    "Check producer idempotence",
                    "Retries can duplicate messages if the client does not enable idempotence.",
                    "Verify the client default or explicitly enable idempotence.",
                    area="bugs",
                )
        elif (
            isinstance(node, ast.Call)
            and isinstance(call.func, ast.Attribute)
            and getattr(call.func.value, "id", "") in clients
            and op in ("send", "produce", "subscribe")
        ):
            client = clients[getattr(call.func.value, "id", "")]
            for arg in call.args[:1] or [k.value for k in call.keywords if k.arg in ("topic", "topics")]:
                for t in arg.elts if isinstance(arg, ast.List) else [arg]:
                    s.edge(client, "reads" if op == "subscribe" else "writes", "topic", literal(t), t.lineno)


def spark(s: Scan, text: str) -> None:
    job = "Spark " + PurePosixPath(s.file.path).stem
    mode = ""
    first = True
    for m in re.finditer(
        r"""\.(readStream|writeStream|read|write|sql|table|saveAsTable|insertInto|parquet|csv|json|orc|text|load|save|format|join|collect|toPandas|repartition|coalesce|cache|persist|udf|limit|take)\b|\b(udf)\s*\(""",
        text,
    ):
        op = m[1] or m[2]
        line = s.line(m.start())
        if first:
            s.item("Spark", job, line, job=True)
            first = False
        if op.startswith(("read", "write")):
            s.item("Spark operation", job, line, op)
            mode = op
            continue
        arg = re.match(r"""\s*\(\s*(?:['"]([^'"\n]+)['"]|(\d+))""", text[m.end() : m.end() + 200])
        val = literal(arg[1] or arg[2]) if arg else ""
        if op == "sql" and arg and arg[1]:
            sql(s, arg[1], False, job, s.line(m.end() + arg.start(1)))
        if op in ("table", "saveAsTable", "insertInto", "parquet", "csv", "json", "orc", "text", "load", "save"):
            write = op in ("saveAsTable", "insertInto", "save") or (op != "table" and mode.startswith("write"))
            s.edge(
                job,
                "writes" if write else "reads",
                "table" if op in ("table", "saveAsTable", "insertInto") else "file",
                val,
                line,
            )
        s.item(
            "Spark operation",
            job,
            line,
            op + (" " + val if val and op in ("format", "coalesce", "repartition") else ""),
        )
        if op in ("collect", "toPandas") and not re.search(
            r"\.limit\s*\(\s*\d+\s*\)\s*$", text[max(0, m.start() - 120) : m.start()]
        ):
            s.issue(
                "driver",
                line,
                "Check data collected on the driver",
                "A large result can exhaust driver memory.",
                "Aggregate in Spark or limit rows before collecting.",
            )


def _parse(text: str) -> ast.Module | None:
    try:
        return ast.parse(text)
    except (SyntaxError, ValueError, RecursionError, OverflowError, MemoryError):
        return None


def analyze(snap: Snapshot) -> tuple[Row, list[RawFinding]]:
    s = Scan()
    glue_reads: list[Row] = []
    bookmarks = False
    warehouse = redshift.State()
    stream_state = streaming.State()
    lake_state = lake.State()
    gov_state = governance.State()
    cost_state = costs.State()
    sql_files: list[tuple[FileEntry, str]] = []
    files = [f for f in snap.code_files() if valid(f.path)]
    roots = {(f.source_id, str(PurePosixPath(f.path).parent)) for f in files if f.path.endswith("dbt_project.yml")}
    for f in files:
        if len(s.items) >= LIMIT or len(s.edges) >= LIMIT:
            s.truncated = True
            break
        path = PurePosixPath(f.path)
        text = f.text or ""
        if path.suffix.lower() not in (".sql", ".yml", ".yaml", ".json", ".py", ".scala", ".tf"):
            continue
        s.file = f
        s.starts = [0] + [m.end() for m in re.finditer("\n", text)]
        lake.scan(s, text, lake_state)
        root = next((str(p) for p in path.parents if (f.source_id, str(p)) in roots), None)
        s.root = f"{f.source_id}:{root}:"
        before = len(s.items)
        governance.scan(s, f.path, text, gov_state, path.suffix in (".yml", ".yaml") and root is not None)
        tree: ast.Module | None = None
        bookmarks = bookmarks or glue.bookmarks_enabled(text)
        warehouse.context = warehouse.context or bool(redshift.CONTEXT.search(text[:200_000]))
        if path.suffix.lower() in (".tf", ".json", ".yml", ".yaml"):
            glue.jobs(s, f.path, text)
            redshift.clusters(s, f.path, text, warehouse)
            streaming.check(s, f.path, text, stream_state)
            platforms.check(s, f.path, text)
            costs.scan(s, f.path, text, cost_state)
        if path.name == "dbt_project.yml":
            project = re.search(r"""(?m)^name:\s*['"]?([\w.-]+)""", text)
            s.item(
                "dbt project", literal(project[1]) if project else path.name, s.line(project.start()) if project else 1
            )
        elif path.suffix in (".yaml", ".yml") and root is not None:
            schema(s, text)
        elif path.suffix.lower() == ".sql":
            sql(s, text, root is not None and "models" in path.parts)
            sql_files.append((f, path.stem if root is not None and "models" in path.parts else ""))
            redshift.sql(s, text, warehouse)
        if path.suffix == ".py" and re.search(r"awsglue|GlueContext", text) and (tree := tree or _parse(text)):
            glue.script(s, tree, glue_reads)
        if path.suffix == ".py" and re.search(r"(?i)insert\s+into", text) and (tree := tree or _parse(text)):
            redshift.python(s, tree, warehouse)
        if path.suffix == ".py" and re.search(r"airflow|DAG\(|kafka|Kafka", text):
            tree = tree or _parse(text)
            if tree:
                configs = {
                    n.targets[0].id: mapping(n.value)
                    for n in ast.walk(tree)
                    if isinstance(n, ast.Assign)
                    and isinstance(n.targets[0], ast.Name)
                    and isinstance(n.value, ast.Dict)
                }
                if "airflow" in text or "DAG(" in text:
                    airflow(s, tree, configs)
                    airflow_rules.check(s, tree)
                if "kafka" in text.lower():
                    kafka(s, tree, configs)
        if path.suffix in (".py", ".scala"):
            code = re.sub(r"(?m)^[ \t]*(?:#|//)[^\n]*", mask, text)
            if re.search(r"pyspark|SparkSession|\bspark\s*\.|org\.apache\.spark|GlueContext", code):
                spark(s, code)
                spark_rules.text_rules(s, code, path.suffix == ".scala")
                if path.suffix == ".py" and (tree := tree or _parse(text)):
                    spark_rules.python(s, tree)
        # Multiple named Terraform resources can share one file.
        for tech, pattern in [
            ("AWS Glue", r"AWS::Glue::Job|aws_glue_job|GlueContext\("),
            (
                "Azure Data Factory",
                r"Microsoft\.DataFactory/factories/pipelines|azurerm_data_factory_pipeline|\"activities\"\s*:\s*\[",
            ),
            ("Dataflow", r"DataflowRunner|google_dataflow_(?:flex_template_)?job|dataflow.googleapis.com/Job"),
            ("Warehouse", r"aws_redshift_cluster|google_bigquery_dataset|snowflake_warehouse|AWS::Redshift::Cluster"),
            ("Amazon EMR", r"aws_emr_cluster|AWS::EMR::Cluster"),
            ("Kinesis", r"aws_kinesis_stream|AWS::Kinesis::Stream\b"),
            ("Firehose", r"aws_kinesis_firehose_delivery_stream|AWS::KinesisFirehose::DeliveryStream"),
            ("Amazon MSK", r"aws_msk_cluster|AWS::MSK::Cluster"),
            ("Step Functions", r"aws_sfn_state_machine|AWS::StepFunctions::StateMachine"),
            ("Databricks", r"databricks_job|databricks_cluster"),
        ]:
            for m in re.finditer(pattern, text, re.I):
                if len(s.items) >= LIMIT:
                    s.truncated = True
                    break
                line = s.line(m.start())
                if (
                    text[s.starts[line - 1] : min(m.start(), s.starts[line - 1] + 200)]
                    .lstrip()
                    .startswith(("#", "//", "--"))
                ):
                    continue
                resource = re.match(r'"\s+"([\w.-]+)"', text[m.end() : m.end() + 160]) if path.suffix == ".tf" else None
                if path.suffix == ".tf" and not resource:
                    continue
                name = literal(resource[1]) if resource else path.stem
                job = tech + " " + name
                s.item(tech, job, line, job=True)
                if tech == "Azure Data Factory" and path.suffix == ".json":
                    for block in re.finditer(r'"(inputs|outputs)"\s*:\s*\[([^\]]*)\]', text):
                        for ref in re.finditer(r'"referenceName"\s*:\s*"([\w.-]+)"', block[2]):
                            s.edge(
                                job,
                                "reads" if block[1] == "inputs" else "writes",
                                "dataset",
                                ref[1],
                                s.line(block.start(2) + ref.start()),
                            )
                if not resource:
                    break
        if len(s.items) > before:
            for m in _URL_PASSWORD.finditer(text):
                if plausible_secret("password", m["pw"]):
                    s.issue(
                        "url",
                        s.line(m.start()),
                        "Credential in a connection URL",
                        "Anyone with the source could use this password.",
                        "Rotate the password and load it from a secret manager.",
                        "high",
                        "security",
                    )
    if not s.truncated:
        legacy_etl.scan(s, snap)
    glue.finish(s, glue_reads, bookmarks)
    redshift.finish(s, warehouse)
    streaming.finish(s, stream_state)
    for key, ev in s.models.items():
        if not s.truncated and key in s.references and key not in s.tested:
            s.issue(
                "tests",
                ev["line"],
                "No schema tests found for a referenced model",
                "Bad rows could reach downstream models.",
                "Add not_null and unique tests to the model key.",
                area="code_quality",
                ev=ev,
            )
    out: Row = dict(inventory=s.items, lineage=s.edges, truncated=s.truncated)
    if sql_files:
        out["columns"] = columns.scan(sql_files)
    if readiness := lake.finish(lake_state):
        out["lake"] = readiness
    if signals := governance.finish(s, gov_state, set(s.models), s.tested):
        out["governance"] = signals
    if drivers := costs.finish(cost_state):
        out["cost_drivers"] = drivers
    return out, list(s.rules.values())


def plan_graph(graph: Row, data: Row) -> Row:
    """Project pipeline facts into the planner's bounded prerequisite graph."""
    nodes = list(graph.get("nodes", []))
    edges = list(graph.get("edges", []))
    truncated = graph.get("truncated") or data["truncated"]
    jobs: dict[tuple[str, str, str], str] = {}
    datasets: dict[tuple[str, str, str], str] = {}
    topics = {n["topic"]: n["id"] for n in nodes if n.get("tech") == "Kafka" and n.get("topic")}
    initial = len(nodes)

    def component(kind: str, tech: str, name: str, row: Row) -> str:
        nonlocal truncated
        if len(nodes) - initial >= 100:
            truncated = True
            return ""
        key = f"pipeline_{len(nodes)}"
        nodes.append(dict(id=key, kind=kind, name=name, tech=tech, evidence=[row], stateful=kind != "pipeline"))
        return key

    for item in data["inventory"]:
        if item["job"]:
            tech = item["tech"]
            key = (item["source"], item["path"], item["name"])
            jobs[key] = component(
                "warehouse" if tech == "Warehouse" else "pipeline",
                "worker" if tech == "Kafka" else tech,
                item["name"],
                item,
            )
    for row in data["lineage"]:
        job = jobs.get((row["source"], row["path"], row["job"]))
        if not job:
            continue
        kind, name = row["kind"], row["name"]
        dataset = (row.get("project") or row["source"], kind, name)
        if dataset not in datasets:
            if kind == "topic":
                datasets[dataset] = topics.get(name) or component("topic", "Kafka", "Kafka topic " + name, row)
            else:
                datasets[dataset] = component(
                    "dataset", "storage" if kind == "file" else "Warehouse", kind + " " + name, row
                )
        target = datasets[dataset]
        if not target:
            continue
        # Provision a topic before either client. For derived data, migrate the writer first.
        a, b = (target, job) if kind != "topic" and row["action"] == "writes" else (job, target)
        edges.append(dict(source=a, target=b, kind="depends_on", basis="inferred", evidence=[row]))
    return dict(graph, nodes=nodes, edges=edges, truncated=truncated)
