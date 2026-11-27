export type UserRole = 'customer' | 'seller' | 'staff' | 'super_admin';

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  country: string;
  city: string;
  roles: UserRole[];
  accountType: 'customer' | 'seller' | 'both';
  isVerified: boolean;
  status: 'active' | 'disabled';
  createdAt: string;
  businessId?: string;
}

export interface Business {
  id: string;
  ownerId: string;
  name: string;
  type: 'official' | 'external';
  description: string;
  phone: string;
  email: string;
  country: string;
  city: string;
  rating: number;
  reviewsCount: number;
  totalProducts: number;
  totalSales: number;
  isVerified: boolean;
  status: 'active' | 'suspended';
  shippingTerms: string;
  momoPayCode?: string;
  airtelMoneyCode?: string;
  bankName?: string;
  bankAccountName?: string;
  bankAccountNumber?: string;
  whatsappNumber?: string;
  createdAt: string;
}

export const DEFAULT_USD_TO_RWF_RATE = 1350;
export const CURRENCY_CODE = 'FRW';

export function normalizeUsdToRwfRate(value: unknown): number {
  const raw = typeof value === 'number' ? value : Number(String(value ?? '').replace(/,/g, '').trim());
  if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_USD_TO_RWF_RATE;
  return Math.min(1_000_000, Math.round(raw * 100) / 100);
}

let displayRate = DEFAULT_USD_TO_RWF_RATE;
const frwNumberFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

export function setDisplayRate(value: unknown): void {
  displayRate = normalizeUsdToRwfRate(value);
}

export function getDisplayRate(): number {
  return displayRate;
}

export interface AppSettings {
  usdToRwfRate: number;
  updatedAt: string;
}

export function normalizeAppSettings(value: unknown): AppSettings {
  const raw = value && typeof value === 'object'
    ? value as { usdToRwfRate?: unknown; updatedAt?: unknown }
    : {};
  return {
    usdToRwfRate: normalizeUsdToRwfRate(raw.usdToRwfRate),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
  };
}

export function formatFrw(usdAmount: number, rate: number = displayRate): string {
  const safeAmount = Number.isFinite(usdAmount) ? usdAmount : 0;
  const converted = Math.round(safeAmount * normalizeUsdToRwfRate(rate));
  return `${frwNumberFormat.format(converted)} ${CURRENCY_CODE}`;
}

export function usdToFrw(usdAmount: number, rate: number = displayRate): number {
  const safeAmount = Number.isFinite(usdAmount) ? usdAmount : 0;
  return Math.round(safeAmount * normalizeUsdToRwfRate(rate));
}

export function frwToUsd(frwAmount: number, rate: number = displayRate): number {
  const safeAmount = Number.isFinite(frwAmount) ? frwAmount : 0;
  return safeAmount / normalizeUsdToRwfRate(rate);
}

export function displayBudget(value?: string | number): string {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value === 'number') return formatFrw(value);
  const cleaned = String(value)
    .replace(/\$/g, '')
    .replace(/\bUSD\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return /\bFRW\b/i.test(cleaned) ? cleaned : `${cleaned} ${CURRENCY_CODE}`;
}

export function whatsappLink(number: string, message = 'Hi'): string {
  const digits = String(number || '').replace(/\D/g, '');
  return digits ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}` : '';
}

export interface SellerPaymentInfo {
  businessId: string;
  sellerName: string;
  momoPayCode: string;
  airtelMoneyCode: string;
  bankName: string;
  bankAccountName: string;
  bankAccountNumber: string;
  whatsappNumber: string;
}

export type ProductFulfillmentStatus = 'available_now' | 'requires_shipping_import';

export function normalizeFulfillmentStatus(value: unknown): ProductFulfillmentStatus {
  return value === 'requires_shipping_import' ? 'requires_shipping_import' : 'available_now';
}

export function normalizeEstimatedDeliveryDays(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const days = Number(value);
  return Number.isFinite(days) && days > 0 ? Math.min(365, Math.floor(days)) : null;
}

export function fulfillmentStatusLabel(status: ProductFulfillmentStatus | undefined): string {
  return status === 'requires_shipping_import' ? 'Requires Shipping / Import' : 'Available Now';
}

export interface Product {
  id: string;
  businessId: string;
  sellerName: string;
  isOfficial: boolean;
  title: string;
  description: string;
  category: string;
  brand: string;
  price: number;
  originalPrice?: number | null;
  stock: number;
  images: string[];
  rating: number;
  reviewsCount: number;
  salesCount: number;
  shippingOrigin: string;
  shippingTimeDays: string;
  fulfillmentStatus: ProductFulfillmentStatus;
  estimatedDeliveryDays?: number | null;
  specifications: Record<string, string>;
  isFeatured: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  image?: string;
  icon?: string;
  description?: string;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  productCount?: number;
}

export interface CartItem {
  product: Product;
  quantity: number;
  selectedColor?: string;
  selectedSize?: string;
}

export interface OrderItem {
  id: string;
  productId: string;
  productTitle: string;
  productImage: string;
  businessId: string;
  sellerName: string;
  price: number;
  quantity: number;
  status: 'pending' | 'processing' | 'shipped' | 'delivered' | 'cancelled';
  trackingNumber?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  items: OrderItem[];
  subtotal: number;
  shippingFee: number;
  total: number;
  status: 'pending' | 'processing' | 'partially_shipped' | 'shipped' | 'delivered' | 'cancelled';
  shippingAddress: {
    fullName: string;
    phone: string;
    street: string;
    city: string;
    country: string;
    notes?: string;
  };
  paymentMethod: 'card' | 'momo_pay' | 'airtel_money' | 'mobile_money' | 'bank_transfer' | 'cash_on_delivery';
  paymentStatus: 'paid' | 'pending';
  currency?: 'FRW';
  usdToRwfRate?: number;
  paymentCodes?: SellerPaymentInfo[];
  createdAt: string;
  updatedAt: string;
}

export type ChinaRequestStatus =
  | 'REQUEST_RECEIVED'
  | 'UNDER_REVIEW'
  | 'CONTACTING_CUSTOMER'
  | 'PRODUCT_SEARCHING'
  | 'SUPPLIER_FOUND'
  | 'PRICE_NEGOTIATION'
  | 'CUSTOMER_CONFIRMATION'
  | 'PAYMENT_PENDING'
  | 'PURCHASED'
  | 'SHIPPING'
  | 'IN_TRANSIT'
  | 'ARRIVED'
  | 'DELIVERED'
  | 'CANCELLED';

export interface Quotation {
  id: string;
  requestId: string;
  productCost: number;
  chinaLocalShipping: number;
  internationalShipping: number;
  serviceFee: number;
  total: number;
  currency: string;
  notes: string;
  validUntil: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt: string;
}

export interface ChinaRequest {
  id: string;
  requestNumber: string; // e.g. BFS-CHINA-2026-000125
  userId?: string;
  source?: 'form' | 'ai_assistant';
  // Product info
  productName: string;
  description: string;
  category: string;
  quantity: number;
  preferredBrand?: string;
  modelNumber?: string;
  color?: string;
  size?: string;
  specifications?: string;
  estimatedBudget?: number;
  targetBudget?: string;
  images: string[];
  referenceUrl?: string;
  // Customer info
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  whatsapp?: string;
  country: string;
  city: string;
  deliveryAddress: string;
  preferredContactMethod: 'email' | 'whatsapp' | 'phone';
  // Shipping preferences
  shippingMethod: 'air' | 'sea' | 'express';
  maxWaitingTime: '15_days' | '30_days' | '45_days' | 'more_than_45_days';
  preferredDeliveryPeriod?: string;
  urgency: 'normal' | 'urgent';
  destination: string;
  instructions?: string;
  // Sourcing workflow
  status: ChinaRequestStatus;
  assignedStaffId?: string;
  assignedStaffName?: string;
  quotation?: Quotation;
  carrier?: string;
  trackingNumber?: string;
  supplierNotes?: string;
  statusHistory: Array<{
    status: ChinaRequestStatus;
    note: string;
    updatedBy: string;
    timestamp: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export type SourcingAssistantStep =
  | 'product'
  | 'quantity'
  | 'budget_shipping'
  | 'contact_name_email'
  | 'contact_phone_delivery'
  | 'review'
  | 'submitted';

export interface SourcingAssistantState {
  step: SourcingAssistantStep;
  productName?: string;
  specifications?: string;
  quantity?: number;
  referenceUrl?: string;
  budget?: string;
  shippingMethod?: 'air' | 'sea';
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  deliveryLocation?: string;
  submittedRequestNumber?: string;
  submittedRequestId?: string;
}

export interface SourcingAssistantSummary {
  productName: string;
  specifications?: string;
  quantity: number;
  referenceUrl?: string;
  budget: string;
  shippingMethod: 'air' | 'sea';
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  deliveryLocation: string;
}

export interface SourcingAssistantResponse {
  success: boolean;
  message: string;
  messages: string[];
  state: SourcingAssistantState;
  quickReplies: string[];
  summary?: SourcingAssistantSummary;
  request?: ChinaRequest;
  submit?: boolean;
  error?: string;
}

export interface ShippingOrder {
  id: string;
  trackingNumber: string;
  carrier: string;
  method: 'air' | 'sea' | 'express';
  origin: string;
  destination: string;
  recipientName: string;
  recipientPhone: string;
  currentStage: 1 | 2 | 3 | 4 | 5; // 1: China Supplier, 2: China Warehouse, 3: Int'l Shipping, 4: Destination Country, 5: Customer Delivered
  estimatedDelivery: string;
  status: 'in_transit' | 'customs_clearance' | 'out_for_delivery' | 'delivered';
  checkpoints: Array<{
    title: string;
    location: string;
    description: string;
    date: string;
    completed: boolean;
  }>;
}

export interface AdminActivityLog {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  targetType: 'user' | 'product' | 'order' | 'china_request' | 'quotation' | 'seller' | 'auth' | 'category' | 'shipping' | 'system';
  targetId?: string;
  details: string;
  timestamp: string;
}

export interface EmailRecord {
  id: string;
  to: string;
  subject: string;
  purpose: 'registration_otp' | 'login_otp' | 'password_reset_otp' | 'admin_otp' | 'china_request' | 'quotation_ready' | 'order_confirmation' | 'shipping_update';
  html: string;
  sentAt: string;
  status: 'sent' | 'delivered' | 'failed';
}

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'order' | 'china_request' | 'quotation' | 'system' | 'product';
  link?: string;
  read: boolean;
  createdAt: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
  hasMore: boolean;
}

export interface AdminStats {
  totalUsers: number;
  totalCustomers: number;
  totalSellers: number;
  totalStaff: number;
  totalSuperAdmins: number;
  totalBusinesses: number;
  totalProducts: number;
  activeProducts: number;
  featuredProducts: number;
  outOfStockProducts: number;
  totalCategories: number;
  totalOrders: number;
  totalRevenue: number;
  pendingOrders: number;
  chinaRequestsCount: number;
  activeChinaRequests: number;
  activeShipments: number;
  paidRevenue: number;
  pendingPaymentOrders: number;
  lowStockProducts: number;
  latestOrders: Order[];
  topProducts: Product[];
  monthlyRevenue: Array<{ month: string; revenue: number; orders: number }>;
  categoryBreakdown: Array<{ name: string; count: number }>;
}
