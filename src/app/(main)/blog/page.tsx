import type { Metadata } from "next";
import Link from "next/link";
import { BLOG_POSTS } from "@/lib/blog";
import { formatDate } from "@/lib/formatters/date";

export const metadata: Metadata = {
  title: "Blog: wall care and cleaning guides",
  description: "Guides from SuperWalls on protecting kitchen walls, removing stains and marks, and keeping an Indian home clean.",
  alternates: { canonical: "/blog" },
};

export default function BlogPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6 md:py-10">
      <h1 className="text-2xl font-extrabold tracking-tight text-ink md:text-3xl">SuperWalls blog</h1>
      <p className="mt-2 text-sm text-muted-foreground">Simple guides to protecting and cleaning your walls and kitchen.</p>
      <ul className="mt-6 space-y-3">
        {BLOG_POSTS.map((post) => (
          <li key={post.slug}>
            <Link href={`/blog/${post.slug}`} className="block rounded-2xl border bg-white p-4 transition-colors hover:border-brand-blue">
              <h2 className="text-base font-bold text-ink md:text-lg">{post.title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{post.description}</p>
              <p className="mt-2 text-xs text-muted-foreground">{formatDate(post.updated ?? post.published)}</p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
