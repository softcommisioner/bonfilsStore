import type { Business, Product } from '../types';
import {
  normalizeBusiness,
  normalizeProduct,
  OFFICIAL_STORE_FALLBACK,
  OFFICIAL_STORE_ID,
} from './productDetail';

export interface ProductDetailPayload {
  product: Product;
  business?: Business;
  store?: Business;
  related?: Product[];
}

interface ProductDetailCacheEntry extends ProductDetailPayload {
  cachedAt: number;
}

const detailCache = new Map<string, ProductDetailCacheEntry>();
const businessCache = new Map<string, Business>();
const MAX_DETAIL_ENTRIES = 300;
const MAX_BUSINESS_ENTRIES = 120;

function trim<T>(map: Map<string, T>, limit: number): void {
  while (map.size > limit) {
    const oldest = map.keys().next();
    if (oldest.done) return;
    map.delete(oldest.value);
  }
}

function mergeProduct(existing: Product | undefined, incoming: Product): Product {
  if (!existing) return incoming;
  const patch = Object.fromEntries(
    Object.entries(incoming).filter(([, value]) => value !== undefined),
  ) as Partial<Product>;
  return { ...existing, ...patch };
}

function hasValue(value: unknown): boolean {
  if (value === undefined || value === null || value === '') return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value as Record<string, unknown>).length > 0;
  return true;
}

export function cacheProduct(product: Product | null | undefined): void {
  const safe = normalizeProduct(product);
  if (!safe) return;
  const existing = detailCache.get(safe.id);
  const rawPatch = product && typeof product === 'object'
    ? Object.fromEntries(Object.entries(product).filter(([, value]) => hasValue(value))) as Partial<Product>
    : {};
  detailCache.set(safe.id, {
    ...(existing || {}),
    product: existing ? ({ ...existing, ...rawPatch } as Product) : safe,
    cachedAt: existing?.cachedAt || Date.now(),
  });
  trim(detailCache, MAX_DETAIL_ENTRIES);
}

export function cacheProducts(products: Product[] | null | undefined): void {
  if (!Array.isArray(products)) return;
  for (const product of products) cacheProduct(product);
}

export function cacheBusinesses(businesses: Business[] | null | undefined): void {
  if (!Array.isArray(businesses)) return;
  for (const business of businesses) {
    if (!business?.id) continue;
    businessCache.set(business.id, business);
  }
  trim(businessCache, MAX_BUSINESS_ENTRIES);
}

export function cacheProductDetail(payload: ProductDetailPayload): void {
  const safeProduct = normalizeProduct(payload.product);
  if (!safeProduct) return;

  const store = normalizeBusiness(payload.business ?? payload.store, safeProduct.sellerName);
  const existing = detailCache.get(safeProduct.id);
  const related = Array.isArray(payload.related) ? payload.related : undefined;

  detailCache.set(safeProduct.id, {
    product: mergeProduct(existing?.product, safeProduct),
    business: store,
    store,
    related: related || existing?.related,
    cachedAt: Date.now(),
  });

  businessCache.set(store.id, store);
  cacheProducts(related);
  trim(detailCache, MAX_DETAIL_ENTRIES);
  trim(businessCache, MAX_BUSINESS_ENTRIES);
}

export function getCachedProductDetail(id: string | null | undefined): ProductDetailCacheEntry | undefined {
  if (!id) return undefined;
  return detailCache.get(id);
}

export function getCachedBusiness(id: string | null | undefined, fallbackName?: string): Business | undefined {
  if (!id) return undefined;
  const direct = businessCache.get(id);
  if (direct) return direct;

  for (const entry of detailCache.values()) {
    if (entry.business?.id === id) return entry.business;
    if (entry.store?.id === id) return entry.store;
  }

  if (id === OFFICIAL_STORE_ID) return OFFICIAL_STORE_FALLBACK;
  if (fallbackName) return normalizeBusiness({ id, name: fallbackName }, fallbackName);
  return undefined;
}

export function clearProductCache(): void {
  detailCache.clear();
  businessCache.clear();
}
