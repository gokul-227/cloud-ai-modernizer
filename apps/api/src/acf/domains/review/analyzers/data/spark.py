"""Spark optimisation rules (ASM-F-032): PySpark through ``ast``, Scala through linear patterns."""

from __future__ import annotations

import ast
import re
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from ..pipelines import Scan

# Methods of a string (or len/str/int/float) that Spark has as built-in column functions.
_BUILTIN_EQUIVALENT = {
    "lower", "upper", "strip", "lstrip", "rstrip", "title", "capitalize", "replace", "split",
    "startswith", "endswith", "zfill",
}  # fmt: skip
_BUILTIN_CALLS = {"len", "str", "int", "float", "abs", "round"}
_AQE_OFF = re.compile(r"""(?i)spark\.sql\.adaptive\.enabled["']?[ \t]*[,=:)][ \t]*["']?false\b""")
_INFER = re.compile(
    r"""(?i)["']inferschema["'][ \t]*,[ \t]*(?:["']true["']|true\b)|\binferSchema[ \t]*=[ \t]*(?:True|["']true["'])"""
)
_SCALA_SINGLE = re.compile(r"\.(?:coalesce|repartition)\([ \t]*1[ \t]*\)[ \t\r\n.]{0,20}write\b")
_LAKE = re.compile(r"^(?:s3a?|s3n|hdfs|abfss?|gs|wasbs?)://")
_PATH_FORMATS = {"parquet", "orc", "save", "json", "csv"}


def _attr(node: ast.AST) -> str:
    return node.attr if isinstance(node, ast.Attribute) else getattr(node, "id", "")


def _chain(node: ast.AST) -> list[ast.Call]:
    """Calls of a method chain, outermost first: df.a().b().c() -> [c(), b(), a()]."""
    out = []
    while True:
        if isinstance(node, ast.Call):
            out.append(node)
            node = node.func
        elif isinstance(node, ast.Attribute):
            node = node.value
        else:
            return out


def _is_one(call: ast.Call) -> bool:
    return bool(call.args) and isinstance(call.args[0], ast.Constant) and call.args[0].value == 1


def _builtin_lambda(fn: ast.AST) -> bool:
    if not isinstance(fn, ast.Lambda) or len(fn.args.args) != 1:
        return False
    arg, body = fn.args.args[0].arg, fn.body
    if isinstance(body, ast.Call):
        if isinstance(body.func, ast.Attribute) and body.func.attr in _BUILTIN_EQUIVALENT:
            return isinstance(body.func.value, ast.Name) and body.func.value.id == arg
        if isinstance(body.func, ast.Name) and body.func.id in _BUILTIN_CALLS:
            return len(body.args) == 1 and isinstance(body.args[0], ast.Name) and body.args[0].id == arg
    return False


def _builtin_def(fn: ast.FunctionDef) -> bool:
    body = [n for n in fn.body if not (isinstance(n, ast.Expr) and isinstance(n.value, ast.Constant))]
    if len(body) != 1 or not isinstance(body[0], ast.Return) or body[0].value is None or len(fn.args.args) != 1:
        return False
    lam = ast.Lambda(args=fn.args, body=body[0].value)
    return _builtin_lambda(lam)


def python(s: Scan, tree: ast.Module) -> None:
    cached = unpersisted = False
    cache_line = 0
    for node in ast.walk(tree):
        if isinstance(node, ast.FunctionDef) and any(
            _attr(d.func if isinstance(d, ast.Call) else d) == "udf" for d in node.decorator_list
        ):
            if _builtin_def(node):
                _udf(s, node.lineno)
        if isinstance(node, ast.For | ast.While | ast.AsyncFor):
            for inner in ast.walk(node):
                if (
                    isinstance(inner, ast.Call)
                    and isinstance(inner.func, ast.Attribute)
                    and inner.func.attr == "count"
                    and not inner.args
                    and not inner.keywords
                ):
                    s.issue(
                        "spark.count_loop",
                        inner.lineno,
                        "DataFrame count() inside a loop",
                        "Every count() runs a full Spark job over the data, once per loop iteration.",
                        "Count once outside the loop, cache the DataFrame, or use an aggregation.",
                    )
                    break
        if not isinstance(node, ast.Call):
            continue
        name = _attr(node.func)
        if name == "udf" and node.args and _builtin_lambda(node.args[0]):
            _udf(s, node.lineno)
        elif name in ("cache", "persist") and isinstance(node.func, ast.Attribute):
            cached, cache_line = True, cache_line or node.lineno
        elif name == "unpersist":
            unpersisted = True
        elif name == "crossJoin":
            _cross(s, node.lineno)
        if isinstance(node.func, ast.Attribute) and node.func.attr in _PATH_FORMATS | {"saveAsTable", "insertInto"}:
            _write_rules(s, node)
    if cached and not unpersisted:
        s.issue(
            "spark.unpersist",
            cache_line,
            "Cached DataFrame never released",
            "cache()/persist() keeps the data in executor memory and disk until the session ends, "
            "which can push other stages to spill.",
            "Call unpersist() once the cached DataFrame is no longer needed.",
            "low",
        )


def _write_rules(s: Scan, node: ast.Call) -> None:
    """Rules on a writer chain such as df.coalesce(1).write.mode("append").parquet("s3://...")."""
    calls = _chain(node)
    names = [_attr(c.func) for c in calls]
    # Attribute names from the outermost call inwards; those after "write" come before it in the source.
    text_names: list[str] = []
    cur: ast.AST = node
    while isinstance(cur, ast.Call | ast.Attribute):
        if isinstance(cur, ast.Attribute):
            text_names.append(cur.attr)
        cur = cur.func if isinstance(cur, ast.Call) else cur.value
    if "write" not in text_names:
        return
    after_write = text_names[text_names.index("write") + 1 :]  # parts of the chain before .write
    before_calls = [c for c in calls if _attr(c.func) in after_write]
    if any(_attr(c.func) in ("coalesce", "repartition") and _is_one(c) for c in before_calls):
        s.issue(
            "spark.single_partition_write",
            node.lineno,
            "Whole DataFrame written through one partition",
            "coalesce(1)/repartition(1) before a write sends all rows through a single task, "
            "which is slow and can run out of memory.",
            "Write with the default partitioning (or a sensible repartition count) and merge files later if needed.",
        )
    mode = next((c for c in calls if _attr(c.func) == "mode"), None)
    appending = bool(
        mode and mode.args and isinstance(mode.args[0], ast.Constant) and str(mode.args[0].value).lower() == "append"
    )
    target = node.args[0] if node.args else None
    lake = isinstance(target, ast.Constant) and isinstance(target.value, str) and bool(_LAKE.match(target.value))
    if appending and lake and "partitionBy" not in names and _attr(node.func) in _PATH_FORMATS:
        s.issue(
            "spark.partition",
            node.lineno,
            "Appending to a data lake path without partitions",
            "Every run adds files to the same folder, so later reads list and scan all of them.",
            'Add partitionBy on a low-cardinality column such as a date (for example partitionBy("dt")).',
            "low",
        )


def _udf(s: Scan, line: int) -> None:
    s.issue(
        "spark.udf_builtin",
        line,
        "Python UDF where a built-in function exists",
        "Python UDFs move every row between the JVM and Python and block Spark optimisations.",
        "Use the equivalent function from pyspark.sql.functions (lower, upper, trim, length, split, ...).",
    )


def _cross(s: Scan, line: int) -> None:
    s.issue(
        "spark.cross_join",
        line,
        "Explicit cross join in Spark",
        "crossJoin pairs every row of both inputs; the result grows with the product of their sizes.",
        "Join on a key, or make sure one side is tiny and broadcast it.",
    )


def text_rules(s: Scan, text: str, scala: bool) -> None:
    """Rules that read the same in PySpark and Scala, matched on text (configuration strings)."""
    if m := _AQE_OFF.search(text):
        s.issue(
            "spark.aqe_disabled",
            s.line(m.start()),
            "Adaptive query execution switched off",
            "With spark.sql.adaptive.enabled=false Spark cannot coalesce shuffle partitions, "
            "switch join strategies or split skewed partitions at run time.",
            "Remove the setting (AQE is on by default since Spark 3.2) unless a measured regression needs it.",
        )
    if m := _INFER.search(text):
        s.issue(
            "spark.infer_schema",
            s.line(m.start()),
            "Schema inferred from the data on every read",
            "inferSchema reads the input an extra time and can pick different types when the data changes.",
            "Declare the schema (StructType or a DDL string) and pass it with .schema(...).",
            "low",
        )
    if scala:
        if m := _SCALA_SINGLE.search(text):
            s.issue(
                "spark.single_partition_write",
                s.line(m.start()),
                "Whole DataFrame written through one partition",
                "coalesce(1)/repartition(1) before a write sends all rows through a single task, "
                "which is slow and can run out of memory.",
                "Write with the default partitioning (or a sensible repartition count) and merge files later if needed.",
            )
        if m := re.search(r"\.crossJoin\(", text):
            _cross(s, s.line(m.start()))
        if (m := re.search(r"\.(?:cache|persist)\(", text)) and ".unpersist(" not in text:
            s.issue(
                "spark.unpersist",
                s.line(m.start()),
                "Cached DataFrame never released",
                "cache()/persist() keeps the data in executor memory and disk until the session ends, "
                "which can push other stages to spill.",
                "Call unpersist() once the cached DataFrame is no longer needed.",
                "low",
            )
