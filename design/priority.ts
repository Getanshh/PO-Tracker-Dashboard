/**
 * DOCK — the priority model.
 *
 * This is the one module to build first. Every visual decision in the
 * design language exists to render its output: the three hues, the type
 * weights, the sort order, the shape of a PO row.
 *
 * Two inputs, deliberately kept separate so either can be filtered on
 * without the other contaminating it:
 *
 *   URGENCY    — the clock, plus blocking gates.  Rides colour + the Life Rail.
 *   IMPORTANCE — money at risk.                   Rides type size + weight.
 *
 * Overrides are evaluated BEFORE the score. An expired unserviced PO is a
 * breach whether it was worth ₹8K or ₹8L; scoring it would let a small one
 * slip into amber, which is the exact failure this product exists to prevent.
 */

export type Band = 'breach' | 'act' | 'track' | 'settled';
export type Channel = 'Quick Commerce' | 'Modern Trade';

/** Terminal statuses drop out of triage entirely. */
const TERMINAL: ReadonlySet<string> = new Set(['Paid', 'Closed', 'Cancelled']);

/** Sort order for bands. Lower rank surfaces first. */
export const BAND_RANK: Readonly<Record<Band, number>> = {
  breach: 0,
  act: 1,
  track: 2,
  settled: 3,
};

/** Quick commerce SLAs are tighter and fill-rate penalties bite harder. */
const CHANNEL_WEIGHT: Readonly<Record<Channel, number>> = {
  'Quick Commerce': 1.15,
  'Modern Trade': 1.0,
};

/** Above this, a PO is simply "as important as it gets". */
const VALUE_SATURATION = 150_000;

/** Fill rate below this is a penalty risk, especially in quick commerce. */
export const FILL_RATE_FLOOR = 0.9;

/** Payment ageing beyond this many days needs chasing. */
export const AGEING_LIMIT_DAYS = 45;

export interface PoInput {
  poNumber: string;
  channel: Channel;
  /** Σ (po_qty × rate_applied) across line items. */
  value: number;
  poDate: Date;
  poExpiry: Date;
  status: string;
  grnDate?: Date | null;
  appointmentDate?: Date | null;
  /** True when any line failed to map to an internal_code. */
  hasUnresolvedLine?: boolean;
  /** Σaccepted / Σpo_qty. Undefined until a GRN exists. */
  fillRate?: number | null;
  /** invoice_date → payment_received_date, or → today while unpaid. */
  paymentAgeingDays?: number | null;
}

export interface Priority {
  band: Band;
  /** 0–100. Advisory once an override has fired. */
  score: number;
  urgency: number;
  importance: number;
  /** Days until expiry. Negative once past. */
  daysLeft: number;
  /** 0–1. Drives the Life Rail's fill height. */
  consumed: number;
  /** Discrete tier, used only to pick the type treatment. */
  tier: 'A' | 'B' | 'C';
  /** Why an override fired, for the chip label. Null when scored. */
  reason: string | null;
}

const DAY = 86_400_000;

function daysBetween(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / DAY);
}

/**
 * Urgency from the expiry clock, plus additive gates.
 * The gates encode "this PO cannot progress", which is a different
 * problem from "this PO is running out of time" — both raise urgency.
 */
export function urgencyScore(po: PoInput, today: Date): number {
  const daysLeft = daysBetween(today, po.poExpiry);
  const serviced = Boolean(po.grnDate);

  let base: number;
  if (daysLeft < 0 && !serviced) base = 100;
  else if (daysLeft === 0) base = 96;
  else if (daysLeft <= 2) base = 88;
  else if (daysLeft <= 5) base = 65;
  else if (daysLeft <= 10) base = 40;
  else base = 20;

  if (!po.appointmentDate && daysLeft <= 5 && !serviced) base += 15;
  if (po.hasUnresolvedLine) base += 20;
  if (po.grnDate == null && po.status === 'Dispatched') base += 10;
  if ((po.paymentAgeingDays ?? 0) > AGEING_LIMIT_DAYS) base += 10;

  return Math.min(100, base);
}

/**
 * Importance is continuous, not banded.
 *
 * An earlier draft scored this in three tiers and it was wrong twice over:
 * it threw away the difference between a ₹26K and a ₹99K PO, and on the
 * triage matrix it stacked every PO onto three horizontal lines so marks
 * collided. Tiers survive only for the type treatment, where the steps
 * genuinely have to be discrete.
 */
export function importanceScore(po: PoInput): number {
  const weight = CHANNEL_WEIGHT[po.channel] ?? 1.0;
  return Math.min(100, (100 * po.value) / VALUE_SATURATION * weight);
}

export function valueTier(value: number): 'A' | 'B' | 'C' {
  if (value >= 100_000) return 'A';
  if (value >= 25_000) return 'B';
  return 'C';
}

/** Fraction of the PO's life already spent. Drives the Life Rail. */
export function consumedFraction(po: PoInput, today: Date): number {
  const span = po.poExpiry.getTime() - po.poDate.getTime();
  if (span <= 0) return 1;
  const spent = today.getTime() - po.poDate.getTime();
  return Math.max(0, Math.min(1, spent / span));
}

export function computePriority(po: PoInput, today: Date = new Date()): Priority {
  const urgency = urgencyScore(po, today);
  const importance = importanceScore(po);
  const score = 0.65 * urgency + 0.35 * importance;
  const daysLeft = daysBetween(today, po.poExpiry);

  const shell = {
    score,
    urgency,
    importance,
    daysLeft,
    consumed: consumedFraction(po, today),
    tier: valueTier(po.value),
  };

  // ---- Overrides, in order. These beat the score. ----
  if (TERMINAL.has(po.status)) {
    return { ...shell, band: 'settled', reason: null };
  }
  if (daysLeft < 0 && !po.grnDate) {
    return { ...shell, band: 'breach', reason: `${Math.abs(daysLeft)}d over, no GRN` };
  }
  if (po.hasUnresolvedLine) {
    return { ...shell, band: 'act', reason: 'unresolved line' };
  }
  if ((po.paymentAgeingDays ?? 0) > AGEING_LIMIT_DAYS) {
    return { ...shell, band: 'act', reason: `${po.paymentAgeingDays}d ageing` };
  }
  if (po.fillRate != null && po.fillRate < FILL_RATE_FLOOR && !TERMINAL.has(po.status)) {
    return { ...shell, band: 'act', reason: `${(po.fillRate * 100).toFixed(0)}% fill` };
  }

  // ---- Otherwise, score it. ----
  return { ...shell, band: score >= 70 ? 'act' : 'track', reason: null };
}

/**
 * Band rank first, then score descending — an override always outranks a
 * raw score. This is the default sort for every PO list in the product.
 */
export function byPriority(a: Priority, b: Priority): number {
  return BAND_RANK[a.band] - BAND_RANK[b.band] || b.score - a.score;
}

/** The chip label. An override carries its reason so the row self-explains. */
export function bandLabel(p: Priority): string {
  if (p.band === 'settled') return 'Settled';
  const word = p.band === 'breach' ? 'Breach' : p.band === 'act' ? 'Act now' : 'On track';
  if (p.reason) return `${word} · ${p.reason}`;
  return `${word} · ${p.daysLeft < 0 ? `${Math.abs(p.daysLeft)}d over` : `${p.daysLeft}d left`}`;
}

/* ============================================================
   Money & quantity formatting — Indian grouping throughout.
   Never mix compact and full in the same view: a tile reading
   ₹4.28L beside one reading ₹428,000 makes the reader do
   arithmetic to compare two numbers of the same size.
   ============================================================ */

/** Compact. KPI tiles, hero figures, PO row values. */
export function inrCompact(v: number): string {
  if (v >= 10_000_000) return `₹${(v / 10_000_000).toFixed(2)}Cr`;
  if (v >= 100_000) return `₹${(v / 100_000).toFixed(2)}L`;
  if (v >= 1_000) return `₹${(v / 1_000).toFixed(1)}K`;
  return `₹${v}`;
}

/** Full, Indian grouping. Line items, invoices, any table cell. */
export function inrFull(v: number, decimals = 2): string {
  return `₹${v.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function qty(n: number, uom = 'pcs'): string {
  return `${n.toLocaleString('en-IN')} ${uom}`;
}

/* ============================================================
   Rate resolution — from the build brief, §5.
   rate_override → rate_card[internal_code|format] → sku_master.base_rate
   ============================================================ */

export interface RateContext {
  rateOverride?: number | null;
  rateCard?: number | null;
  baseRate: number;
}

export function rateApplied(ctx: RateContext): number {
  return ctx.rateOverride ?? ctx.rateCard ?? ctx.baseRate;
}

export function lineValue(poQty: number, ctx: RateContext): number {
  return poQty * rateApplied(ctx);
}

export function rejectedQty(received: number, accepted: number): number {
  return Math.max(0, received - accepted);
}

export function shortQty(poQty: number, accepted: number): number {
  return Math.max(0, poQty - accepted);
}

/** PO-level fill rate is Σaccepted / Σpo_qty, not a mean of line rates. */
export function fillRate(totalAccepted: number, totalPoQty: number): number | null {
  if (totalPoQty <= 0) return null;
  return totalAccepted / totalPoQty;
}
