// Answer evidence viewer (Block 31).
//
// One short-lived signed URL for a single answer image (page). The viewer
// requests one per page. The signed URL expires in 120s (matches the Block 25
// upload TTL); fetching it after expiry returns 403 from storage.
export interface SignedEvidenceUrlResponse {
  signed_url: string;
  page_order: number;
}
