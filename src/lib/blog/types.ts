/**
 * Blog posts live in the code (one file each in ./posts). Product claims in them must match the product packaging and
 * listings: do not add claims about adhesive, removal, temperature limits, prices or delivery without the owner.
 * The body is Markdown: headings, lists and links only (the renderer drops images and tables).
 */
export interface BlogPost {
  slug: string;
  title: string;
  /** Browser/search title; " | SuperWalls" is added. */
  seoTitle: string;
  description: string;
  /** ISO date (yyyy-mm-dd). */
  published: string;
  updated?: string;
  /** Catalog ids shown under the post. */
  productIds: string[];
  body: string;
}
