import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { OnThisPage } from "./OnThisPage";

afterEach(cleanup);

it("lists only article sections with ids, in order", async () => {
  render(
    <>
      <OnThisPage />
      <div className="public-content">
        <section id="baseline"><h2>Freeze a baseline</h2></section>
        <section className="panel"><h2>Frequently asked questions</h2></section>
        <section id="risks"><div><h2>Migration risks</h2></div></section>
      </div>
    </>,
  );
  const nav = await screen.findByRole("navigation", { name: "On this page" });
  const links = nav.querySelectorAll("a");
  expect([...links].map((a) => [a.textContent, a.getAttribute("href")])).toEqual([["Freeze a baseline", "#baseline"], ["Migration risks", "#risks"]]);
});

it("renders nothing for pages with fewer than two sections", () => {
  render(<><OnThisPage /><div className="public-content"><section id="one"><h2>One</h2></section></div></>);
  expect(screen.queryByRole("navigation")).toBeNull();
});
