import type { MetadataRoute } from "next";
import { siteConfig } from "@/lib/config/site";

// Personal and transactional pages have nothing to rank. This only guides crawlers; it protects nothing.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/api/", "/pay", "/cart", "/checkout", "/buy", "/orders", "/profile", "/track", "/login", "/signup"],
    },
    sitemap: `${siteConfig.url}/sitemap.xml`,
  };
}
