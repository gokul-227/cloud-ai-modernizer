"""A small made-up project that a new organization can review without uploading anything (first run).

The files are synthetic and say so; the review of them is a real run of the rule-based analysers
(no AI, so it never uses the organization's free AI reviews)."""

from __future__ import annotations

import io
import zipfile

SAMPLE_NAME = "Sample: Orders service"
SAMPLE_ARCHIVE = "sample-orders-service.zip"

FILES: dict[str, str] = {
    "README.md": (
        "# Orders service (sample)\n\n"
        "A small made-up service used to show what a review looks like. It is not anyone's real code.\n"
        "A web page sends orders to this Python API, which stores them in PostgreSQL.\n"
    ),
    "app.py": "\n".join(
        [
            "import subprocess",
            "import sqlite3",
            "from flask import Flask, request",
            "",
            "app = Flask(__name__)",
            "DEBUG = True",
            "",
            "",
            "@app.get('/orders')",
            "def orders():",
            "    name = request.args.get('name', '')",
            "    subprocess.run('grep ' + name + ' orders.txt', shell=True)",
            "    return eval(request.args.get('expr', '1'))",
            "",
            "",
            "@app.get('/orders/<order_id>')",
            "def order(order_id):",
            "    db = sqlite3.connect('orders.db')",
            "    return str(db.execute(f\"SELECT * FROM orders WHERE id = '{order_id}'\").fetchall())",
            "",
            "",
            "def total(items=[]):",
            "    try:",
            "        return sum(i['price'] for i in items)",
            "    except:",
            "        pass",
            "",
        ]
    ),
    "requirements.txt": "flask==2.0.0\npsycopg2-binary==2.9.1\nrequests==2.19.0\n",
    "Dockerfile": (
        'FROM python:latest\nCOPY . /app\nRUN pip install -r /app/requirements.txt\nCMD ["python", "/app/app.py"]\n'
    ),
    "docker-compose.yml": (
        "services:\n  api:\n    build: .\n    ports: ['8080:8080']\n    depends_on: [db]\n"
        "  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: example\n"
    ),
    "web/index.html": (
        '<!doctype html>\n<html lang="en"><head><title>Orders</title></head>\n'
        '<body><form action="/orders"><input name="name"><button>Find</button></form></body></html>\n'
    ),
}


def archive() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, text in FILES.items():
            z.writestr("orders-service/" + name, text)
    return buf.getvalue()
