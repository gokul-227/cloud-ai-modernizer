import { brandColors } from "@/lib/brandColors";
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
    background_color: brandColors.tint,
    theme_color: brandColors.primary,
    icons: [{ src: "/light-192.png", sizes: "192x192", type: "image/png" }, { src: "/light-512.png", sizes: "512x512", type: "image/png" }, { src: "/light-mask.png", sizes: "512x512", type: "image/png", purpose: "maskable" }],
  };
}
