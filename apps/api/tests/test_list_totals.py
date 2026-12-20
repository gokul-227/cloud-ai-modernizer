"""Lists report the total across all pages, and review figures cover every project, not one page."""

from uuid import UUID, uuid4

from tests.test_rbac import _invite


async def _project(client, u, ws: str, name: str) -> str:
    r = await client.post(
        "/api/v1/projects", json={"workspace_id": ws, "name": name, "slug": f"p-{uuid4().hex[:8]}"}, headers=u.h()
    )
    assert r.status_code == 201, r.text
    return r.json()["id"]


async def _workspace(client, u, name: str) -> str:
    r = await client.post("/api/v1/workspaces", json={"name": name, "slug": f"w-{uuid4().hex[:8]}"}, headers=u.h())
    assert r.status_code == 201, r.text
    return r.json()["id"]


async def _review(db, org: str, project: str, status: str, score: float | None, age: int, severities=()) -> str:
    rid = uuid4()
    await db.execute(
        """INSERT INTO reviews (id, organization_id, project_id, status, product_stage, source_ids, profile, scores,
             coverage, overall_score, created_at)
           VALUES ($1,$2,$3,$4,'unknown','[]','{}','{}','{}',$5, now() - make_interval(mins => $6))""",
        rid, UUID(org), UUID(project), status, score, age,
    )  # fmt: skip
    for n, severity in enumerate(severities):
        await db.execute(
            """INSERT INTO review_findings (id, organization_id, review_id, area, severity, title, description,
                 recommendation, rule_id, origin, confidence, evidence, status)
               VALUES ($1,$2,$3,'security',$4,$5,'d','r','t.rule','analyzer',1,'[]','open')""",
            uuid4(), UUID(org), rid, severity, f"f{n}",
        )  # fmt: skip
    return str(rid)


async def test_totals_cover_every_page(client, make_user):
    u = await make_user()
    await u.create_org()
    ws, empty = await _workspace(client, u, "Payments"), await _workspace(client, u, "100% empty")
    ids = [await _project(client, u, ws, f"Service {n}") for n in range(3)]
    await client.patch(f"/api/v1/projects/{ids[0]}", json={"archived": True}, headers=u.h())

    async def get(path: str):
        r = await client.get(f"/api/v1/{path}", headers=u.h())
        assert r.status_code == 200, r.text
        return r.json()

    first = await get("projects?limit=1")
    assert (len(first["items"]), first["total"]) == (1, 2)
    second = await get(f"projects?limit=1&cursor={first['next_cursor']}")
    assert second["total"] == 2 and second["next_cursor"] is None
    assert (await get("projects?q=service%202"))["total"] == 1
    slug = first["items"][0]["slug"]
    assert [p["slug"] for p in (await get(f"projects?q={slug}"))["items"]] == [slug]

    spaces = await get("workspaces?limit=200")
    assert spaces["total"] == 2
    assert {w["id"]: w["project_count"] for w in spaces["items"]} == {ws: 2, empty: 0}
    assert [w["id"] for w in (await get("workspaces?q=%25"))["items"]] == [empty]


async def test_invitation_totals_by_status(client, make_user):
    owner, joined = await make_user(), await make_user()
    await owner.create_org()
    await _invite(client, owner, joined, "developer")
    for _n in range(2):
        r = await client.post(
            "/api/v1/invitations",
            json={"email": f"{uuid4().hex}@example.com", "role_key": "developer"},
            headers=owner.h(),
        )
        assert r.status_code == 201, r.text
    await client.delete(f"/api/v1/invitations/{r.json()['id']}", headers=owner.h())
    totals = {}
    for status in ("", "pending", "accepted"):
        body = (
            await client.get(f"/api/v1/invitations?limit=1{f'&status={status}' if status else ''}", headers=owner.h())
        ).json()
        totals[status] = body["total"]
    assert totals == {"": 3, "pending": 1, "accepted": 1}


async def test_review_filters_and_summary_are_complete_and_tenant_safe(client, make_user, owner_db):
    a, b = await make_user(), await make_user()
    org, other = await a.create_org(), await b.create_org()
    ws = await _workspace(client, a, "Core")
    shop, bank = await _project(client, a, ws, "Shop"), await _project(client, a, ws, "Bank")
    foreign = await _project(client, b, await _workspace(client, b, "Theirs"), "Shop")
    await _review(owner_db, org, shop, "completed", 10, 50, ["critical"] * 3)  # superseded
    shop_done = await _review(owner_db, org, shop, "completed", 60, 40, ["critical", "high", "low"])
    shop_new = await _review(owner_db, org, shop, "failed", None, 30)
    await _review(owner_db, org, bank, "completed", 80, 20, ["high"])
    bank_new = await _review(owner_db, org, bank, "running", None, 10)
    await _review(owner_db, other, foreign, "completed", 5, 5, ["critical"] * 9)

    summary = (await client.get("/api/v1/reviews/summary", headers=a.h())).json()
    assert summary == {
        "total": 5,
        "in_progress": 1,
        "completed": 3,
        "failed": 1,
        "projects_reviewed": 2,
        "average_score": 70,
        "findings": {"critical": 1, "high": 2, "medium": 0, "low": 1, "info": 0},
    }

    async def ids(query: str, user=a):
        r = await client.get(f"/api/v1/reviews?{query}", headers=user.h())
        assert r.status_code == 200, r.text
        assert r.json()["total"] >= len(r.json()["items"])
        return [x["id"] for x in r.json()["items"]]

    assert await ids("latest=true") == [bank_new, shop_new]
    assert await ids(f"latest=true&project_id={shop}") == [shop_new]
    assert await ids("status=active") == [bank_new]
    assert (await ids("status=completed&q=shop"))[0] == shop_done
    assert await ids(f"project_id={shop}", b) == []
    page = (await client.get("/api/v1/reviews?limit=2", headers=a.h())).json()
    assert page["total"] == 5 and len(page["items"]) == 2 and page["items"][0]["project_name"] == "Bank"
    assert (await client.get("/api/v1/reviews?status=other", headers=a.h())).status_code == 422
    per_project = (await client.get(f"/api/v1/projects/{shop}/reviews?limit=1", headers=a.h())).json()
    assert per_project["total"] == 3 and per_project["next_cursor"]


async def test_empty_summary(client, make_user):
    u = await make_user()
    await u.create_org()
    body = (await client.get("/api/v1/reviews/summary", headers=u.h())).json()
    assert body["total"] == 0 and body["average_score"] is None and body["projects_reviewed"] == 0
