"use client";

import { useEffect } from "react";
import { primeProducts } from "@/lib/services/products";
import type { Product } from "@/lib/types";

/** Renders nothing: saves the catalogue this page already has, so the cart and Buy Now pages open without waiting. */
export function CatalogueSeed({ products }: { products: Product[] }) {
  useEffect(() => {
    primeProducts(products);
  }, [products]);
  return null;
}
