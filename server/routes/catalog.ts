import { Router, type Response } from 'express';
import type { ProductFulfillmentStatus } from '../../src/types.js';
import { config } from '../config.js';
import { getStore } from '../db/index.js';
import type { Store } from '../db/index.js';
import { isEmailDeliveryConfigured } from '../services/email.js';
import { readDataUrl, uploadImage, UploadError } from '../services/upload.js';
import { OFFICIAL_STORE_ID } from '../seed/catalog.js';
import { ensureOfficialStore } from '../seed/seed.js';
import { asyncHandler, toNumber } from './helpers.js';

const router = Router();

const SORTS = new Set(['price_asc', 'price_desc', 'popular', 'rating', 'newest']);

function setPublicCache(res: Response, maxAge = 30): void {
  res.setHeader('Cache-Control', `public, s-maxage=${maxAge}, stale-while-revalidate=300`);
}

function parseProductQuery(query: Record<string, unknown>) {
  const fulfillment = String(query.fulfillment || '');
  return {
    search: typeof query.search === 'string' && query.search.trim() ? query.search.trim() : undefined,
    category: typeof query.category === 'string' && query.category && query.category !== 'All' ? query.category : undefined,
    sellerId: typeof query.seller === 'string' && query.seller ? query.seller : undefined,
    brand: typeof query.brand === 'string' && query.brand ? query.brand : undefined,
    minPrice: query.minPrice !== undefined && query.minPrice !== '' ? toNumber(query.minPrice, 0) : undefined,
    maxPrice: query.maxPrice !== undefined && query.maxPrice !== '' ? toNumber(query.maxPrice, 0) : undefined,
    sort: SORTS.has(String(query.sort)) ? String(query.sort) : undefined,
    page: Math.max(1, toNumber(query.page, 1)),
    pageSize: Math.min(48, Math.max(1, toNumber(query.pageSize, 12))),
    featuredOnly: query.featured === 'true' || query.featured === '1',
    fulfillmentStatus: (fulfillment === 'available_now' || fulfillment === 'requires_shipping_import'
      ? fulfillment
      : undefined) as ProductFulfillmentStatus | undefined,
  };
}

async function loadPublicStores(store: Store) {
  const [existingOfficial, businesses, counts] = await Promise.all([
    store.findBusiness(OFFICIAL_STORE_ID),
    store.listBusinesses(),
    store.countProductsByBusiness(),
  ]);
  const official = existingOfficial || await ensureOfficialStore(store);
  const stores = businesses.map(business => ({
    ...business,
    totalProducts: counts[business.id] || 0,
  }));
  if (!stores.some(business => business.id === official.id)) {
    stores.unshift({ ...official, totalProducts: counts[official.id] || 0 });
  }
  return stores;
}

router.get('/settings', asyncHandler(async (_req, res) => {
  setPublicCache(res, 60);
  const settings = await getStore().getSettings();
  res.json({ settings });
}));

router.get('/products', asyncHandler(async (req, res) => {
  setPublicCache(res);
  const store = getStore();
  const result = await store.listProducts(parseProductQuery(req.query as Record<string, unknown>));
  res.json(result);
}));

router.get('/products/featured', asyncHandler(async (_req, res) => {
  setPublicCache(res);
  const result = await getStore().listProducts({ featuredOnly: true, pageSize: 12, sort: 'popular' });
  res.json({ products: result.products, total: result.total });
}));

router.get('/products/:id', asyncHandler(async (req, res) => {
  setPublicCache(res, 60);
  const store = getStore();
  const product = await store.findProduct(req.params.id);
  if (!product) {
    return res.status(404).json({ error: 'Product not found.' });
  }
  if (!product.isActive && !req.user?.roles.includes('super_admin')) {
    return res.status(404).json({ error: 'Product not found.' });
  }
  const [business, related] = await Promise.all([
    product.businessId ? store.findBusiness(product.businessId) : Promise.resolve(undefined),
    store.listProducts({ category: product.category, pageSize: 7 }),
  ]);
  res.json({
    product,
    business: business || undefined,
    related: related.products.filter(item => item.id !== product.id).slice(0, 6),
  });
}));

router.get('/categories', asyncHandler(async (_req, res) => {
  setPublicCache(res, 60);
  const categories = await getStore().listCategories(false);
  res.json({
    categories: categories.map(category => ({
      ...category,
      count: category.productCount || 0,
    })),
  });
}));

router.get('/categories/:slug', asyncHandler(async (req, res) => {
  setPublicCache(res);
  const store = getStore();
  const slug = String(req.params.slug).toLowerCase();
  const categories = await store.listCategories(false);
  const category = categories.find(item => item.slug.toLowerCase() === slug || item.name.toLowerCase() === slug);
  if (!category) {
    return res.status(404).json({ error: 'Category not found.' });
  }
  const result = await store.listProducts({ category: category.name, pageSize: 48 });
  res.json({ category, products: result.products, total: result.total });
}));

router.get('/stores', asyncHandler(async (_req, res) => {
  setPublicCache(res, 60);
  const stores = await loadPublicStores(getStore());
  res.json({ stores, businesses: stores, sellers: stores });
}));

router.get('/sellers', asyncHandler(async (_req, res) => {
  setPublicCache(res, 60);
  const stores = await loadPublicStores(getStore());
  res.json({
    businesses: stores,
    sellers: stores,
  });
}));

router.get('/sellers/:id', asyncHandler(async (req, res) => {
  setPublicCache(res, 60);
  const store = getStore();
  const business = await store.findBusiness(req.params.id);
  if (!business) {
    return res.status(404).json({ error: 'Shop not found.' });
  }
  const result = await store.listProducts({ sellerId: business.id, pageSize: 48 });
  res.json({ business, products: result.products, total: result.total });
}));

router.get('/brands', asyncHandler(async (_req, res) => {
  setPublicCache(res, 120);
  const products = await getStore().listAllProducts();
  const brands = Array.from(new Set(products.map(product => product.brand).filter(Boolean))).sort();
  res.json({ brands });
}));

router.get('/media/:file', asyncHandler(async (req, res) => {
  const id = String(req.params.file).split('.')[0];
  const media = await getStore().findMedia(id);
  if (!media) {
    return res.status(404).json({ error: 'Image not found.' });
  }
  res.setHeader('Content-Type', media.mime);
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.send(Buffer.from(media.data, 'base64'));
}));

router.post('/uploads', asyncHandler(async (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Sign in to upload images.' });
  }
  const isAdmin = req.user.roles.includes('super_admin') || req.user.roles.includes('seller');
  if (!isAdmin) {
    return res.status(403).json({ error: 'You do not have permission to upload images.' });
  }

  try {
    const { dataUrl, filename, folder } = req.body || {};
    if (typeof dataUrl !== 'string' || !dataUrl.trim()) {
      return res.status(400).json({ error: 'A base64 data URL is required.' });
    }
    const trimmed = dataUrl.trim();
    const { data, mime } = readDataUrl(trimmed);
    const result = await uploadImage({
      data,
      mime,
      filename: typeof filename === 'string' && filename ? filename : 'image.png',
      folder: typeof folder === 'string' && folder ? folder : 'products',
      dataUrl: trimmed,
    });
    res.json({ success: true, url: result.url, storage: result.storage, maxBytes: config.maxUploadBytes });
  } catch (error) {
    if (error instanceof UploadError) {
      return res.status(error.status).json({ error: error.message });
    }
    throw error;
  }
}));

function sanitizeDbError(error: unknown): { code?: string; message: string } {
  const err = error as { code?: unknown; message?: unknown } | null | undefined;
  const code = typeof err?.code === 'string' ? err.code : undefined;
  let message = error instanceof Error ? error.message : String(error ?? 'Unknown database error');
  message = message
    .replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, '[redacted-url]')
    .replace(/password=[^\s&"']+/gi, 'password=[redacted]')
    .replace(/:\/\/[^@\s/]+@/g, '://[redacted]@');
  if (message.length > 180) message = `${message.slice(0, 180)}...`;
  return { ...(code ? { code } : {}), message: message || 'Database connectivity check failed.' };
}

router.get('/health', asyncHandler(async (_req, res) => {
  const store = getStore();
  let database: { ok: boolean; code?: string; message?: string } = { ok: true };

  if (store.kind === 'postgres') {
    try {
      await (store as unknown as { query: (sql: string) => Promise<unknown> }).query('SELECT 1');
      database = { ok: true, message: 'Connected' };
    } catch (error) {
      database = { ok: false, ...sanitizeDbError(error) };
    }
  } else if (store.kind === 'memory' && config.databaseUrl) {
    database = { ok: false, message: 'Configured database unavailable; using in-memory store.' };
  } else {
    database = { ok: true, message: 'Using in-memory store (no database configured).' };
  }

  res.json({
    success: true,
    status: database.ok ? 'ok' : 'degraded',
    storage: store.kind,
    database,
    emailDelivery: isEmailDeliveryConfigured(),
    blobStorage: Boolean(config.blobToken),
    timestamp: new Date().toISOString(),
  });
}));

export default router;
