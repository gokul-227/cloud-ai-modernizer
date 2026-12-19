import type { MetadataRoute } from "next";
import { origin, pages } from "@/lib/publicPages";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  return Object.keys(pages).map(path => ({ url: origin + path }));
}
