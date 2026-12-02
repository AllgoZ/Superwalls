import type { Product } from "@/lib/types";
import { emitDataChange } from "./events";
import { repositories } from "./repositories";

/**
 * Browser-side catalogue access for the cart and Buy Now pages. Server-rendered pages use `getCatalogue()` instead.
 *
 * Several components ask for the catalogue at once (root hydrator, cart hook, buy-now hook), so requests are shared.
 * Data is served from memory or from a snapshot saved in this browser straight away and refreshed in the background:
 * the cart paints at once instead of waiting for the network. When the refresh differs, subscribers are told (the
 * same data-change event the rest of the services use). Prices and stock shown here are display only; checkout
 * prices and checks everything again on the server.
 */
const FRESH_MS = 30_000;
const SNAPSHOT_KEY = "sw-catalogue";
const SNAPSHOT_MAX_AGE_MS = 6 * 60 * 60 * 1000;

let memory: { at: number; data: Product[] } | null = null;
let inflight: Promise<Product[]> | null = null;

function readSnapshot(): Product[] | null {
  try {
    const raw = window.localStorage.getItem(SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at?: number; data?: Product[] };
    if (!Array.isArray(parsed.data) || typeof parsed.at !== "number" || Date.now() - parsed.at > SNAPSHOT_MAX_AGE_MS) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

function writeSnapshot(data: Product[]): void {
  try {
    window.localStorage.setItem(SNAPSHOT_KEY, JSON.stringify({ at: Date.now(), data }));
  } catch {
    // Storage full or blocked: the snapshot is an optimisation only.
  }
}

/** Hands over a catalogue the server already rendered (home page), so the cart can open instantly later. */
export function primeProducts(data: Product[]): void {
  if (typeof window === "undefined" || data.length === 0) return;
  if (memory && Date.now() - memory.at < FRESH_MS) return;
  memory = { at: Date.now(), data };
  writeSnapshot(data);
}

/**
 * Goes to the network (one shared request at a time) and updates memory and the saved snapshot.
 * With `maxAgeMs`, data fetched or primed that recently is reused instead.
 */
export function refreshProducts(maxAgeMs = 0): Promise<Product[]> {
  if (typeof window === "undefined") return repositories.products.list();
  if (maxAgeMs > 0 && memory && Date.now() - memory.at < maxAgeMs) return Promise.resolve(memory.data);
  inflight ??= repositories.products
    .list()
    .then((data) => {
      const changed = JSON.stringify(data) !== JSON.stringify(memory?.data);
      memory = { at: Date.now(), data };
      if (changed) writeSnapshot(data);
      return data;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export async function getProducts(): Promise<Product[]> {
  if (typeof window === "undefined") return repositories.products.list();
  if (memory && Date.now() - memory.at < FRESH_MS) return memory.data;

  const known = memory?.data ?? readSnapshot();
  if (!known) return inflight ?? refreshProducts();

  // Show what we have right now; tell subscribers if the refresh turns out different.
  memory ??= { at: 0, data: known };
  const before = JSON.stringify(known);
  void refreshProducts().then(
    (fresh) => {
      if (JSON.stringify(fresh) !== before) emitDataChange();
    },
    () => undefined,
  );
  return known;
}

export function getProductById(id: string): Promise<Product | null> {
  return repositories.products.getById(id);
}
