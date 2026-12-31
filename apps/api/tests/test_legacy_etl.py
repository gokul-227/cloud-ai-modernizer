"""ASM-F-043: legacy ETL detection (SSIS, Pentaho, Talend, Informatica) with safe XML parsing."""

from __future__ import annotations

import json
from dataclasses import asdict
from pathlib import Path

from acf.domains.review import cloud_map
from acf.domains.review.analyzers.base import FileEntry
from acf.domains.review.analyzers.data import legacy_etl
from acf.domains.review.analyzers.pipelines import analyze, plan_graph
from tests.test_data_corpus import CORPUS, FAKE_SECRET, snapshot
from tests.test_pipelines import archive

REPO = CORPUS / "legacy_etl"


def _scan():  # type: ignore[no-untyped-def]
    data, issues = analyze(snapshot(REPO))
    return data, {i.rule_id: i for i in issues}


def test_each_tool_becomes_a_job_with_a_suggested_target():
    data, issues = _scan()
    jobs = {i["name"]: i for i in data["inventory"] if i["job"]}
    assert set(jobs) == {
        "SSIS LoadOrders",
        "Pentaho transformation load_customers",
        "Pentaho job nightly",
        "Talend load_products",
        "Informatica mapping m_load_fact_orders",
        "Informatica workflow wf_sales_daily",
    }
    ssis = jobs["SSIS LoadOrders"]
    assert ssis["tech"] == "SSIS" and ssis["path"] == "ssis/LoadOrders.dtsx" and ssis["line"] == 2
    assert "1 data flow" in ssis["detail"] and "1 SQL" in ssis["detail"] and "1 script" in ssis["detail"]
    assert (
        "AWS Glue job" in ssis["detail"] and "Step Functions" in ssis["detail"] and "manual rewrite" in ssis["detail"]
    )
    assert jobs["Pentaho job nightly"]["detail"].endswith("suggested target: AWS Step Functions (or Amazon MWAA)")
    assert "AWS Glue job" in jobs["Talend load_products"]["detail"]

    lineage = {(e["job"], e["action"], e["name"]) for e in data["lineage"]}
    assert {
        ("SSIS LoadOrders", "reads", "dbo.Orders"),
        ("SSIS LoadOrders", "writes", "stage.Orders"),
        ("Pentaho transformation load_customers", "writes", "dw.dim_customer"),
        ("Talend load_products", "reads", "products"),
        ("Talend load_products", "writes", "dim_product"),
        ("Informatica mapping m_load_fact_orders", "reads", "ORDERS"),
        ("Informatica mapping m_load_fact_orders", "writes", "FACT_ORDERS"),
    } <= lineage

    finding = issues["data.legacy_etl"]
    assert finding.severity == "low" and len(finding.evidence) == 6
    assert any("script step(s) need a manual rewrite" in str(e["detail"]) for e in finding.evidence)


def test_connection_strings_never_leave_the_analyzer():
    data, issues = _scan()
    out = json.dumps([data, [asdict(i) for i in issues.values()]])
    assert FAKE_SECRET not in out and "Password" not in out and "db.example.internal" not in out


def test_plan_node_maps_ssis_to_a_managed_target():
    data, _ = _scan()
    graph = plan_graph({}, data)
    ssis = next(n for n in graph["nodes"] if n["name"] == "SSIS LoadOrders")
    assert ssis["kind"] == "pipeline" and ssis["tech"] == "SSIS"
    assert cloud_map.component_service(ssis, "aws") == "AWS Glue + AWS Step Functions (rebuild)"
    assert "Azure-SSIS integration runtime" in cloud_map.component_service(ssis, "azure")
    # the job writes stage.Orders, so the staging table depends on the job in the plan
    names = {n["id"]: n["name"] for n in graph["nodes"]}
    assert ("table stage.Orders", "SSIS LoadOrders") in {
        (names[e["source"]], names[e["target"]]) for e in graph["edges"]
    }


def test_ssis_2008_property_format():
    body = """<?xml version="1.0"?>
<DTS:Executable xmlns:DTS="www.microsoft.com/SqlServer/Dts" DTS:ExecutableType="MSDTS.Package.2">
<DTS:Property DTS:Name="ObjectName">OldPackage</DTS:Property>
<DTS:Executable DTS:ExecutableType="SSIS.Pipeline.2"><DTS:Property DTS:Name="ObjectName">Flow</DTS:Property>
</DTS:Executable>
</DTS:Executable>"""
    (pkg,) = legacy_etl.packages(FileEntry("etl/Old.dtsx", len(body), body))
    assert pkg["name"] == "OldPackage" and pkg["steps"]["flow"] == 1


def test_xxe_and_entity_expansion_are_refused(tmp_path: Path):
    secret = tmp_path / "secret.txt"
    secret.write_text("TOP-SECRET-CONTENT")
    xxe = f"""<?xml version="1.0"?>
<!DOCTYPE transformation [<!ENTITY x SYSTEM "file://{secret}">]>
<transformation><info><name>&x;</name></info></transformation>"""
    laughs = (
        '<?xml version="1.0"?><!DOCTYPE job [<!ENTITY a "aaaaaaaaaa">'
        + "".join(f'<!ENTITY {c} "{("&" + p + ";") * 10}">' for p, c in zip("abcdefgh", "bcdefghi", strict=True))
        + "]><job><name>&i;</name></job>"
    )
    for name, body in (("x.ktr", xxe), ("l.kjb", laughs)):
        assert legacy_etl.packages(FileEntry(name, len(body), body)) == []
    data, issues = analyze(archive({"etl/x.ktr": xxe, "etl/l.kjb": laughs}))
    assert "TOP-SECRET-CONTENT" not in json.dumps(data) and "data.legacy_etl" not in {i.rule_id for i in issues}


def test_size_cap_and_unrelated_xml_are_ignored():
    big = (
        "<transformation><info><name>big</name></info>"
        + "<step/>" * (legacy_etl.MAX_ELEMENTS + 1)
        + "</transformation>"
    )
    assert legacy_etl.packages(FileEntry("big.ktr", len(big), big)) == []
    pom = "<project><modelVersion>4.0.0</modelVersion></project>"
    assert legacy_etl.packages(FileEntry("pom.xml", len(pom), pom)) == []
    eclipse = '<?xml version="1.0"?><something><ProcessType/></something>'
    assert legacy_etl.packages(FileEntry("a.item", len(eclipse), eclipse)) == []


def test_oversized_package_is_listed_as_not_parsed():
    data, issues = analyze(archive({"etl/huge.dtsx": "<x>" + "a" * 1_100_000 + "</x>"}))
    rows = [i for i in data["inventory"] if i["tech"] == "Legacy ETL (not parsed)"]
    assert [r["name"] for r in rows] == ["huge.dtsx"] and not rows[0]["job"]
    assert "data.legacy_etl" not in {i.rule_id for i in issues}
