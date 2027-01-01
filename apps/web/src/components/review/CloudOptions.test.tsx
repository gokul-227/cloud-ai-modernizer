import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { cloudView } from "@/lib/cloudOptions";
import { CloudOptions } from "./CloudOptions";

const view = () => ({ ...cloudView({}, null), undecided: true, reason: "No strong preference: any of the three clouds fits this workload. Pick by skills.",
  mapping: [{ key: "k", capability: "Object storage", basis: "baseline", detected_from: "uploads", aws: "S3", azure: "Blob", gcp: "GCS" }] });

it("links to AI provider setup when proposals are missing for lack of a provider", () => {
  const html = renderToStaticMarkup(<CloudOptions view={view() as never} aiReason="No model provider configured." />);
  expect(html).toMatch(/href="\/app\/settings\/ai-provider\/?"/);
  expect(html.match(/any of the three clouds fits/g)).toHaveLength(1);
});

it("offers no setup link for other reasons", () => {
  const html = renderToStaticMarkup(<CloudOptions view={view() as never} aiReason="The AI call timed out." />);
  expect(html).not.toContain("/app/settings/ai-provider");
});
