"""Module dependency graph (ASM-F-062): resolution per language, cycles with files, sanitised diagram."""

from acf.domains.review.analyzers import modules
from acf.domains.review.analyzers.base import load_zip
from tests.test_review_analyzers import make_zip


def run(files: dict[str, str]):
    return modules.analyze(load_zip(make_zip(files)))


def test_python_cycle_reported_with_import_lines() -> None:
    data, findings = run(
        {
            "shop/orders/service.py": "from shop.billing.invoices import make\n",
            "shop/billing/invoices.py": "import os\n\nfrom ..orders import service\n",
            "shop/billing/__init__.py": "",
            "shop/orders/__init__.py": "",
            "shop/util/text.py": "import requests\n",
            "shop/orders/views.py": "from shop.util import text\n",
        }
    )
    assert data["modules"] == 3 and len(data["cycles"]) == 1
    assert data["cycles"][0]["modules"] == ["shop/billing", "shop/orders"]
    (f,) = findings
    assert f.rule_id == "arch.module-cycle" and "shop/billing -> shop/orders -> shop/billing" in f.description
    assert {(e["path"], e["line"]) for e in f.evidence} == {
        ("shop/orders/service.py", 1),
        ("shop/billing/invoices.py", 3),
    }


JAVA = "svc/src/main/java/com/a/"


def test_js_and_java_resolution_without_false_cycles() -> None:
    data, findings = run(
        {
            "web/src/api/client.ts": "import { x } from '../lib/fmt';\nimport React from 'react';\n",
            "web/src/lib/fmt.ts": "export const x = 1;\n",
            "web/src/pages/home.tsx": "import { get } from '../api/client';\nconst y = require('./missing');\n",
            JAVA + "orders/Order.java": "package com.a.orders;\nimport com.a.billing.Invoice;\nclass Order {}\n",
            JAVA + "billing/Invoice.java": "package com.a.billing;\nimport java.util.List;\nclass Invoice {}\n",
        }
    )
    assert findings == [] and data["cycles"] == []
    assert data["edges"] == 3  # pages->api, api->lib, orders->billing
    assert data["mermaid"].startswith("flowchart LR") and "com.a.billing" in data["mermaid"]


def test_entry_points_do_not_merge_with_leaf_modules_and_tests_are_skipped() -> None:
    data, findings = run(
        {
            "app/main.py": "from app.routes import api\n",
            "app/config.py": "X = 1\n",
            "app/routes/api.py": "from app import config\n",
            "tests/test_cycle.py": "from app.routes import api\n",
        }
    )
    assert findings == []  # main.py is its own module, so app <-> app/routes is not a cycle


def test_labels_are_sanitised() -> None:
    data, _ = run({'x"]--evil/a.ts': "import './b';\n", 'x"]--evil/b/index.ts': "export {}\n"})
    assert data["mermaid"] and '"]--' not in data["mermaid"].split("\n", 1)[1].replace('["', "").replace('"]', "")


def test_reports_show_module_cycles() -> None:
    import uuid

    from acf.domains.review import report

    data, _ = run(
        {
            "shop/orders/service.py": "from shop.billing.invoices import make\n",
            "shop/billing/invoices.py": "from shop.orders import service\n",
        }
    )

    class R:
        id = uuid.uuid4()
        status, product_stage, target_cloud, overall_score, summary = "completed", "early", None, 70.0, ""
        created_at = finished_at = None

        def __init__(self) -> None:
            self.scores, self.coverage, self.profile = {}, {}, {"module_graph": data}

    class Pr:
        name = "Shop"

    built = report.build(R(), Pr(), [])
    md, html = report.to_markdown(built), report.to_html(built)
    assert "### Module dependencies" in md and "1 circular dependency group" in md
    assert "shop/orders/service.py:1" in md and "<h3>Module dependencies</h3>" in html
    assert html.count('class="mermaid"') >= 1
