"""ASM-F-035: lakehouse readiness checklist, explained item by item, only for repositories using S3."""

from __future__ import annotations

import io
import time
import zipfile

from acf.domains.review.analyzers.base import load_zip
from acf.domains.review.analyzers.data import lake
from acf.domains.review.analyzers.pipelines import analyze


def run(files: dict[str, str]):
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, "w") as z:
        for name, text in files.items():
            z.writestr(name, text)
    data, _ = analyze(load_zip(stream.getvalue(), "lake"))
    return data


READY = {
    "infra/lake.tf": """
resource "aws_s3_bucket" "lake" { bucket = "example-lake" }
resource "aws_s3_bucket_lifecycle_configuration" "lake" { bucket = aws_s3_bucket.lake.id }
resource "aws_glue_catalog_database" "lake" { name = "lake" }
resource "aws_lakeformation_permissions" "analysts" { principal = "x" }
""",
    "jobs/load.py": """
from pyspark.sql import SparkSession
spark = SparkSession.builder.getOrCreate()
df = spark.read.format("iceberg").load("glue_catalog.lake.orders")
df.write.partitionBy("dt").parquet("s3://example-lake/curated/orders/")
""",
}


def test_ready_lake_meets_every_item_with_evidence():
    out = run(READY)["lake"]
    assert out["score"] == 100 and out["met"] == out["total"] == len(lake.ITEMS)
    for item in out["items"]:
        assert item["met"] and item["evidence"]["path"] and item["evidence"]["line"] >= 1 and item["advice"] is None
    assert out["row_formats"] is None


def test_raw_csv_lake_is_explained_item_by_item():
    out = run(
        {
            "jobs/raw.py": 'import pyspark\ndf = spark.read.csv("s3://example-raw/in/")\ndf.write.json("s3://example-raw/out/")\n'
        }
    )
    lk = out["lake"]
    assert lk["score"] == 0 and lk["met"] == 0
    assert {i["key"] for i in lk["items"] if not i["met"]} == set(lake.ITEMS)
    assert all(i["advice"] for i in lk["items"]) and lk["row_formats"]["path"].endswith("raw.py")


def test_no_lake_verdict_without_s3():
    assert "lake" not in run({"models/a.sql": "select * from {{ ref('b') }}\n", "dbt_project.yml": "name: x\n"})


def test_lake_patterns_are_linear():
    patterns = {k: p for k, (_, p, _) in lake.ITEMS.items()} | {"row": lake.ROW_FORMATS, "ctx": lake.CONTEXT}
    text = ("year= partitionBy iceberg delta hoodie s3:/ aws_s3_bucke lifecycle_rule format(" * 8_000) + "x"
    for name, pattern in patterns.items():
        start = time.perf_counter()
        list(pattern.finditer(text))
        assert time.perf_counter() - start < 1, name


def test_report_lists_every_readiness_item():
    from types import SimpleNamespace
    from uuid import uuid4

    from acf.domains.review import report

    review = SimpleNamespace(
        id=uuid4(), status="completed", created_at=None, finished_at=None, product_stage="existing",
        target_cloud=None, overall_score=None, scores={}, summary=None, profile={"pipelines": run(READY)}, coverage={},
    )  # fmt: skip
    r = report.build(review, SimpleNamespace(name="Lake"), [])
    md, html = report.to_markdown(r), report.to_html(r, False)
    assert "### Lakehouse readiness: 6 of 6 (100%)" in md and md.count("- Met: ") == 6
    assert "<h3>Lakehouse readiness: 6 of 6 (100%)</h3>" in html and html.count("<li>Met: ") == 6
