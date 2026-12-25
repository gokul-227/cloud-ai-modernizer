from datetime import datetime, timedelta

from airflow import DAG
from airflow.operators.empty import EmptyOperator

with DAG(
    "loop",
    start_date=datetime(2024, 1, 1),
    schedule=None,
    dagrun_timeout=timedelta(hours=1),
    default_args={"retries": 1},
) as dag:
    a = EmptyOperator(task_id="a")
    b = EmptyOperator(task_id="b")
    c = EmptyOperator(task_id="c")
    a >> b >> c
    c.set_downstream(a)
