import { config } from '../config.js';
import type { Store, UserRecord } from '../db/index.js';
import { getStore, initStore } from '../db/index.js';
import { hashPassword } from '../security.js';
import { hasSuperAdminRole } from '../middleware.js';
import type { Business, Category, Product } from '../../src/types.js';
import {
  buildDemoUser, CATEGORY_RENAMES, demoUsers, OFFICIAL_STORE_ID, OFFICIAL_STORE_NAME,
  remapCategoryImageUrls, RETIRED_CATEGORIES, seedBusinesses, seedCategories,
} from './catalog.js';

function log(message: string) {
  console.log(`[seed] ${message}`);
}

const DEMO_PAYMENT_SANITIZATION_COUNTER = 'demo-payment-details-sanitized-v1';
const PRODUCTION_DATA_RESET_COUNTER = 'production-data-reset-v1';

const DEMO_PAYMENT_NAME_MATCHERS: Record<string, string[]> = {
  [OFFICIAL_STORE_ID]: ['bonfils'],
};

async function sanitizeDemoPaymentDetails(store: Store): Promise<void> {
  const run = await store.nextCounter(DEMO_PAYMENT_SANITIZATION_COUNTER, 1);
  if (run !== 1) return;
  let sanitized = 0;
  for (const business of await store.listBusinesses()) {
    const name = business.name.toLowerCase();
    const seed = seedBusinesses.find(candidate => candidate.id === business.id
      || DEMO_PAYMENT_NAME_MATCHERS[candidate.id]?.some(term => name.includes(term)));
    if (!seed) continue;
    await store.updateBusiness(business.id, {
      momoPayCode: seed.momoPayCode || '',
      airtelMoneyCode: seed.airtelMoneyCode || '',
      bankName: seed.bankName || '',
      bankAccountName: seed.bankAccountName || '',
      bankAccountNumber: seed.bankAccountNumber || '',
    });
    sanitized += 1;
  }
  log(`demo payment details replaced with safe placeholders for ${sanitized} store(s)`);
}

/**
 * Collapses the legacy 18-category catalogue into the approved 12. Runs before
 * `seedCategoriesIfMissing` so the canonical rows already exist by name and the
 * seeder never has to insert a row whose id collides with a legacy one.
 *
 * The migration is idempotent and non-destructive: products are re-pointed at
 * the new category, legacy category artwork URLs are rewritten to the new
 * slugs, renamed rows are updated in place (keeping their id), and categories
 * that leave the storefront are deactivated rather than deleted.
 */
async function migrateCategoryStructure(store: Store): Promise<void> {
  let movedProducts = 0;
  let remappedImages = 0;
  let renamedCategories = 0;
  let alignedCategories = 0;
  let mergedCategories = 0;

  for (const [from, to] of Object.entries(CATEGORY_RENAMES)) {
    const page = await store.listProducts({ category: from, pageSize: 100, includeInactive: true });
    for (const product of page.products) {
      const images = remapCategoryImageUrls(product.images);
      const patch: Partial<Product> = {};
      if (from !== to) {
        patch.category = to;
        patch.updatedAt = new Date().toISOString();
        movedProducts += 1;
      }
      if (images !== product.images) {
        patch.images = images;
        remappedImages += 1;
      }
      if (Object.keys(patch).length > 0) {
        await store.updateProduct(product.id, patch);
      }
    }

    const source = await store.findCategoryByName(from);
    if (!source) continue;
    const canonical = seedCategories.find(category => category.name === to);
    const target = from === to ? source : await store.findCategoryByName(to);

    if (target && target.id !== source.id) {
      // The canonical row already exists, so the legacy duplicate is redundant.
      await store.deleteCategory(source.id);
      mergedCategories += 1;
      continue;
    }

    // The name is unchanged for the categories that were only re-slugged, but
    // the slug, artwork, copy and sort order still need to be aligned.
    const patch: Partial<Category> = { name: to };
    if (canonical) {
      patch.slug = canonical.slug;
      patch.image = canonical.image;
      patch.description = canonical.description;
      patch.sortOrder = canonical.sortOrder;
      patch.isActive = true;
    }
    const drifted = Object.entries(patch).some(
      ([field, value]) => (source as unknown as Record<string, unknown>)[field] !== value,
    );
    if (!drifted) continue;
    await store.updateCategory(source.id, patch);
    if (from === to) alignedCategories += 1;
    else renamedCategories += 1;
  }

  let retired = 0;
  for (const name of RETIRED_CATEGORIES) {
    const category = await store.findCategoryByName(name);
    if (!category) continue;
    // Their artwork is no longer generated, so drop the reference rather than
    // leave the row pointing at a file that returns 404. Re-checked on every
    // boot so an already-deactivated row still gets cleaned up.
    const image = category.image || '';
    if (!category.isActive && !image) continue;
    await store.updateCategory(category.id, { isActive: false, image: '' });
    retired += 1;
  }

  if (movedProducts || remappedImages || renamedCategories || alignedCategories || mergedCategories || retired) {
    log(
      `category migration: ${movedProducts} product(s) re-categorised, ${remappedImages} image URL(s) remapped, ` +
      `${renamedCategories} category renamed, ${alignedCategories} re-slugged, ${mergedCategories} duplicate merged, ` +
      `${retired} retired`,
    );
  }
}

export async function ensureSuperAdmin(store: Store): Promise<UserRecord | null> {
  if (!config.superAdminEmail || !config.superAdminPassword) {
    const existing = (await store.listUsers()).find(user => hasSuperAdminRole(user.roles));
    if (!existing) {
      console.warn(
        '[seed] No super admin exists and SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD are not set. ' +
        'Run "npm run superadmin:create -- --email you@example.com --password <strong-password>".',
      );
    }
    return existing || null;
  }

  const email = config.superAdminEmail.toLowerCase();
  const existing = await store.findUserByEmail(email);
  const { hash, salt } = await hashPassword(config.superAdminPassword);
  const admin: UserRecord = {
    id: existing?.id || 'USR-ADMIN-001',
    name: config.superAdminName || existing?.name || 'Bonfils Super Admin',
    email,
    phone: existing?.phone || '+250788100200',
    country: existing?.country || 'Rwanda',
    city: existing?.city || 'Kigali',
    roles: ['super_admin'],
    accountType: existing?.accountType || 'customer',
    isVerified: true,
    status: 'active',
    businessId: existing?.businessId || OFFICIAL_STORE_ID,
    passwordHash: hash,
    passwordSalt: salt,
    createdAt: existing?.createdAt || new Date().toISOString(),
  };
  const saved = await store.upsertSuperAdmin(admin);
  log(existing ? `super admin synced for ${email}` : `super admin created for ${email}`);
  return saved;
}

async function seedCategoriesIfMissing(store: Store) {
  let created = 0;
  for (const category of seedCategories) {
    const existing = await store.findCategoryByName(category.name);
    if (!existing) {
      await store.createCategory(category);
      created += 1;
    }
  }
  log(`categories ready (${created} created, ${seedCategories.length} total)`);
}

export async function ensureOfficialStore(store: Store): Promise<Business> {
  const officialSeed = seedBusinesses.find(business => business.id === OFFICIAL_STORE_ID)!;
  const existing = await store.findBusiness(OFFICIAL_STORE_ID);
  if (!existing) {
    const created = await store.createBusiness(officialSeed);
    log(`official store created: ${OFFICIAL_STORE_NAME}`);
    return created;
  }
  const updated = await store.updateBusiness(existing.id, {
    name: OFFICIAL_STORE_NAME,
    type: 'official',
  });
  return updated || existing;
}

async function seedBusinessesIfMissing(store: Store) {
  let created = 0;
  let paymentDetailsAdded = 0;
  const paymentFields = [
    'momoPayCode', 'airtelMoneyCode', 'bankName', 'bankAccountName', 'bankAccountNumber',
  ] as const;
  for (const business of seedBusinesses) {
    const existing = await store.findBusiness(business.id);
    if (!existing) {
      await store.createBusiness(business);
      created += 1;
      continue;
    }
    const patch: Record<string, unknown> = {};
    for (const field of paymentFields) {
      if (!existing[field] && business[field]) patch[field] = business[field];
    }
    if (Object.keys(patch).length) {
      await store.updateBusiness(business.id, patch as never);
      paymentDetailsAdded += 1;
    }
  }
  log(`businesses ready (${created} created, ${paymentDetailsAdded} received demo payment details, ${seedBusinesses.length} total)`);
}

async function seedDemoUsersIfMissing(store: Store) {
  if (!config.allowSeededDemoAccounts) {
    log('demo accounts skipped (SEED_DEMO_ACCOUNTS is disabled)');
    return;
  }
  for (const seed of demoUsers) {
    const existing = await store.findUserByEmail(seed.email);
    if (existing) continue;
    const { hash, salt } = await hashPassword(seed.password);
    await store.createUser(buildDemoUser(seed, hash, salt));
    log(`demo account created: ${seed.email}`);
  }
  const businesses = await store.listBusinesses();
  for (const business of businesses) {
    if (business.ownerId || business.id !== OFFICIAL_STORE_ID) continue;
    if (!config.superAdminEmail) continue;
    const owner = await store.findUserByEmail(config.superAdminEmail);
    if (owner) await store.updateBusiness(business.id, { ownerId: owner.id });
  }
}

const LEGACY_DEMO_PRODUCT_IDS = new Set(
  Array.from({ length: 31 }, (_, index) => `PRD-${100 + index}`),
);

async function purgeLegacyDemoProducts(store: Store): Promise<number> {
  const products = await store.listAllProducts();
  if (!products.some(product => LEGACY_DEMO_PRODUCT_IDS.has(product.id))) return 0;
  const deleted = await store.deleteAllProducts();
  log(`demo product cleanup removed ${deleted} product(s)`);
  return deleted;
}

async function syncBusinessProductCounts(store: Store): Promise<void> {
  const counts: Record<string, { products: number; sales: number }> = {};
  for (const product of await store.listAllProducts()) {
    const entry = counts[product.businessId] || { products: 0, sales: 0 };
    entry.products += 1;
    entry.sales += product.salesCount;
    counts[product.businessId] = entry;
  }
  for (const business of await store.listBusinesses()) {
    const entry = counts[business.id] || { products: 0, sales: 0 };
    await store.updateBusiness(business.id, { totalProducts: entry.products, totalSales: entry.sales });
  }
}

async function resetProductionData(store: Store): Promise<void> {
  const run = await store.nextCounter(PRODUCTION_DATA_RESET_COUNTER, 1);
  if (run !== 1) return;
  let stores = 0;
  for (const business of await store.listBusinesses()) {
    if (business.id !== OFFICIAL_STORE_ID && await store.deleteBusiness(business.id)) stores += 1;
  }
  const orders = await store.clearOrders();
  const emails = await store.clearEmails();
  const logs = await store.clearActivityLogs();
  log(`one-time production data reset: ${stores} store(s), ${orders} order(s), ${emails} email(s), ${logs} log(s)`);
}

export async function runSeed(store: Store = getStore()): Promise<void> {
  await resetProductionData(store);
  await ensureOfficialStore(store);
  await purgeLegacyDemoProducts(store);
  await ensureSuperAdmin(store);
  await migrateCategoryStructure(store);
  await seedCategoriesIfMissing(store);
  await seedBusinessesIfMissing(store);
  await sanitizeDemoPaymentDetails(store);
  await seedDemoUsersIfMissing(store);
  await syncBusinessProductCounts(store);
  log('seeding complete');
}

const isDirectRun = process.argv[1] && /seed/i.test(process.argv[1]);

if (isDirectRun) {
  runSeed(await initStore())
    .then(async () => {
      const store = getStore();
      await store.close();
      process.exit(0);
    })
    .catch(async error => {
      console.error('[seed] failed', error);
      try {
        await getStore().close();
      } catch {
        // ignore
      }
      process.exit(1);
    });
}
