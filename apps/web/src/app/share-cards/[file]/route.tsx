import { brandColors, brandGradient } from "@/lib/brandColors";
import { readFile } from "node:fs/promises";
import { ImageResponse } from "next/og";
import { BRAND_NAME, cardFile, publicPageEntries } from "@/lib/publicPages";

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return publicPageEntries.map(({ path }) => ({ file: cardFile(path) }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const entry = publicPageEntries.find(({ path }) => cardFile(path) === file);
  if (!entry) return new Response(null, { status: 404 });
  const title = entry.path === "/" ? "Review legacy code and plan your cloud migration" : entry.title.split(" | ")[0];
  const topic = entry.path.startsWith("/guides/") ? "ENGINEERING GUIDES" : entry.path === "/quick-scan/" ? "FREE BROWSER TOOL" : "SOFTWARE MODERNISATION";
  return new ImageResponse(
    <div style={{
      width: "100%", height: "100%", display: "flex", padding: 68, alignItems: "center", position: "relative",
      background: brandGradient, color: "white",
    }}>
      {/* Warm glow behind the logo only, away from the words. */}
      <div style={{ position: "absolute", right: -260, top: -60, width: 620, height: 620, borderRadius: 620, display: "flex",
        background: `radial-gradient(circle, ${brandColors.glow}99 0%, ${brandColors.glow}00 70%)` }} />
      <div style={{ display: "flex", flexDirection: "column", width: 720 }}>
        <div style={{ fontSize: 36 }}>{BRAND_NAME}</div>
        <div style={{ marginTop: 64, color: brandColors.tint, fontSize: 24, letterSpacing: 4 }}>{topic}</div>
        <div style={{ fontSize: 64, lineHeight: 1.08, marginTop: 20, letterSpacing: -2 }}>{title}</div>
        <div style={{ marginTop: 60, fontSize: 27, color: brandColors.tint }}>ai-software-modernizer.com</div>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders embedded bytes */}
      <img alt="" width={340} height={340} style={{ flexShrink: 0, borderRadius: 48, boxShadow: "0 24px 60px rgba(0,0,0,.35)" }} src={`data:image/png;base64,${(await readFile("public/light-512.png")).toString("base64")}`} />
    </div>,
    { width: 1200, height: 630 },
  );
}
