"""ASM-F-047: data-engineering fixture corpus with a per-rule precision/recall report.

Every folder under fixtures/data_repos is one synthetic repository with an expected.json listing the
exact set of data.* rule ids it must produce. Any missed rule (recall) or unexpected rule (precision)
fails the suite, so a rule change that regresses on the corpus cannot ship."""

from __future__ import annotations

import io
import json
import time
import zipfile
from collections import defaultdict
from pathlib import Path

import pytest

from acf.domains.review.analyzers.base import Snapshot, load_zip
from acf.domains.review.analyzers.pipelines import analyze

CORPUS = Path(__file__).parent / "fixtures" / "data_repos"
REPOS = sorted(p for p in CORPUS.iterdir() if p.is_dir())
# Assembled at run time so no credential-looking literal is committed (secret scanners, public repo).
FAKE_SECRET = "Pz" + "7wq" + "Lm4" + "Vx9" + "Rt2"


def snapshot(repo: Path) -> Snapshot:
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, "w") as z:
        for path in sorted(repo.rglob("*")):
            if path.is_file() and path.name != "expected.json":
                z.writestr(str(path.relative_to(repo)), path.read_text().replace("__FAKE_SECRET__", FAKE_SECRET))
    return load_zip(stream.getvalue(), "corpus")


def rules(repo: Path) -> set[str]:
    _, findings = analyze(snapshot(repo))
    return {f.rule_id for f in findings if f.rule_id and f.rule_id.startswith("data.")}


def expected(repo: Path) -> set[str]:
    return set(json.loads((repo / "expected.json").read_text()))


@pytest.mark.parametrize("repo", REPOS, ids=[p.name for p in REPOS])
def test_repository_produces_exactly_the_expected_rules(repo: Path) -> None:
    actual, want = rules(repo), expected(repo)
    assert not want - actual, f"missed (recall): {sorted(want - actual)}"
    assert not actual - want, f"unexpected (precision): {sorted(actual - want)}"


def test_precision_recall_report(capsys: pytest.CaptureFixture[str]) -> None:
    tp: dict[str, int] = defaultdict(int)
    fp: dict[str, int] = defaultdict(int)
    fn: dict[str, int] = defaultdict(int)
    for repo in REPOS:
        actual, want = rules(repo), expected(repo)
        for r in actual & want:
            tp[r] += 1
        for r in actual - want:
            fp[r] += 1
        for r in want - actual:
            fn[r] += 1
    lines = ["rule                                   precision  recall"]
    for r in sorted(set(tp) | set(fp) | set(fn)):
        precision = tp[r] / ((tp[r] + fp[r]) or 1)
        recall = tp[r] / ((tp[r] + fn[r]) or 1)
        lines.append(f"{r:<38} {precision:>9.2f} {recall:>7.2f}")
    with capsys.disabled():
        print("\n" + "\n".join(lines))
    assert not any(fp.values()) and not any(fn.values())
    # Every new data-engineering rule family is covered by the corpus.
    for family in ("glue.", "redshift.", "spark.", "airflow."):
        assert any(r.startswith("data." + family) for r in tp), family


def test_new_patterns_are_linear() -> None:
    """ReDoS guard: every new pattern on ~1 MB of near-miss text, timed one by one."""
    from acf.domains.review.analyzers.data import glue, iac, platforms, redshift, spark, streaming

    cases = {
        "iac._TF_ATTR": (iac._TF_ATTR, ('  a = "' + "b" * 90 + "\n") * 10_000),
        "iac._YAML_ATTR": (iac._YAML_ATTR, ("   K: " + "v " * 60 + "\n") * 10_000),
        "glue._BOOKMARKS": (glue._BOOKMARKS, "--job-bookmark-option = " * 40_000),
        "glue._AUTOSCALE": (glue._AUTOSCALE, "--enable-auto-scaling = " * 40_000),
        "redshift.CONTEXT": (redshift.CONTEXT, "redshif " * 120_000),
        "redshift._CREATE": (redshift._CREATE, "create table if not exists " * 40_000),
        "redshift._INSERT_VALUES": (redshift._INSERT_VALUES, ("insert into t " + "x" * 380 + "\n") * 2_500),
        "redshift._COPY": (redshift._COPY, "copy t (" + "a," * 400_000),
        "redshift._STRINGS": (redshift._STRINGS, "'" + "''" * 400_000),
        "redshift._FACT": (redshift._FACT, "fact" * 250_000),
        "spark._AQE_OFF": (spark._AQE_OFF, "spark.sql.adaptive.enabled = " * 35_000),
        "spark._INFER": (spark._INFER, "'inferschema' , " * 60_000),
        "spark._SCALA_SINGLE": (spark._SCALA_SINGLE, ".coalesce( 1 )" + " ." * 400_000),
        "platforms._RUNTIME": (platforms._RUNTIME, "1" * 1_000_000),
        "platforms._EXISTING": (platforms._EXISTING, (" " * 50 + "existing_cluster_id\n") * 15_000),
        "streaming._SPOT": (streaming._SPOT, "market = " * 100_000),
        "streaming._GLUE_TASK": (streaming._GLUE_TASK, "arn:aws:states:::glue:startJob" * 30_000),
        "streaming._KEEP_ALIVE": (streaming._KEEP_ALIVE, "keep_job_flow_alive_when_no_steps = " * 25_000),
        "streaming._CORE_TF": (streaming._CORE_TF, ("core_instance_group {" + "x" * 1990) * 400),
        "streaming._CORE_CFN": (streaming._CORE_CFN, ("CoreInstanceGroup:" + "x" * 590) * 1_500),
    }
    for name, (pattern, text) in cases.items():
        start = time.perf_counter()
        list(pattern.finditer(text))
        assert time.perf_counter() - start < 1, name


def test_analyzer_on_20k_line_files_is_fast() -> None:
    lines = 20_000
    files = {
        "jobs/big.py": "import pyspark\n" + "df.option('inferSchema', 'no').coalesce(2).write\n" * lines,
        "infra/big.tf": 'resource "aws_glue_job" "x" {\n' + '  attribute_name = "value"\n' * lines + "}\n",
        "infra/big.yaml": "Resources:\n  R:\n    Type: AWS::Redshift::Cluster\n" + "      Key: value\n" * lines,
        "src/Big.scala": "org.apache.spark\n" + "x.coalesce( 1 ) .cache()\n" * lines,
        "sql/big.sql": "-- redshift\n" + "insert into t (a) select 1 from x;\n" * lines,
        "dags/big.py": "from airflow import DAG\n" + "x = Variable.get('a')\n" * lines,
    }
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, "w") as z:
        for path, body in files.items():
            z.writestr(path, body)
    snap = load_zip(stream.getvalue(), "fuzz")
    assert all(snap.excluded_reason(f) is None for f in snap.text_files()) and len(list(snap.text_files())) == 6
    start = time.perf_counter()
    analyze(snap)
    assert time.perf_counter() - start < 10  # whole analyzer, generous for slow CI runners
