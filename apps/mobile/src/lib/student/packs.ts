// The student's own paper packs, read directly via RLS ("students select own
// paper packs"). Used by Profile (balance), Paywall (balance), and History
// (receipts).

import type { ApiResult } from "../api/client";
import { getSupabaseClient } from "../supabase/client";

export interface PaperPack {
  id: string;
  papers_purchased: number;
  papers_remaining: number;
  purchased_at: string;
  expires_at: string;
  status: string;
}

export async function fetchMyPaperPacksResult(): Promise<ApiResult<PaperPack[]>> {
  const client = getSupabaseClient();
  const result = await client
    .from("paper_packs")
    .select("id, papers_purchased, papers_remaining, purchased_at, expires_at, status")
    .order("purchased_at", { ascending: false })
    .limit(50);
  if (result.error) {
    return {
      ok: false,
      code: result.error.code ?? "PAPER_PACKS_LOAD_FAILED",
      message: result.error.message || "Couldn't load your paper packs. Try again.",
    };
  }
  return { ok: true, data: (result.data ?? []) as PaperPack[] };
}

export async function fetchMyPaperPacks(): Promise<PaperPack[]> {
  const result = await fetchMyPaperPacksResult();
  return result.ok ? result.data : [];
}

export interface PackSummary {
  papersRemaining: number;
  /** ISO date of the soonest expiry among packs that still hold papers. */
  nextExpiry: string | null;
}

export function summarizePacks(packs: PaperPack[], now = Date.now()): PackSummary {
  const usable = packs.filter(
    (p) => p.status === "active" && p.papers_remaining > 0 && Date.parse(p.expires_at) > now,
  );
  const papersRemaining = usable.reduce((sum, p) => sum + p.papers_remaining, 0);
  const nextExpiry =
    usable.length > 0
      ? usable.map((p) => p.expires_at).sort((a, b) => Date.parse(a) - Date.parse(b))[0]!
      : null;
  return { papersRemaining, nextExpiry };
}
