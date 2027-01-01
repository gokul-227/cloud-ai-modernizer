"""F103: the printable HTML report can be handed to a client as it is (no database needed)."""

from __future__ import annotations

import re
import uuid
from datetime import UTC, datetime
from types import SimpleNamespace

from acf.domains.review import report


def _f(title: str, severity: str, area: str = "security", **kw: object) -> SimpleNamespace:
    base: dict[str, object] = {
        "id": uuid.uuid4(),
        "area": area,
        "severity": severity,
        "title": title,
        "description": f"{title} description",
        "recommendation": f"Fix {title}",
        "rule_id": "sec." + title.lower().replace(" ", "_"),
        "origin": "deterministic",
        "confidence": 1.0,
        "effort": "M",
        "status": "open",
        "status_reason": None,
        "evidence": [{"type": "code", "path": f"src/{title.split()[0].lower()}.py", "line": 7}],
    }
    base.update(kw)
    return SimpleNamespace(**base)


def _review(**kw: object) -> SimpleNamespace:
    base: dict[str, object] = {
        "id": uuid.uuid4(),
        "status": "completed",
        "product_stage": "production",
        "target_cloud": "aws",
        "overall_score": 61.4,
        "scores": {"security": 38, "code_quality": 85},
        "summary": None,
        "profile": {},
        "coverage": {
            "files_analysed": 42,
            "not_analysed": ["performance"],
            "excluded": {"excluded_files": 3, "by_reason": {"vendored": 3}, "skipped_at_load": 0},
            "ai": {"used": False, "reason": "no AI provider configured"},
            "dependencies": {"checked": False, "reason": "advisory lookup switched off"},
        },
        "created_at": datetime(2026, 12, 30, tzinfo=UTC),
        "finished_at": datetime(2027, 1, 1, 9, 30, tzinfo=UTC),
    }
    base.update(kw)
    return SimpleNamespace(**base)


FINDINGS = [
    _f("Shell injection", "critical"),
    _f("Eval of input", "critical", effort="L"),
    _f("Weak hash", "medium", effort="S"),
    _f("Long function", "low", area="code_quality"),
    _f("Fixed already", "critical", status="fixed"),
    _f("Guessed issue", "critical", origin="ai", evidence=[{"type": "needs_verification"}]),
]


def _html() -> str:
    return report.to_html(report.build(_review(), SimpleNamespace(name="Orders <service>"), FINDINGS), diagrams=False)


def _text(html: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", html))


def test_cover_names_project_date_and_scope() -> None:
    html = _html()
    cover = html[html.index('<section class="cover">') : html.index("</section>")]
    text = _text(cover)
    assert "Orders &lt;service&gt;" in cover and "1 January 2027" in text
    assert "Files read 42" in text and "Files excluded from code rules 3 (vendored: 3)" in text
    assert "Areas not analysed" in text and "Review reference" in text


def test_summary_is_plain_english_from_the_review_numbers() -> None:
    html = _html()
    summary = _text(html[html.index('<section class="summary">') : html.index('<section class="actions">')])
    assert "We reviewed 42 files of Orders &lt;service&gt; on 1 January 2027." in summary
    assert "The review found 5 issues: 3 critical, 1 medium, 1 low." in summary
    assert "Most of them are in Security (4) and Code quality (1)." in summary  # same basis as the total
    assert "1 AI claim could not be confirmed in the code and is not counted." in summary
    assert "The overall score is 61 out of 100 (higher is better), the average of the 2 areas analysed." in summary
    assert "The lowest area score is Security at 38." in summary
    assert "2 critical or high issues are still open." in summary


def test_three_first_actions_match_the_review_page_ranking_with_file_and_line() -> None:
    html = _html()
    start = html.index('<section class="actions">')
    actions = html[start : html.index("</section>", start)]
    titles = re.findall(r"<li><strong>([^<]+)</strong>", actions)
    # critical 5/2, critical effort L 5/3, medium effort S 3/1: fixed findings and unverified AI claims are left out
    assert titles == ["Weak hash", "Shell injection", "Eval of input"]
    assert "<code>src/shell.py:7</code>" in actions and "Fix Shell injection" in actions


def test_every_finding_shows_its_file_and_line_and_the_report_ends_with_limits() -> None:
    html = _html()
    index = html[html.index("<table class='index'>") : html.index("</table>", html.index("class='index'"))]
    assert index.count("<tr>") == 1 + 6 and "<code>src/long.py:7</code>" in index
    assert "Where: <code>src/weak.py:7</code>" in html
    limits = _text(html[html.index('<section class="limits">') :])
    for phrase in (
        "What was not checked",
        "The code was read, not run",
        "No files for: Performance.",
        "Dependency vulnerabilities were not checked (advisory lookup switched off).",
        "The AI review did not run (no AI provider configured)",
        "Method and limits",
        "No AI model was used for this review",
        "false positives and missed issues are possible",
    ):
        assert phrase in limits, phrase


def test_client_report_carries_no_prices_and_prints_cover_and_summary_on_their_own_pages() -> None:
    html = _html()
    assert not re.search(r"[$€£]\s?\d|\bprice\b|\bpricing\b", _text(html), re.I)
    assert ".cover,.summary,.actions{break-after:page" in html


def test_empty_review_still_reads_well() -> None:
    review = _review(overall_score=None, scores={}, coverage={"files_analysed": 0, "ai": {"used": False}})
    html = report.to_html(report.build(review, SimpleNamespace(name="Empty"), []), diagrams=False)
    text = _text(html)
    assert "We reviewed Empty on 1 January 2027." in text
    assert "The review found no issues in the areas it checked." in text
    assert "There is no overall score because no area could be analysed." in text
    assert "No open findings." in text


def test_a_sample_review_says_so_on_the_cover() -> None:
    project = SimpleNamespace(name="Sample: Orders service", settings={"sample": True})
    r = report.build(_review(), project, FINDINGS)
    html = report.to_html(r, diagrams=False)
    cover = html[html.index('<section class="cover">') : html.index("</section>")]
    assert "This is a sample review of a small made-up project" in cover
    assert "**Sample:**" in report.to_markdown(r)
    assert "made-up project" not in _html()
