import type { MetadataRoute } from "next";
import { locales, siteUrl } from "@/lib/site";

// Only the request page is public content. Tracking links, the lookup page, the driver view, admin and login are deliberately excluded.
export default function sitemap(): MetadataRoute.Sitemap {
  return locales.map((l) => ({
    url: `${siteUrl}/${l}`,
    changeFrequency: "monthly" as const,
    priority: 1,
    alternates: { languages: Object.fromEntries(locales.map((x) => [x, `${siteUrl}/${x}`])) },
  }));
}
