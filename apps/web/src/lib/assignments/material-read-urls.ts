import {
  ASSIGNMENT_MARK_SCHEME_BUCKET,
  ASSIGNMENT_QUESTION_PAPER_BUCKET,
} from "@bujhchi/contracts";
import type { MaterialReadUrlsResponse } from "@bujhchi/contracts";

import { createServiceSupabaseClient } from "../api/supabase";
import type { OwnedAssignmentRow } from "./assignment-ownership";

export const MATERIAL_READ_URL_TTL_SECONDS = 120;

export async function createAssignmentMaterialReadUrls(
  assignment: OwnedAssignmentRow,
): Promise<
  | { ok: true; body: MaterialReadUrlsResponse }
  | { ok: false; code: "MATERIAL_NOT_READY" | "STORAGE_READ_URL_FAILED" }
> {
  if (!assignment.qp_storage_path || !assignment.ms_storage_path) {
    return { ok: false, code: "MATERIAL_NOT_READY" };
  }

  const service = createServiceSupabaseClient();

  const [qp, ms] = await Promise.all([
    service.storage
      .from(ASSIGNMENT_QUESTION_PAPER_BUCKET)
      .createSignedUrl(assignment.qp_storage_path, MATERIAL_READ_URL_TTL_SECONDS),
    service.storage
      .from(ASSIGNMENT_MARK_SCHEME_BUCKET)
      .createSignedUrl(assignment.ms_storage_path, MATERIAL_READ_URL_TTL_SECONDS),
  ]);

  if (qp.error || !qp.data?.signedUrl || ms.error || !ms.data?.signedUrl) {
    return { ok: false, code: "STORAGE_READ_URL_FAILED" };
  }

  return {
    ok: true,
    body: {
      assignment_id: assignment.id,
      question_paper: {
        signed_url: qp.data.signedUrl,
        expires_in_seconds: MATERIAL_READ_URL_TTL_SECONDS,
      },
      mark_scheme: {
        signed_url: ms.data.signedUrl,
        expires_in_seconds: MATERIAL_READ_URL_TTL_SECONDS,
      },
    },
  };
}
