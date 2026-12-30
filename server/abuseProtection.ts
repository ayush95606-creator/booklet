import { createHmac } from "node:crypto";
import { and, eq, lt, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { mobileRateLimits } from "../drizzle/schema";
import type { getDb } from "./db";
import { ENV } from "./_core/env";

type BookletDb = NonNullable<Awaited<ReturnType<typeof getDb>>>;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
let lastCleanupAt = 0;

/** A keyed, non-reversible identifier; the raw mobile value is never stored in the limiter table. */
export function mobileFingerprint(mobile: string, secret = ENV.cookieSecret) {
  const digits = mobile.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15) throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a valid mobile number." });
  if (!secret) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Booklet's request-protection service is temporarily unavailable." });
  const canonical = digits.length > 10 ? digits.slice(-10) : digits;
  return createHmac("sha256", secret).update(`booklet-mobile:v1:${canonical}`).digest("hex");
}

/** Validate stored timestamps and retain only attempts in the requested true rolling window. */
export function recentMobileAttempts(value: unknown, now: number, windowMs: number): number[] {
  let attempts = value;
  if (typeof attempts === "string") {
    try { attempts = JSON.parse(attempts) as unknown; }
    catch { throw new Error("Stored mobile rate-limit state is invalid."); }
  }
  if (!Array.isArray(attempts) || attempts.some(item => typeof item !== "number" || !Number.isSafeInteger(item))) {
    throw new Error("Stored mobile rate-limit state is invalid.");
  }
  return (attempts as number[]).filter(timestamp => timestamp >= now - windowMs && timestamp <= now);
}

function tooManyRequests(message: string): never {
  throw new TRPCError({ code: "TOO_MANY_REQUESTS", message });
}

function affectedRows(result: unknown) {
  const header = Array.isArray(result) ? result[0] : result;
  if (!header || typeof header !== "object" || !("affectedRows" in header)) return undefined;
  const count = (header as { affectedRows?: unknown }).affectedRows;
  return typeof count === "number" ? count : undefined;
}

async function pruneOldFingerprints(db: BookletDb, now: number) {
  if (now - lastCleanupAt < CLEANUP_INTERVAL_MS) return;
  lastCleanupAt = now;
  try {
    await db.delete(mobileRateLimits).where(lt(mobileRateLimits.lastSeenAt, new Date(now - WEEK_MS)));
  } catch (error) {
    // Cleanup is best-effort; rate checks remain protected by the unique-row transaction.
    console.warn("[RateLimit] Could not prune expired mobile fingerprints", error instanceof Error ? error.name : "unknown error");
  }
}

async function consumeFingerprintLimit(
  db: BookletDb,
  scope: string,
  fingerprint: string,
  limit: number,
  windowMs: number,
  message: string,
  now = Date.now(),
) {
  const where = and(
    eq(mobileRateLimits.scope, scope),
    eq(mobileRateLimits.mobileFingerprint, fingerprint),
  );

  await db.transaction(async tx => {
    // The no-op duplicate update acquires a row lock. The subsequent read/update
    // pair serializes concurrent attempts for this fingerprint across instances.
    await tx.insert(mobileRateLimits).values({
      scope,
      mobileFingerprint: fingerprint,
      attempts: [],
      lastSeenAt: new Date(now),
    }).onDuplicateKeyUpdate({
      set: { attempts: sql`${mobileRateLimits.attempts}` },
    });

    const [bucket] = await tx.select({ attempts: mobileRateLimits.attempts })
      .from(mobileRateLimits)
      .where(where)
      .for("update")
      .limit(1);
    if (!bucket) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Booklet's request-protection service is temporarily unavailable." });

    const recent = recentMobileAttempts(bucket.attempts, now, windowMs);
    if (recent.length >= limit) tooManyRequests(message);

    const update = await tx.update(mobileRateLimits)
      .set({ attempts: [...recent, now], lastSeenAt: new Date(now) })
      .where(where);
    if (affectedRows(update) !== 1) {
      throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Booklet's request-protection service is temporarily unavailable." });
    }
  });

  await pruneOldFingerprints(db, now);
  return fingerprint;
}

async function consumeMobileLimit(
  db: BookletDb,
  scope: string,
  mobile: string,
  limit: number,
  windowMs: number,
  message: string,
  now = Date.now(),
) {
  return consumeFingerprintLimit(db, scope, mobileFingerprint(mobile), limit, windowMs, message, now);
}

export async function enforceSellerSubmissionLimit(db: BookletDb, mobile: string, now = Date.now()) {
  return consumeMobileLimit(db, "seller_submission", mobile, 5, DAY_MS,
    "This mobile number has reached today's book-submission limit. Please try again tomorrow or contact Booklet.", now);
}

export async function enforceCustomerOtpSendLimit(db: BookletDb, mobile: string, now = Date.now()) {
  return enforceCustomerOtpSendLimitForFingerprint(db, mobileFingerprint(mobile), now);
}

export async function enforceCustomerOtpVerifyLimit(db: BookletDb, mobile: string, now = Date.now()) {
  return enforceCustomerOtpVerifyLimitForFingerprint(db, mobileFingerprint(mobile), now);
}

export async function enforceCustomerOtpSendLimitForFingerprint(db: BookletDb, fingerprint: string, now = Date.now()) {
  await consumeFingerprintLimit(db, "customer_otp_minute", fingerprint, 1, 60_000,
    "Please wait one minute before requesting another code.", now);
  return consumeFingerprintLimit(db, "customer_otp_day", fingerprint, 5, DAY_MS,
    "This phone or email has reached today's sign-in code limit. Please try again tomorrow.", now);
}

export async function enforceCustomerOtpVerifyLimitForFingerprint(db: BookletDb, fingerprint: string, now = Date.now()) {
  return consumeFingerprintLimit(db, "customer_otp_verify", fingerprint, 8, 10 * 60 * 1000,
    "Too many code attempts. Request a new code after a few minutes.", now);
}

export async function enforceBuyerOrderLimit(db: BookletDb, mobile: string, now = Date.now()) {
  return consumeMobileLimit(db, "buyer_order", mobile, 5, DAY_MS,
    "This mobile number has reached today's order-request limit. Please try again tomorrow or contact Booklet.", now);
}

export async function enforceMembershipRequestLimit(db: BookletDb, memberType: "buyer" | "seller", mobile: string, now = Date.now()) {
  return consumeMobileLimit(db, `membership_${memberType}`, mobile, 1, WEEK_MS,
    "A membership request for this mobile number was already received this week.", now);
}
