export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
  retryAfterSeconds?: number;
}

interface BucketState {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, BucketState>();

export function checkRateLimit(
  bucket: string,
  key: string,
  limit: number,
  windowMs: number,
): RateLimitResult {
  const now = Date.now();
  const mapKey = `${bucket}:${key}`;
  const existing = buckets.get(mapKey);
  const state =
    existing && existing.resetAt > now
      ? existing
      : { count: 0, resetAt: now + windowMs };

  state.count += 1;
  buckets.set(mapKey, state);

  const remaining = Math.max(0, limit - state.count);
  const retryAfterSeconds = Math.max(1, Math.ceil((state.resetAt - now) / 1000));

  return {
    allowed: state.count <= limit,
    limit,
    remaining,
    resetAt: state.resetAt,
    ...(state.count > limit ? { retryAfterSeconds } : {}),
  };
}

export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  return {
    "X-RateLimit-Limit": String(result.limit),
    "X-RateLimit-Remaining": String(result.remaining),
    "X-RateLimit-Reset": String(Math.ceil(result.resetAt / 1000)),
  };
}
