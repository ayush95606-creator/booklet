import { describe, expect, it } from "vitest";
import {
  buildMsg91EmailOtpPayload,
  buildMsg91SmsOtpPayload,
  generateCustomerOtp,
  hashCustomerOtp,
  matchesCustomerOtp,
  normalizeCustomerIdentity,
  normalizeEmail,
} from "./customerAuth";

// Test-only fixture: never imported by application code or used for live authentication.
function createTestOtpCycle(sourceNumbers: readonly number[]) {
  if (sourceNumbers.length === 0 || sourceNumbers.some(number => !Number.isInteger(number) || number < 0 || number > 99_999)) {
    throw new Error("The test OTP fixture must contain five-digit integers.");
  }
  const codes = sourceNumbers.map(number => String((number * 7 * 6 * 3) % 100_000).padStart(5, "0"));
  let cursor = 0;
  return () => {
    const code = codes[cursor];
    cursor = (cursor + 1) % codes.length;
    return code;
  };
}

describe("Booklet customer OTP", () => {
  it("generates six-digit codes including possible leading zeroes", () => {
    for (let i = 0; i < 100; i += 1) {
      expect(generateCustomerOtp()).toMatch(/^\d{6}$/);
    }
  });

  it("cycles through transformed five-digit sample values in this test file only", () => {
    const nextTestOtp = createTestOtpCycle([36518, 36777, 89116]);
    expect([nextTestOtp(), nextTestOtp(), nextTestOtp(), nextTestOtp()]).toEqual([
      "01268",
      "33902",
      "28616",
      "01268",
    ]);
  });

  it("stores a keyed digest and only accepts the matching code and fingerprint", () => {
    const fingerprint = "a".repeat(64);
    const secret = "test-only-signing-secret";
    const digest = hashCustomerOtp(fingerprint, "004208", secret);

    expect(digest).toMatch(/^[a-f0-9]{64}$/);
    expect(digest).not.toContain("004208");
    expect(matchesCustomerOtp(digest, fingerprint, "004208", secret)).toBe(true);
    expect(matchesCustomerOtp(digest, fingerprint, "004209", secret)).toBe(false);
    expect(matchesCustomerOtp(digest, "b".repeat(64), "004208", secret)).toBe(false);
    expect(matchesCustomerOtp(digest, fingerprint, "4208", secret)).toBe(false);
    expect(matchesCustomerOtp(null, fingerprint, "004208", secret)).toBe(false);
  });

  it("normalizes email identity case-insensitively and stores only keyed fingerprints", () => {
    const secret = "test-only-signing-secret";
    const first = normalizeCustomerIdentity({ channel: "email", value: "  Ayush.Example@Example.COM " }, secret);
    const second = normalizeCustomerIdentity({ channel: "email", value: "ayush.example@example.com" }, secret);

    expect(first.value).toBe("ayush.example@example.com");
    expect(first.fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(first.fingerprint).toBe(second.fingerprint);
    expect(first.fingerprint).not.toContain(first.value);
  });

  it("normalizes Indian mobile identity and keeps email and mobile fingerprints separate", () => {
    const secret = "test-only-signing-secret";
    const mobile = normalizeCustomerIdentity({ channel: "mobile", value: "+91 98765 43210" }, secret);
    const email = normalizeCustomerIdentity({ channel: "email", value: "9876543210@example.com" }, secret);

    expect(mobile.value).toBe("9876543210");
    expect(mobile.fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(mobile.fingerprint).not.toBe(email.fingerprint);
  });

  it("rejects malformed email identity values", () => {
    expect(() => normalizeEmail("not-an-email")).toThrow();
  });

  it("formats the OTP as an MSG91 SMS Flow template payload for India", () => {
    expect(buildMsg91SmsOtpPayload("sms-flow-id", "9876543210", "004208")).toEqual({
      template_id: "sms-flow-id",
      short_url: "0",
      recipients: [{ mobiles: "919876543210", VAR1: "004208" }],
    });
  });

  it("formats the OTP as an MSG91 transactional email template request", () => {
    expect(buildMsg91EmailOtpPayload(
      "email-template-id", "mail.example.com", "Booklet", "login@mail.example.com", "ayush@example.com", "004208",
    )).toEqual({
      recipients: [{ to: [{ name: "Booklet customer", email: "ayush@example.com" }], variables: { otp: "004208" } }],
      from: { name: "Booklet", email: "login@mail.example.com" },
      domain: "mail.example.com",
      template_id: "email-template-id",
    });
  });
});
