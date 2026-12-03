"use client";

import { trackViewItem } from "@/lib/analytics";
import { useTrackEvent } from "@/lib/hooks/use-track-event";
import type { Product } from "@/lib/types";

export function TrackViewItem({ product }: { product: Product }) {
  useTrackEvent(product.id, () => trackViewItem(product));
  return null;
}
