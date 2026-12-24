import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Providers } from "@/app/providers";
import { ListFooter, PagesFooter } from "@/components/ListFooter";
import { allPages, pageTotal, usePages, useSteps } from "./lists";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("reads a total from the API and never presents a page size as one", () => {
  expect(pageTotal({ items: [1], next_cursor: "x", total: 312 })).toBe(312);
  expect(pageTotal({ items: [1], next_cursor: "x" })).toBe("1+");
  expect(pageTotal({ items: [1], next_cursor: null })).toBe(1);
});

it("collects every page for menus", async () => {
  const urls: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
    urls.push(String(input));
    return Response.json(String(input).includes("cursor=a%3D") ? { items: [3], next_cursor: null } : { items: [1, 2], next_cursor: "a=" });
  });
  expect(await allPages("/api/v1/projects?limit=200")).toEqual({ items: [1, 2, 3], next_cursor: null, total: 3 });
  expect(urls).toHaveLength(2);
});

it("keeps loaded rows when the next page fails, and retries that page", async () => {
  let attempts = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
    if (!String(input).includes("cursor=")) return Response.json({ items: ["first"], next_cursor: "n", total: 2 });
    attempts += 1;
    return attempts === 1 ? Response.json({ title: "Too many requests" }, { status: 429 }) : Response.json({ items: ["second"], next_cursor: null, total: 2 });
  });
  function List() {
    const list = usePages<string>(["things"], "/api/v1/things");
    return <>{list.items?.map(item => <p key={item}>{item}</p>)}<PagesFooter list={list} /></>;
  }
  render(<Providers><List /></Providers>);
  fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Too many requests");
  expect(screen.getByText("first")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByText("second");
  expect(screen.queryByText(/Showing/)).toBeNull();
});

it("steps through a loaded list and starts again for a new search", () => {
  const rows = Array.from({ length: 120 }, (_, n) => n);
  const { result, rerender } = renderHook(({ search }) => useSteps(rows, search), { initialProps: { search: "" } });
  expect(result.current.items).toHaveLength(50);
  act(() => result.current.footer.onMore());
  expect(result.current.footer).toMatchObject({ shown: 100, total: 120, hasMore: true });
  act(() => result.current.footer.onMore());
  expect(result.current.footer).toMatchObject({ shown: 120, hasMore: false });
  rerender({ search: "a" });
  expect(result.current.items).toHaveLength(50);
  render(<ListFooter {...result.current.footer} />);
  expect(screen.getByRole("status").textContent).toBe("Showing 50 of 120");
});

it("stops a cursor cycle before requesting a duplicate page", async () => {
  const fetchPage = vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ items: [1], next_cursor: "a" }))
    .mockResolvedValueOnce(Response.json({ items: [2], next_cursor: "b" }))
    .mockResolvedValueOnce(Response.json({ items: [3], next_cursor: "a" }))
    .mockResolvedValueOnce(Response.json({ items: [2], next_cursor: null }));
  await expect(allPages("/api/v1/workspaces")).rejects.toThrow("repeated a page");
  expect(fetchPage).toHaveBeenCalledTimes(3);
});
