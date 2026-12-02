import { getRelatedProducts } from "@/lib/server/catalogue";
import type { Product } from "@/lib/types";
import { ProductCard } from "./product-card";

/**
 * "You may also like": a horizontal swipe row of other products (same category first). Native scroll-snap.
 * The row is `relative` on purpose: the cards contain screen-reader-only (absolutely positioned) text, which would
 * otherwise escape the scroller and stretch the whole page sideways on small phones.
 */
export async function RelatedProducts({ product }: { product: Product }) {
  const related = await getRelatedProducts(product);
  if (related.length === 0) return null;

  return (
    <section aria-labelledby="related-heading" className="mt-8 md:col-span-2 md:mt-0">
      <h2 id="related-heading" className="px-4 text-lg font-extrabold text-ink md:px-0 md:text-xl">
        You may also like
      </h2>
      <ul className="relative mt-3 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 pb-2 [scrollbar-width:none] md:scroll-px-0 md:px-0 [&::-webkit-scrollbar]:hidden">
        {related.map((item) => (
          <li key={item.id} className="w-[46%] max-w-56 min-w-36 shrink-0 snap-start sm:w-[30%] [&>article]:h-full">
            <ProductCard product={item} />
          </li>
        ))}
      </ul>
    </section>
  );
}
