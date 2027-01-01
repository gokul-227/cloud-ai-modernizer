import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GuideLibrary } from "./GuideLibrary";
import { GUIDES } from "@/lib/guides";

describe("GuideLibrary", () => {
  it("narrows the guides to one topic and back to all", () => {
    render(<GuideLibrary guides={GUIDES} />);
    const cards = () => screen.getAllByRole("article");
    expect(cards()).toHaveLength(GUIDES.length);
    const topic = GUIDES[0].category;
    const expected = GUIDES.filter((g) => g.category === topic).length;
    const chips = within(screen.getByRole("group", { name: "Topic" }));
    fireEvent.click(chips.getByRole("button", { name: new RegExp(`^${topic} `) }));
    expect(cards()).toHaveLength(expected);
    expect(screen.getByText(`${expected} about ${topic.toLowerCase()}`)).toBeTruthy();
    fireEvent.click(chips.getByRole("button", { name: /^All / }));
    expect(cards()).toHaveLength(GUIDES.length);
  });
});
