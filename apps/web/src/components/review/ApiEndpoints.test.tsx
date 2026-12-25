import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { ApiEndpoints, type EndpointInventory } from "./ApiEndpoints";

afterEach(cleanup);

const DATA: EndpointInventory = {
  total: 3, truncated: false, by_service: { api: 2, web: 1 },
  endpoints: [
    { service: "api", method: "GET", path: "/orders", framework: "FastAPI", file: "api/routes.py", line: 5 },
    { service: "api", method: "POST", path: "/orders/<b>x</b>", framework: "FastAPI", file: "api/routes.py", line: 9 },
    { service: "web", method: "GET", path: "/items", framework: "Express-style", file: "web/server.js", line: 3 },
  ],
};

it("lists endpoints with evidence and filters by service", () => {
  render(<ApiEndpoints data={DATA} />);
  expect(screen.getByText("API endpoints (3)")).toBeTruthy();
  expect(screen.getByText("/orders/<b>x</b>")).toBeTruthy(); // text, not markup
  expect(screen.getByText("api/routes.py:5 · FastAPI")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Service"), { target: { value: "web" } });
  expect(screen.queryByText("/orders")).toBeNull();
  expect(screen.getByText("/items")).toBeTruthy();
});

it("renders nothing without endpoints and says when the list is cut", () => {
  const { container } = render(<ApiEndpoints data={{ ...DATA, total: 0, endpoints: [], by_service: {} }} />);
  expect(container.innerHTML).toBe("");
  cleanup();
  render(<ApiEndpoints data={{ ...DATA, total: 900, truncated: true }} />);
  expect(screen.getByText("Showing the first 3 of 900 endpoints.")).toBeTruthy();
});
