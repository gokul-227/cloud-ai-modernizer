import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { Finding } from "@/lib/api";
import { priorities, Priorities } from "./Priorities";
it("orders open findings by severity times confidence over effort and prints evidence", () => {
  const rows = ["low","medium","critical","high","critical"].map((severity,i) => ({
    severity, confidence: i === 2 ? 0.1 : 1, effort: i === 1 ? "L" : "S",
    id:String(i), status:i === 4 ? "fixed" : "open", evidence:[{path:"src/main.ts",line:4}],
    description:"Reason", title:"Check",
  } as Finding));
  expect(priorities(rows).map(f => f.id)).toEqual(["3","0","1"]);
  const html = renderToStaticMarkup(<Priorities rows={rows} canTriage={false} />);
  expect(html).toContain("src/main.ts:4");
  expect(html).toContain("Reason");
  expect(html).not.toContain("<button");
});
