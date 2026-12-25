from datetime import datetime, timedelta

from airflow import DAG
from airflow.operators.bash import BashOperator
from airflow.sensors.filesystem import FileSensor

default_args = {"retries": 2, "retry_delay": timedelta(minutes=5), "execution_timeout": timedelta(hours=1)}

with DAG(
    "sales_daily",
    start_date=datetime(2024, 1, 1),
    schedule="@daily",
    catchup=False,
    dagrun_timeout=timedelta(hours=3),
    default_args=default_args,
) as dag:
    wait = FileSensor(task_id="wait_for_file", filepath="/data/in/sales.csv", mode="reschedule", timeout=7200)
    load = BashOperator(task_id="load", bash_command="load.sh {{ var.value.sales_api }}")
    wait >> load
