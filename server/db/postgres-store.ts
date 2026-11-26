import { Pool, type PoolClient } from 'pg';
import {
  normalizeAppSettings, normalizeEstimatedDeliveryDays, normalizeFulfillmentStatus,
  normalizeUsdToRwfRate,
  type AppSettings, type Business, type Product, type Order, type OrderItem, type ChinaRequest, type ShippingOrder, type Category,
  type AdminActivityLog, type EmailRecord, type NotificationItem, type AdminStats
} from '../../src/types.js';
import {
  InsufficientStockError,
  type ChinaRequestQuery, type MediaRecord, type OrderQuery,
  type OtpPurpose, type OtpRecord, type ProductPage, type ProductQuery,
  type SessionRecord, type Store, type UserRecord
} from './store.js';

type Row = Record<string, any>;

const num = (value: any): number => (value === null || value === undefined ? 0 : Number(value));
const ts = (value: any): string => (value instanceof Date ? value.toISOString() : new Date(value).toISOString());

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'item';
}

function productSlug(title: string, id: string): string {
  const suffix = (id || '').toLowerCase().replace(/[^a-z0-9]+/g, '') || Math.random().toString(36).slice(2, 8);
  return `${slugify(title)}-${suffix}`;
}

function mapUser(row: Row): UserRecord {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone || '',
    country: row.country || '',
    city: row.city || '',
    roles: row.roles || ['customer'],
    accountType: row.account_type,
    isVerified: row.is_verified,
    status: row.status,
    businessId: row.business_id || undefined,
    createdAt: ts(row.created_at),
    passwordHash: row.password_hash,
    passwordSalt: row.password_salt,
  };
}

function mapSettings(row: Row): AppSettings {
  return normalizeAppSettings({
    usdToRwfRate: row.usd_to_rwf_rate,
    updatedAt: row.updated_at ? ts(row.updated_at) : '',
  });
}

function mapBusiness(row: Row): Business {
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name || row.business_name || '',
    type: row.type,
    description: row.description,
    phone: row.phone,
    email: row.email,
    country: row.country,
    city: row.city,
    rating: num(row.rating),
    reviewsCount: row.reviews_count,
    totalProducts: row.total_products,
    totalSales: row.total_sales,
    isVerified: row.is_verified,
    status: row.status,
    shippingTerms: row.shipping_terms,
    momoPayCode: row.momo_pay_code || undefined,
    airtelMoneyCode: row.airtel_money_code || undefined,
    bankName: row.bank_name || undefined,
    bankAccountName: row.bank_account_name || undefined,
    bankAccountNumber: row.bank_account_number || undefined,
    whatsappNumber: row.whatsapp_number || undefined,
    createdAt: ts(row.created_at),
  };
}

function mapCategory(row: Row): Category {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    image: row.image || undefined,
    icon: row.icon || undefined,
    description: row.description || undefined,
    sortOrder: row.sort_order,
    isActive: row.is_active,
    createdAt: ts(row.created_at),
    productCount: row.product_count === undefined ? undefined : num(row.product_count),
  };
}

const PRODUCT_LIST_COLUMNS = `id, business_id, seller_name, is_official, title, name, category, brand, price, original_price, stock, images[1:1] AS images, rating, reviews_count, sales_count, shipping_origin, shipping_time_days, fulfillment_status, estimated_delivery_days, specifications, is_featured, is_active, created_at, updated_at`;

function mapProduct(row: Row): Product {
  return {
    id: row.id,
    businessId: row.business_id,
    sellerName: row.seller_name,
    isOfficial: row.is_official,
    title: row.title || row.name || '',
    description: row.description,
    category: row.category,
    brand: row.brand,
    price: num(row.price),
    originalPrice: row.original_price === null || row.original_price === undefined ? undefined : num(row.original_price),
    stock: row.stock,
    images: row.images || [],
    rating: num(row.rating),
    reviewsCount: row.reviews_count,
    salesCount: row.sales_count,
    shippingOrigin: row.shipping_origin,
    shippingTimeDays: row.shipping_time_days,
    fulfillmentStatus: normalizeFulfillmentStatus(row.fulfillment_status),
    estimatedDeliveryDays: normalizeEstimatedDeliveryDays(row.estimated_delivery_days),
    specifications: row.specifications || {},
    isFeatured: row.is_featured,
    isActive: row.is_active,
    createdAt: ts(row.created_at),
    updatedAt: ts(row.updated_at),
  };
}

function mapOrder(row: Row): Order {
  return {
    id: row.id,
    orderNumber: row.order_number,
    customerId: row.customer_id,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    customerPhone: row.customer_phone,
    items: row.items || [],
    subtotal: num(row.subtotal),
    shippingFee: num(row.shipping_fee),
    total: num(row.total),
    status: row.status,
    shippingAddress: row.shipping_address || {},
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    currency: row.currency || undefined,
    usdToRwfRate: row.usd_to_rwf_rate === null || row.usd_to_rwf_rate === undefined
      ? undefined
      : normalizeUsdToRwfRate(row.usd_to_rwf_rate),
    paymentCodes: row.payment_codes || undefined,
    createdAt: ts(row.created_at),
    updatedAt: ts(row.updated_at),
  };
}

function mapChinaRequest(row: Row): ChinaRequest {
  return { ...(row.data || {}), id: row.id, requestNumber: row.request_number, createdAt: ts(row.created_at), updatedAt: ts(row.updated_at) } as ChinaRequest;
}

function mapShippingOrder(row: Row): ShippingOrder {
  return { ...(row.data || {}), id: row.id, trackingNumber: row.tracking_number } as ShippingOrder;
}

function mapActivityLog(row: Row): AdminActivityLog {
  return {
    id: row.id,
    actorId: row.actor_id,
    actorName: row.actor_name,
    actorRole: row.actor_role,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id || undefined,
    details: row.details,
    timestamp: ts(row.timestamp),
  };
}

function mapNotification(row: Row): NotificationItem {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    message: row.message,
    type: row.type,
    link: row.link || undefined,
    read: row.read,
    createdAt: ts(row.created_at),
  };
}

function mapEmail(row: Row): EmailRecord {
  return {
    id: row.id,
    to: row.recipient,
    subject: row.subject,
    purpose: row.purpose,
    html: row.html,
    sentAt: ts(row.sent_at),
    status: row.status,
  } as EmailRecord;
}

export class PostgresStore implements Store {
  readonly kind = 'postgres' as const;
  private pool: Pool;

  constructor(connectionString: string) {
    const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
    let hostname = '';
    let port = '';
    let sslMode = '';
    let isPooler = false;
    try {
      const url = new URL(connectionString);
      hostname = url.hostname.toLowerCase();
      port = url.port || '5432';
      sslMode = (url.searchParams.get('sslmode') || '').toLowerCase();
      isPooler = port === '6543'
        || hostname.includes('pooler')
        || hostname.includes('pgbouncer')
        || url.searchParams.get('pgbouncer') === 'true'
        || url.searchParams.get('pool_mode') === 'transaction';
    } catch {
      hostname = '';
      port = '';
      sslMode = '';
      isPooler = false;
    }
    const isLocal = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]';
    const sslDisabled = sslMode === 'disable';
    this.pool = new Pool({
      connectionString,
      // Supabase transaction pooler (PgBouncer, port 6543) and Vercel serverless
      // require a single client-side connection. pg uses unnamed prepared
      // statements by default (no named statements in this codebase), which is
      // compatible with transaction pooling.
      max: (isServerless || isPooler) ? 1 : 5,
      idleTimeoutMillis: (isServerless || isPooler) ? 5_000 : 30_000,
      connectionTimeoutMillis: 15_000,
      options: '-c statement_timeout=5000',
      allowExitOnIdle: isServerless || isPooler,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
      // SSL is required for Supabase/hosted Postgres. Enable by default for
      // remote hosts when sslmode is omitted or not explicitly disabled so
      // pooler connections work cleanly without leaking credentials.
      ssl: isLocal || sslDisabled ? undefined : { rejectUnauthorized: false },
    });
  }

  getPool(): Pool {
    return this.pool;
  }

  async init(): Promise<void> {
    await this.pool.query('SELECT 1');
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  async query<T = Row>(text: string, values: any[] = []): Promise<T[]> {
    const result = await this.pool.query(text, values);
    return result.rows as T[];
  }

  async withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const value = await fn(client);
      await client.query('COMMIT');
      return value;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    const normalized = String(email || '').trim().toLowerCase();
    if (!normalized) return null;
    const rows = await this.query('SELECT * FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1', [normalized]);
    return rows[0] ? mapUser(rows[0]) : null;
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    const rows = await this.query('SELECT * FROM users WHERE id = $1 LIMIT 1', [id]);
    return rows[0] ? mapUser(rows[0]) : null;
  }

  async listUsers(): Promise<UserRecord[]> {
    const rows = await this.query('SELECT * FROM users ORDER BY created_at DESC');
    return rows.map(mapUser);
  }

  async createUser(user: UserRecord): Promise<UserRecord> {
    const email = String(user.email || '').trim().toLowerCase();
    const rows = await this.query(
      `INSERT INTO users (id, name, email, phone, country, city, roles, account_type, is_verified, status, business_id, password_hash, password_salt, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
      [
        user.id, user.name, email, user.phone, user.country, user.city, user.roles,
        user.accountType, user.isVerified, user.status, user.businessId || null,
        user.passwordHash, user.passwordSalt, user.createdAt,
      ],
    );
    return mapUser(rows[0]);
  }

  async upsertSuperAdmin(user: UserRecord): Promise<UserRecord> {
    const email = String(user.email || '').trim().toLowerCase();
    const rows = await this.query(
      `INSERT INTO users (id, name, email, phone, country, city, roles, account_type, is_verified, status, business_id, password_hash, password_salt, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       ON CONFLICT (LOWER(email)) DO UPDATE SET
         name = EXCLUDED.name,
         email = EXCLUDED.email,
         roles = ARRAY(
           SELECT DISTINCT r.role
           FROM unnest(COALESCE(users.roles, ARRAY[]::TEXT[]) || EXCLUDED.roles) AS r(role)
           WHERE r.role IS NOT NULL
           ORDER BY r.role
         )::TEXT[],
         is_verified = TRUE,
         status = 'active',
         password_hash = EXCLUDED.password_hash,
         password_salt = EXCLUDED.password_salt,
         updated_at = NOW()
       RETURNING *`,
      [
        user.id, user.name, email, user.phone, user.country, user.city, user.roles,
        user.accountType, user.isVerified, user.status, user.businessId || null,
        user.passwordHash, user.passwordSalt, user.createdAt,
      ],
    );
    return mapUser(rows[0]);
  }

  async updateUser(id: string, patch: Partial<UserRecord>): Promise<UserRecord | null> {
    const map: Record<string, string> = {
      name: 'name', email: 'email', phone: 'phone', country: 'country', city: 'city',
      roles: 'roles', accountType: 'account_type', isVerified: 'is_verified', status: 'status',
      businessId: 'business_id', passwordHash: 'password_hash', passwordSalt: 'password_salt',
    };
    const sets: string[] = [];
    const values: any[] = [];
    for (const [key, column] of Object.entries(map)) {
      if ((patch as any)[key] !== undefined) {
        let value = (patch as any)[key] === '' ? null : (patch as any)[key];
        if (key === 'email' && typeof value === 'string') value = value.trim().toLowerCase();
        values.push(value);
        sets.push(`${column} = $${values.length}`);
      }
    }
    if (!sets.length) return this.findUserById(id);
    values.push(id);
    const rows = await this.query(`UPDATE users SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${values.length} RETURNING *`, values);
    return rows[0] ? mapUser(rows[0]) : null;
  }

  async deleteUser(id: string): Promise<boolean> {
    const rows = await this.query('DELETE FROM users WHERE id = $1 RETURNING id', [id]);
    return rows.length > 0;
  }

  async createSession(session: SessionRecord): Promise<void> {
    await this.query(
      'INSERT INTO sessions (token, user_id, audience, created_at, expires_at) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (token) DO NOTHING',
      [session.token, session.userId, session.audience, new Date(session.createdAt), new Date(session.expiresAt)],
    );
  }

  async getSession(token: string): Promise<SessionRecord | null> {
    const rows = await this.query('SELECT * FROM sessions WHERE token = $1 AND expires_at > NOW() LIMIT 1', [token]);
    if (!rows[0]) return null;
    return {
      token: rows[0].token,
      userId: rows[0].user_id,
      audience: rows[0].audience,
      createdAt: new Date(rows[0].created_at).getTime(),
      expiresAt: new Date(rows[0].expires_at).getTime(),
    };
  }

  async deleteSession(token: string): Promise<void> {
    await this.query('DELETE FROM sessions WHERE token = $1', [token]);
  }

  async deleteSessionsForUser(userId: string): Promise<void> {
    await this.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
  }

  async deleteAdminSessionsForUser(userId: string): Promise<void> {
    await this.query("DELETE FROM sessions WHERE user_id = $1 AND audience = 'admin'", [userId]);
  }

  async createOtp(record: OtpRecord): Promise<void> {
    await this.query(
      `INSERT INTO otps (id, email, purpose, otp_hash, expires_at, attempts, max_attempts, resend_available_at, verified_at, created_at, payload)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        record.id, record.email, record.purpose, record.otpHash,
        new Date(record.expiresAt), record.attempts, record.maxAttempts,
        new Date(record.resendAvailableAt),
        record.verifiedAt ? new Date(record.verifiedAt) : null,
        new Date(record.createdAt),
        record.payload ? JSON.stringify(record.payload) : null,
      ],
    );
  }

  async latestOtp(email: string, purpose: OtpPurpose): Promise<OtpRecord | null> {
    const rows = await this.query(
      'SELECT * FROM otps WHERE email = $1 AND purpose = $2 ORDER BY created_at DESC LIMIT 1',
      [email, purpose],
    );
    if (!rows[0]) return null;
    const row = rows[0];
    return {
      id: row.id,
      email: row.email,
      purpose: row.purpose,
      otpHash: row.otp_hash,
      expiresAt: new Date(row.expires_at).getTime(),
      attempts: row.attempts,
      maxAttempts: row.max_attempts,
      resendAvailableAt: new Date(row.resend_available_at).getTime(),
      verifiedAt: row.verified_at ? new Date(row.verified_at).getTime() : undefined,
      createdAt: new Date(row.created_at).getTime(),
      payload: row.payload || undefined,
    };
  }

  async updateOtp(id: string, patch: Partial<OtpRecord>): Promise<void> {
    const timestampColumns = new Set(['expiresAt', 'resendAvailableAt', 'verifiedAt']);
    const map: Record<string, string> = {
      otpHash: 'otp_hash',
      expiresAt: 'expires_at',
      attempts: 'attempts',
      resendAvailableAt: 'resend_available_at',
      verifiedAt: 'verified_at',
    };
    const sets: string[] = [];
    const values: any[] = [];
    for (const [key, column] of Object.entries(map)) {
      const value = (patch as any)[key];
      if (value === undefined) continue;
      if (value === null) {
        values.push(null);
      } else if (timestampColumns.has(key)) {
        values.push(new Date(value));
      } else {
        values.push(value);
      }
      sets.push(`${column} = $${values.length}`);
    }
    if (!sets.length) return;
    values.push(id);
    await this.query(`UPDATE otps SET ${sets.join(', ')} WHERE id = $${values.length}`, values);
  }

  async invalidateOtps(email: string, purpose: OtpPurpose): Promise<void> {
    await this.query("UPDATE otps SET expires_at = NOW() - INTERVAL '1 minute' WHERE email = $1 AND purpose = $2", [email, purpose]);
  }

  async listBusinesses(): Promise<Business[]> {
    const rows = await this.query('SELECT * FROM businesses ORDER BY created_at ASC');
    return rows.map(mapBusiness);
  }

  async findBusiness(id: string): Promise<Business | null> {
    const rows = await this.query('SELECT * FROM businesses WHERE id = $1 LIMIT 1', [id]);
    return rows[0] ? mapBusiness(rows[0]) : null;
  }

  async findBusinessByOwner(ownerId: string): Promise<Business | null> {
    const rows = await this.query('SELECT * FROM businesses WHERE owner_id = $1 ORDER BY created_at ASC LIMIT 1', [ownerId]);
    return rows[0] ? mapBusiness(rows[0]) : null;
  }

  async createBusiness(business: Business): Promise<Business> {
    const businessName = business.name?.trim() || 'Bonfils Store Official';
    const rows = await this.query(
      `INSERT INTO businesses (id, owner_id, name, business_name, type, description, phone, email, country, city, rating, reviews_count, total_products, total_sales, is_verified, status, shipping_terms, momo_pay_code, airtel_money_code, bank_name, bank_account_name, bank_account_number, whatsapp_number, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24) RETURNING *`,
      [
        business.id, business.ownerId || null, businessName, businessName, business.type, business.description,
        business.phone, business.email, business.country, business.city, business.rating,
        business.reviewsCount, business.totalProducts, business.totalSales, business.isVerified,
        business.status, business.shippingTerms, business.momoPayCode || null,
        business.airtelMoneyCode || null, business.bankName || null, business.bankAccountName || null,
        business.bankAccountNumber || null, business.whatsappNumber || null, business.createdAt,
      ],
    );
    return mapBusiness(rows[0]);
  }

  async deleteBusiness(id: string): Promise<boolean> {
    if (!id || id === 'BIZ-001') return false;
    return this.withTransaction(async client => {
      const existing = await client.query('SELECT id FROM businesses WHERE id = $1', [id]);
      if (!existing.rowCount) return false;
      const refs = await client.query(
        `SELECT DISTINCT col.table_schema, col.table_name, col.column_name
         FROM information_schema.columns col
         JOIN information_schema.tables tbl
           ON tbl.table_schema = col.table_schema
          AND tbl.table_name = col.table_name
         WHERE tbl.table_type = 'BASE TABLE'
           AND col.table_schema = current_schema()
           AND col.column_name = 'business_id'
           AND col.table_name <> 'businesses'`,
      );
      for (const ref of refs.rows) {
        const schema = String(ref.table_schema).replace(/"/g, '""');
        const table = String(ref.table_name).replace(/"/g, '""');
        const column = String(ref.column_name).replace(/"/g, '""');
        await client.query(`DELETE FROM "${schema}"."${table}" WHERE "${column}" = $1`, [id]);
      }
      const result = await client.query('DELETE FROM businesses WHERE id = $1', [id]);
      return (result.rowCount || 0) > 0;
    });
  }

  async updateBusiness(id: string, patch: Partial<Business>): Promise<Business | null> {
    const map: Record<string, string> = {
      ownerId: 'owner_id', name: 'name', type: 'type', description: 'description', phone: 'phone',
      email: 'email', country: 'country', city: 'city', rating: 'rating', reviewsCount: 'reviews_count',
      totalProducts: 'total_products', totalSales: 'total_sales', isVerified: 'is_verified',
      status: 'status', shippingTerms: 'shipping_terms', momoPayCode: 'momo_pay_code',
      airtelMoneyCode: 'airtel_money_code', bankName: 'bank_name',
      bankAccountName: 'bank_account_name', bankAccountNumber: 'bank_account_number',
      whatsappNumber: 'whatsapp_number',
    };
    const sets: string[] = [];
    const values: any[] = [];
    for (const [key, column] of Object.entries(map)) {
      if ((patch as any)[key] !== undefined) {
        values.push((patch as any)[key] === '' ? null : (patch as any)[key]);
        sets.push(`${column} = $${values.length}`);
      }
    }
    if (patch.name !== undefined) {
      values.push(patch.name.trim() || 'Bonfils Store Official');
      sets.push(`business_name = $${values.length}`);
    }
    if (!sets.length) return this.findBusiness(id);
    values.push(id);
    const rows = await this.query(`UPDATE businesses SET ${sets.join(', ')} WHERE id = $${values.length} RETURNING *`, values);
    return rows[0] ? mapBusiness(rows[0]) : null;
  }

  async getSettings(): Promise<AppSettings> {
    const rows = await this.query('SELECT * FROM app_settings WHERE id = $1 LIMIT 1', ['global']);
    return rows[0] ? mapSettings(rows[0]) : normalizeAppSettings({});
  }

  async getAdminStats(): Promise<AdminStats> {
    const activeChinaStatuses = [
      'REQUEST_RECEIVED', 'UNDER_REVIEW', 'CONTACTING_CUSTOMER', 'PRODUCT_SEARCHING', 'SUPPLIER_FOUND',
      'PRICE_NEGOTIATION', 'CUSTOMER_CONFIRMATION', 'PAYMENT_PENDING', 'PURCHASED', 'SHIPPING', 'IN_TRANSIT', 'ARRIVED',
    ];
    const [userRows, entityRows, productRows, orderRows, monthlyRows, requestRows, shipmentRows, categoryRows, latestOrderRows, topProductRows] = await Promise.all([
      this.query(`SELECT COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE roles @> ARRAY['customer']::text[])::int AS customers,
        COUNT(*) FILTER (WHERE roles @> ARRAY['seller']::text[])::int AS sellers,
        COUNT(*) FILTER (WHERE roles @> ARRAY['staff']::text[])::int AS staff,
        COUNT(*) FILTER (WHERE roles @> ARRAY['super_admin']::text[])::int AS super_admins FROM users`),
      this.query(`SELECT
        (SELECT COUNT(*)::int FROM businesses) AS businesses,
        (SELECT COUNT(*)::int FROM categories) AS categories`),
      this.query(`SELECT COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE is_active)::int AS active,
        COUNT(*) FILTER (WHERE is_featured)::int AS featured,
        COUNT(*) FILTER (WHERE stock = 0)::int AS out_of_stock,
        COUNT(*) FILTER (WHERE stock > 0 AND stock <= 5)::int AS low_stock FROM products`),
      this.query(`SELECT COUNT(*)::int AS total,
        COALESCE(SUM(total) FILTER (WHERE status <> 'cancelled'), 0)::float AS revenue,
        COALESCE(SUM(total) FILTER (WHERE status <> 'cancelled' AND payment_status = 'paid'), 0)::float AS paid_revenue,
        COUNT(*) FILTER (WHERE status IN ('pending', 'processing', 'partially_shipped'))::int AS pending,
        COUNT(*) FILTER (WHERE payment_status = 'pending')::int AS pending_payment FROM orders`),
      this.query(`SELECT TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM') AS month,
        COALESCE(SUM(total), 0)::float AS revenue, COUNT(*)::int AS orders
        FROM orders WHERE status <> 'cancelled' GROUP BY 1 ORDER BY 1 DESC LIMIT 12`),
      this.query(`SELECT COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status = ANY($1::text[]))::int AS active FROM china_requests`, [activeChinaStatuses]),
      this.query(`SELECT COUNT(*) FILTER (WHERE status <> 'delivered')::int AS active FROM shipping_orders`),
      this.query(`SELECT category, COUNT(*)::int AS count FROM products GROUP BY category ORDER BY count DESC, category ASC`),
      this.query('SELECT * FROM orders ORDER BY created_at DESC LIMIT 8'),
      this.query('SELECT * FROM products ORDER BY COALESCE(sales_count, 0) DESC, created_at DESC LIMIT 8'),
    ]);

    const users = userRows[0] || {};
    const entities = entityRows[0] || {};
    const products = productRows[0] || {};
    const orders = orderRows[0] || {};
    const requests = requestRows[0] || {};
    const shipments = shipmentRows[0] || {};

    return {
      totalUsers: num(users.total),
      totalCustomers: num(users.customers),
      totalSellers: num(users.sellers),
      totalStaff: num(users.staff),
      totalSuperAdmins: num(users.super_admins),
      totalBusinesses: num(entities.businesses),
      totalProducts: num(products.total),
      activeProducts: num(products.active),
      featuredProducts: num(products.featured),
      outOfStockProducts: num(products.out_of_stock),
      totalCategories: num(entities.categories),
      totalOrders: num(orders.total),
      totalRevenue: Number(num(orders.revenue).toFixed(2)),
      pendingOrders: num(orders.pending),
      chinaRequestsCount: num(requests.total),
      activeChinaRequests: num(requests.active),
      activeShipments: num(shipments.active),
      paidRevenue: Number(num(orders.paid_revenue).toFixed(2)),
      pendingPaymentOrders: num(orders.pending_payment),
      lowStockProducts: num(products.low_stock),
      latestOrders: latestOrderRows.map(mapOrder),
      topProducts: topProductRows.map(mapProduct),
      monthlyRevenue: [...monthlyRows].reverse().map(row => ({
        month: row.month,
        revenue: Number(num(row.revenue).toFixed(2)),
        orders: num(row.orders),
      })),
      categoryBreakdown: categoryRows.map(row => ({ name: row.category, count: num(row.count) })),
    };
  }

  async updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
    const current = await this.getSettings();
    const next = normalizeAppSettings({ ...current, ...patch, updatedAt: new Date().toISOString() });
    const rows = await this.query(
      `INSERT INTO app_settings (id, usd_to_rwf_rate, updated_at)
       VALUES ('global', $1, $2)
       ON CONFLICT (id) DO UPDATE SET usd_to_rwf_rate = EXCLUDED.usd_to_rwf_rate, updated_at = EXCLUDED.updated_at
       RETURNING *`,
      [next.usdToRwfRate, next.updatedAt],
    );
    return rows[0] ? mapSettings(rows[0]) : next;
  }

  async listCategories(includeInactive = false): Promise<Category[]> {
    const rows = await this.query(
      `SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category = c.name) AS product_count
       FROM categories c
       ${includeInactive ? '' : 'WHERE c.is_active = TRUE'}
       ORDER BY c.sort_order ASC, c.name ASC`,
    );
    return rows.map(mapCategory);
  }

  async findCategoryByName(name: string): Promise<Category | null> {
    const rows = await this.query('SELECT * FROM categories WHERE LOWER(name) = LOWER($1) LIMIT 1', [name]);
    return rows[0] ? mapCategory(rows[0]) : null;
  }

  async createCategory(category: Category): Promise<Category> {
    const rows = await this.query(
      `INSERT INTO categories (id, name, slug, image, icon, description, sort_order, is_active, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [
        category.id, category.name, category.slug, category.image || null, category.icon || null,
        category.description || '', category.sortOrder, category.isActive, category.createdAt,
      ],
    );
    return mapCategory(rows[0]);
  }

  async updateCategory(id: string, patch: Partial<Category>): Promise<Category | null> {
    const map: Record<string, string> = {
      name: 'name', slug: 'slug', image: 'image', icon: 'icon', description: 'description',
      sortOrder: 'sort_order', isActive: 'is_active',
    };
    const sets: string[] = [];
    const values: any[] = [];
    for (const [key, column] of Object.entries(map)) {
      if ((patch as any)[key] !== undefined) {
        values.push((patch as any)[key] === '' ? null : (patch as any)[key]);
        sets.push(`${column} = $${values.length}`);
      }
    }
    if (!sets.length) return (await this.listCategories(true)).find(c => c.id === id) || null;
    values.push(id);
    const rows = await this.query(`UPDATE categories SET ${sets.join(', ')} WHERE id = $${values.length} RETURNING *`, values);
    return rows[0] ? mapCategory(rows[0]) : null;
  }

  async deleteCategory(id: string): Promise<boolean> {
    const rows = await this.query('DELETE FROM categories WHERE id = $1 RETURNING id', [id]);
    return rows.length > 0;
  }

  async countProductsByCategory(): Promise<Record<string, number>> {
    const rows = await this.query('SELECT category, COUNT(*)::int AS count FROM products GROUP BY category');
    const counts: Record<string, number> = {};
    for (const row of rows) counts[row.category] = num(row.count);
    return counts;
  }

  async countProductsByBusiness(): Promise<Record<string, number>> {
    const rows = await this.query('SELECT business_id, COUNT(*)::int AS count FROM products WHERE business_id IS NOT NULL GROUP BY business_id');
    const counts: Record<string, number> = {};
    for (const row of rows) counts[row.business_id] = num(row.count);
    return counts;
  }

  async listProducts(query: ProductQuery): Promise<ProductPage> {
    const where: string[] = [];
    const values: any[] = [];

    if (!query.includeInactive) where.push('is_active = TRUE');
    if (query.featuredOnly) where.push('is_featured = TRUE');
    if (query.fulfillmentStatus) {
      values.push(query.fulfillmentStatus);
      where.push(`fulfillment_status = $${values.length}`);
    }
    if (query.ids && query.ids.length) {
      values.push(query.ids);
      where.push(`id = ANY($${values.length})`);
    }
    if (query.search) {
      const terms = query.search.toLowerCase().split(/\s+/).filter(Boolean);
      for (const term of terms) {
        values.push(`%${term}%`);
        where.push(
          `(title ILIKE $${values.length} OR description ILIKE $${values.length} OR category ILIKE $${values.length} OR brand ILIKE $${values.length} OR seller_name ILIKE $${values.length})`,
        );
      }
    }
    if (query.category && query.category !== 'All') {
      values.push(query.category);
      where.push(`LOWER(category) = LOWER($${values.length})`);
    }
    if (query.sellerId) {
      values.push(query.sellerId);
      where.push(`business_id = $${values.length}`);
    }
    if (query.brand) {
      values.push(query.brand);
      where.push(`LOWER(brand) = LOWER($${values.length})`);
    }
    if (typeof query.minPrice === 'number') {
      values.push(query.minPrice);
      where.push(`price >= $${values.length}`);
    }
    if (typeof query.maxPrice === 'number') {
      values.push(query.maxPrice);
      where.push(`price <= $${values.length}`);
    }

    const orderBy = {
      price_asc: 'price ASC',
      price_desc: 'price DESC',
      popular: 'sales_count DESC',
      rating: 'rating DESC',
    }[query.sort || ''] || 'created_at DESC';

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const pageSize = Math.min(Math.max(query.pageSize || 24, 1), 100);
    const requestedPage = Math.max(1, query.page || 1);
    const columns = query.includeInactive ? '*' : PRODUCT_LIST_COLUMNS;

    let rows = await this.query(
      `SELECT ${columns}, COUNT(*) OVER()::int AS total_count FROM products ${whereSql} ORDER BY ${orderBy} LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, pageSize, (requestedPage - 1) * pageSize],
    );
    let total = rows[0] ? num(rows[0].total_count) : 0;

    if (rows.length === 0 && total === 0) {
      const countRows = await this.query(`SELECT COUNT(*)::int AS count FROM products ${whereSql}`, values);
      total = countRows[0] ? num(countRows[0].count) : 0;
      const pageCount = Math.max(1, Math.ceil(total / pageSize));
      const page = Math.min(requestedPage, pageCount);
      if (page !== requestedPage) {
        rows = await this.query(
          `SELECT ${columns} FROM products ${whereSql} ORDER BY ${orderBy} LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
          [...values, pageSize, (page - 1) * pageSize],
        );
      }
    }

    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(requestedPage, pageCount);
    const offset = (page - 1) * pageSize;

    return {
      products: rows.map(mapProduct),
      total,
      page,
      pageSize,
      pageCount,
      hasMore: offset + rows.length < total,
    };
  }

  async listAllProducts(): Promise<Product[]> {
    const rows = await this.query('SELECT * FROM products ORDER BY created_at DESC');
    return rows.map(mapProduct);
  }

  async findProduct(id: string): Promise<Product | null> {
    const rows = await this.query('SELECT * FROM products WHERE id = $1 LIMIT 1', [id]);
    return rows[0] ? mapProduct(rows[0]) : null;
  }

  async createProduct(product: Product): Promise<Product> {
    const productName = product.title || '';
    const productSlugValue = productSlug(productName, product.id);
    const rows = await this.query(
      `INSERT INTO products (id, business_id, seller_name, is_official, title, name, slug, description, category, brand, price, original_price, stock, images, rating, reviews_count, sales_count, shipping_origin, shipping_time_days, fulfillment_status, estimated_delivery_days, specifications, is_featured, is_active, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26) RETURNING *`,
      [
        product.id, product.businessId, product.sellerName, product.isOfficial, productName, productName,
        productSlugValue, product.description, product.category, product.brand, product.price,
        product.originalPrice ?? null, product.stock, product.images, product.rating,
        product.reviewsCount, product.salesCount, product.shippingOrigin, product.shippingTimeDays,
        normalizeFulfillmentStatus(product.fulfillmentStatus),
        normalizeEstimatedDeliveryDays(product.estimatedDeliveryDays),
        JSON.stringify(product.specifications || {}), product.isFeatured, product.isActive,
        product.createdAt, product.updatedAt,
      ],
    );
    return mapProduct(rows[0]);
  }

  async updateProduct(id: string, patch: Partial<Product>): Promise<Product | null> {
    const map: Record<string, string> = {
      businessId: 'business_id', sellerName: 'seller_name', isOfficial: 'is_official', title: 'title',
      description: 'description', category: 'category', brand: 'brand', price: 'price',
      originalPrice: 'original_price', stock: 'stock', images: 'images', rating: 'rating',
      reviewsCount: 'reviews_count', salesCount: 'sales_count', shippingOrigin: 'shipping_origin',
      shippingTimeDays: 'shipping_time_days', fulfillmentStatus: 'fulfillment_status',
      estimatedDeliveryDays: 'estimated_delivery_days', specifications: 'specifications',
      isFeatured: 'is_featured', isActive: 'is_active',
    };
    const sets: string[] = [];
    const values: any[] = [];
    for (const [key, column] of Object.entries(map)) {
      const value = (patch as any)[key];
      if (value !== undefined) {
        values.push(
          key === 'fulfillmentStatus'
            ? normalizeFulfillmentStatus(value)
            : key === 'estimatedDeliveryDays'
              ? normalizeEstimatedDeliveryDays(value)
              : key === 'specifications'
                ? JSON.stringify(value || {})
                : key === 'title'
                  ? String(value || '')
                  : value === '' ? null : value,
        );
        sets.push(`${column} = $${values.length}`);
      }
    }
    if (patch.title !== undefined) {
      const title = patch.title || '';
      values.push(title);
      sets.push(`name = $${values.length}`);
      values.push(productSlug(title, id));
      sets.push(`slug = $${values.length}`);
    }
    if (!sets.length) return this.findProduct(id);
    values.push(id);
    const rows = await this.query(
      `UPDATE products SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${values.length} RETURNING *`,
      values,
    );
    return rows[0] ? mapProduct(rows[0]) : null;
  }

  private async removeProductDependencies(client: PoolClient, ids: string[]): Promise<void> {
    if (!ids.length) return;
    const references = await client.query<{ table_schema: string; table_name: string; column_name: string }>(
      `SELECT DISTINCT table_schema, table_name, column_name
       FROM information_schema.columns
       WHERE table_schema = current_schema()
         AND column_name = 'product_id'
         AND table_name <> 'products'
       UNION
       SELECT n.nspname AS table_schema, c.relname AS table_name, a.attname AS column_name
       FROM pg_constraint con
       JOIN pg_class c ON c.oid = con.conrelid
       JOIN pg_namespace n ON n.oid = c.relnamespace
       JOIN LATERAL unnest(con.conkey) AS k(attnum) ON TRUE
       JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = k.attnum
       WHERE con.contype = 'f'
         AND con.confrelid = to_regclass('public.products')
         AND n.nspname = current_schema()
         AND c.relname <> 'products'
         AND array_length(con.conkey, 1) = 1`,
    );
    const quote = (value: string) => `"${value.replace(/"/g, '""')}"`;
    for (const reference of references.rows) {
      await client.query(
        `DELETE FROM ${quote(reference.table_schema)}.${quote(reference.table_name)}
         WHERE ${quote(reference.column_name)}::text = ANY($1::text[])`,
        [ids],
      );
    }
  }

  async deleteProduct(id: string): Promise<boolean> {
    if (!id) return false;
    return this.withTransaction(async client => {
      const existing = await client.query('SELECT id FROM products WHERE id = $1', [id]);
      if (!existing.rows.length) return false;
      await this.removeProductDependencies(client, [id]);
      const deleted = await client.query('DELETE FROM products WHERE id = $1', [id]);
      return (deleted.rowCount ?? 0) > 0;
    });
  }

  async deleteAllProducts(): Promise<number> {
    return this.withTransaction(async client => {
      const current = await client.query<{ id: string }>('SELECT id FROM products');
      const ids = current.rows.map(row => row.id);
      if (!ids.length) return 0;
      await this.removeProductDependencies(client, ids);
      const deleted = await client.query('DELETE FROM products');
      return deleted.rowCount ?? 0;
    });
  }

  async listOrders(query: OrderQuery): Promise<Order[]> {
    const where: string[] = [];
    const values: any[] = [];
    if (query.customerId) {
      values.push(query.customerId);
      where.push(`customer_id = $${values.length}`);
    }
    if (query.businessId) {
      values.push(JSON.stringify([{ businessId: query.businessId }]));
      where.push(`items @> $${values.length}::jsonb`);
    }
    if (query.status) {
      values.push(query.status);
      where.push(`status = $${values.length}`);
    }
    if (query.paymentStatus) {
      values.push(query.paymentStatus);
      where.push(`payment_status = $${values.length}`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await this.query(`SELECT * FROM orders ${whereSql} ORDER BY created_at DESC`, values);
    return rows.map(mapOrder);
  }

  async findOrder(idOrNumber: string): Promise<Order | null> {
    const rows = await this.query('SELECT * FROM orders WHERE id = $1 OR order_number = $1 LIMIT 1', [idOrNumber]);
    return rows[0] ? mapOrder(rows[0]) : null;
  }

  async deleteOrder(id: string): Promise<boolean> {
    return this.withTransaction(async client => {
      const hasOrderItems = await client.query("SELECT to_regclass('public.order_items') AS name");
      if (hasOrderItems.rows[0]?.name) {
        await client.query('DELETE FROM public.order_items WHERE order_id = $1', [id]);
      }
      const result = await client.query('DELETE FROM orders WHERE id = $1', [id]);
      return (result.rowCount || 0) > 0;
    });
  }

  async clearOrders(): Promise<number> {
    return this.withTransaction(async client => {
      const hasOrderItems = await client.query("SELECT to_regclass('public.order_items') AS name");
      if (hasOrderItems.rows[0]?.name) {
        await client.query('DELETE FROM public.order_items');
      }
      const result = await client.query('DELETE FROM orders');
      return result.rowCount || 0;
    });
  }

  async updateOrder(id: string, patch: Partial<Order>): Promise<Order | null> {
    const map: Record<string, string> = {
      status: 'status', paymentStatus: 'payment_status', items: 'items', total: 'total',
      subtotal: 'subtotal', shippingFee: 'shipping_fee', currency: 'currency',
      usdToRwfRate: 'usd_to_rwf_rate', paymentCodes: 'payment_codes',
    };
    const jsonFields = new Set(['items', 'paymentCodes']);
    const sets: string[] = [];
    const values: any[] = [];
    for (const [key, column] of Object.entries(map)) {
      if ((patch as any)[key] !== undefined) {
        values.push(jsonFields.has(key) ? JSON.stringify((patch as any)[key]) : (patch as any)[key]);
        sets.push(`${column} = $${values.length}`);
      }
    }
    if (!sets.length) return this.findOrder(id);
    values.push(id);
    const rows = await this.query(
      `UPDATE orders SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${values.length} RETURNING *`,
      values,
    );
    return rows[0] ? mapOrder(rows[0]) : null;
  }

  async updateOrderItemsForSeller(
    orderId: string,
    businessId: string,
    itemStatus: OrderItem['status'],
    trackingNumber?: string,
  ): Promise<Order | null> {
    return this.withTransaction(async client => {
      const current = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
      if (!current.rows[0]) return null;
      const order = mapOrder(current.rows[0] as Row);
      const items = order.items.map(item => (item.businessId === businessId
        ? { ...item, status: itemStatus, ...(trackingNumber ? { trackingNumber } : {}) }
        : item));
      const allSettled = items.every(item => ['delivered', 'cancelled'].includes(item.status));
      const anyShipped = items.some(item => ['shipped', 'delivered'].includes(item.status));
      const status = (allSettled
        ? (items.every(item => item.status === 'cancelled') ? 'cancelled' : 'delivered')
        : anyShipped ? 'partially_shipped' : itemStatus === 'shipped' ? 'shipped' : 'processing') as Order['status'];
      const updated = await client.query(
        'UPDATE orders SET items = $1, status = $2, updated_at = NOW() WHERE id = $3 RETURNING *',
        [JSON.stringify(items), status, orderId],
      );
      return updated.rows[0] ? mapOrder(updated.rows[0] as Row) : null;
    });
  }

  async placeOrder(order: Order, lines: Array<{ productId: string; quantity: number }>): Promise<Order> {
    return this.withTransaction(async client => {
      for (const line of lines) {
        const result = await client.query('SELECT id, title, stock FROM products WHERE id = $1 FOR UPDATE', [line.productId]);
        const product = result.rows[0];
        if (!product) throw new InsufficientStockError(`Product ${line.productId} not found.`);
        if (product.stock < line.quantity) {
          throw new InsufficientStockError(`Insufficient stock for ${product.title}.`);
        }
        await client.query('UPDATE products SET stock = stock - $1, sales_count = sales_count + $1 WHERE id = $2', [
          line.quantity,
          line.productId,
        ]);
      }
      const inserted = await client.query(
        `INSERT INTO orders (id, order_number, customer_id, customer_name, customer_email, customer_phone, items, subtotal, shipping_fee, total, status, shipping_address, payment_method, payment_status, currency, usd_to_rwf_rate, payment_codes, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) RETURNING *`,
        [
          order.id, order.orderNumber, order.customerId, order.customerName, order.customerEmail,
          order.customerPhone, JSON.stringify(order.items), order.subtotal, order.shippingFee, order.total,
          order.status, JSON.stringify(order.shippingAddress), order.paymentMethod, order.paymentStatus,
          order.currency || 'USD', order.usdToRwfRate || null, JSON.stringify(order.paymentCodes || []),
          order.createdAt, order.updatedAt,
        ],
      );
      return mapOrder(inserted.rows[0]);
    });
  }

  async listChinaRequests(query: ChinaRequestQuery = {}): Promise<ChinaRequest[]> {
    const where: string[] = [];
    const values: any[] = [];
    if (query.userId) {
      values.push(query.userId);
      where.push(`user_id = $${values.length}`);
    }
    if (query.email) {
      values.push(query.email);
      where.push(`LOWER(customer_email) = LOWER($${values.length})`);
    }
    if (query.status) {
      values.push(query.status);
      where.push(`status = $${values.length}`);
    }
    if (query.staffId) {
      values.push(query.staffId);
      where.push(`data->>'assignedStaffId' = $${values.length}`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await this.query(`SELECT * FROM china_requests ${whereSql} ORDER BY created_at DESC`, values);
    return rows.map(mapChinaRequest);
  }

  async findChinaRequest(idOrNumber: string): Promise<ChinaRequest | null> {
    const rows = await this.query('SELECT * FROM china_requests WHERE id = $1 OR request_number = $1 LIMIT 1', [idOrNumber]);
    return rows[0] ? mapChinaRequest(rows[0]) : null;
  }

  async createChinaRequest(request: ChinaRequest): Promise<ChinaRequest> {
    const rows = await this.query(
      `INSERT INTO china_requests (id, request_number, user_id, customer_email, status, data, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [
        request.id, request.requestNumber, request.userId || null, request.customerEmail,
        request.status, JSON.stringify(request), request.createdAt, request.updatedAt,
      ],
    );
    return mapChinaRequest(rows[0]);
  }

  async updateChinaRequest(id: string, patch: Partial<ChinaRequest>): Promise<ChinaRequest | null> {
    return this.withTransaction(async client => {
      const current = await client.query('SELECT * FROM china_requests WHERE id = $1 FOR UPDATE', [id]);
      if (!current.rows[0]) return null;
      const existing = mapChinaRequest(current.rows[0] as Row);
      const merged = { ...existing, ...patch } as ChinaRequest;
      const updated = await client.query(
        `UPDATE china_requests SET status = $1, data = $2, updated_at = NOW() WHERE id = $3 RETURNING *`,
        [merged.status, JSON.stringify(merged), id],
      );
      return updated.rows[0] ? mapChinaRequest(updated.rows[0] as Row) : null;
    });
  }

  async listShippingOrders(): Promise<ShippingOrder[]> {
    const rows = await this.query('SELECT * FROM shipping_orders ORDER BY created_at DESC');
    return rows.map(mapShippingOrder);
  }

  async findShippingOrder(id: string): Promise<ShippingOrder | null> {
    const rows = await this.query('SELECT * FROM shipping_orders WHERE id = $1 LIMIT 1', [id]);
    return rows[0] ? mapShippingOrder(rows[0]) : null;
  }

  async findShippingOrderByTracking(trackingNumber: string): Promise<ShippingOrder | null> {
    const rows = await this.query('SELECT * FROM shipping_orders WHERE UPPER(tracking_number) = UPPER($1) LIMIT 1', [trackingNumber]);
    return rows[0] ? mapShippingOrder(rows[0]) : null;
  }

  async createShippingOrder(shipment: ShippingOrder): Promise<ShippingOrder> {
    const rows = await this.query(
      'INSERT INTO shipping_orders (id, tracking_number, status, data) VALUES ($1,$2,$3,$4) RETURNING *',
      [shipment.id, shipment.trackingNumber, shipment.status, JSON.stringify(shipment)],
    );
    return mapShippingOrder(rows[0]);
  }

  async updateShippingOrder(id: string, patch: Partial<ShippingOrder>): Promise<ShippingOrder | null> {
    return this.withTransaction(async client => {
      const current = await client.query('SELECT * FROM shipping_orders WHERE id = $1 FOR UPDATE', [id]);
      if (!current.rows[0]) return null;
      const existing = mapShippingOrder(current.rows[0] as Row);
      const merged = { ...existing, ...patch } as ShippingOrder;
      const updated = await client.query(
        'UPDATE shipping_orders SET status = $1, data = $2, updated_at = NOW() WHERE id = $3 RETURNING *',
        [merged.status, JSON.stringify(merged), id],
      );
      return updated.rows[0] ? mapShippingOrder(updated.rows[0] as Row) : null;
    });
  }

  async clearShippingOrders(): Promise<void> {
    await this.query('DELETE FROM shipping_orders');
  }

  async addActivityLog(log: AdminActivityLog): Promise<void> {
    await this.query(
      `INSERT INTO activity_logs (id, actor_id, actor_name, actor_role, action, target_type, target_id, details, timestamp)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [log.id, log.actorId, log.actorName, log.actorRole, log.action, log.targetType, log.targetId || null, log.details, log.timestamp],
    );
  }

  async listActivityLogs(limit: number): Promise<AdminActivityLog[]> {
    const rows = await this.query('SELECT * FROM activity_logs ORDER BY timestamp DESC LIMIT $1', [limit]);
    return rows.map(mapActivityLog);
  }

  async clearActivityLogs(): Promise<number> {
    const rows = await this.query('DELETE FROM activity_logs RETURNING id');
    return rows.length;
  }

  async createNotification(notification: NotificationItem): Promise<NotificationItem> {
    const rows = await this.query(
      `INSERT INTO notifications (id, user_id, title, message, type, link, read, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [
        notification.id, notification.userId, notification.title, notification.message,
        notification.type, notification.link || null, notification.read, notification.createdAt,
      ],
    );
    return mapNotification(rows[0]);
  }

  async listNotifications(userId: string): Promise<NotificationItem[]> {
    const rows = await this.query('SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100', [userId]);
    return rows.map(mapNotification);
  }

  async markNotificationRead(id: string, userId: string): Promise<boolean> {
    const rows = await this.query('UPDATE notifications SET read = TRUE WHERE id = $1 AND user_id = $2 RETURNING id', [id, userId]);
    return rows.length > 0;
  }

  async recordEmail(email: EmailRecord): Promise<void> {
    await this.query(
      'INSERT INTO emails (id, recipient, subject, purpose, html, sent_at, status) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [email.id, email.to, email.subject, email.purpose, email.html, email.sentAt, email.status],
    );
  }

  async listEmails(limit: number): Promise<EmailRecord[]> {
    const rows = await this.query('SELECT * FROM emails ORDER BY sent_at DESC LIMIT $1', [limit]);
    return rows.map(mapEmail);
  }

  async clearEmails(): Promise<number> {
    const rows = await this.query('DELETE FROM emails RETURNING id');
    return rows.length;
  }

  async nextCounter(name: string, startAt = 1): Promise<number> {
    const rows = await this.query<{ value: string }>(
      `INSERT INTO counters (name, value) VALUES ($1, $2)
       ON CONFLICT (name) DO UPDATE SET value = counters.value + 1
       RETURNING value`,
      [name, startAt],
    );
    return Number(rows[0].value);
  }

  async createMedia(media: MediaRecord): Promise<void> {
    await this.query(
      'INSERT INTO media (id, mime, data, created_at) VALUES ($1,$2,$3,$4) ON CONFLICT (id) DO NOTHING',
      [media.id, media.mime, media.data, new Date(media.createdAt)],
    );
  }

  async findMedia(id: string): Promise<MediaRecord | null> {
    const rows = await this.query('SELECT * FROM media WHERE id = $1 LIMIT 1', [id]);
    if (!rows[0]) return null;
    return {
      id: rows[0].id,
      mime: rows[0].mime,
      data: rows[0].data,
      createdAt: new Date(rows[0].created_at).getTime(),
    };
  }
}
