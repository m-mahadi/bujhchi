import type {
  ProductType,
  PurchaseType,
  StudentProductType,
  TeacherProductType,
  TeacherPurchaseType,
} from "../payments";

// Price book v1 — teacher products. Source of truth:
// design/04-business-model-and-credits.md (Tk values; integer paisa = Tk * 100).
//
// Versioned and frozen: every order snapshots the *active* version at creation.
// When v2 ships, in-flight v1 orders complete at v1 prices and new orders use v2.
// Never mutate v1 entries — add a v2.ts instead.

export const PRICE_BOOK_VERSION_V1 = "v1" as const;

export interface PriceBookEntry {
  product_type: ProductType;
  purchase_type: PurchaseType;
  /** List price in integer paisa (Tk * 100). */
  list_price_paisa: number;
  /** Answer-check credits granted on fulfillment. 0 for paper packs. */
  granted_credits: number;
  /** Validity window in days: 30 plan/paper-pack, 90 for top-up lots. */
  validity_days: number;
  /** Papers granted on fulfillment. Set for paper packs only. */
  papers_total?: number;
  /** Human label sent to the gateway (product_name). */
  product_name: string;
  /** Gateway product_category. */
  product_category: string;
}

export const PRICE_BOOK_V1: Record<TeacherProductType, PriceBookEntry> = {
  plan_monthly: {
    product_type: "plan_monthly",
    purchase_type: "teacher_plan",
    list_price_paisa: 200_000, // Tk 2,000
    granted_credits: 500, // included monthly credits
    validity_days: 30,
    product_name: "Bujhchi 30-day teacher plan",
    product_category: "plan",
  },
  topup_500: {
    product_type: "topup_500",
    purchase_type: "teacher_topup",
    list_price_paisa: 100_000, // Tk 1,000
    granted_credits: 500,
    validity_days: 90,
    product_name: "Bujhchi top-up 500 credits",
    product_category: "credits",
  },
  topup_1500: {
    product_type: "topup_1500",
    purchase_type: "teacher_topup",
    list_price_paisa: 270_000, // Tk 2,700
    granted_credits: 1_500,
    validity_days: 90,
    product_name: "Bujhchi top-up 1500 credits",
    product_category: "credits",
  },
  topup_3000: {
    product_type: "topup_3000",
    purchase_type: "teacher_topup",
    list_price_paisa: 510_000, // Tk 5,100
    granted_credits: 3_000,
    validity_days: 90,
    product_name: "Bujhchi top-up 3000 credits",
    product_category: "credits",
  },
  topup_5000: {
    product_type: "topup_5000",
    purchase_type: "teacher_topup",
    list_price_paisa: 800_000, // Tk 8,000
    granted_credits: 5_000,
    validity_days: 90,
    product_name: "Bujhchi top-up 5000 credits",
    product_category: "credits",
  },
};

// Price book v1 — student paper packs. Source of truth:
// design/04 "Student paper packs": 3 -> Tk 399, 5 -> Tk 599, 10 -> Tk 999;
// unused-pack expiry 30 days. No bundled credits (granted_credits: 0).
export const PRICE_BOOK_STUDENT_V1: Record<StudentProductType, PriceBookEntry> = {
  paper_pack_3: {
    product_type: "paper_pack_3",
    purchase_type: "student_paper_pack",
    list_price_paisa: 39_900, // Tk 399
    granted_credits: 0,
    validity_days: 30,
    papers_total: 3,
    product_name: "Bujhchi paper pack — 3 papers",
    product_category: "paper_pack",
  },
  paper_pack_5: {
    product_type: "paper_pack_5",
    purchase_type: "student_paper_pack",
    list_price_paisa: 59_900, // Tk 599
    granted_credits: 0,
    validity_days: 30,
    papers_total: 5,
    product_name: "Bujhchi paper pack — 5 papers",
    product_category: "paper_pack",
  },
  paper_pack_10: {
    product_type: "paper_pack_10",
    purchase_type: "student_paper_pack",
    list_price_paisa: 99_900, // Tk 999
    granted_credits: 0,
    validity_days: 30,
    papers_total: 10,
    product_name: "Bujhchi paper pack — 10 papers",
    product_category: "paper_pack",
  },
};
