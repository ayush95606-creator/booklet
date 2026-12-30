import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { parse } from "cookie";
import { and, eq, gt, isNull } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import type { Request, Response as ExpressResponse } from "express";
import { customerAccounts, customerOtpChallenges, customerSessions } from "../drizzle/schema";
import { CUSTOMER_SESSION_TTL_MS } from "../shared/const";
import {
  enforceCustomerOtpSendLimitForFingerprint,
  enforceCustomerOtpVerifyLimitForFingerprint,
  mobileFingerprint,
} from "./abuseProtection";
import type { getDb } from "./db";
import { getSessionCookieOptions } from "./_core/cookies";
import { ENV } from "./_core/env";
import { recordAuditEvent } from "./auditLog";

export const CUSTOMER_COOKIE_NAME = "booklet_customer_session";
const OTP_TTL_MS = 5 * 60 * 1000;
const REGISTRATION_TTL_MS = 10 * 60 * 1000;
const OTP_PROVIDER_TIMEOUT_MS = 15_000;
const MSG91_SMS_ENDPOINT = "https://control.msg91.com/api/v5/flow";
const MSG91_EMAIL_ENDPOINT = "https://control.msg91.com/api/v5/email/send";

type BookletDb = NonNullable<Awaited<ReturnType<typeof getDb>>>;
export type CustomerChannel = "mobile" | "email";
export type CustomerIdentityInput = { channel: CustomerChannel; value: string };
export type CustomerIdentity = Pick<typeof customerAccounts.$inferSelect, "id" | "mobile" | "email" | "displayName">;
type NormalizedIdentity =
  | { channel: "mobile"; value: string; fingerprint: string }
  | { channel: "email"; value: string; fingerprint: string };

export type Msg91SmsOtpPayload = {
  template_id: string;
  short_url: "0";
  recipients: [{ mobiles: string; VAR1: string }];
};

export type Msg91EmailOtpPayload = {
  recipients: [{ to: [{ name: string; email: string }]; variables: { otp: string } }];
  from: { name: string; email: string };
  domain: string;
  template_id: string;
};

export function normalizeIndianMobile(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("91") && digits.length === 12) digits = digits.slice(2);
  else if (digits.startsWith("0") && digits.length === 11) digits = digits.slice(1);
  if (!/^[6-9]\d{9}$/.test(digits)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a valid 10-digit Indian mobile number." });
  }
  return digits;
}

export function normalizeEmail(raw: string): string {
  const email = raw.trim().toLowerCase();
  if (email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a valid email address." });
  }
  return email;
}

export function normalizeCustomerIdentity(input: CustomerIdentityInput, secret = ENV.cookieSecret): NormalizedIdentity {
  if (input.channel === "mobile") {
    const value = normalizeIndianMobile(input.value);
    return { channel: input.channel, value, fingerprint: mobileFingerprint(value, secret) };
  }

  const value = normalizeEmail(input.value);
  if (!secret) {
    throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Booklet's verification service is temporarily unavailable." });
  }
  const fingerprint = createHmac("sha256", secret)
    .update(`booklet-email:v1:${value}`)
    .digest("hex");
  return { channel: input.channel, value, fingerprint };
}

function hashSessionToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

/** Six digits drawn from Node's cryptographically secure OS-backed random source. */
export function generateCustomerOtp() {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

export function hashCustomerOtp(fingerprint: string, otp: string, secret = ENV.cookieSecret) {
  if (!secret) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Booklet's code-verification service is temporarily unavailable." });
  return createHmac("sha256", secret).update(`booklet-customer-otp:v1:${fingerprint}:${otp}`).digest("hex");
}

export function matchesCustomerOtp(storedHash: string | null, fingerprint: string, otp: string, secret = ENV.cookieSecret) {
  if (!storedHash || !/^[0-9]{6}$/.test(otp) || !/^[a-f0-9]{64}$/i.test(storedHash) || !secret) return false;
  const actual = Buffer.from(hashCustomerOtp(fingerprint, otp, secret), "hex");
  const expected = Buffer.from(storedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function buildMsg91SmsOtpPayload(templateId: string, mobile: string, otp: string): Msg91SmsOtpPayload {
  return {
    template_id: templateId,
    short_url: "0",
    recipients: [{ mobiles: `91${mobile}`, VAR1: otp }],
  };
}

export function buildMsg91EmailOtpPayload(
  templateId: string,
  domain: string,
  senderName: string,
  senderEmail: string,
  email: string,
  otp: string,
): Msg91EmailOtpPayload {
  return {
    recipients: [{ to: [{ name: "Booklet customer", email }], variables: { otp } }],
    from: { name: senderName, email: senderEmail },
    domain,
    template_id: templateId,
  };
}

function requireMsg91ApiKey() {
  if (!ENV.msg91AuthKey) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Booklet verification is still being set up. Please try again later." });
  }
  return ENV.msg91AuthKey;
}

function requireSmsConfig() {
  const apiKey = requireMsg91ApiKey();
  const templateId = ENV.msg91SmsTemplateId.trim();
  if (!templateId || templateId.length > 128) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Booklet phone verification is still being set up. Please try again later." });
  }
  return { apiKey, templateId };
}

function requireEmailConfig() {
  const apiKey = requireMsg91ApiKey();
  const templateId = ENV.msg91EmailTemplateId.trim();
  const domain = ENV.msg91EmailDomain.trim().toLowerCase();
  const senderName = ENV.msg91EmailSenderName.trim();
  const senderEmail = ENV.msg91EmailSender.trim().toLowerCase();
  if (!templateId || templateId.length > 128 || !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(domain)
    || !senderName || senderName.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail)
    || !senderEmail.endsWith(`@${domain}`)) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Booklet email verification is still being set up. Please try again later." });
  }
  return { apiKey, templateId, domain, senderName, senderEmail };
}

async function sendMsg91Request(endpoint: string, apiKey: string, payload: Msg91SmsOtpPayload | Msg91EmailOtpPayload, channel: CustomerChannel) {
  let response: globalThis.Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: { authkey: apiKey, accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(OTP_PROVIDER_TIMEOUT_MS),
    });
  } catch {
    console.warn(`[CustomerAuth] MSG91 ${channel} request failed before a response`);
    throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Booklet could not reach the verification service. Please try again shortly." });
  }

  if (!response.ok) {
    console.warn(`[CustomerAuth] MSG91 ${channel} request was rejected`, response.status);
    throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: `A verification code could not be sent by ${channel} right now. Please try again later.` });
  }
}

export async function getCustomerFromRequest(req: Request): Promise<CustomerIdentity | null> {
  const token = parse(req.headers.cookie ?? "")[CUSTOMER_COOKIE_NAME];
  if (!token || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) return null;
  const db = await (await import("./db")).getDb();
  if (!db) return null;
  const [account] = await db.select({
    id: customerAccounts.id,
    mobile: customerAccounts.mobile,
    email: customerAccounts.email,
    displayName: customerAccounts.displayName,
  }).from(customerSessions)
    .innerJoin(customerAccounts, eq(customerSessions.customerAccountId, customerAccounts.id))
    .where(and(eq(customerSessions.tokenHash, hashSessionToken(token)), gt(customerSessions.expiresAt, new Date())))
    .limit(1);
  return account ?? null;
}

export async function sendCustomerOtp(db: BookletDb, input: CustomerIdentityInput) {
  const identity = normalizeCustomerIdentity(input);
  if (identity.channel === "mobile") requireSmsConfig();
  else requireEmailConfig();
  await enforceCustomerOtpSendLimitForFingerprint(db, identity.fingerprint);
  const otp = generateCustomerOtp();
  const codeHash = hashCustomerOtp(identity.fingerprint, otp);
  const now = new Date();
  await db.insert(customerOtpChallenges).values({
    identityFingerprint: identity.fingerprint,
    codeHash,
    expiresAt: new Date(now.getTime() + OTP_TTL_MS),
    lastSentAt: now,
    verifiedAt: null,
  }).onDuplicateKeyUpdate({
    set: {
      codeHash,
      expiresAt: new Date(now.getTime() + OTP_TTL_MS),
      lastSentAt: now,
      verifiedAt: null,
      createdAt: now,
    },
  });

  try {
    if (identity.channel === "mobile") {
      const provider = requireSmsConfig();
      await sendMsg91Request(MSG91_SMS_ENDPOINT, provider.apiKey, buildMsg91SmsOtpPayload(provider.templateId, identity.value, otp), "mobile");
    } else {
      const provider = requireEmailConfig();
      await sendMsg91Request(MSG91_EMAIL_ENDPOINT, provider.apiKey, buildMsg91EmailOtpPayload(
        provider.templateId, provider.domain, provider.senderName, provider.senderEmail, identity.value, otp,
      ), "email");
    }
  } catch (error) {
    try {
      await db.delete(customerOtpChallenges).where(and(
        eq(customerOtpChallenges.identityFingerprint, identity.fingerprint),
        eq(customerOtpChallenges.codeHash, codeHash),
      ));
    } catch {
      console.warn("[CustomerAuth] Could not remove an unsent OTP challenge");
    }
    throw error;
  }
}

export async function verifyCustomerOtp(
  db: BookletDb,
  input: CustomerIdentityInput,
  otp: string,
  req: Request,
  res: ExpressResponse,
): Promise<{ needsRegistration: boolean }> {
  const identity = normalizeCustomerIdentity(input);
  const now = new Date();
  const [challenge] = await db.select().from(customerOtpChallenges)
    .where(and(
      eq(customerOtpChallenges.identityFingerprint, identity.fingerprint),
      gt(customerOtpChallenges.expiresAt, now),
      isNull(customerOtpChallenges.verifiedAt),
    )).limit(1);
  if (!challenge) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "That code request has expired. Request a new code and try again." });
  }

  await enforceCustomerOtpVerifyLimitForFingerprint(db, identity.fingerprint);

  const result = await db.transaction(async tx => {
    const [lockedChallenge] = await tx.select().from(customerOtpChallenges)
      .where(eq(customerOtpChallenges.identityFingerprint, identity.fingerprint))
      .for("update").limit(1);
    if (!lockedChallenge || lockedChallenge.verifiedAt || lockedChallenge.expiresAt.getTime() <= Date.now()) {
      throw new TRPCError({ code: "CONFLICT", message: "That code was already used or has expired. Request a new code." });
    }
    if (!matchesCustomerOtp(lockedChallenge.codeHash, identity.fingerprint, otp)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "That code doesn't match. Check it and try again." });
    }

    const accountColumn = identity.channel === "mobile" ? customerAccounts.mobile : customerAccounts.email;
    const [account] = await tx.select({
      id: customerAccounts.id,
      mobile: customerAccounts.mobile,
      email: customerAccounts.email,
      displayName: customerAccounts.displayName,
    }).from(customerAccounts).where(eq(accountColumn, identity.value)).limit(1);

    if (!account) {
      const verifiedAt = new Date();
      await tx.update(customerOtpChallenges).set({
        codeHash: null,
        verifiedAt,
        expiresAt: new Date(verifiedAt.getTime() + REGISTRATION_TTL_MS),
      }).where(eq(customerOtpChallenges.identityFingerprint, identity.fingerprint));
      return { account: null, token: null };
    }

    await tx.update(customerAccounts).set({ lastSignedIn: new Date() }).where(eq(customerAccounts.id, account.id));
    await tx.delete(customerOtpChallenges).where(eq(customerOtpChallenges.identityFingerprint, identity.fingerprint));
    const token = randomBytes(32).toString("base64url");
    await tx.insert(customerSessions).values({
      tokenHash: hashSessionToken(token),
      customerAccountId: account.id,
      expiresAt: new Date(Date.now() + CUSTOMER_SESSION_TTL_MS),
    });
    await recordAuditEvent(tx, { actorType: "customer", customerAccountId: account.id, action: "customer.signed_in", entityType: "customer", entityId: account.id });
    return { account, token };
  });

  if (!result.account || !result.token) return { needsRegistration: true };
  const expiresAt = new Date(Date.now() + CUSTOMER_SESSION_TTL_MS);
  res.cookie(CUSTOMER_COOKIE_NAME, result.token, {
    ...getSessionCookieOptions(req),
    maxAge: CUSTOMER_SESSION_TTL_MS,
    expires: expiresAt,
  });
  return { needsRegistration: false };
}

export async function completeCustomerRegistration(
  db: BookletDb,
  input: CustomerIdentityInput,
  rawDisplayName: string,
  req: Request,
  res: ExpressResponse,
) {
  const identity = normalizeCustomerIdentity(input);
  const displayName = rawDisplayName.trim();
  if (displayName.length < 2 || displayName.length > 120) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Enter your name using 2 to 120 characters." });
  }

  const result = await db.transaction(async tx => {
    const [challenge] = await tx.select().from(customerOtpChallenges)
      .where(eq(customerOtpChallenges.identityFingerprint, identity.fingerprint))
      .for("update").limit(1);
    const now = Date.now();
    if (!challenge || !challenge.verifiedAt || challenge.expiresAt.getTime() <= now) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Identity verification expired. Request a new code and try again." });
    }

    const accountColumn = identity.channel === "mobile" ? customerAccounts.mobile : customerAccounts.email;
    let [account] = await tx.select({
      id: customerAccounts.id,
      mobile: customerAccounts.mobile,
      email: customerAccounts.email,
      displayName: customerAccounts.displayName,
    }).from(customerAccounts).where(eq(accountColumn, identity.value)).limit(1);
    if (!account) {
      await tx.insert(customerAccounts).values({
        mobile: identity.channel === "mobile" ? identity.value : null,
        email: identity.channel === "email" ? identity.value : null,
        displayName,
        lastSignedIn: new Date(),
      });
      [account] = await tx.select({
        id: customerAccounts.id,
        mobile: customerAccounts.mobile,
        email: customerAccounts.email,
        displayName: customerAccounts.displayName,
      }).from(customerAccounts).where(eq(accountColumn, identity.value)).limit(1);
    }
    if (!account) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Booklet could not finish creating your account. Please retry." });

    await recordAuditEvent(tx, { actorType: "customer", customerAccountId: account.id, action: "customer.registered", entityType: "customer", entityId: account.id });
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + CUSTOMER_SESSION_TTL_MS);
    await tx.insert(customerSessions).values({
      tokenHash: hashSessionToken(token),
      customerAccountId: account.id,
      expiresAt,
    });
    await tx.delete(customerOtpChallenges).where(eq(customerOtpChallenges.identityFingerprint, identity.fingerprint));
    return { account, token, expiresAt };
  });

  res.cookie(CUSTOMER_COOKIE_NAME, result.token, {
    ...getSessionCookieOptions(req),
    maxAge: CUSTOMER_SESSION_TTL_MS,
    expires: result.expiresAt,
  });
  return { ok: true as const };
}

export async function logoutCustomer(db: BookletDb | null, req: Request, res: ExpressResponse) {
  const token = parse(req.headers.cookie ?? "")[CUSTOMER_COOKIE_NAME];
  if (db && token && /^[A-Za-z0-9_-]{40,60}$/.test(token)) {
    await db.delete(customerSessions).where(eq(customerSessions.tokenHash, hashSessionToken(token)));
  }
  res.clearCookie(CUSTOMER_COOKIE_NAME, { ...getSessionCookieOptions(req), maxAge: -1 });
  return { success: true as const };
}
