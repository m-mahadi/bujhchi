import { z } from "zod";

import type { FieldError } from "./auth";

// Block 32 — teacher purchase order + SSLCOMMERZ checkout init contracts.
// The client only ever picks a product_type. The server resolves the price from
// the version-controlled price book and snapshots it into the order; the client
// can never set the amount. No money moves here — Block 33's webhook marks paid.

export type TeacherProductType =
  | "plan_monthly"
  | "topup_500"
  | "topup_1500"
  | "topup_3000"
  | "topup_5000";

export const TEACHER_PRODUCT_TYPES: readonly TeacherProductType[] = [
  "plan_monthly",
  "topup_500",
  "topup_1500",
  "topup_3000",
  "topup_5000",
] as const;

// Block 41 — student paper packs (3/5/10 papers). Bought via the same order/
// checkout endpoints; fulfillment creates a paper_packs row instead of a credit lot.
export type StudentProductType =
  | "paper_pack_3"
  | "paper_pack_5"
  | "paper_pack_10";

export const STUDENT_PRODUCT_TYPES: readonly StudentProductType[] = [
  "paper_pack_3",
  "paper_pack_5",
  "paper_pack_10",
] as const;

export type ProductType = TeacherProductType | StudentProductType;

// Maps the granular API product_type onto the coarse purchase_orders.purchase_type
// CHECK domain ('teacher_plan' | 'teacher_topup' | 'student_paper_pack').
export type TeacherPurchaseType = "teacher_plan" | "teacher_topup";
export type StudentPurchaseType = "student_paper_pack";
export type PurchaseType = TeacherPurchaseType | StudentPurchaseType;

// Who paid for a paper pack. Only meaningful for paper packs; 'external' still
// leaves the student as the beneficiary (Block 41 records it, no distinct behavior).
export type PayerType = "self" | "external";

export type OrderChannel = "web" | "android_app" | "ios_app";

// Frozen at creation time into purchase_orders.item_snapshot. Fulfillment (Block 33/41)
// must read pricing/credits/validity/papers from this snapshot, never from live config.
export interface OrderItemSnapshot {
  price_book_version: string;
  product_type: ProductType;
  purchase_type: PurchaseType;
  list_price_paisa: number;
  discount_amount_paisa: number;
  net_price_paisa: number;
  granted_credits: number;
  validity_days: number;
  /** Set for paper packs (N papers); absent for teacher products. */
  papers_total?: number;
  /** Set for paper packs; absent for teacher products. */
  payer_type?: PayerType;
  channel: OrderChannel;
}

export interface CreateOrderRequest {
  product_type: ProductType;
  /** Paper-pack only; default 'self'. Validated when present, ignored for teacher products. */
  payer_type?: PayerType;
}

export interface CreateOrderResponse {
  order_id: string;
  product_type: ProductType;
  amount_paisa: number;
  currency: "BDT";
  price_book_version: string;
  granted_credits: number;
  /** N for paper packs, null for teacher products. */
  papers_total: number | null;
  validity_days: number;
  validity_window_days: number | null;
  discount_code: string | null;
  discount_amount_paisa: number;
  channel: OrderChannel;
  status: "pending";
  expires_at: string;
}

export interface CheckoutInitiatedResponse {
  payment_attempt_id: string;
  redirect_url: string;
}

// product_type is parsed as a free string (not a zod enum) so an unknown value
// resolves to a domain-specific INVALID_PRODUCT_TYPE at the price-book lookup,
// rather than a generic VALIDATION_FAILED. payer_type, when present, must be a
// valid enum (a bad value -> VALIDATION_FAILED). `.strip()` drops any tampered
// amount fields a client might attach.
export type CreateOrderParseResult =
  | { success: true; data: { product_type: string; payer_type?: PayerType } }
  | { success: false; details: FieldError[] };

const createOrderSchema = z
  .object({
    product_type: z.string().min(1).max(64),
    payer_type: z.enum(["self", "external"]).optional(),
  })
  .strip();

function toFieldErrors(error: z.ZodError): FieldError[] {
  return error.issues.map((issue) => ({
    field: issue.path.join(".") || "body",
    code: issue.code,
    message: issue.message,
  }));
}

export function parseCreateOrderRequest(input: unknown): CreateOrderParseResult {
  const result = createOrderSchema.safeParse(input);
  if (!result.success) {
    return { success: false, details: toFieldErrors(result.error) };
  }
  return { success: true, data: result.data };
}

export function isTeacherProductType(value: string): value is TeacherProductType {
  return (TEACHER_PRODUCT_TYPES as readonly string[]).includes(value);
}

export function isStudentProductType(value: string): value is StudentProductType {
  return (STUDENT_PRODUCT_TYPES as readonly string[]).includes(value);
}

// Which role a product belongs to. Accepts either the granular product_type or
// the coarse purchase_type so callers can role-gate from whichever they hold.
export function productBeneficiaryRole(
  value: ProductType | PurchaseType,
): "teacher" | "student" {
  if (
    value === "student_paper_pack" ||
    (STUDENT_PRODUCT_TYPES as readonly string[]).includes(value)
  ) {
    return "student";
  }
  return "teacher";
}
