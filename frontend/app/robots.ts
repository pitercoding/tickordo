import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/site";

// Ticket pages stay crawlable so crawlers can read their noindex tag.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
