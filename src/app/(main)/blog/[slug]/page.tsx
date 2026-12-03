import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { JsonLd } from "@/components/common/json-ld";
import { Markdown } from "@/components/common/markdown";
import { ProductImage } from "@/components/common/product-image";
import { BLOG_POSTS, getBlogPost, type BlogPost } from "@/lib/blog";
import { siteConfig } from "@/lib/config/site";
import { formatDate } from "@/lib/formatters/date";
import { getCatalogue } from "@/lib/server/catalogue";

export function generateStaticParams() {
  return BLOG_POSTS.map((post) => ({ slug: post.slug }));
}

export async function generateMetadata({ params }: PageProps<"/blog/[slug]">): Promise<Metadata> {
  const post = getBlogPost((await params).slug);
  if (!post) return { title: "Article not found" };
  const path = `/blog/${post.slug}`;
  return {
    title: post.seoTitle,
    description: post.description,
    alternates: { canonical: path },
    openGraph: { type: "article", siteName: siteConfig.name, title: post.title, description: post.description, url: path, images: ["/brand/logo-full.png"] },
  };
}

export default function BlogPostPage({ params }: PageProps<"/blog/[slug]">) {
  return (
    <Suspense fallback={null}>
      {params.then(({ slug }) => {
        const post = getBlogPost(slug);
        if (!post) notFound();
        return <Article post={post} />;
      })}
    </Suspense>
  );
}

/** Only products that are currently published are offered. */
async function Products({ ids }: { ids: string[] }) {
  const catalogue = await getCatalogue();
  const products = ids.flatMap((id) => catalogue.find((product) => product.id === id) ?? []);
  if (products.length === 0) return null;
  return (
    <section aria-labelledby="post-products">
      <h2 id="post-products" className="mb-3 text-lg font-bold text-ink">
        Shop SuperWalls
      </h2>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {products.map((product) => (
          <li key={product.id}>
            <Link href={`/products/${product.id}`} className="block rounded-2xl border bg-white p-2.5 transition-colors hover:border-brand-blue">
              <ProductImage src={product.images[0]?.src} alt={product.images[0]?.alt ?? product.name} sizes="(min-width: 640px) 240px, 45vw" className="rounded-xl" />
              <span className="mt-2 block text-sm font-semibold text-ink">{product.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Article({ post }: { post: BlogPost }) {
  const url = `${siteConfig.url}/blog/${post.slug}`;
  const organisation = { "@type": "Organization", name: siteConfig.name, url: siteConfig.url, logo: `${siteConfig.url}/brand/icon-512.png` };
  const more = [1, 2, 3].map((step) => BLOG_POSTS[(BLOG_POSTS.indexOf(post) + step) % BLOG_POSTS.length]);

  return (
    <article className="mx-auto max-w-3xl space-y-8 px-4 py-6 sm:px-6 md:py-10">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "BlogPosting",
              headline: post.title,
              description: post.description,
              datePublished: post.published,
              dateModified: post.updated ?? post.published,
              mainEntityOfPage: url,
              author: organisation,
              publisher: organisation,
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "Home", item: siteConfig.url },
                { "@type": "ListItem", position: 2, name: "Blog", item: `${siteConfig.url}/blog` },
                { "@type": "ListItem", position: 3, name: post.title, item: url },
              ],
            },
          ],
        }}
      />
      <header className="space-y-2">
        <Link href="/blog" className="text-sm font-semibold text-brand-blue hover:underline">
          ← All articles
        </Link>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink md:text-3xl">{post.title}</h1>
        <p className="text-xs text-muted-foreground">
          {siteConfig.name} · <time dateTime={post.updated ?? post.published}>{formatDate(post.updated ?? post.published)}</time>
        </p>
      </header>

      <Markdown className="text-base">{post.body}</Markdown>

      <Suspense fallback={null}>
        <Products ids={post.productIds} />
      </Suspense>

      <nav aria-labelledby="post-more">
        <h2 id="post-more" className="mb-2 text-lg font-bold text-ink">
          Read next
        </h2>
        <ul className="space-y-1.5 text-sm font-semibold">
          {more.map((next) => (
            <li key={next.slug}>
              <Link href={`/blog/${next.slug}`} className="text-brand-blue hover:underline">
                {next.title}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </article>
  );
}
