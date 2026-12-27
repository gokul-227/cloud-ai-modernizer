import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CloudInventory, deniedChecks, inventoryRows } from "./CloudInventory";

describe("CloudInventory", () => {
  it("labels known counters and keeps unknown ones readable", () => {
    const rows = inventoryRows({ lambda_functions: 3, new_thing_count: 2, vpcs: 1 });
    expect(rows.map((r) => r.label)).toEqual(["Lambda functions", "new thing count", "VPCs"]);
  });

  it("shows counts, regions and denied checks honestly", () => {
    render(
      <CloudInventory
        cloud={{
          checked: true,
          provider: "aws",
          regions: ["us-east-1", "eu-west-1"],
          checks_ok: ["lambda:us-east-1", "vpc:us-east-1"],
          errors: { "guardduty:eu-west-1": "AccessDeniedException" },
          inventory: { lambda_functions: 3, dynamodb_tables: 2 },
        }}
      />,
    );
    expect(screen.getByText(/AWS, read-only · 2 regions · 2 checks ran/)).toBeTruthy();
    expect(screen.getByText("Lambda functions").nextSibling?.textContent).toBe("3");
    expect(screen.getByText("DynamoDB tables").nextSibling?.textContent).toBe("2");
    expect(screen.getByText("1 not checked")).toBeTruthy();
    expect(screen.getByText("guardduty:eu-west-1")).toBeTruthy();
    expect(deniedChecks(undefined)).toEqual([]);
  });

  it("says why when the cloud was not scanned, and renders nothing without a connection", () => {
    const { container, rerender } = render(<CloudInventory cloud={undefined} />);
    expect(container.innerHTML).toBe("");
    rerender(<CloudInventory cloud={{ checked: false, reason: "role could not be assumed" }} />);
    expect(screen.getByText("Not scanned: role could not be assumed")).toBeTruthy();
  });
});
