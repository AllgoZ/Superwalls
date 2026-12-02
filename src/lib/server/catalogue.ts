import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import type { Product } from "@/lib/types";
import { getProducts } from "@/lib/services/products";
import { PRODUCT_COLUMNS, toProduct, type ProductRow } from "@/lib/services/supabase/products";
import { isBackendConfigured, query } from "./db";

/**
 * The public catalogue for server-rendered pages (home grid, product page, related products).
 *
 * Cached and tagged `products`: a visit no longer costs a database call, and every admin operation that changes a
 * product already expires that tag. Stock changes by orders are picked up when the entry refreshes (at most about a
 * minute), which is only a display matter: checkout re-checks the real stock under a lock.
 * The predicate is the same as the RLS policy (`is_active`), because this connection bypasses RLS.
 * If the direct connection is unavailable the existing service layer answers instead.
 */
export async function getCatalogue(): Promise<Product[]> {
  "use cache";
  cacheTag("products");
  cacheLife({ revalidate: 60, expire: 600 });
  if (isBackendConfigured()) {
    try {
      const rows = await query<ProductRow>(`select ${PRODUCT_COLUMNS} from products where is_active order by sort_order`);
      return rows.map(toProduct);
    } catch (error) {
      console.error("[catalogue] direct read failed, using the service layer:", error instanceof Error ? error.message : error);
    }
  }
  return getProducts();
}

export async function getCatalogueProduct(id: string): Promise<Product | null> {
  return (await getCatalogue()).find((product) => product.id === id) ?? null;
}

/** Same category first, then the rest of the catalogue; never the product itself. */
export async function getRelatedProducts(product: Product, limit = 8): Promise<Product[]> {
  const others = (await getCatalogue()).filter((candidate) => candidate.id !== product.id);
  const sameCategory = product.categoryId ? others.filter((candidate) => candidate.categoryId === product.categoryId) : [];
  const rest = others.filter((candidate) => !sameCategory.includes(candidate));
  return [...sameCategory, ...rest].slice(0, limit);
}
