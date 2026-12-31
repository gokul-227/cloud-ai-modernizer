import type { MetadataRoute } from "next";
import { origin, publicPageEntries } from "@/lib/publicPages";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  return publicPageEntries.filter((entry) => entry.path !== "/login/").map((entry) => ({
    url: origin + entry.path,
    lastModified: entry.lastModified,
    changeFrequency: entry.changeFrequency,
    priority: entry.priority,
  }));
}
