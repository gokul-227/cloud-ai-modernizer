"""Small in-memory repositories. Source text is never run."""

import io
import json
import unittest
import zipfile
from dataclasses import asdict

from acf.domains.review.analyzers.base import Snapshot, load_zip
from acf.domains.review.analyzers.metadata import Row
from acf.domains.review.analyzers.pipelines import analyze


def archive(files: dict[str, str]) -> Snapshot:
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, "w") as z:
        for path, body in files.items():
            z.writestr(path, body)
    return load_zip(stream.getvalue(), "snapshot")


DBT = {
    "dbt_project.yml": "name: sales",
    "models/schema.yml": "sources:\n  - name: raw\n    tables:\n      - name: logs\n"
    "models:\n  - name: report\n    columns:\n      - name: id\n        data_tests: [unique, not_null]",
    "models/base.sql": "-- select *\n{{ config(\n materialized='table') }}\nselect * from {{ source('raw','logs') }}",
    "models/report.sql": "select id\nfrom {{ ref('base') }}",
    "models/final.sql": "select id from {{ref('report')}}",
}


class PipelineTests(unittest.TestCase):
    def scan(self, files: dict[str, str]) -> Row:
        data, issues = analyze(archive(files))
        self.issues = {i.rule_id: [e["line"] for e in i.evidence] for i in issues}
        self.output = json.dumps([data, [asdict(i) for i in issues]])
        self.edges = [(e["action"], e["name"], e["line"]) for e in data["lineage"]]
        for e in data["lineage"]:
            self.assertEqual(e["source"], "snapshot")
            self.assertIn(e["line"], range(1, len(files[e["path"]].splitlines()) + 1))
        return data

    def test_dbt(self) -> None:
        self.scan(DBT)
        self.assertIn(("reads", "raw.logs", 4), self.edges)
        self.assertIn(("reads", "base", 2), self.edges)
        self.assertEqual(self.issues, {"data.star": [4], "data.tests": [2]})
        self.assertIn("not_null", self.output)
        self.assertIn('"detail": "table"', self.output)

    def test_sql(self) -> None:
        self.scan(
            {
                "load.sql": """/* DELETE FROM old;
SELECT * FROM fake; */
-- UPDATE ignored SET a=1
INSERT INTO daily SELECT id FROM raw CROSS JOIN days WHERE date(ts)=current_date;
DELETE FROM raw;
UPDATE daily SET id=2;
UPDATE safe SET id=1 WHERE id=2;"""
            }
        )
        self.assertEqual(self.issues, {"data.where": [5, 6], "data.cross": [4], "data.filter": [4]})
        self.assertIn(("writes", "daily", 4), self.edges)
        self.assertNotIn("fake", self.output)

    def test_airflow(self) -> None:
        data = self.scan(
            {
                "dag.py": """from airflow import DAG
with DAG('sales', schedule='@daily', catchup=True, start_date=datetime(2020,1,1)):
    @task(retries=2)
    def extract(): pass
    @task
    def load(x): pass
    a = extract()
    b = load.expand(x=a)
    c = BashOperator(task_id='publish',sla=timedelta(hours=1))
    b >> c
    c << a
    c.set_upstream(b)
"""
            }
        )
        # ASM-F-033: no dagrun/execution timeout, and catchup without max_active_runs.
        self.assertEqual(
            self.issues,
            {
                "data.retry": [8, 9],
                "data.catchup": [2],
                "data.airflow.timeout": [2],
                "data.airflow.max_active_runs": [2],
            },
        )
        self.assertEqual(
            [i["detail"] for i in data["inventory"] if i["tech"] == "Airflow dependency"],
            ["extract → load", "load → publish", "extract → publish", "load → publish"],
        )
        for word in ["sales", "@daily", "expand", "BashOperator", "timedelta(hours=1)"]:
            self.assertIn(word, self.output)

    def test_spark(self) -> None:
        self.scan(
            {
                "job.py": """from pyspark.sql import SparkSession
df=(spark.read
    .format('parquet')
    .load('s3://bucket/logs'))
df.join(other).cache().repartition(4).write.saveAsTable('events')
df.collect()
df.limit(3).toPandas()
""",
                "run.scala": """import org.apache.spark.sql.functions.udf
val df = spark.table("events")
df.coalesce(1).write.csv("out")
df.toPandas()
""",
            }
        )
        # ASM-F-032: cache() without unpersist(), and coalesce(1) before a write (Scala).
        self.assertEqual(
            self.issues,
            {"data.driver": [6, 4], "data.spark.unpersist": [5], "data.spark.single_partition_write": [3]},
        )
        self.assertEqual(
            self.edges,
            [("reads", "s3://bucket/logs", 4), ("writes", "events", 5), ("reads", "events", 2), ("writes", "out", 3)],
        )
        for word in ["join", "udf", "cache", "coalesce 1", "repartition 4", "format parquet"]:
            self.assertIn(word, self.output)

    def test_kafka(self) -> None:
        marker = "sample" + "Only42X"
        self.scan(
            {
                "stream.py": """from confluent_kafka import Consumer,Producer
cfg={'group.id':'billing',
     'enable.auto.commit':True}
c=Consumer(cfg)
c.subscribe(['orders'])
p=Producer({})
p.produce('orders',payload)
"""
                + f"uri='jdbc:postgresql://user:{marker}@warehouse/db'\n"
            }
        )
        self.assertEqual(self.issues, {"data.commit": [3], "data.idempotence": [6], "data.url": [8]})
        self.assertEqual(self.edges, [("reads", "orders", 5), ("writes", "orders", 7)])
        self.assertIn("billing", self.output)
        self.assertNotIn(marker, self.output)

    def test_cloud(self) -> None:
        data = self.scan(
            {
                "jobs.tf": 'resource "aws_glue_job" "clean" {}\n'
                'resource "google_dataflow_job" "copy" {}\n'
                'resource "aws_redshift_cluster" "store" {}',
                "copy.json": '{"type":"Microsoft.DataFactory/factories/pipelines"}',
            }
        )
        self.assertEqual(
            {i["tech"]: i["line"] for i in data["inventory"]},
            {"AWS Glue": 1, "Dataflow": 2, "Warehouse": 3, "Azure Data Factory": 1},
        )

    def test_graph(self) -> None:
        from acf.domains.review.analyzers.pipelines import plan_graph

        graph = plan_graph({}, self.scan(DBT))
        names = {n["id"]: n["name"] for n in graph["nodes"]}
        deps = {(names[e["source"]], names[e["target"]]): e["evidence"][0]["line"] for e in graph["edges"]}
        self.assertEqual(deps["dbt report", "model base"], 2)
        self.assertEqual(deps["model base", "dbt base"], 2)

    def test_factory_lineage(self) -> None:
        self.scan(
            {
                "pipeline.json": """{"properties":{"activities":[{
"inputs":[{"referenceName":"raw"}],
"outputs":[{"referenceName":"clean"}]
}]}}"""
            }
        )
        self.assertEqual(self.edges, [("reads", "raw", 2), ("writes", "clean", 3)])

    def test_protected_settings(self) -> None:
        self.scan(
            {
                "main.py": """from kafka import KafkaConsumer, KafkaProducer
c = KafkaConsumer('orders', group_id='audit', enable_auto_commit=False)
p = KafkaProducer(enable_idempotence=True)
p.send('log', event)
"""
            }
        )
        self.assertEqual(self.issues, {})
        self.assertEqual(self.edges, [("reads", "orders", 2), ("writes", "log", 4)])

    def test_embedded_sql(self) -> None:
        self.scan(
            {
                "daily.py": '''from airflow import DAG
with DAG("daily"):
    run = SQLExecuteQueryOperator(task_id="refresh", retries=1, sql="""
        insert into summary
        select id from events
    """)''',
                "task.py": """spark.sql("SELECT * FROM summary")""",
            }
        )
        self.assertEqual(self.edges, [("writes", "summary", 4), ("reads", "events", 5), ("reads", "summary", 1)])
        self.assertEqual(self.issues, {"data.star": [1], "data.airflow.timeout": [2]})

    def test_empty(self) -> None:
        self.assertEqual(self.scan({"app.py": "pass", "notes.sql": "-- select * from old"})["inventory"], [])
