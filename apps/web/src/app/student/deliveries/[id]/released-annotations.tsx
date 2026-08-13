"use client";

import type { AnswerAnnotation } from "@bujhchi/contracts";
import { useEffect, useState } from "react";

import { AnswerAnnotationLayer } from "../../../../components/answer-annotation-layer";
import { createBrowserSupabaseClient } from "../../../../lib/supabase/browser";

export function ReleasedAnnotations({ imageIds, annotations }: { imageIds: string[]; annotations: AnswerAnnotation[] }) {
  const [urls, setUrls] = useState<string[]>([]);
  const imageIdsKey = imageIds.join(",");
  useEffect(() => {
    let live = true;
    void (async () => {
      const token = (await createBrowserSupabaseClient().auth.getSession()).data.session?.access_token ?? "";
      const next = await Promise.all((imageIdsKey ? imageIdsKey.split(",") : []).map(async (id) => {
        const response = await fetch(`/api/v1/evidence/answer-images/${id}`, { headers: { Authorization: `Bearer ${token}` } });
        return response.ok ? ((await response.json()) as { signed_url: string }).signed_url : "";
      }));
      if (live) setUrls(next.filter(Boolean));
    })();
    return () => { live = false; };
  }, [imageIdsKey]);
  if (!annotations.length || !urls.length) return null;
  return <div className="released-annotations"><strong>Teacher annotations</strong>{urls.map((url, page) => <AnswerAnnotationLayer key={url} src={url} alt={`Annotated answer page ${page + 1}`} page={page} annotations={annotations} />)}</div>;
}
