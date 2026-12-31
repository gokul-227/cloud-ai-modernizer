"""Complexity for brace languages and the maintainability index (ASM-F-061): values pinned on fixtures."""

from acf.domains.review.analyzers import metrics, quality
from acf.domains.review.analyzers.base import load_zip
from tests.test_review_analyzers import make_zip

TS = """// if (commented) { while (x) {} }
export function pick(a: number, b?: number): number {
  const s = "if && || ? while";
  if (a > 1 && b) {
    return a ?? 0;
  }
  for (const x of [1]) { if (x) { continue; } }
  return a > b! ? a : b?.valueOf() ?? 0;
}
const arrow = async (x: string) => {
  try { return x; } catch (e) { return ""; }
};
class Box {
  size(n: number) { switch (n) { case 1: return 1; case 2: return 2; default: return 0; } }
}
"""
JAVA = """class Svc {
  public int run(int a) throws Exception {
    while (a > 0 || a < -5) { a--; }
    return a;
  }
}
"""
GO = """package x
func (s *Server) Handle(w int) error {
\tif w > 0 { return nil }
\tfor i := 0; i < w; i++ {}
\treturn nil
}
"""


def test_functions_and_complexity_per_language() -> None:
    ts = {f.name: (f.complexity, f.line, f.lines) for f in metrics.functions(TS)}
    # pick: if, &&, for, if, ternary ?  ("??" and "?." and the optional "b?" do not count; strings/comments ignored)
    assert ts["pick"] == (6, 2, 8)
    assert ts["arrow"] == (2, 10, 3)  # catch
    assert ts["size"] == (3, 14, 1)  # two cases
    assert "if" not in ts and "for" not in ts and "switch" not in ts
    assert {f.name: f.complexity for f in metrics.functions(JAVA)} == {"run": 3}
    assert {f.name: f.complexity for f in metrics.functions(GO)} == {"Handle": 3}


def test_maintainability_index_values() -> None:
    assert metrics.maintainability("x = 1\n" * 5, python=True) is None  # too small to judge
    simple = "\n".join(f"def f{i}(a):\n    return a + {i}\n" for i in range(12))
    tangled = "def big(a, b, c):\n" + "".join(
        f"    if a > {i} and b or c:\n        a = (a * {i} + b - c) % 7 if a else b\n" for i in range(40)
    )
    hi, lo = metrics.maintainability(simple, True), metrics.maintainability(tangled, True)
    assert (hi, lo) == (82.8, 10.2)
    # The formula by hand for one small body: 4 tokens, all distinct, 1 line, CC 1.
    import math

    volume = 4 * math.log2(4)
    expected = (171 - 5.2 * math.log(volume) - 0.23 * 1 - 16.2 * math.log(1)) * 100 / 171
    assert round(metrics._mi("return a + 1"), 6) == round(expected, 6)


def test_quality_reports_brace_language_functions_and_hard_files() -> None:
    big = "".join(f"  if (a > {i} && b || c) {{ a = (a * {i} + b - c) % 7 ? a : b; }}\n" for i in range(60))
    js = f"export function tangled(a, b, c) {{\n{big}  return a;\n}}\n"
    out = {f.rule_id: f for f in quality.scan(load_zip(make_zip({"src/t.js": js, "tests/t.test.js": js})))}
    assert {e["path"] for e in out["qa.complexity"].evidence} == {"src/t.js"}
    assert "complexity 241" in str(out["qa.complexity"].evidence[0]["snippet"])
    assert [(e["path"], e["snippet"]) for e in out["qa.maintainability"].evidence] == [
        ("src/t.js", "maintainability index 0.0")
    ]
