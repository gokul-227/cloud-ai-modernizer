"""API endpoint inventory (ASM-F-063): one fixture per framework, with evidence and per-service grouping."""

from acf.domains.review.analyzers import endpoints
from acf.domains.review.analyzers.base import load_zip
from tests.test_review_analyzers import make_zip


def inventory(files: dict[str, str]) -> dict:
    return endpoints.analyze(load_zip(make_zip(files)))


def pairs(r: dict) -> set[tuple[str, str, str]]:
    return {(e["service"], e["method"], e["path"]) for e in r["endpoints"]}


FASTAPI = """
from fastapi import APIRouter
router = APIRouter(prefix="/api/v1/orders")

@router.get("")
async def list_orders(): ...

@router.post("/{order_id}/cancel")
async def cancel(order_id: str): ...
"""
FLASK = """
from flask import Flask, Blueprint
app = Flask(__name__)
bp = Blueprint("admin", __name__, url_prefix="/admin")

@app.route("/health")
def health(): ...

@bp.route("/users", methods=["GET", "POST"])
def users(): ...
"""
DJANGO = """
from django.urls import path, re_path
from . import views
urlpatterns = [path("invoices/<int:pk>/", views.detail), re_path(r"^legacy/$", views.legacy)]
"""
EXPRESS = """
const express = require("express");
const app = express();
const cache = new Map();
app.get("/items", list);
router.delete("/items/:id", remove);
cache.get("/not-a-route");
// app.post("/commented", x);
"""
SPRING = """
@RestController
public class PaymentController {
    @PostMapping("/payments")
    public Payment create() { return null; }
    @GetMapping(value = "/payments/{id}")
    public Payment get() { return null; }
}
"""
OPENAPI = """openapi: 3.0.0
info: {title: Billing, version: "1"}
paths:
  /invoices:
    get: {responses: {"200": {description: ok}}}
    post: {responses: {"201": {description: created}}}
  /invoices/{id}:
    parameters: []
    delete: {responses: {"204": {description: gone}}}
"""


def test_frameworks_and_openapi_grouped_by_service() -> None:
    r = inventory(
        {
            "orders/pyproject.toml": "[project]\nname='orders'\n",
            "orders/app/routes.py": FASTAPI,
            "admin/requirements.txt": "flask\n",
            "admin/app.py": FLASK,
            "billing/urls.py": DJANGO,
            "web/package.json": "{}",
            "web/server.js": EXPRESS,
            "payments/pom.xml": "<project/>",
            "payments/src/PaymentController.java": SPRING,
            "docs/openapi.yaml": OPENAPI,
        }
    )
    got = pairs(r)
    assert {
        ("orders", "GET", "/api/v1/orders"),
        ("orders", "POST", "/api/v1/orders/{order_id}/cancel"),
        ("admin", "GET", "/health"),
        ("admin", "GET", "/admin/users"),
        ("admin", "POST", "/admin/users"),
        ("(repository root)", "ANY", "/invoices/<int:pk>/"),
        ("(repository root)", "ANY", "/legacy/"),
        ("web", "GET", "/items"),
        ("web", "DELETE", "/items/:id"),
        ("payments", "POST", "/payments"),
        ("payments", "GET", "/payments/{id}"),
        ("(repository root)", "GET", "/invoices"),
        ("(repository root)", "POST", "/invoices"),
        ("(repository root)", "DELETE", "/invoices/{id}"),
    } <= got
    assert not any("not-a-route" in p or "commented" in p for _, _, p in got)
    assert r["by_service"]["admin"] == 3 and r["total"] == len(r["endpoints"]) and not r["truncated"]
    cancel = next(e for e in r["endpoints"] if e["path"].endswith("/cancel"))
    assert cancel["file"] == "orders/app/routes.py" and cancel["line"] == 8 and cancel["framework"] == "FastAPI"
    spec = next(e for e in r["endpoints"] if e["framework"] == "OpenAPI" and e["method"] == "DELETE")
    assert spec["file"] == "docs/openapi.yaml" and spec["line"] == 7


def test_tests_ignored_bad_specs_skipped_and_bounded() -> None:
    assert inventory({"tests/test_api.py": FASTAPI})["total"] == 0
    assert inventory({"spec.yaml": "openapi: 3.0.0\npaths: [1, 2\n"})["total"] == 0
    assert inventory({"notes.yaml": "paths:\n  /x:\n    get: {}\n"})["total"] == 0  # not an OpenAPI document
    many = "\n".join(f'@router.get("/r{i}")\ndef r{i}(): ...' for i in range(endpoints.MAX_ENDPOINTS + 5))
    big = inventory({"app.py": "router = APIRouter()\n" + many})
    assert (
        big["truncated"] and len(big["endpoints"]) == endpoints.MAX_ENDPOINTS and big["total"] > endpoints.MAX_ENDPOINTS
    )


def test_reports_list_endpoints_escaped() -> None:
    import uuid

    from acf.domains.review import report

    class R:
        id = uuid.uuid4()
        status, product_stage, target_cloud, overall_score, summary = "completed", "early", None, 70.0, ""
        created_at = finished_at = None

        def __init__(self) -> None:
            self.scores, self.coverage = {}, {}
            self.profile = {"api_endpoints": inventory({"app.py": FASTAPI.replace("/cancel", "/<b>cancel</b>")})}

    class Pr:
        name = "Shop"

    data = report.build(R(), Pr(), [])
    md, html = report.to_markdown(data), report.to_html(data)
    assert "## API endpoints (2)" in md and "| GET | `/api/v1/orders` | app.py:5 |" in md
    assert "<h2>API endpoints (2)</h2>" in html and "&lt;b&gt;cancel" in html and "<b>cancel" not in html
    bare = R()
    bare.profile = {}
    empty = report.build(bare, Pr(), [])
    assert "API endpoints" not in report.to_markdown(empty)
