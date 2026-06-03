import type { Database } from "@bujhchi/db";
import type { CreditChecker, CreditCheckResult } from "@bujhchi/types";
import type { SupabaseClient } from "@supabase/supabase-js";

import { createServiceClient, type ServiceClient } from "./client";

export interface GrantCreditsInput {
  teacher_id: string;
  amount: number;
  origin: "included" | "topup" | "admin_grant";
  purchase_order_id?: string;
  teacher_plan_period_id?: string;
  expires_at?: string | null;
}

export interface GrantCreditsResult {
  credit_lot_id: string;
  remaining_amount: number;
}

export interface SpendCreditsInput {
  teacher_id: string;
  amount: number;
  run_id: string;
}

export interface SpendCreditsResult {
  success: boolean;
  remaining_total: number;
}

// API origin -> DB credit_lots.origin (CHECK is included/topup/admin_granted).
function mapOrigin(
  origin: GrantCreditsInput["origin"],
): "included" | "topup" | "admin_granted" {
  return origin === "admin_grant" ? "admin_granted" : origin;
}

async function grantCreditsWith(
  client: SupabaseClient<Database>,
  input: GrantCreditsInput,
): Promise<GrantCreditsResult> {
  const { data, error } = await client.rpc("grant_credit_lot", {
    p_teacher_id: input.teacher_id,
    p_amount: input.amount,
    p_origin: mapOrigin(input.origin),
    p_purchase_order_id: input.purchase_order_id ?? undefined,
    p_teacher_plan_period_id: input.teacher_plan_period_id ?? undefined,
    p_expires_at: input.expires_at ?? undefined,
  });

  if (error) {
    throw error;
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    throw new Error("grant_credit_lot returned no row");
  }

  return {
    credit_lot_id: row.credit_lot_id,
    remaining_amount: row.remaining_amount,
  };
}

async function spendCreditsWith(
  client: SupabaseClient<Database>,
  input: SpendCreditsInput,
): Promise<SpendCreditsResult> {
  const { data, error } = await client.rpc("spend_credits", {
    p_teacher_id: input.teacher_id,
    p_amount: input.amount,
    p_run_id: input.run_id,
  });

  if (error) {
    throw error;
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    throw new Error("spend_credits returned no row");
  }

  return {
    success: row.success,
    remaining_total: row.remaining_total,
  };
}

/**
 * Factory binding the credit writers to an injected service client (hermetic
 * tests). The top-level grantCredits/spendCredits delegate here with an
 * env-built client.
 */
export function createCredits(client: SupabaseClient<Database>): {
  grantCredits: typeof grantCredits;
  spendCredits: typeof spendCredits;
} {
  return {
    grantCredits: (input: GrantCreditsInput) => grantCreditsWith(client, input),
    spendCredits: (input: SpendCreditsInput) => spendCreditsWith(client, input),
  };
}

export async function grantCredits(
  input: GrantCreditsInput,
): Promise<GrantCreditsResult> {
  return grantCreditsWith(createServiceClient(), input);
}

export async function spendCredits(
  input: SpendCreditsInput,
): Promise<SpendCreditsResult> {
  return spendCreditsWith(createServiceClient(), input);
}

/**
 * Real CreditChecker over live plan + lot state. Read-only:
 *   - inactive_plan: no active plan period (status='active', started_at<=now<expires_at)
 *   - insufficient: active plan but sum(remaining) over active, non-expired lots < required
 *   - ok: otherwise (required=0 with an active plan is ok)
 */
export function createRealCreditChecker(
  client: SupabaseClient<Database>,
): CreditChecker {
  return async (
    teacher_id: string,
    required: number,
  ): Promise<CreditCheckResult> => {
    const nowIso = new Date().toISOString();

    const { data: planRows, error: planError } = await client
      .from("teacher_plan_periods")
      .select("id")
      .eq("teacher_id", teacher_id)
      .eq("status", "active")
      .lte("started_at", nowIso)
      .gt("expires_at", nowIso)
      .limit(1);

    if (planError) {
      throw planError;
    }

    if (!planRows || planRows.length === 0) {
      return "inactive_plan";
    }

    const { data: lotRows, error: lotError } = await client
      .from("credit_lots")
      .select("remaining_amount")
      .eq("teacher_id", teacher_id)
      .eq("status", "active")
      .gt("expires_at", nowIso);

    if (lotError) {
      throw lotError;
    }

    const total = (lotRows ?? []).reduce(
      (sum, lot) => sum + (lot.remaining_amount ?? 0),
      0,
    );

    if (total < required) {
      return "insufficient";
    }

    return "ok";
  };
}

export const realCreditChecker: CreditChecker = (teacher_id, required) =>
  createRealCreditChecker(createServiceClient())(teacher_id, required);

export type { ServiceClient };
