from datetime import datetime

import requests
from airflow import DAG
from airflow.models import Variable
from airflow.operators.bash import BashOperator
from airflow.providers.postgres.operators.postgres import PostgresOperator
from airflow.sensors.filesystem import FileSensor

API_BASE = Variable.get("sales_api")
CONFIG = requests.get(API_BASE + "/config", timeout=10).json()

default_args = {"retries": 2, "depends_on_past": True, "wait_for_downstream": True}

with DAG(
    "sales_daily",
    start_date=datetime(2024, 1, 1),
    schedule_interval="@daily",
    catchup=True,
    default_args=default_args,
) as dag:
    wait = FileSensor(task_id="wait_for_file", filepath="/data/in/sales.csv", poke_interval=60)
    load = PostgresOperator(task_id="load", sql="select 1", postgres_conn_id="warehouse")
    notify = BashOperator(task_id="notify", bash_command="echo done", env={"TOKEN": "x"}, password="__FAKE_SECRET__")
    wait >> load >> notify
