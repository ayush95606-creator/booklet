import { jwtVerify } from "jose";
import { describe, expect, it } from "vitest";
import { SESSION_TTL_MS } from "../shared/const";
import { mobileFingerprint, recentMobileAttempts } from "./abuseProtection";
import { sdk } from "./_core/sdk";
import { createRateLimiter } from "./_core/rateLimit";
import { ENV } from "./_core/env";
import { mayRecordOnlinePayment } from "./reservations";

describe("Booklet security hardening", () => {
  it("allows only the configured fixed-window request count and reports retry timing", () => {
    const limiter = createRateLimiter();
    const first = limiter.consume("order", "peer-1", 2, 10_000, 1_000);
    const second = limiter.consume("order", "peer-1", 2, 10_000, 2_000);
    const blocked = limiter.consume("order", "peer-1", 2, 10_000, 3_000);

    expect(first.allowed).toBe(true);
    expect(second).toMatchObject({ allowed: true, remaining: 0 });
    expect(blocked).toMatchObject({ allowed: false, remaining: 0, resetAt: 11_000, retryAfterSeconds: 8 });
  });

  it("resets an expired bucket and isolates scopes and callers", () => {
    const limiter = createRateLimiter();
    expect(limiter.consume("upload", "peer-1", 1, 1_000, 1_000).allowed).toBe(true);
    expect(limiter.consume("upload", "peer-2", 1, 1_000, 1_001).allowed).toBe(true);
    expect(limiter.consume("order", "peer-1", 1, 1_000, 1_002).allowed).toBe(true);
    expect(limiter.consume("upload", "peer-1", 1, 1_000, 2_000).allowed).toBe(true);
  });

  it("keeps bucket memory bounded while refreshing the least-recently-used entry", () => {
    const limiter = createRateLimiter(2);
    limiter.consume("upload", "peer-1", 1, 10_000, 1_000);
    limiter.consume("upload", "peer-2", 1, 10_000, 1_001);
    limiter.consume("upload", "peer-1", 1, 10_000, 1_002);
    limiter.consume("upload", "peer-3", 1, 10_000, 1_003);

    expect(limiter.consume("upload", "peer-1", 1, 10_000, 1_004).allowed).toBe(false);
    expect(limiter.consume("upload", "peer-2", 1, 10_000, 1_005).allowed).toBe(true);
  });

  it("keeps mobile fingerprints keyed, normalized and non-reversible", () => {
    const one = mobileFingerprint("+91 98765-43210", "test-only-key");
    expect(mobileFingerprint("09876543210", "test-only-key")).toBe(one);
    expect(mobileFingerprint("98765 43210", "different-test-key")).not.toBe(one);
    expect(one).toMatch(/^[a-f0-9]{64}$/);
    expect(one).not.toContain("9876543210");
  });

  it("keeps only valid timestamps in a rolling mobile limit window", () => {
    const now = 100_000;
    expect(recentMobileAttempts([now - 61_000, now - 60_000, now - 1_000, now, now + 1], now, 60_000))
      .toEqual([now - 60_000, now - 1_000, now]);
    expect(() => recentMobileAttempts(["not-a-time"], now, 60_000)).toThrow("Stored mobile rate-limit state is invalid.");
  });

  it("refuses online-payment updates after an unconfirmed reservation expires", () => {
    const now = new Date(1_000_000);
    const base = { paymentMethod: "online" as const, paymentStatus: "pending" as const };
    expect(mayRecordOnlinePayment({ ...base, status: "received", holdExpiresAt: new Date(now.getTime() + 60_000) }, now)).toBe(true);
    expect(mayRecordOnlinePayment({ ...base, status: "received", holdExpiresAt: new Date(now.getTime() - 1) }, now)).toBe(false);
    expect(mayRecordOnlinePayment({ ...base, status: "received", holdExpiresAt: null }, now)).toBe(true);
    expect(mayRecordOnlinePayment({ ...base, status: "confirmed", holdExpiresAt: null }, now)).toBe(true);
    expect(mayRecordOnlinePayment({ ...base, status: "cancelled", holdExpiresAt: null }, now)).toBe(false);
  });

  it("expires newly issued first-party session JWTs after about seven days", async () => {
    const startedAt = Date.now();
    const token = await sdk.createSessionToken("test-security-subject", { name: "Test" });
    const key = new TextEncoder().encode(ENV.cookieSecret);
    const { payload } = await jwtVerify(token, key, { algorithms: ["HS256"] });
    expect(typeof payload.exp).toBe("number");
    const expirationMs = payload.exp! * 1000;
    expect(expirationMs - startedAt).toBeGreaterThanOrEqual(SESSION_TTL_MS - 1_000);
    expect(expirationMs - startedAt).toBeLessThanOrEqual(SESSION_TTL_MS + 1_000);
    await expect(jwtVerify(token, key, { algorithms: ["HS256"], currentDate: new Date(expirationMs + 1_000) })).rejects.toThrow();
  });
});
