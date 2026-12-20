import { cleanup, render, screen } from "@testing-library/react";
import { Users } from "lucide-react";
import { afterEach, expect, it } from "vitest";
import { StatTiles } from "./StatTiles";

afterEach(cleanup);

it("shows long text values in full instead of cutting them off", () => {
  render(<StatTiles items={[
    { icon: Users, tone: "blue", label: "Your role", value: "Organization Owner" },
    { icon: Users, tone: "blue", label: "Members", value: 7 },
  ]} />);
  expect(screen.getByText("Organization Owner").className).not.toContain("truncate");
  expect(screen.getByText("Organization Owner").className).toContain("text-sm");
  expect(screen.getByText("7").className).toContain("text-lg");
});
