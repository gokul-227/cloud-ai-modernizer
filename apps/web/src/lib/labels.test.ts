import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { groupPermissions, permissionLabel } from "./permissions";
import { integrationStatus, providerName } from "./providers";

const rbac = readFileSync("../api/src/acf/rbac.py", "utf8");
const keys = [...new Set([...rbac.matchAll(/= "([a-z_]+:[a-z_]+)"/g)].map((m) => m[1]))];

test("every API permission has plain words and a group", () => {
  expect(keys.length).toBeGreaterThan(25);
  expect(keys.filter((key) => permissionLabel(key) === key)).toEqual([]);
  const groups = groupPermissions(keys);
  expect(groups.map(([label]) => label)).not.toContain("Other");
  expect(groups.flatMap(([, list]) => list).sort()).toEqual([...keys].sort());
});

test("unknown permissions stay visible", () => {
  expect(groupPermissions(["new:thing"])).toEqual([["Other", ["new:thing"]]]);
});

test("providers and connection states read as words", () => {
  expect(providerName("gcp")).toBe("Google Cloud");
  expect(integrationStatus("pending")).toEqual(["Setup not finished", "amber"]);
  expect(integrationStatus("some_state")[0]).toBe("Some state");
});
