import { Router, type Request, type Response } from 'express';
import type { Business, Product, ProductFulfillmentStatus } from '../../src/types.js';
import { config } from '../config.js';
import { getStore } from '../db/index.js';
import type { Store } from '../db/index.js';
import { isEmailDeliveryConfigured } from '../services/email.js';
import { readDataUrl, uploadImage, UploadError } from '../services/upload.js';
import { OFFICIAL_STORE_ID, seedBusinesses } from '../seed/catalog.js';
import { ensureOfficialStore } from '../seed/seed.js';
import { asyncHandler, toNumber } from './helpers.js';

const router = Router();

const SORTS = new Set(['price_asc', 'price_desc', 'popular', 'rating', 'newest']);

function setPublicCache(res: Response, maxAge = 30): void {
  res.setHeader('Cache-Control', `public, max-age=${maxAge}, s-maxage=${maxAge}, stale-while-revalidate=300`);
  res.setHeader('Vary', 'Accept-Encoding');
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function text(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value.trim() || fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return fallback;
}

function specifications(value: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  const add = (key: unknown, val: unknown) => {
    const safeKey = text(key);
    if (!safeKey) return;
    const safeValue = val !== null && typeof val === 'object' ? JSON.stringify(val) : text(val);
    if (safeValue) result[safeKey] = safeValue;
  };

  const visit = (input: unknown, depth = 0) => {
    if (!input || depth > 3) return;
    if (typeof input === 'string') {
      const trimmed = input.trim();
      if (!trimmed) return;
      try {
        visit(JSON.parse(trimmed), depth + 1);
        return;
      } catch {
        for (const line of trimmed.split(/\n|;/)) {
          const separator = line.indexOf(':');
          if (separator > 0) add(line.slice(0, separator), line.slice(separator + 1));
        }
        return;
      }
    }
    if (Array.isArray(input)) {
      for (const entry of input) {
        if (Array.isArray(entry) && entry.length >= 2) {
          add(entry[0], entry[1]);
          continue;
        }
        const record = asRecord(entry);
        if (record) {
          const key = record.key ?? record.name ?? record.label ?? record.field;
          const val = record.value ?? record.val ?? record.text;
          if (key !== undefined && val !== undefined) add(key, val);
          continue;
        }
        if (typeof entry === 'string') {
          const separator = entry.indexOf(':');
          if (separator > 0) add(entry.slice(0, separator), entry.slice(separator + 1));
        }
      }
      return;
    }
    const record = asRecord(input);
    if (record) {
      for (const [key, val] of Object.entries(record)) add(key, val);
    }
  };

  visit(value);
  return result;
}

function productImages(value: unknown): string[] {
  return Array.isArray(value)
    ? value.map(entry => text(entry)).filter(Boolean)
    : (typeof value === 'string' ? value.split(',').map(entry => text(entry)).filter(Boolean) : []);
}

function fullProduct(product: Product): Product {
  const title = text(product.title, 'Untitled product');
  const shippingOrigin = text(product.shippingOrigin, 'Kigali, Rwanda');
  const shippingTimeDays = text(product.shippingTimeDays, '1 - 2 Days');
  const estimatedDeliveryDays = Number(product.estimatedDeliveryDays);

  return {
    ...product,
    title,
    description: text(product.description, 'No description available yet.'),
    images: productImages(product.images),
    specifications: specifications(product.specifications),
    stock: Math.max(0, Math.floor(Number(product.stock) || 0)),
    price: Math.max(0, Number(product.price) || 0),
    rating: Math.max(0, Math.min(5, Number(product.rating) || 0)),
    reviewsCount: Math.max(0, Math.floor(Number(product.reviewsCount) || 0)),
    salesCount: Math.max(0, Math.floor(Number(product.salesCount) || 0)),
    sellerName: text(product.sellerName, 'Bonfils Store Official'),
    businessId: text(product.businessId, OFFICIAL_STORE_ID),
    shippingOrigin,
    shippingTimeDays,
    estimatedDeliveryDays: Number.isFinite(estimatedDeliveryDays) && estimatedDeliveryDays > 0
      ? Math.floor(estimatedDeliveryDays)
      : null,
  };
}

function officialStore(): Business {
  const seeded = seedBusinesses.find(business => business.id === OFFICIAL_STORE_ID);
  if (seeded) return seeded;
  return {
    id: OFFICIAL_STORE_ID,
    ownerId: '',
    name: 'Bonfils Store Official',
    type: 'official',
    description: 'Direct procurement and guaranteed original products from Bonfils International Logistics & China Sourcing Hub.',
    phone: '+250788100200',
    email: 'official@bonfilsstore.com',
    country: 'Rwanda',
    city: 'Kigali',
    rating: 4.9,
    reviewsCount: 342,
    totalProducts: 0,
    totalSales: 1250,
    isVerified: true,
    status: 'active',
    shippingTerms: 'Same day dispatch for Kigali; 24-48 hours nationwide. 100% Genuine Guaranteed.',
    createdAt: new Date(0).toISOString(),
  };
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

router.get('/products/:id', asyncHandler(async (req: Request, res: Response) => {
  const store = getStore();
  const productRecord = await store.findProduct(req.params.id);
  if (!productRecord) {
    setPublicCache(res, 30);
    return res.status(404).json({ error: 'Product not found.' });
  }
  if (!productRecord.isActive && !req.user?.roles.includes('super_admin')) {
    setPublicCache(res, 30);
    return res.status(404).json({ error: 'Product not found.' });
  }

  const product = fullProduct(productRecord);
  const version = `${product.updatedAt || product.createdAt || ''}-${product.stock}`;
  const etag = `"pdp-${product.id}-${version}"`;
  setPublicCache(res, 60);
  res.setHeader('ETag', etag);
  if (product.updatedAt || product.createdAt) {
    const timestamp = Date.parse(product.updatedAt || product.createdAt);
    if (Number.isFinite(timestamp)) res.setHeader('Last-Modified', new Date(timestamp).toUTCString());
  }
  if (req.headers['if-none-match'] === etag) {
    return res.status(304).end();
  }

  const [business, related] = await Promise.all([
    product.businessId ? store.findBusiness(product.businessId) : Promise.resolve(undefined),
    store.listProducts({ category: product.category, pageSize: 7 }),
  ]);
  const storeDetails = business || officialStore();
  const deliveryEstimate = product.estimatedDeliveryDays
    ? `${product.estimatedDeliveryDays} days`
    : product.shippingTimeDays;

  res.json({
    product,
    business: storeDetails,
    store: storeDetails,
    availability: product.stock > 0 ? 'in_stock' : 'out_of_stock',
    deliveryEstimate,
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
