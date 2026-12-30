import type { Request, RequestHandler, Response } from "express";

type Bucket = { count: number; resetAt: number };
export type RateLimitDecision = { allowed: boolean; remaining: number; resetAt: number; retryAfterSeconds: number };

const DEFAULT_MAX_BUCKETS = 10_000;

export class FixedWindowRateLimiter {
  private readonly buckets = new Map<string, Bucket>();
  private operations = 0;

  constructor(private readonly maxBuckets = DEFAULT_MAX_BUCKETS) {
    if (!Number.isInteger(maxBuckets) || maxBuckets < 1) throw new RangeError("The rate limiter must keep at least one bucket.");
  }

  consume(scope: string, identity: string, limit: number, windowMs: number, now = Date.now()): RateLimitDecision {
    if (!Number.isInteger(limit) || limit < 1 || !Number.isFinite(windowMs) || windowMs < 1) {
      throw new RangeError("Rate limits must have a positive integer limit and positive window.");
    }
    const key = `${scope}\u001f${identity || "unknown"}`;
    let bucket = this.buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      if (bucket) this.buckets.delete(key);
      else if (this.buckets.size >= this.maxBuckets) this.evictOldest();
      bucket = { count: 0, resetAt: now + windowMs };
      this.buckets.set(key, bucket);
    } else {
      // Refresh insertion order to make the first Map entry the least-recently-used.
      this.buckets.delete(key);
      this.buckets.set(key, bucket);
    }

    this.operations += 1;
    if (this.operations % 64 === 0) this.prune(now);

    if (bucket.count >= limit) {
      return {
        allowed: false,
        remaining: 0,
        resetAt: bucket.resetAt,
        retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
      };
    }

    bucket.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, limit - bucket.count),
      resetAt: bucket.resetAt,
      retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    };
  }

  private prune(now: number) {
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) this.buckets.delete(key);
    }
  }

  private evictOldest() {
    const oldest = this.buckets.keys().next().value as string | undefined;
    if (oldest !== undefined) this.buckets.delete(oldest);
  }
}

export function createRateLimiter(maxBuckets = DEFAULT_MAX_BUCKETS) {
  return new FixedWindowRateLimiter(maxBuckets);
}

export const serverRateLimiter = createRateLimiter();

// Do not trust a user-supplied forwarding header: the app's Express trust-proxy
// policy is intentionally disabled until the platform documents its hop chain.
export function directPeerIdentity(req: Pick<Request, "socket">) {
  return req.socket?.remoteAddress?.slice(0, 64) ?? "unknown";
}

export function applyRateLimitHeaders(
  response: Pick<Response, "setHeader">,
  decision: RateLimitDecision,
  limit: number,
  windowMs: number,
) {
  response.setHeader("RateLimit-Policy", `${limit};w=${Math.ceil(windowMs / 1000)}`);
  response.setHeader("RateLimit-Limit", String(limit));
  response.setHeader("RateLimit-Remaining", String(decision.remaining));
  response.setHeader("RateLimit-Reset", String(Math.ceil(decision.resetAt / 1000)));
  if (!decision.allowed) response.setHeader("Retry-After", String(decision.retryAfterSeconds));
}

export function createRateLimitMiddleware(scope: string, limit: number, windowMs: number, message: string): RequestHandler {
  return (req, res, next) => {
    const decision = serverRateLimiter.consume(scope, directPeerIdentity(req), limit, windowMs);
    applyRateLimitHeaders(res, decision, limit, windowMs);
    if (!decision.allowed) {
      res.status(429).json({ error: message });
      return;
    }
    next();
  };
}
