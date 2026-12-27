"""Dead code detection (ASM-F-060): true positives plus the dynamic-use traps that must stay quiet."""

from acf.domains.review.analyzers import deadcode
from acf.domains.review.analyzers.base import load_zip
from tests.test_review_analyzers import make_zip


def found(files: dict[str, str]) -> dict[str, list[str]]:
    return {
        f.rule_id: [f"{e['path']}:{e['snippet']}" for e in f.evidence] for f in deadcode.scan(load_zip(make_zip(files)))
    }


PY = """import os
import json
import typing as t
from collections import OrderedDict, defaultdict
from .models import Thing as Thing

__all__ = ["public_api"]


def used_here():
    return os.getcwd()


def never_called():
    return 1


def public_api():
    return used_here()


def looked_up_by_name():
    return 2


@app.get("/x")
def route():
    return defaultdict(list)


class Orphan:
    pass


def handler(event, context):
    return None


def test_something():
    pass


x: "OrderedDict[str, int]" = None
"""


def test_python_unused_definitions_and_imports() -> None:
    out = found(
        {
            "svc/core.py": PY,
            "svc/plugins.py": (
                'import importlib\nfn = getattr(importlib.import_module("svc.core"), "looked_up_by_name")\n'
            ),
        }
    )
    assert sorted(out["qa.dead-code"]) == ["svc/core.py:class Orphan", "svc/core.py:function never_called"]
    # json and typing-as-t are unused; os, defaultdict, OrderedDict (string annotation) and the re-export are used.
    assert "qa.unused-import" not in out  # fewer than three: below the reporting threshold
    more = PY.replace("import json\n", "import json\nimport sys\nimport re\n")
    assert sorted(found({"svc/core.py": more})["qa.unused-import"]) == [
        "svc/core.py:import json",
        "svc/core.py:import re",
        "svc/core.py:import sys",
        "svc/core.py:import t",
    ]


def test_js_exports_used_elsewhere_or_by_framework_are_kept() -> None:
    out = found(
        {
            "web/src/lib/fmt.ts": (
                "export function money(x) { return x }\nexport const unusedThing = 1;\n"
                "export function local() {}\nlocal();\n"
            ),
            "web/src/app/page.tsx": (
                "import { money } from '../lib/fmt';\nexport const metadata = {};\nexport default function Page() {}\n"
            ),
            "web/src/app/orders/route.ts": "export async function GET() {}\nexport const helperNobodyUses = 2;\n",
            "web/vite.config.ts": "export const plugins = [];\n",
        }
    )
    assert out["qa.dead-code"] == ["web/src/lib/fmt.ts:export unusedThing"]


def test_tests_scripts_and_init_files_are_not_reported() -> None:
    assert found({"tests/test_x.py": "def helper():\n    pass\n", "scripts/tool.py": "def run():\n    pass\n"}) == {}
    assert found({"pkg/__init__.py": "import os\nimport sys\nimport re\nfrom .a import b\n"}) == {}
