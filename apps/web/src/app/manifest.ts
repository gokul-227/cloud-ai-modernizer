import type { MetadataRoute } from "next";
import { BRAND_NAME } from "@/lib/publicPages";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: BRAND_NAME,
    short_name: "Modernizer",
    description: "Read-only code review, architecture mapping and migration planning for legacy software.",
    start_url: "/app/dashboard/",
    display: "standalone",
    background_color: "#F0F2F5",
    theme_color: "#0E7C74",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
