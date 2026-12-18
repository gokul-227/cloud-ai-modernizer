import { expect, it } from "vitest";
import { roleRequest } from "./RoleForm";

it("sends only selected permissions with a custom key", () => {
  const data = new FormData();
  data.set("name", " Review team ");
  data.set("key", "review_team");
  expect(roleRequest(data).permissions).toEqual([]);
  data.append("permission", "projects:read");
  data.append("permission", "members:read");
  expect(roleRequest(data)).toEqual({
    key: "custom_review_team", name: "Review team", permissions: ["projects:read", "members:read"],
  });
});
