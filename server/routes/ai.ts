import { GoogleGenAI } from '@google/genai';
import { Router } from 'express';
import type {
  ChinaRequest,
  SourcingAssistantResponse,
  SourcingAssistantState,
  SourcingAssistantStep,
  SourcingAssistantSummary,
} from '../../src/types.js';
import { config } from '../config.js';
import { getStore, type UserRecord } from '../db/index.js';
import { logActivity } from '../middleware.js';
import { clientKey, newId, writeRateLimiter } from '../security.js';
import { sendEmail } from '../services/email.js';
import { chinaRequestEmailTemplate } from '../services/email-templates.js';
import { asyncHandler, EMAIL_REGEX, normalizeEmail, toNumber } from './helpers.js';

const router = Router();

const STEPS: SourcingAssistantStep[] = [
  'product', 'quantity', 'budget_shipping', 'contact_name_email', 'contact_phone_delivery', 'review', 'submitted',
];

let geminiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI | null {
  if (!config.isGeminiConfigured || !config.geminiApiKey) return null;
  if (!geminiClient) geminiClient = new GoogleGenAI({ apiKey: config.geminiApiKey });
  return geminiClient;
}

function stripFences(value: string): string {
  return value.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
}

function isEnglish(value: string): boolean {
  return !/[\u0400-\u04FF\u0600-\u06FF\u0900-\u097F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF\u0E00-\u0E7F]/.test(value);
}

async function polishMessages(messages: string[], state: SourcingAssistantState): Promise<string[]> {
  const client = getGeminiClient();
  if (!client || !config.geminiPolishEnabled || messages.length === 0) return messages;
  const prompt = [
    'Polish these short English chat replies for a friendly product sourcing assistant.',
    'Return ONLY a JSON array of strings with the same length as INPUT.',
    'Keep every fact, number, name, email and request reference exactly as written.',
    'Never add new questions or details, and never reply in any language other than English.',
    `CURRENT STEP: ${state.step}`,
    `INPUT: ${JSON.stringify(messages)}`,
  ].join('\n');
  try {
    const response = await client.models.generateContent({
      model: config.geminiModel,
      contents: prompt,
      config: {
        temperature: 0.2,
        maxOutputTokens: 150,
        abortSignal: AbortSignal.timeout(3000),
      },
    });
    const parsed = JSON.parse(stripFences(String(response.text || '').trim()));
    if (
      Array.isArray(parsed)
      && parsed.length === messages.length
      && parsed.every(item => typeof item === 'string' && item.trim() && isEnglish(String(item)))
    ) {
      return parsed.map(item => String(item).trim());
    }
  } catch (error) {
    console.warn('[ai-assistant] reply polish skipped:', (error as Error).message);
  }
  return messages;
}

function safeText(value: unknown, max = 300): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function rawMessage(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\r/g, '').trim().slice(0, 2000) : '';
}

function initialState(user?: UserRecord | null): SourcingAssistantState {
  const email = normalizeEmail(user?.email);
  const phone = safeText(user?.phone, 80);
  return {
    step: 'product',
    ...(safeText(user?.name, 100) ? { customerName: safeText(user?.name, 100) } : {}),
    ...(EMAIL_REGEX.test(email) ? { customerEmail: email } : {}),
    ...(phone ? { customerPhone: phone } : {}),
  };
}

function sanitizeState(value: unknown): SourcingAssistantState {
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const step = STEPS.includes(raw.step as SourcingAssistantStep) ? raw.step as SourcingAssistantStep : 'product';
  const email = normalizeEmail(raw.customerEmail);
  const quantity = Math.floor(toNumber(raw.quantity, 0));
  const referenceUrl = safeText(raw.referenceUrl, 500);
  const shippingMethod = raw.shippingMethod === 'air' || raw.shippingMethod === 'sea' ? raw.shippingMethod : undefined;
  return {
    step,
    ...(safeText(raw.productName, 140) ? { productName: safeText(raw.productName, 140) } : {}),
    ...(safeText(raw.specifications, 500) ? { specifications: safeText(raw.specifications, 500) } : {}),
    ...(quantity > 0 && quantity <= 1_000_000 ? { quantity } : {}),
    ...(/^https?:\/\//i.test(referenceUrl) ? { referenceUrl } : {}),
    ...(safeText(raw.budget, 120) ? { budget: safeText(raw.budget, 120) } : {}),
    ...(shippingMethod ? { shippingMethod } : {}),
    ...(safeText(raw.customerName, 100) ? { customerName: safeText(raw.customerName, 100) } : {}),
    ...(EMAIL_REGEX.test(email) ? { customerEmail: email } : {}),
    ...(safeText(raw.customerPhone, 80) ? { customerPhone: safeText(raw.customerPhone, 80) } : {}),
    ...(safeText(raw.deliveryLocation, 200) ? { deliveryLocation: safeText(raw.deliveryLocation, 200) } : {}),
    ...(safeText(raw.submittedRequestNumber, 80) ? { submittedRequestNumber: safeText(raw.submittedRequestNumber, 80) } : {}),
    ...(safeText(raw.submittedRequestId, 80) ? { submittedRequestId: safeText(raw.submittedRequestId, 80) } : {}),
  };
}

function extractEmail(input: string): string {
  const match = input.match(/[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+/);
  const email = normalizeEmail(match?.[0] || '');
  return EMAIL_REGEX.test(email) ? email.slice(0, 254) : '';
}

function extractPhone(input: string): string {
  const candidates = input.match(/\+?\d[\d\s().-]{7,}\d/g) || [];
  for (const candidate of candidates) {
    const digits = candidate.replace(/\D/g, '');
    if (digits.length >= 8 && digits.length <= 15) {
      return candidate.trim().replace(/[()]/g, '').slice(0, 60);
    }
  }
  return '';
}

function extractQuantity(input: string): number | undefined {
  const withUnit = input.match(/\b(\d{1,7})\s*(?:pcs|pc|pieces|piece|units?|sets?|boxes|box)\b/i);
  const withLabel = input.match(/\b(?:quantity|qty)\D{0,12}(\d{1,7})\b/i);
  const match = withUnit || withLabel || input.match(/\b(\d{1,7})\b/);
  if (!match) return undefined;
  const parsed = Number(match[1]);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 1_000_000 ? parsed : undefined;
}

function extractUrl(input: string): string {
  const match = input.match(/https?:\/\/[^\s,;]+/i);
  return match ? match[0].slice(0, 500) : '';
}

function extractShipping(input: string): 'air' | 'sea' | undefined {
  const sea = /\b(sea|ocean|water)\b/i.test(input);
  const air = /\b(air|flight|express|courier)\b/i.test(input);
  if (sea && !air) return 'sea';
  if (air && !sea) return 'air';
  return undefined;
}

function extractBudget(input: string): string {
  const normalized = input.trim();
  if (/\b(not sure|no budget|any budget|flexible|open)\b/i.test(normalized)) return 'Not sure yet';
  const match = normalized.match(/\b(?:frw|rwf)\s*\d[\d,]*(?:\.\d+)?\s?[km]?\b/i)
    || normalized.match(/\b\d[\d,]*(?:\.\d+)?\s?[km]?\s?(?:frw|rwf)\b/i)
    || normalized.match(/\b\d[\d,]*(?:\.\d+)?\s?[km]?\b/i);
  if (!match) return '';
  const prefix = normalized.match(/^(?:under|below|around|about|up to|budget(?: is)?|max(?:imum)?)\s+/i)?.[0] || '';
  return safeText(`${prefix}${match[0]}`, 120).replace(/[,.\s]+$/, '');
}

function extractName(input: string, email: string): string {
  let cleaned = email ? input.replace(email, ' ') : input;
  cleaned = cleaned.replace(/^(?:hello|hi|hey|dear)\s+/i, '');
  cleaned = cleaned.replace(/^(?:my name is|my name's|i am|i'm|name is|name:|this is)\s+/i, '');
  cleaned = cleaned.replace(/\b(?:email|e-mail|phone|whatsapp|number)\b[\s\S]*$/i, '');
  cleaned = cleaned.split(/\n|,|;|\band\s+/i)[0] || '';
  return safeText(cleaned, 100);
}

function extractDelivery(input: string, phone: string): string {
  let cleaned = phone ? input.replace(phone, ' ') : input;
  cleaned = cleaned.replace(/^(?:my\s+)?(?:phone|whatsapp|mobile|number)\s*[:\-]?\s*/i, '');
  cleaned = cleaned.replace(/^(?:deliver(?:y)?\s+to|delivery\s+location|delivery\s+address|ship\s+to|location)\s*[:\-]?\s*/i, '');
  cleaned = cleaned.replace(/\b(?:phone|whatsapp|mobile)\b[\s\S]*$/i, '');
  return safeText(cleaned.split(/\n|\band\s+/i)[0] || '', 200).replace(/^[,\s]+|[,\s]+$/g, '');
}

function splitProduct(input: string): { name: string; specifications: string } {
  const cleaned = input
    .replace(/^(?:hello|hi|hey|please|i need|i want|we need|i am looking for|i'm looking for|looking for|can you (?:find|source)|help me source|source)\s+/i, '')
    .trim();
  const parts = cleaned.split(/\n|[,;]|\s+-\s+|\s+with\s+/i).map(part => safeText(part, 140)).filter(Boolean);
  const name = parts[0] || '';
  let specifications = parts.slice(1).join(' · ').slice(0, 500);
  const specMatch = cleaned.match(/\b(?:specs?|specifications?|details?)\s*[:\-]\s*([\s\S]+)$/i);
  if (specMatch) specifications = safeText(specMatch[1], 500);
  return { name: safeText(name, 140), specifications };
}

function acknowledge(state: SourcingAssistantState): string {
  const parts: string[] = [];
  if (state.productName) parts.push(state.productName);
  if (state.quantity) parts.push(`${state.quantity} units`);
  if (state.budget) parts.push(`budget ${state.budget}`);
  if (state.shippingMethod) parts.push(state.shippingMethod === 'air' ? 'air freight' : 'sea freight');
  if (state.customerName) parts.push(state.customerName);
  if (state.deliveryLocation) parts.push(`delivery to ${state.deliveryLocation}`);
  return parts.length ? `Got it — ${parts.join(', ')}. ` : '';
}

function advance(state: SourcingAssistantState): SourcingAssistantState {
  if (!state.productName) return { ...state, step: 'product' };
  if (!state.quantity) return { ...state, step: 'quantity' };
  if (!state.budget || !state.shippingMethod) return { ...state, step: 'budget_shipping' };
  if (!state.customerName || !state.customerEmail) return { ...state, step: 'contact_name_email' };
  if (!state.customerPhone || !state.deliveryLocation) return { ...state, step: 'contact_phone_delivery' };
  return { ...state, step: 'review' };
}

function summaryFromState(state: SourcingAssistantState): SourcingAssistantSummary | undefined {
  if (
    !state.productName
    || !state.quantity
    || !state.budget
    || !state.shippingMethod
    || !state.customerName
    || !state.customerEmail
    || !state.customerPhone
    || !state.deliveryLocation
  ) {
    return undefined;
  }
  return {
    productName: state.productName,
    specifications: state.specifications,
    quantity: state.quantity,
    referenceUrl: state.referenceUrl,
    budget: state.budget,
    shippingMethod: state.shippingMethod,
    customerName: state.customerName,
    customerEmail: state.customerEmail,
    customerPhone: state.customerPhone,
    deliveryLocation: state.deliveryLocation,
  };
}

function isConfirmation(input: string): boolean {
  return !/\b(not|no|don't|cancel|change|edit)\b/i.test(input)
    && /\b(confirm|submit|proceed|yes|looks good|that'?s correct|correct)\b/i.test(input);
}

function applyCorrection(state: SourcingAssistantState, input: string): boolean {
  const lower = input.toLowerCase();
  let changed = false;
  if (/\b(product|item|name)\b/.test(lower)) {
    const parsed = splitProduct(input.replace(/^(?:change|edit|update)\s+(?:the\s+)?(?:product|item|name)\s*(?:to|name)?\s*/i, ''));
    if (parsed.name) {
      state.productName = parsed.name;
      if (parsed.specifications) state.specifications = parsed.specifications;
      changed = true;
    }
  }
  if (/\b(quantity|units|qty)\b/.test(lower)) {
    const quantity = extractQuantity(input);
    if (quantity) {
      state.quantity = quantity;
      changed = true;
    }
  }
  if (/\bbudget\b/.test(lower)) {
    const budget = extractBudget(input);
    if (budget) {
      state.budget = budget;
      changed = true;
    }
  }
  if (/\b(shipping|freight|air|sea)\b/.test(lower)) {
    const shipping = extractShipping(input);
    if (shipping) {
      state.shippingMethod = shipping;
      changed = true;
    }
  }
  if (/\bemail\b/.test(lower)) {
    const email = extractEmail(input);
    if (email) {
      state.customerEmail = email;
      changed = true;
    }
  }
  if (/\b(phone|whatsapp|mobile)\b/.test(lower)) {
    const phone = extractPhone(input);
    if (phone) {
      state.customerPhone = phone;
      changed = true;
    }
  }
  if (/\b(deliver|delivery|address|location|city|country)\b/.test(lower)) {
    const delivery = extractDelivery(input, '');
    if (delivery) {
      state.deliveryLocation = delivery;
      changed = true;
    }
  }
  return changed;
}

function capturePotentialFields(state: SourcingAssistantState, input: string): void {
  const email = extractEmail(input);
  if (email && !state.customerEmail) state.customerEmail = email;
  if (!state.customerName && /\b(?:my name is|my name's|name is|name:|i am|i'm)\b/i.test(input)) {
    const name = extractName(input, email);
    if (name.length > 1) state.customerName = name;
  }
  if (!state.quantity && /\b(?:quantity|qty|\d+\s*(?:pcs|pc|pieces|piece|units?|sets?|boxes|box))\b/i.test(input)) {
    const quantity = extractQuantity(input);
    if (quantity) state.quantity = quantity;
  }
  if (!state.referenceUrl) {
    const url = extractUrl(input);
    if (url) state.referenceUrl = url;
  }
  if (!state.budget && /\b(?:budget|under|below|around|about|max|maximum|frw|rwf)\b/i.test(input)) {
    const budget = extractBudget(input);
    if (budget) state.budget = budget;
  }
  if (!state.shippingMethod) {
    const shipping = extractShipping(input);
    if (shipping) state.shippingMethod = shipping;
  }
  if (!state.customerPhone && /\b(?:phone|whatsapp|mobile|\+\d)/i.test(input)) {
    const phone = extractPhone(input);
    if (phone) state.customerPhone = phone;
  }
  if (!state.deliveryLocation && /\b(?:deliver|delivery|ship to|location|address|kigali|rwanda)\b/i.test(input)) {
    const delivery = extractDelivery(input, state.customerPhone || '');
    if (delivery && !extractEmail(delivery) && !extractPhone(delivery)) state.deliveryLocation = delivery;
  }
}

interface TurnResult {
  state: SourcingAssistantState;
  messages: string[];
  quickReplies: string[];
  summary?: SourcingAssistantSummary;
  submit: boolean;
}

function greeting(user?: UserRecord | null): string {
  const firstName = safeText(user?.name, 100).split(' ')[0];
  const lead = firstName ? `Hi ${firstName}!` : 'Hi!';
  return `${lead} I'm the Bonfils sourcing assistant. I'll guide you in 3 quick steps: product, budget & shipping, then contact & delivery. I'll keep everything in English.`;
}

function handleTurn(current: SourcingAssistantState, message: string, user?: UserRecord | null): TurnResult {
  const state = { ...current };
  const messages: string[] = [];
  let quickReplies: string[] = [];

  if (!message) {
    return {
      state,
      messages: [greeting(user)],
      quickReplies: ['Bluetooth speaker', 'Office chair', 'Kids bicycle'],
      submit: false,
    };
  }

  if (state.step === 'submitted') {
    if (/\b(new|another|restart|start)\b/i.test(message)) {
      const fresh = initialState(user);
      return {
        state: fresh,
        messages: [`${greeting(user)} What product should we source first?`],
        quickReplies: ['Bluetooth speaker', 'Office chair', 'Kids bicycle'],
        submit: false,
      };
    }
    return {
      state,
      messages: [`Request ${state.submittedRequestNumber || 'your request'} is already submitted. Say "start a new request" when you're ready.`],
      quickReplies: ['Start a new request'],
      submit: false,
    };
  }

  capturePotentialFields(state, message);

  switch (state.step) {
    case 'product': {
      const parsed = splitProduct(message);
      const url = extractUrl(message);
      const quantity = extractQuantity(message);
      if (parsed.name) state.productName = parsed.name;
      if (parsed.specifications) state.specifications = parsed.specifications;
      if (url) state.referenceUrl = url;
      if (quantity && !state.quantity) state.quantity = quantity;
      if (!state.productName) {
        messages.push("Let's start with the product. What would you like us to source from China?");
        quickReplies = ['Bluetooth speaker', 'Office chair', 'Kids bicycle'];
      } else {
        messages.push(`${acknowledge(state)}Nice. How many units do you need? A reference link is optional.`);
        quickReplies = ['50 units', '100 units', 'I have a link'];
      }
      break;
    }
    case 'quantity': {
      const quantity = extractQuantity(message);
      const url = extractUrl(message);
      if (quantity) state.quantity = quantity;
      if (url) state.referenceUrl = url;
      if (!state.quantity) {
        messages.push('Please tell me the quantity in units, for example 50.');
        quickReplies = ['50 units', '100 units', '500 units'];
      } else {
        messages.push(`${acknowledge(state)}Next, what target budget do you have in mind, and do you prefer air freight or sea freight?`);
        quickReplies = ['Under 675,000 FRW', '675,000 - 2,025,000 FRW', 'Air freight', 'Sea freight'];
      }
      break;
    }
    case 'budget_shipping': {
      const budget = extractBudget(message);
      const shipping = extractShipping(message);
      if (budget) state.budget = budget;
      if (shipping) state.shippingMethod = shipping;
      if (!state.budget && !state.shippingMethod) {
        messages.push('What target budget should we work with, and would you prefer air freight or sea freight?');
        quickReplies = ['Under 675,000 FRW', '675,000 - 2,025,000 FRW', 'Not sure yet', 'Air freight', 'Sea freight'];
      } else if (!state.budget) {
        messages.push(`${state.shippingMethod === 'sea' ? 'Sea freight' : 'Air freight'} noted. What target budget should we work with?`);
        quickReplies = ['Under 675,000 FRW', '675,000 - 2,025,000 FRW', 'Not sure yet'];
      } else if (!state.shippingMethod) {
        messages.push(`${acknowledge(state)}Should we use air freight or sea freight?`);
        quickReplies = ['Air freight', 'Sea freight'];
      } else {
        messages.push(`${acknowledge(state)}Great. What is your full name and email address?`);
        quickReplies = [];
      }
      break;
    }
    case 'contact_name_email': {
      const email = extractEmail(message);
      const name = extractName(message, email);
      if (email) state.customerEmail = email;
      if (name) state.customerName = name;
      if (!state.customerName && !state.customerEmail) {
        messages.push('Please share your full name and email address so we can send the confirmation.');
      } else if (!state.customerName) {
        messages.push('Thanks. What is your full name?');
      } else if (!state.customerEmail) {
        messages.push(`${state.customerName}, what is your email address for the confirmation?`);
      } else {
        messages.push(`${acknowledge(state)}Thanks. Please share your Phone/WhatsApp number and delivery location (city and country).`);
      }
      break;
    }
    case 'contact_phone_delivery': {
      const phone = extractPhone(message);
      const delivery = extractDelivery(message, phone);
      if (phone) state.customerPhone = phone;
      if (delivery) state.deliveryLocation = delivery;
      if (!state.customerPhone && !state.deliveryLocation) {
        messages.push('Please share your Phone/WhatsApp number and where the goods should be delivered.');
        quickReplies = ['+250 795 708 460, Kigali, Rwanda'];
      } else if (!state.customerPhone) {
        messages.push('What Phone/WhatsApp number can our sourcing team use?');
        quickReplies = ['+250 795 708 460'];
      } else if (!state.deliveryLocation) {
        messages.push('Which city and country should we deliver to?');
        quickReplies = ['Kigali, Rwanda'];
      } else {
        messages.push(`${acknowledge(state)}All set. Please review the summary below and confirm when ready.`);
      }
      break;
    }
    case 'review': {
      if (isConfirmation(message)) {
        return {
          state,
          messages: ['Confirmed. Saving your sourcing request now...'],
          quickReplies: [],
          summary: summaryFromState(state),
          submit: true,
        };
      }
      const corrected = applyCorrection(state, message);
      if (corrected) {
        messages.push(`${acknowledge(state)}Updated. Please confirm when ready.`);
      } else {
        messages.push('Almost done. Tap Confirm & Submit Request, or tell me what to change.');
      }
      quickReplies = ['Confirm & Submit Request', 'Change quantity', 'Change shipping method'];
      break;
    }
  }

  const advanced = advance(state);
  const summary = advanced.step === 'review' ? summaryFromState(advanced) : undefined;
  return { state: advanced, messages, quickReplies, summary, submit: false };
}

function numericBudget(value?: string): number | undefined {
  if (!value) return undefined;
  const match = value.replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*([km])?/i);
  if (!match) return undefined;
  const base = Number(match[1]);
  const multiplier = match[2]?.toLowerCase() === 'k' ? 1000 : match[2]?.toLowerCase() === 'm' ? 1_000_000 : 1;
  return Number.isFinite(base) ? base * multiplier : undefined;
}

async function persistRequest(
  state: SourcingAssistantState,
  user?: UserRecord | null,
): Promise<ChinaRequest> {
  const summary = summaryFromState(state);
  const email = normalizeEmail(summary?.customerEmail);
  if (
    !summary
    || !summary.productName.trim()
    || !Number.isInteger(summary.quantity)
    || summary.quantity < 1
    || !summary.budget.trim()
    || !summary.shippingMethod
    || !summary.customerName.trim()
    || !EMAIL_REGEX.test(email)
    || !summary.customerPhone.trim()
    || !summary.deliveryLocation.trim()
  ) {
    throw Object.assign(new Error('Please complete all sourcing details with a valid email before submitting.'), { status: 400 });
  }

  const store = getStore();
  const sequence = await store.nextCounter('china-request', 100);
  const now = new Date().toISOString();
  const deliveryParts = summary.deliveryLocation.split(',').map(part => safeText(part, 100)).filter(Boolean);
  const city = deliveryParts[0] || 'Kigali';
  const country = deliveryParts.slice(1).join(', ') || 'Rwanda';
  const description = [
    summary.specifications ? `Specifications: ${summary.specifications}` : '',
    `Target budget: ${summary.budget}`,
    summary.referenceUrl ? `Reference: ${summary.referenceUrl}` : '',
    `Delivery location: ${summary.deliveryLocation}`,
  ].filter(Boolean).join('\n');

  const request: ChinaRequest = {
    id: newId('CR'),
    requestNumber: `BFS-CHINA-${new Date().getFullYear()}-${String(sequence).padStart(6, '0')}`,
    userId: user?.id,
    source: 'ai_assistant',
    productName: summary.productName,
    description,
    category: 'General',
    quantity: summary.quantity,
    estimatedBudget: numericBudget(summary.budget),
    targetBudget: summary.budget,
    images: [],
    referenceUrl: summary.referenceUrl,
    customerName: summary.customerName,
    customerEmail: email,
    customerPhone: summary.customerPhone,
    whatsapp: summary.customerPhone,
    country,
    city,
    deliveryAddress: summary.deliveryLocation,
    preferredContactMethod: 'whatsapp',
    shippingMethod: summary.shippingMethod,
    maxWaitingTime: summary.shippingMethod === 'sea' ? '45_days' : '30_days',
    urgency: 'normal',
    destination: summary.deliveryLocation,
    instructions: 'Prepared by the Bonfils AI Sourcing Assistant.',
    status: 'REQUEST_RECEIVED',
    statusHistory: [{
      status: 'REQUEST_RECEIVED',
      note: 'Request registered by the AI sourcing assistant.',
      updatedBy: 'AI Assistant',
      timestamp: now,
    }],
    createdAt: now,
    updatedAt: now,
  };

  const created = await store.createChinaRequest(request);
  void logActivity({
    actor: user ?? null,
    action: 'CHINA_REQUEST_CREATED',
    targetType: 'china_request',
    targetId: created.id,
    details: `AI assistant saved sourcing request ${created.requestNumber} for "${created.productName}".`,
  }).catch(error => console.warn('[ai-assistant] activity log skipped:', (error as Error).message));
  void sendEmail({
    to: created.customerEmail,
    subject: `BONFILS STORE - Sourcing request ${created.requestNumber} received`,
    purpose: 'china_request',
    html: chinaRequestEmailTemplate(created),
  }).catch(error => console.warn('[ai-assistant] confirmation email scheduled:', (error as Error).message));
  return created;
}

function buildResponse(
  state: SourcingAssistantState,
  messages: string[],
  quickReplies: string[],
  summary?: SourcingAssistantSummary,
  request?: ChinaRequest,
  submit = false,
): SourcingAssistantResponse {
  return {
    success: true,
    message: messages[messages.length - 1] || '',
    messages,
    state,
    quickReplies,
    ...(summary ? { summary } : {}),
    ...(request ? { request } : {}),
    ...(submit ? { submit: true } : {}),
  };
}

router.post('/sourcing-assistant', asyncHandler(async (req, res) => {
  const limiter = writeRateLimiter.check(`ai-assistant:${clientKey(req)}`);
  if (!limiter.allowed) {
    return res.status(429).json({ error: 'Too many assistant messages. Please wait a moment and try again.' });
  }

  const body = req.body || {};
  const action = ['start', 'reset', 'submit', 'message'].includes(body.action) ? body.action : 'message';
  const user = req.user as UserRecord | undefined;
  let state = action === 'start' || action === 'reset' ? initialState(user) : sanitizeState(body.state);

  if (action === 'submit') {
    const request = await persistRequest(state, user);
    const submitted: SourcingAssistantState = {
      ...state,
      step: 'submitted',
      submittedRequestNumber: request.requestNumber,
      submittedRequestId: request.id,
    };
    const messages = [
      `Request ${request.requestNumber} is saved (Request ID ${request.id}). A confirmation email will be sent to ${request.customerEmail}. Our sourcing team will follow up within 24-48 hours.`,
    ];
    return res.json(buildResponse(submitted, messages, [], undefined, request));
  }

  const message = rawMessage(body.message);
  const turn = handleTurn(state, message, user);
  state = turn.state;
  const messages = state.step === 'submitted' ? turn.messages : await polishMessages(turn.messages, state);
  return res.json(buildResponse(state, messages, turn.quickReplies, turn.summary, undefined, turn.submit));
}));

export default router;
