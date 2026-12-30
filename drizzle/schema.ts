import {
  boolean,
  index,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  primaryKey,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/mysql-core";

export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export const customerAccounts = mysqlTable("customer_accounts", {
  id: int("id").autoincrement().primaryKey(),
  mobile: varchar("mobile", { length: 10 }).unique(),
  email: varchar("email", { length: 320 }).unique(),
  displayName: varchar("displayName", { length: 120 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export const customerSessions = mysqlTable(
  "customer_sessions",
  {
    tokenHash: varchar("tokenHash", { length: 64 }).primaryKey(),
    customerAccountId: int("customerAccountId").notNull().references(() => customerAccounts.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expiresAt").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => ({
    accountIdx: index("customer_sessions_account_idx").on(table.customerAccountId),
    expiryIdx: index("customer_sessions_expiry_idx").on(table.expiresAt),
  }),
);

export const customerOtpChallenges = mysqlTable("customer_otp_challenges", {
  identityFingerprint: varchar("mobileFingerprint", { length: 64 }).primaryKey(),
  codeHash: varchar("codeHash", { length: 64 }),
  expiresAt: timestamp("expiresAt").notNull(),
  lastSentAt: timestamp("lastSentAt").defaultNow().notNull(),
  verifiedAt: timestamp("verifiedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const bookSubmissions = mysqlTable(
  "book_submissions",
  {
    id: int("id").autoincrement().primaryKey(),
    customerAccountId: int("customerAccountId").references(() => customerAccounts.id, { onDelete: "set null" }),
    sellerName: varchar("sellerName", { length: 120 }).notNull(),
    classLevel: varchar("classLevel", { length: 80 }).notNull(),
    sellerClass: varchar("sellerClass", { length: 80 }).notNull(),
    mobile: varchar("mobile", { length: 24 }).notNull(),
    mobileFingerprint: varchar("mobileFingerprint", { length: 64 }),
    pickupPincode: varchar("pickupPincode", { length: 6 }),
    expectedPrice: int("expectedPrice").notNull(),
    title: varchar("title", { length: 180 }).notNull(),
    author: varchar("author", { length: 140 }).default("").notNull(),
    category: varchar("category", { length: 80 }).notNull(),
    condition: varchar("condition", { length: 40 }).notNull(),
    description: text("description"),
    photoUrls: json("photoUrls").$type<string[]>().notNull(),
    status: mysqlEnum("status", ["pending", "negotiating", "approved", "rejected"]).default("pending").notNull(),
    negotiatedPrice: int("negotiatedPrice"),
    staffNote: text("staffNote"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => ({
    customerAccountIdx: index("book_submissions_customer_account_idx").on(table.customerAccountId),
    statusIdx: index("book_submissions_status_idx").on(table.status),
    mobileCreatedIdx: index("book_submissions_mobile_created_idx").on(table.mobileFingerprint, table.createdAt),
  }),
);

export const books = mysqlTable(
  "books",
  {
    id: int("id").autoincrement().primaryKey(),
    submissionId: int("submissionId").notNull().unique(),
    title: varchar("title", { length: 180 }).notNull(),
    author: varchar("author", { length: 140 }).default("").notNull(),
    category: varchar("category", { length: 80 }).notNull(),
    classLevel: varchar("classLevel", { length: 80 }).notNull(),
    condition: varchar("condition", { length: 40 }).notNull(),
    description: text("description"),
    photoUrls: json("photoUrls").$type<string[]>().notNull(),
    sellerName: varchar("sellerName", { length: 120 }).notNull(),
    pickupPincode: varchar("pickupPincode", { length: 6 }),
    price: int("price").notNull(),
    sellerCertified: boolean("sellerCertified").default(false).notNull(),
    isPriority: boolean("isPriority").default(false).notNull(),
    availability: mysqlEnum("availability", ["available", "reserved", "sold"]).default("available").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => ({ availabilityIdx: index("books_availability_idx").on(table.availability) }),
);

export const orders = mysqlTable(
  "orders",
  {
    id: int("id").autoincrement().primaryKey(),
    bookId: int("bookId").notNull(),
    customerAccountId: int("customerAccountId").references(() => customerAccounts.id, { onDelete: "set null" }),
    bookTitle: varchar("bookTitle", { length: 180 }).notNull(),
    bookPrice: int("bookPrice").notNull(),
    platformFee: int("platformFee").default(15).notNull(),
    deliveryFee: int("deliveryFee").default(10).notNull(),
    deliveryDistanceKm: int("deliveryDistanceKm"),
    total: int("total").notNull(),
    buyerName: varchar("buyerName", { length: 120 }).notNull(),
    mobile: varchar("mobile", { length: 24 }).notNull(),
    mobileFingerprint: varchar("mobileFingerprint", { length: 64 }),
    address: text("address").notNull(),
    city: varchar("city", { length: 120 }).notNull(),
    pincode: varchar("pincode", { length: 6 }).notNull(),
    paymentMethod: mysqlEnum("paymentMethod", ["online", "cod"]).notNull(),
    paymentStatus: mysqlEnum("paymentStatus", ["pending", "cod_due", "paid"]).default("pending").notNull(),
    status: mysqlEnum("status", ["received", "confirmed", "fulfilled", "cancelled"]).default("received").notNull(),
    holdExpiresAt: timestamp("holdExpiresAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => ({
    customerAccountIdx: index("orders_customer_account_idx").on(table.customerAccountId),
    createdIdx: index("orders_created_idx").on(table.createdAt),
    mobileCreatedIdx: index("orders_mobile_created_idx").on(table.mobileFingerprint, table.createdAt),
    reservationIdx: index("orders_reservation_idx").on(table.status, table.holdExpiresAt),
  }),
);

export const membershipRequests = mysqlTable(
  "membership_requests",
  {
    id: int("id").autoincrement().primaryKey(),
    memberType: mysqlEnum("memberType", ["buyer", "seller"]).notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    mobile: varchar("mobile", { length: 24 }).notNull(),
    mobileFingerprint: varchar("mobileFingerprint", { length: 64 }),
    status: mysqlEnum("status", ["interested", "contacted", "active", "closed"]).default("interested").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => ({ mobileCreatedIdx: index("membership_requests_mobile_created_idx").on(table.mobileFingerprint, table.createdAt) }),
);

export const settings = mysqlTable("settings", {
  key: varchar("key", { length: 64 }).primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const mobileRateLimits = mysqlTable(
  "mobile_rate_limits",
  {
    scope: varchar("scope", { length: 32 }).notNull(),
    mobileFingerprint: varchar("mobileFingerprint", { length: 64 }).notNull(),
    attempts: json("attempts").$type<number[]>().notNull(),
    lastSeenAt: timestamp("lastSeenAt").defaultNow().notNull(),
  },
  table => ({
    primaryKey: primaryKey({ columns: [table.scope, table.mobileFingerprint] }),
    lastSeenIdx: index("mobile_rate_limits_last_seen_idx").on(table.lastSeenAt),
  }),
);

export const activityEvents = mysqlTable(
  "activity_events",
  {
    id: int("id").autoincrement().primaryKey(),
    actorType: varchar("actorType", { length: 16 }).notNull(),
    customerAccountId: int("customerAccountId").references(() => customerAccounts.id, { onDelete: "set null" }),
    ownerUserId: int("ownerUserId").references(() => users.id, { onDelete: "set null" }),
    action: varchar("action", { length: 64 }).notNull(),
    entityType: varchar("entityType", { length: 32 }).notNull(),
    entityId: int("entityId"),
    metadata: json("metadata").$type<Record<string, string | number | boolean | null>>(),
    occurredAt: timestamp("occurredAt").defaultNow().notNull(),
  },
  table => ({
    occurredAtIdx: index("activity_events_occurred_at_idx").on(table.occurredAt),
    customerIdx: index("activity_events_customer_idx").on(table.customerAccountId, table.occurredAt),
    ownerIdx: index("activity_events_owner_idx").on(table.ownerUserId, table.occurredAt),
  }),
);

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type CustomerAccount = typeof customerAccounts.$inferSelect;
export type Book = typeof books.$inferSelect;
export type BookSubmission = typeof bookSubmissions.$inferSelect;
export type BookOrder = typeof orders.$inferSelect;
