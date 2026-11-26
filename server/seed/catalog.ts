import type { Business, Category, UserRole } from '../../src/types.js';
import type { UserRecord } from '../db/index.js';
import { CATEGORY_IMAGES } from './images.js';

export const OFFICIAL_STORE_ID = 'BIZ-001';
export const OFFICIAL_STORE_NAME = 'Bonfils Store Official';

const NOW = Date.parse('2026-01-05T09:00:00.000Z');
const day = 24 * 60 * 60 * 1000;

function iso(offsetDays: number): string {
  return new Date(NOW + offsetDays * day).toISOString();
}

const CATEGORY_ROWS: Array<Pick<Category, 'id' | 'name' | 'slug' | 'description' | 'sortOrder'>> = [
  { id: 'CAT-01', name: 'Laptops & Computers', slug: 'laptops-computers', description: 'Business laptops, workstations, desktops and computer accessories.', sortOrder: 1 },
  { id: 'CAT-02', name: 'CCTV & Security', slug: 'cctv-security', description: 'CCTV cameras, DVR/NVR kits, alarms and access control.', sortOrder: 2 },
  { id: 'CAT-03', name: 'Motorcycles & Accessories', slug: 'motorcycles-accessories', description: 'Motorcycles, electric scooters, spare parts and riding gear.', sortOrder: 3 },
  { id: 'CAT-04', name: 'Beauty & Cosmetics', slug: 'beauty-cosmetics', description: 'Skincare, hair care, grooming tools and salon equipment.', sortOrder: 4 },
  { id: 'CAT-05', name: 'Electronics', slug: 'electronics', description: 'Audio, drones, cameras, wearables and everyday gadgets.', sortOrder: 5 },
  { id: 'CAT-06', name: 'Phones & Tablets', slug: 'phones-tablets', description: 'Smartphones, tablets, chargers, cases and screen protection.', sortOrder: 6 },
  { id: 'CAT-07', name: 'Smart Home & IoT', slug: 'smart-home-iot', description: 'Smart bulbs, locks, plugs, sensors and home automation hubs.', sortOrder: 7 },
  { id: 'CAT-08', name: 'Networking', slug: 'networking', description: 'Routers, switches, extenders, cables and structured cabling.', sortOrder: 8 },
  { id: 'CAT-09', name: 'Solar & Electrical', slug: 'solar-electrical', description: 'Solar panels, inverters, batteries, generators and power banks.', sortOrder: 9 },
  { id: 'CAT-10', name: 'Home & Kitchen', slug: 'home-kitchen', description: 'Home appliances, kitchen equipment and household furniture.', sortOrder: 10 },
  { id: 'CAT-11', name: 'Fashion', slug: 'fashion', description: 'Men and women clothing, shoes, bags, watches and sunglasses.', sortOrder: 11 },
  { id: 'CAT-12', name: 'Tools & Hardware', slug: 'tools-hardware', description: 'Power tools, hand tools, hardware, paints and building supplies.', sortOrder: 12 },
];

// Category tiles render a real photograph (see ./images.ts). The bundled SVG is
// retained only as a last-resort fallback for a category missing from the table.
export const seedCategories: Category[] = CATEGORY_ROWS.map(row => ({
  ...row,
  image: CATEGORY_IMAGES[row.name] || `/images/categories/${row.slug}.svg`,
  isActive: true,
  createdAt: iso(0),
}));

/**
 * Category restructure (18 -> 12). The storefront now exposes exactly the
 * twelve approved categories. Renames are applied to the stored category row
 * and to every product that referenced the old name, so no product is lost.
 */
export const CATEGORY_RENAMES: Record<string, string> = {
  'Security & Surveillance': 'CCTV & Security',
  'Motorcycles & Transport': 'Motorcycles & Accessories',
  'Beauty & Personal Care': 'Beauty & Cosmetics',
  'Consumer Electronics': 'Electronics',
  'Phones & Accessories': 'Phones & Tablets',
  'Networking Essentials': 'Networking',
  'Solar & Power': 'Solar & Electrical',
  'Home & Kitchen': 'Home & Kitchen',
  'Fashion & Watches': 'Fashion',
  'Tools & Hardware': 'Tools & Hardware',
};

/**
 * Categories dropped from the storefront navigation. They are deactivated
 * rather than deleted so the rows (and any product still pointing at them)
 * stay recoverable from the admin console.
 */
export const RETIRED_CATEGORIES: string[] = [
  'TV & Audio',
  'Gaming & Consoles',
  'Baby & Kids',
  'Sports & Outdoors',
  'Automotive',
  'Shipping & Freight',
];

/** Old category artwork slugs -> the slug that replaced them. */
export const LEGACY_CATEGORY_IMAGE_SLUGS: Record<string, string> = {
  'security-surveillance': 'cctv-security',
  'motorcycles-transport': 'motorcycles-accessories',
  'beauty-personal-care': 'beauty-cosmetics',
  'consumer-electronics': 'electronics',
  'phones-accessories': 'phones-tablets',
  'home-appliances': 'home-kitchen',
  'networking-essentials': 'networking',
  'solar-power-energy': 'solar-electrical',
  'fashion-watches': 'fashion',
  'tools-industrial-hardware': 'tools-hardware',
};

/** Rewrites `/images/categories/<old-slug>.svg` to the current slug. */
export function remapCategoryImageUrls(images: string[] | undefined): string[] | undefined {
  if (!Array.isArray(images) || images.length === 0) return images;
  let changed = false;
  const next = images.map(url => {
    const match = /^\/images\/categories\/([a-z0-9-]+)\.svg$/i.exec(url);
    const replacement = match ? LEGACY_CATEGORY_IMAGE_SLUGS[match[1]] : undefined;
    if (!replacement) return url;
    changed = true;
    return `/images/categories/${replacement}.svg`;
  });
  return changed ? next : images;
}

export const seedBusinesses: Business[] = [
  {
    id: OFFICIAL_STORE_ID, ownerId: '', name: OFFICIAL_STORE_NAME, type: 'official',
    description: 'Direct procurement and guaranteed original products from Bonfils International Logistics & China Sourcing Hub.',
    phone: '+250788100200', email: 'official@bonfilsstore.com', country: 'Rwanda', city: 'Kigali',
    rating: 4.9, reviewsCount: 342, totalProducts: 0, totalSales: 1250, isVerified: true, status: 'active',
    shippingTerms: 'Same day dispatch for Kigali; 24-48 hours nationwide. 100% Genuine Guaranteed.',
    momoPayCode: 'DEMO MoMo *182*8*1*0000001#',
    airtelMoneyCode: 'DEMO Airtel *150*00*0000002#',
    bankName: 'Demo Bank Rwanda',
    bankAccountName: 'DEMO Bonfils Official',
    bankAccountNumber: '0000000001',
    createdAt: iso(0),
  },
  {
    id: 'BIZ-002', ownerId: '', name: 'URUKUNDO SHOP', type: 'external',
    description: 'Quality smart electronics, cameras, home security devices, and modern gadgets imported from verified tier-1 factories.',
    phone: '+250788555666', email: 'urukundo@bonfilsstore.com', country: 'Rwanda', city: 'Kigali',
    rating: 4.8, reviewsCount: 184, totalProducts: 0, totalSales: 630, isVerified: true, status: 'active',
    shippingTerms: 'Free delivery within Kigali for orders over $50.',
    momoPayCode: 'DEMO MoMo *182*8*1*0000003#',
    airtelMoneyCode: 'DEMO Airtel *150*00*0000004#',
    bankName: 'Demo Bank Rwanda',
    bankAccountName: 'DEMO URUKUNDO SHOP',
    bankAccountNumber: '0000000002',
    createdAt: iso(0),
  },
  {
    id: 'BIZ-003', ownerId: '', name: 'KEVIN ELECTRONICS', type: 'external',
    description: 'Audio systems, drones, wireless equipment, and studio electronics with comprehensive warranty.',
    phone: '+250789222333', email: 'kevin.elec@bonfilsstore.com', country: 'Rwanda', city: 'Kigali',
    rating: 4.7, reviewsCount: 96, totalProducts: 0, totalSales: 310, isVerified: true, status: 'active',
    shippingTerms: 'Express delivery nationwide. Full 1-year replacement warranty.',
    momoPayCode: 'DEMO MoMo *182*8*1*0000005#',
    airtelMoneyCode: 'DEMO Airtel *150*00*0000006#',
    bankName: 'Demo Bank Rwanda',
    bankAccountName: 'DEMO KEVIN ELECTRONICS',
    bankAccountNumber: '0000000003',
    createdAt: iso(0),
  },
  {
    id: 'BIZ-004', ownerId: '', name: 'ABC IMPORTS', type: 'external',
    description: 'Industrial generators, solar equipment, construction power tools, and direct container imports.',
    phone: '+250785444555', email: 'abc.imports@bonfilsstore.com', country: 'Rwanda', city: 'Kigali',
    rating: 4.9, reviewsCount: 78, totalProducts: 0, totalSales: 195, isVerified: true, status: 'active',
    shippingTerms: 'Heavy freight warehouse pickup or specialized flatbed delivery available.',
    momoPayCode: 'DEMO MoMo *182*8*1*0000007#',
    airtelMoneyCode: 'DEMO Airtel *150*00*0000008#',
    bankName: 'Demo Bank Rwanda',
    bankAccountName: 'DEMO ABC IMPORTS',
    bankAccountNumber: '0000000004',
    createdAt: iso(0),
  },
];

export interface DemoUserSeed {
  id: string;
  name: string;
  email: string;
  phone: string;
  roles: UserRole[];
  accountType: 'customer' | 'seller' | 'both';
  businessId?: string;
  password: string;
}

export const demoUsers: DemoUserSeed[] = [];

export function buildDemoUser(seed: DemoUserSeed, hash: string, salt: string): UserRecord {
  return {
    id: seed.id,
    name: seed.name,
    email: seed.email,
    phone: seed.phone,
    country: 'Rwanda',
    city: 'Kigali',
    roles: seed.roles,
    accountType: seed.accountType,
    isVerified: true,
    status: 'active',
    businessId: seed.businessId,
    passwordHash: hash,
    passwordSalt: salt,
    createdAt: iso(0),
  };
}
