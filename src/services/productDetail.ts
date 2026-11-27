import type { Business, Product } from '../types';
import { normalizeEstimatedDeliveryDays, normalizeFulfillmentStatus } from '../types';
import { neutralPlaceholder } from './images';

export const OFFICIAL_STORE_ID = 'BIZ-001';
export const OFFICIAL_STORE_NAME = 'Bonfils Store Official';

export const OFFICIAL_STORE_FALLBACK: Business = {
  id: OFFICIAL_STORE_ID,
  ownerId: '',
  name: OFFICIAL_STORE_NAME,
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
  createdAt: '2026-01-05T09:00:00.000Z',
};

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as UnknownRecord : null;
}

function text(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value.trim() || fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return fallback;
}

function numeric(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value.replace(/,/g, '').trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function count(value: unknown, fallback = 0): number {
  return Math.max(0, Math.floor(numeric(value, fallback)));
}

function rating(value: unknown, fallback = 0): number {
  return Math.max(0, Math.min(5, numeric(value, fallback)));
}

function flag(value: unknown, fallback = false): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') return /^(true|1|yes)$/i.test(value.trim());
  return fallback;
}

function images(value: unknown, title: string): string[] {
  const list: string[] = [];
  if (Array.isArray(value)) {
    for (const entry of value) {
      const src = text(entry);
      if (src) list.push(src);
    }
  } else if (typeof value === 'string' && value.trim()) {
    list.push(...value.split(',').map(entry => text(entry)).filter(Boolean));
  }
  return list.length ? list : [neutralPlaceholder(title)];
}

export function parseSpecifications(value: unknown): Record<string, string> {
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

export function normalizeProduct(value: unknown): Product | null {
  const raw = asRecord(value);
  if (!raw || (!raw.id && !raw.productId)) return null;

  const title = text(raw.title ?? raw.name, 'Untitled product');
  const sellerName = text(raw.sellerName ?? raw.storeName ?? raw.businessName, OFFICIAL_STORE_NAME);
  const price = Math.max(0, numeric(raw.price));
  const originalPriceValue = raw.originalPrice ?? raw.compareAtPrice;
  const originalPrice = originalPriceValue === undefined || originalPriceValue === null
    ? undefined
    : Math.max(0, numeric(originalPriceValue));
  const reviewsValue = raw.reviews;
  const reviewsList = Array.isArray(reviewsValue) ? reviewsValue : null;
  const ratingSource = asRecord(reviewsValue)?.averageRating ?? asRecord(reviewsValue)?.rating ?? raw.rating ?? raw.averageRating;

  return {
    id: text(raw.id ?? raw.productId),
    businessId: text(raw.businessId ?? raw.storeId, OFFICIAL_STORE_ID),
    sellerName,
    isOfficial: flag(raw.isOfficial, sellerName === OFFICIAL_STORE_NAME),
    title,
    description: text(raw.description, 'No description available yet.'),
    category: text(raw.category, 'General'),
    brand: text(raw.brand, 'Unbranded'),
    price,
    originalPrice: originalPrice && originalPrice > price ? originalPrice : undefined,
    stock: count(raw.stock ?? raw.availabilityCount),
    images: images(raw.images ?? raw.image ?? raw.imageUrl, title),
    rating: rating(ratingSource),
    reviewsCount: count(raw.reviewsCount ?? raw.reviewCount ?? (reviewsList ? reviewsList.length : undefined)),
    salesCount: count(raw.salesCount ?? raw.soldCount),
    shippingOrigin: text(raw.shippingOrigin, 'Kigali, Rwanda'),
    shippingTimeDays: text(raw.shippingTimeDays, '1 - 2 Days'),
    fulfillmentStatus: normalizeFulfillmentStatus(raw.fulfillmentStatus ?? raw.availability),
    estimatedDeliveryDays: normalizeEstimatedDeliveryDays(raw.estimatedDeliveryDays ?? raw.deliveryEstimateDays),
    specifications: parseSpecifications(raw.specifications),
    isFeatured: flag(raw.isFeatured),
    isActive: flag(raw.isActive, true),
    createdAt: text(raw.createdAt),
    updatedAt: text(raw.updatedAt),
  };
}

export function normalizeBusiness(value: unknown, fallbackName = OFFICIAL_STORE_NAME): Business {
  const raw = asRecord(value) || {};
  const name = text(raw.name ?? raw.storeName, fallbackName || OFFICIAL_STORE_NAME);
  const type = raw.type === 'external' ? 'external' : 'official';
  const status = raw.status === 'suspended' ? 'suspended' : 'active';
  const code = (key: string) => text(raw[key]) || undefined;

  return {
    ...OFFICIAL_STORE_FALLBACK,
    id: text(raw.id, OFFICIAL_STORE_ID),
    ownerId: text(raw.ownerId),
    name,
    type,
    description: text(raw.description, OFFICIAL_STORE_FALLBACK.description),
    phone: text(raw.phone, OFFICIAL_STORE_FALLBACK.phone),
    email: text(raw.email, OFFICIAL_STORE_FALLBACK.email),
    country: text(raw.country, 'Rwanda'),
    city: text(raw.city, 'Kigali'),
    rating: rating(raw.rating, OFFICIAL_STORE_FALLBACK.rating),
    reviewsCount: count(raw.reviewsCount, OFFICIAL_STORE_FALLBACK.reviewsCount),
    totalProducts: count(raw.totalProducts),
    totalSales: count(raw.totalSales, OFFICIAL_STORE_FALLBACK.totalSales),
    isVerified: flag(raw.isVerified, true),
    status,
    shippingTerms: text(raw.shippingTerms, OFFICIAL_STORE_FALLBACK.shippingTerms),
    momoPayCode: code('momoPayCode'),
    airtelMoneyCode: code('airtelMoneyCode'),
    bankName: code('bankName'),
    bankAccountName: code('bankAccountName'),
    bankAccountNumber: code('bankAccountNumber'),
    whatsappNumber: code('whatsappNumber'),
    createdAt: text(raw.createdAt, OFFICIAL_STORE_FALLBACK.createdAt),
  };
}

export function deliveryEstimate(product: Product): string {
  return product.estimatedDeliveryDays
    ? `${product.estimatedDeliveryDays} days (estimated)`
    : text(product.shippingTimeDays, '1 - 2 Days');
}
