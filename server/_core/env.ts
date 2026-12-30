// Platform values are read at use time. See the Webdev service/authentication skills.
export const ENV = {
  get appId() { return process.env.MANUS_PROJECT_ID ?? ""; },
  get cookieSecret() { return process.env.MANUS_JWT_SECRET ?? ""; },
  get databaseUrl() { return process.env.DATABASE_URL ?? ""; },
  get oAuthServerUrl() { return process.env.MANUS_OAUTH_API_URL ?? ""; },
  // Preserve the legacy hint when supplied; otherwise roles remain application data.
  get ownerOpenId() { return process.env.OWNER_OPEN_ID ?? ""; },
  get isProduction() { return process.env.NODE_ENV === "production"; },
  get forgeApiUrl() { return process.env.MANUS_API_URL ?? ""; },
  get forgeApiKey() { return process.env.MANUS_API_KEY ?? ""; },
  get msg91AuthKey() { return process.env.MSG91_AUTH_KEY ?? ""; },
  get msg91SmsTemplateId() { return process.env.MSG91_SMS_TEMPLATE_ID ?? ""; },
  get msg91EmailTemplateId() { return process.env.MSG91_EMAIL_TEMPLATE_ID ?? ""; },
  get msg91EmailDomain() { return process.env.MSG91_EMAIL_DOMAIN ?? ""; },
  get msg91EmailSender() { return process.env.MSG91_EMAIL_SENDER ?? ""; },
  get msg91EmailSenderName() { return process.env.MSG91_EMAIL_SENDER_NAME ?? ""; },
};
