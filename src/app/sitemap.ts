import type { MetadataRoute } from "next";
import { BLOG_POSTS } from "@/lib/blog";
import { siteConfig } from "@/lib/config/site";
import { getCatalogue } from "@/lib/server/catalogue";
import { getPublishedPage } from "@/lib/server/content";

// CMS pages are listed only once staff publish them: until then they are 404 or built-in placeholder text.
const FIXED = ["/", "/blog", "/help"];
const CMS_ONLY = ["about", "contact", "shipping", "refund-policy", "privacy", "terms"];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [products, published] = await Promise.all([getCatalogue(), Promise.all(CMS_ONLY.map(getPublishedPage))]);
  const paths = [...FIXED, ...published.flatMap((page) => (page ? [`/${page.slug}`] : [])), ...products.map((product) => `/products/${product.id}`)];
  return [
    ...paths.map((path) => ({ url: `${siteConfig.url}${path}` })),
    ...BLOG_POSTS.map((post) => ({ url: `${siteConfig.url}/blog/${post.slug}`, lastModified: post.updated ?? post.published })),
  ];
}
