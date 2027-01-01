import pytest

from acf.domains.review.analyzers.code_index import extract, valid


@pytest.mark.parametrize(
    ("lang", "source", "names"),
    [
        (
            "Python",
            'import os\nclass A:\n class B:\n  @app.get("/a")\n  async def read(self): pass\nLIMIT=2',
            ["os", "A", "A.B", "GET /a", "A.B.read", "LIMIT"],
        ),
        (
            "TypeScript",
            'import x from "pkg"\nexport const run = <T,>(arg:T) => arg\napp.post("/a", run)',
            ["pkg", "run", "POST /a"],
        ),
        (
            "JavaScript",
            "// function skip() {}\nexport const MAX=2\nclass A { run() {} }\nconst next = x => x",
            ["MAX", "A", "run", "next"],
        ),
        (
            "Java",
            'import a.b;\nclass App {\n@GetMapping("/a")\npublic String read() {}\n}',
            ["a.b", "App", "GET /a", "read"],
        ),
        (
            "Go",
            'import (\n "net/http"\n)\nfunc (s *Server) Serve() {\n http.HandleFunc("/a", call)\n}',
            ["net/http", "Serve", "HANDLEFUNC /a"],
        ),
        (
            "C#",
            'using System;\nclass Api {\n[HttpGet("a")]\npublic async Task<int> Read() {}\n}',
            ["System", "Api", "GET a", "Read"],
        ),
    ],
)
def test_extract(lang, source, names):
    rows = extract(lang, source)
    assert [r["name"] for r in rows] == names
    for row in rows:
        assert row["name"].split()[-1].split(".")[-1] in source.splitlines()[row["line"] - 1]


@pytest.mark.parametrize("path", ["../x", "a/../x", "./x", "a//x", "/x", "C:/x", "a\\x", "x\0"])
def test_invalid(path):
    assert not valid(path)


async def test_pages_and_retrieval():
    from acf.config import Settings
    from acf.domains.review import explore
    from acf.domains.review.analyzers.base import FileEntry, Snapshot
    from acf.domains.review.analyzers.code_index import build

    path = "src/api.py"
    source = 'from app import api\n@api.get("/orders")\ndef orders(): pass'
    index = build(Snapshot({path: FileEntry(path, len(source), source)}))
    assert explore.modules(index) == ["src"]
    for module in ("", "src"):
        rows = explore.wiki(index, module)
        assert {r["section"] for r in rows} == {
            "Purpose",
            "Key files",
            "Main symbols",
            "Endpoints",
            "Entry points",
            "Dependencies",
        }
        assert all(r["path"] == path and 1 <= r["line"] <= 3 for r in rows)
    hits = explore.matches(index, "Where is orders?")
    assert hits[0]["line"] == 3
    settings = Settings.model_construct()
    for evidence in (hits, rows):
        result = await explore.explain(settings, evidence)
        assert not result["answers"] and result["items"] == evidence and "No model" in result["status"]


async def test_guard(monkeypatch):
    from acf.config import Settings
    from acf.domains.review import explore

    async def complete(settings, system, user, max_tokens, question):
        assert "sensitive_value" not in user + question
        return {"claims": [{"id": 0, "text": "Supported"}, {"id": 1, "text": "Unknown"}]}, "test"

    monkeypatch.setattr(explore.gateway, "providers", lambda settings: [True])
    monkeypatch.setattr(explore.gateway, "complete_json", complete)
    rows = [dict(path="app.py", name="main", line=1, kind="function")]
    result = await explore.explain(Settings.model_construct(), rows, "token=sensitive_value")
    assert result["answers"] == [dict(rows[0], name="Supported")]


def test_contract():
    from fastapi import FastAPI

    from acf.api.routers.repository import router

    app = FastAPI()
    app.include_router(router)
    assert {path.split("/")[-1] for path in app.openapi()["paths"]} == {
        "file",
        "files",
        "symbols",
        "rebuild",
        "wiki",
        "ask",
    }


async def test_file_and_cache(monkeypatch):
    from types import SimpleNamespace
    from unittest.mock import AsyncMock
    from uuid import uuid4

    from acf.api.routers import repository
    from acf.domains.review.analyzers.base import FileEntry, Snapshot
    from acf.errors import NotFound

    files = {"a.bin": FileEntry("a.bin", 2, None), "a.py": FileEntry("a.py", 4, "pass")}
    monkeypatch.setattr(repository, "snapshot", lambda *_: Snapshot(files))
    assert (await repository.view("a.bin", None, None))["text"] is None
    assert (await repository.view("a.py", None, None))["text"] == "pass"
    for path in ["a/../a.py", "missing", "../a.py"]:
        with pytest.raises(NotFound):
            await repository.view(path, None, None)
    session = AsyncMock()
    session.get.return_value = None
    ctx = SimpleNamespace(session=session, org_id=uuid4())
    src = SimpleNamespace(id=uuid4())
    index = await repository.index_for(ctx, None, src)
    session.get.return_value = SimpleNamespace(payload=index)
    assert await repository.index_for(ctx, None, src) == index
    session.execute.assert_awaited_once()
    await repository.index_for(ctx, None, src, True)
    assert session.execute.await_count == 2


async def test_search_pages(monkeypatch):
    from unittest.mock import AsyncMock

    from acf.api.routers import repository

    rows = [dict(path="app.py", name=f"task{i}") for i in range(5)]
    monkeypatch.setattr(repository, "index_for", AsyncMock(return_value={"rows": rows}))
    assert await repository.search(None, None, None, "TASK", 2, 2) == dict(total=5, items=rows[2:4])


def test_declaration_context_and_ignored_literals():
    from acf.domains.review.explore import matches

    rows = extract("Java", '@GetMapping("/cart") public String show() { return "class Fake"; }')
    assert {r["name"] for r in rows} == {"GET /cart", "show"}
    index = {"files": [], "rows": [dict(r, path="Api.java") for r in rows]}
    assert [r["name"] for r in matches(index, "cart")] == ["GET /cart", "show"]


def test_index_budget_and_manifest(monkeypatch):
    from acf.domains.review.analyzers import code_index
    from acf.domains.review.analyzers.base import FileEntry, Snapshot

    files = {"requirements.txt": "# packages\nflask==3.0.0", "app.py": "def main(): pass"}
    snap = Snapshot({p: FileEntry(p, len(t), t) for p, t in files.items()})
    assert code_index.build(snap)["rows"][-1] == dict(kind="dependency", name="flask", path="requirements.txt", line=2)
    monkeypatch.setattr(code_index, "MAX_ROWS", 1)
    limited = code_index.build(snap)
    assert limited["truncated"] and len(limited["rows"]) == 1 and len(limited["files"]) == 2
