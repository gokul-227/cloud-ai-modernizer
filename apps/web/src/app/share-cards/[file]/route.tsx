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
      width: "100%", height: "100%", display: "flex", padding: 68, alignItems: "center",
      background: "linear-gradient(120deg, #073ea6, #4528a6)", color: "white",
    }}>
      <div style={{ display: "flex", flexDirection: "column", width: 720 }}>
        <div style={{ fontSize: 36 }}>{BRAND_NAME}</div>
        <div style={{ marginTop: 64, color: "#99f6e4", fontSize: 24, letterSpacing: 4 }}>{topic}</div>
        <div style={{ fontSize: 64, lineHeight: 1.08, marginTop: 20, letterSpacing: -2 }}>{title}</div>
        <div style={{ marginTop: 60, fontSize: 27, color: "#daeaff" }}>ai-software-modernizer.com</div>
      </div>
      <svg width="340" height="360" viewBox="0 0 340 360">
        <circle cx="170" cy="180" r="165" fill="#ffffff" opacity=".12" />
        <rect x="34" y="58" width="270" height="218" rx="26" fill="#eff6ff"/>
        <path d="M66 94h10m20 0h10m20 0h10" stroke="#6747d9" strokeWidth="13" strokeLinecap="round"/>
        <path d="M114 144l-40 35 40 35m100-70 40 35-40 35m-39-85-26 99" stroke="#0866ee" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
        <circle cx="264" cy="268" r="58" fill="#5eead4"/>
        <path d="M237 267l19 19 36-39" fill="none" stroke="#103e62" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    </div>,
    { width: 1200, height: 630 },
  );
}
