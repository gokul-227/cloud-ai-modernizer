"""Architecture pillar view (ASM-F-052): mapping, counting rules and report sections."""

from acf.domains.review import pillars, report


def test_mapping_prefers_specific_rules_then_area() -> None:
    p = pillars.pillar
    assert p("security", "iac.tf-public-bucket") == "security"
    assert p("security", "arch.no-db-backup") == "security"  # security findings stay in Security
    assert p("architecture", "arch.no-db-backup") == "reliability"
    assert p("architecture", "arch.helm-no-pdb") == "reliability"
    assert p("cost", "cost.storage-no-lifecycle") == "sustainability"
    assert p("cost", "cost.nonprod-always-on") == "sustainability"
    assert p("cost", "cost.gp2") == "cost"
    assert p("code_quality", "inv.no-ci") == "operational_excellence"
    assert p("cloud", "iac.tf-no-version-constraints") == "operational_excellence"
    assert p("performance", "cost.n-plus-one") == "performance"
    assert p("bugs", "bug.anything") == "reliability"
    assert p("requirements", "req.gap") is None and p("features", "x") is None
    assert {k for k, _, _ in pillars.PILLARS} >= {p(a, "zz") for a in pillars.AREA_PILLAR}


def test_summary_counts_open_scored_findings_only() -> None:
    def f(area, rule, sev, status="open", evidence=None):
        return {"area": area, "rule_id": rule, "severity": sev, "status": status, "title": rule, "evidence": evidence}

    items = [
        f("security", "sec.secret", "critical"),
        f("security", "sec.weak", "low"),
        f("security", "sec.fixed", "high", status="fixed"),
        f("security", "ai.x", "high", evidence=[{"type": "needs_verification"}]),
        f("cost", "cost.storage-no-lifecycle", "medium"),
        f("requirements", "req.gap", "high"),
    ]
    out = pillars.summary(items, report._scored)
    by = {p["key"]: p for p in out["pillars"]}
    assert next(p["key"] for p in out["pillars"]) == "operational_excellence" and len(by) == 6
    assert by["security"]["total"] == 2 and by["security"]["counts"]["critical"] == 1
    assert by["security"]["top"] == ["sec.secret"]  # low findings are counted, not listed as examples
    assert by["sustainability"]["total"] == 1 and by["cost"]["total"] == 0
    assert sum(p["total"] for p in out["pillars"]) == 3
    assert "not an assessment by or endorsed by any cloud provider" in out["disclaimer"]


def test_reports_show_pillars_with_disclaimer() -> None:
    import uuid

    class F:
        def __init__(self, area, rule, sev, title):
            self.id, self.area, self.rule_id, self.severity, self.title = uuid.uuid4(), area, rule, sev, title
            self.description = self.recommendation = ""
            self.origin, self.confidence, self.effort, self.status, self.status_reason = (
                "analyzer",
                1.0,
                None,
                "open",
                None,
            )
            self.evidence = []

    class R:
        id = uuid.uuid4()
        status, product_stage, target_cloud, overall_score, summary = "completed", "early", None, 70.0, ""
        created_at = finished_at = None

        def __init__(self) -> None:
            self.scores, self.profile, self.coverage = {}, {}, {}

    class Pr:
        name = "Shop"

    data = report.build(R(), Pr(), [F("security", "sec.secret", "critical", "<b>Hard-coded key</b>")])
    md, html = report.to_markdown(data), report.to_html(data)
    assert "## Architecture pillars" in md and "| Security | 1 | 1 |" in md
    assert "<h2>Architecture pillars</h2>" in html and "&lt;b&gt;Hard-coded key" in html and "<b>Hard" not in html
    assert "endorsed" in md and "endorsed" in html and "Well-Architected" not in md + html
