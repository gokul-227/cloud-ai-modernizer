// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

// Capture what the card asks the image renderer to draw.
const drawn = vi.hoisted(() => ({ tree: null as unknown }));
vi.mock("next/og", () => ({ ImageResponse: class { constructor(tree: unknown) { drawn.tree = tree; } } }));

import { GET } from "./route";

type Node = { type?: unknown; props?: { children?: unknown; [key: string]: unknown } };
const find = (node: unknown, type: string): Node | undefined => {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) return node.map(child => find(child, type)).find(Boolean);
  const el = node as Node;
  return el.type === type ? el : find(el.props?.children, type);
};

describe("share card", () => {
  it("draws the product mark with numeric size, which the renderer requires", async () => {
    await GET(new Request("http://localhost/share-cards/faq.png"), { params: Promise.resolve({ file: "faq.png" }) });
    const img = find(drawn.tree, "img");
    expect(img?.props?.src).toMatch(/^data:image\/png;base64,/);
    // String sizes are rejected by the renderer and the mark is silently left out.
    expect(img?.props?.width).toBe(340);
    expect(img?.props?.height).toBe(340);
  });
});
