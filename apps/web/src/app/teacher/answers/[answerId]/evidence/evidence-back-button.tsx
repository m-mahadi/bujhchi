"use client";

import { useRouter } from "next/navigation";

export function EvidenceBackButton() {
  const router = useRouter();

  return (
    <button type="button" className="teacher-page-backlink" onClick={() => router.back()}>
      Back to results
    </button>
  );
}
