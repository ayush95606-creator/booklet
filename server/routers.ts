import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { adminProcedure, publicProcedure, rateLimitedCustomerProcedure, rateLimitedPublicProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import { and, desc, eq, gt, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { bookSubmissions, books, customerAccounts, membershipRequests, orders, settings } from "../drizzle/schema";
import { DeliveryQuoteError, deliveryRouteErrorMessage, getDrivingDistanceQuote } from "./delivery";
import { enforceBuyerOrderLimit, enforceMembershipRequestLimit, enforceSellerSubmissionLimit } from "./abuseProtection";
import { mayRecordOnlinePayment, ORDER_HOLD_MINUTES, newOrderHoldExpiry, releaseExpiredReservations } from "./reservations";
import { completeCustomerRegistration, logoutCustomer, normalizeIndianMobile, sendCustomerOtp, verifyCustomerOtp } from "./customerAuth";
import { activityEvents, users } from "../drizzle/schema";
import { recordAuditEvent } from "./auditLog";

const mobileSchema = z.string().trim().min(8, "Enter a valid mobile number").max(24);
const pincodeSchema = z.string().trim().regex(/^\d{6}$/, "Enter a valid 6-digit Indian PIN code.");
const customerMobileSchema = z.string().trim().min(8).max(24);
const customerIdentityVariants = [
  z.object({ channel: z.literal("mobile"), value: customerMobileSchema }),
  z.object({ channel: z.literal("email"), value: z.string().trim().email().max(320) }),
] as const;
const customerIdentitySchema = z.discriminatedUnion("channel", customerIdentityVariants);
const customerOtpIdentitySchema = z.discriminatedUnion("channel", [
  customerIdentityVariants[0].extend({ otp: z.string().regex(/^\d{6}$/, "Enter the 6-digit code.") }),
  customerIdentityVariants[1].extend({ otp: z.string().regex(/^\d{6}$/, "Enter the 6-digit code.") }),
]);
const customerRegistrationSchema = z.discriminatedUnion("channel", [
  customerIdentityVariants[0].extend({ displayName: z.string().trim().min(2).max(120) }),
  customerIdentityVariants[1].extend({ displayName: z.string().trim().min(2).max(120) }),
]);
const managedBookPhotoSchema = z.string().max(160).regex(
  /^\/manus-storage\/booklet\/submissions\/[A-Za-z0-9-]+\.(?:jpg|png|webp)$/,
  "Book photos must use the managed Booklet photo-storage path.",
);

const requiredDb = async () => {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Booklet database is not available right now." });
  return db;
};

function affectedRows(result: unknown): number {
  const header = Array.isArray(result) ? result[0] : result;
  if (!header || typeof header !== "object" || !("affectedRows" in header)) {
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Booklet could not safely complete that order update. Please retry." });
  }
  const count = (header as { affectedRows?: unknown }).affectedRows;
  if (typeof count !== "number") throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Booklet could not safely complete that order update. Please retry." });
  return count;
}

const publicBookSelection = {
  id: books.id,
  submissionId: books.submissionId,
  title: books.title,
  author: books.author,
  category: books.category,
  classLevel: books.classLevel,
  condition: books.condition,
  description: books.description,
  photoUrls: books.photoUrls,
  sellerName: books.sellerName,
  price: books.price,
  sellerCertified: books.sellerCertified,
  isPriority: books.isPriority,
  availability: books.availability,
  createdAt: books.createdAt,
  updatedAt: books.updatedAt,
};

async function quoteForPincodePair(pickupPincode: string | null, deliveryPincode: string) {
  if (!pickupPincode) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Booklet is updating this older listing's pickup PIN. Please choose another book or contact Booklet." });
  }
  try {
    return await getDrivingDistanceQuote(pickupPincode, deliveryPincode);
  } catch (error) {
    if (error instanceof DeliveryQuoteError) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: deliveryRouteErrorMessage });
    }
    throw error;
  }
}

export const appRouter = router({
  system: systemRouter,
  customer: router({
    me: publicProcedure.query(({ ctx }) => ctx.customer),
    sendOtp: rateLimitedPublicProcedure("customer-otp-send", 12, 60 * 60 * 1000)
      .input(customerIdentitySchema)
      .mutation(async ({ input }) => {
        await sendCustomerOtp(await requiredDb(), input);
        return { ok: true, message: "If verification is available, a code has been sent." };
      }),
    verifyOtp: rateLimitedPublicProcedure("customer-otp-verify", 30, 60 * 60 * 1000)
      .input(customerOtpIdentitySchema)
      .mutation(async ({ input, ctx }) => verifyCustomerOtp(await requiredDb(), { channel: input.channel, value: input.value }, input.otp, ctx.req, ctx.res)),
    register: rateLimitedPublicProcedure("customer-register", 10, 60 * 60 * 1000)
      .input(customerRegistrationSchema)
      .mutation(async ({ input, ctx }) => completeCustomerRegistration(await requiredDb(), { channel: input.channel, value: input.value }, input.displayName, ctx.req, ctx.res)),
    logout: publicProcedure.mutation(async ({ ctx }) => {
      const db = await getDb();
      const result = await logoutCustomer(db, ctx.req, ctx.res);
      if (db && ctx.customer) await recordAuditEvent(db, { actorType: "customer", customerAccountId: ctx.customer.id, action: "customer.signed_out", entityType: "customer", entityId: ctx.customer.id });
      return result;
    }),
    history: rateLimitedCustomerProcedure("customer-history", 60, 60 * 60 * 1000).query(async ({ ctx }) => {
      const db = await requiredDb();
      const [customerOrders, customerSubmissions] = await Promise.all([
        db.select({ id: orders.id, bookTitle: orders.bookTitle, bookPrice: orders.bookPrice, platformFee: orders.platformFee, deliveryFee: orders.deliveryFee, total: orders.total, paymentMethod: orders.paymentMethod, paymentStatus: orders.paymentStatus, status: orders.status, createdAt: orders.createdAt }).from(orders).where(eq(orders.customerAccountId, ctx.customer.id)).orderBy(desc(orders.createdAt)),
        db.select({ id: bookSubmissions.id, title: bookSubmissions.title, expectedPrice: bookSubmissions.expectedPrice, negotiatedPrice: bookSubmissions.negotiatedPrice, status: bookSubmissions.status, createdAt: bookSubmissions.createdAt }).from(bookSubmissions).where(eq(bookSubmissions.customerAccountId, ctx.customer.id)).orderBy(desc(bookSubmissions.createdAt)),
      ]);
      return { orders: customerOrders, submissions: customerSubmissions };
    }),
  }),
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),
  catalog: router({
    list: publicProcedure.input(z.object({ search: z.string().max(120).optional() }).optional()).query(async ({ input }) => {
      const db = await requiredDb();
      await releaseExpiredReservations(db);
      const inventory = await db.select(publicBookSelection).from(books).where(eq(books.availability, "available")).orderBy(desc(books.isPriority), desc(books.sellerCertified), desc(books.createdAt));
      const term = input?.search?.trim().toLocaleLowerCase();
      if (!term) return inventory;
      return inventory.filter(book => `${book.title} ${book.author} ${book.category} ${book.classLevel}`.toLocaleLowerCase().includes(term));
    }),
    byId: publicProcedure.input(z.object({ id: z.number().int().positive() })).query(async ({ input }) => {
      const db = await requiredDb();
      await releaseExpiredReservations(db);
      const [book] = await db.select(publicBookSelection).from(books).where(eq(books.id, input.id)).limit(1);
      if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "This book is not listed." });
      return book;
    }),
  }),
  business: router({
    publicSettings: publicProcedure.query(async () => {
      const db = await requiredDb();
      const [whatsapp] = await db.select().from(settings).where(eq(settings.key, "whatsapp"));
      return { whatsapp: whatsapp?.value ?? "", platformFee: 15, deliveryMinimum: 10, deliveryPerKm: 2 };
    }),
    submitBook: rateLimitedCustomerProcedure("seller-submission", 20, 60 * 60 * 1000).input(z.object({
      sellerName: z.string().trim().min(2).max(120),
      classLevel: z.string().trim().min(1).max(80),
      sellerClass: z.string().trim().min(1).max(80),
      mobile: mobileSchema,
      pickupPincode: pincodeSchema,
      expectedPrice: z.number().int().min(1).max(100000),
      title: z.string().trim().min(2).max(180),
      author: z.string().trim().max(140).default(""),
      category: z.string().trim().min(1).max(80),
      condition: z.string().trim().min(1).max(40),
      description: z.string().trim().max(2000).optional(),
      photoUrls: z.array(managedBookPhotoSchema).min(1).max(4),
    })).mutation(async ({ input, ctx }) => {
      const db = await requiredDb();
      const mobile = ctx.customer!.mobile ?? normalizeIndianMobile(input.mobile);
      const mobileFingerprint = await enforceSellerSubmissionLimit(db, mobile);
      await db.transaction(async tx => {
        await tx.insert(bookSubmissions).values({ ...input, sellerName: ctx.customer!.displayName, mobile, customerAccountId: ctx.customer!.id, mobileFingerprint, description: input.description || null, status: "pending" });
        await recordAuditEvent(tx, { actorType: "customer", customerAccountId: ctx.customer!.id, action: "seller.submission_created", entityType: "submission" });
      });
      return { ok: true, message: "Your book is in the review queue. We will contact you to agree a genuine price before listing." };
    }),
    deliveryQuote: rateLimitedPublicProcedure("delivery-quote", 120, 60 * 1000)
      .input(z.object({ bookId: z.number().int().positive(), pincode: pincodeSchema }))
      .query(async ({ input }) => {
        const db = await requiredDb();
        await releaseExpiredReservations(db);
        const [book] = await db.select({ availability: books.availability, pickupPincode: books.pickupPincode }).from(books).where(eq(books.id, input.bookId)).limit(1);
        if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "This book is not listed." });
        if (book.availability !== "available") throw new TRPCError({ code: "CONFLICT", message: "This book is no longer available." });
        return quoteForPincodePair(book.pickupPincode, input.pincode);
      }),
    placeOrder: rateLimitedCustomerProcedure("buyer-order", 30, 60 * 60 * 1000).input(z.object({
      bookId: z.number().int().positive(),
      buyerName: z.string().trim().min(2).max(120),
      mobile: mobileSchema,
      address: z.string().trim().min(8).max(500),
      city: z.string().trim().min(2).max(120),
      pincode: pincodeSchema,
      paymentMethod: z.enum(["online", "cod"]),
    })).mutation(async ({ input, ctx }) => {
      const db = await requiredDb();
      await releaseExpiredReservations(db);
      const mobile = ctx.customer!.mobile ?? normalizeIndianMobile(input.mobile);
      const mobileFingerprint = await enforceBuyerOrderLimit(db, mobile);
      const [book] = await db.select().from(books).where(and(eq(books.id, input.bookId), eq(books.availability, "available"))).limit(1);
      if (!book) throw new TRPCError({ code: "CONFLICT", message: "This book has just been reserved or sold. Please choose another listing." });
      const quote = await quoteForPincodePair(book.pickupPincode, input.pincode);
      const bookPrice = book.price;
      const platformFee = 15;
      const deliveryFee = quote.deliveryFee;
      const total = bookPrice + platformFee + deliveryFee;
      return db.transaction(async tx => {
        const result = await tx.update(books).set({ availability: "reserved" }).where(and(eq(books.id, book.id), eq(books.availability, "available")));
        if (affectedRows(result) !== 1) throw new TRPCError({ code: "CONFLICT", message: "This book has just been reserved or sold. Please choose another listing." });
        await tx.insert(orders).values({
          bookId: book.id,
          bookTitle: book.title,
          bookPrice,
          platformFee,
          deliveryFee,
          deliveryDistanceKm: quote.distanceKm,
          total,
          buyerName: ctx.customer!.displayName,
          mobile,
          customerAccountId: ctx.customer!.id,
          mobileFingerprint,
          address: input.address,
          city: input.city,
          pincode: input.pincode,
          paymentMethod: input.paymentMethod,
          paymentStatus: input.paymentMethod === "cod" ? "cod_due" : "pending",
          status: "received",
          holdExpiresAt: newOrderHoldExpiry(),
        });
        await recordAuditEvent(tx, { actorType: "customer", customerAccountId: ctx.customer!.id, action: "buyer.order_placed", entityType: "order", metadata: { bookId: book.id, paymentMethod: input.paymentMethod } });
        return {
          ok: true,
          total,
          deliveryFee,
          distanceKm: quote.distanceKm,
          paymentMethod: input.paymentMethod,
          paymentStatus: input.paymentMethod === "cod" ? "cod_due" as const : "pending" as const,
          holdMinutes: ORDER_HOLD_MINUTES,
        };
      });
    }),
    requestMembership: rateLimitedPublicProcedure("membership-request", 20, 60 * 60 * 1000).input(z.object({
      memberType: z.enum(["buyer", "seller"]),
      name: z.string().trim().min(2).max(120),
      mobile: mobileSchema,
    })).mutation(async ({ input, ctx }) => {
      const db = await requiredDb();
      const mobileFingerprint = await enforceMembershipRequestLimit(db, input.memberType, input.mobile);
      await db.transaction(async tx => {
        await tx.insert(membershipRequests).values({ ...input, mobileFingerprint, status: "interested" });
        await recordAuditEvent(tx, { actorType: ctx.customer ? "customer" : "visitor", customerAccountId: ctx.customer?.id ?? null, action: "membership.interest_requested", entityType: "membership", metadata: { memberType: input.memberType } });
      });
      return { ok: true, message: "Thanks — your membership interest has been saved." };
    }),
  }),
  owner: router({
    activityLog: adminProcedure.query(async () => {
      const db = await requiredDb();
      return db.select({
        id: activityEvents.id,
        actorType: activityEvents.actorType,
        action: activityEvents.action,
        entityType: activityEvents.entityType,
        entityId: activityEvents.entityId,
        metadata: activityEvents.metadata,
        occurredAt: activityEvents.occurredAt,
        customerName: customerAccounts.displayName,
        ownerName: users.name,
      }).from(activityEvents)
        .leftJoin(customerAccounts, eq(activityEvents.customerAccountId, customerAccounts.id))
        .leftJoin(users, eq(activityEvents.ownerUserId, users.id))
        .orderBy(desc(activityEvents.occurredAt))
        .limit(100);
    }),
    customers: adminProcedure.query(async () => {
      const db = await requiredDb();
      const [accounts, linkedOrders, linkedSubmissions] = await Promise.all([
        db.select({ id: customerAccounts.id, displayName: customerAccounts.displayName, mobile: customerAccounts.mobile, email: customerAccounts.email, createdAt: customerAccounts.createdAt, lastSignedIn: customerAccounts.lastSignedIn }).from(customerAccounts).orderBy(desc(customerAccounts.createdAt)),
        db.select({ customerAccountId: orders.customerAccountId, status: orders.status }).from(orders).where(isNotNull(orders.customerAccountId)),
        db.select({ id: bookSubmissions.id, customerAccountId: bookSubmissions.customerAccountId }).from(bookSubmissions).where(isNotNull(bookSubmissions.customerAccountId)),
      ]);
      const accountSubmissionIds = new Map<number, number[]>();
      for (const submission of linkedSubmissions) {
        if (submission.customerAccountId === null) continue;
        const ids = accountSubmissionIds.get(submission.customerAccountId) ?? [];
        ids.push(submission.id);
        accountSubmissionIds.set(submission.customerAccountId, ids);
      }
      const submissionIds = linkedSubmissions.map(row => row.id);
      const ownerBooks = submissionIds.length ? await db.select({ id: books.id, submissionId: books.submissionId }).from(books).where(inArray(books.submissionId, submissionIds)) : [];
      const bookIdsByAccount = new Map<number, Set<number>>();
      for (const book of ownerBooks) {
        const submission = linkedSubmissions.find(item => item.id === book.submissionId);
        if (submission?.customerAccountId == null) continue;
        const ids = bookIdsByAccount.get(submission.customerAccountId) ?? new Set<number>();
        ids.add(book.id);
        bookIdsByAccount.set(submission.customerAccountId, ids);
      }
      const saleOrderIds = ownerBooks.map(book => book.id);
      const fulfilledSales = saleOrderIds.length ? await db.select({ bookId: orders.bookId }).from(orders).where(and(inArray(orders.bookId, saleOrderIds), eq(orders.status, "fulfilled"))) : [];
      return accounts.map(account => {
        const ownOrders = linkedOrders.filter(order => order.customerAccountId === account.id);
        const ownBookIds = bookIdsByAccount.get(account.id) ?? new Set<number>();
        return { ...account, orderCount: ownOrders.length, fulfilledPurchases: ownOrders.filter(order => order.status === "fulfilled").length, submissionCount: accountSubmissionIds.get(account.id)?.length ?? 0, fulfilledSales: fulfilledSales.filter(order => ownBookIds.has(order.bookId)).length };
      });
    }),
    customerActivity: adminProcedure.input(z.object({ id: z.number().int().positive() })).query(async ({ input }) => {
      const db = await requiredDb();
      const [account] = await db.select({ id: customerAccounts.id, displayName: customerAccounts.displayName, mobile: customerAccounts.mobile, email: customerAccounts.email, createdAt: customerAccounts.createdAt, lastSignedIn: customerAccounts.lastSignedIn }).from(customerAccounts).where(eq(customerAccounts.id, input.id)).limit(1);
      if (!account) throw new TRPCError({ code: "NOT_FOUND", message: "Customer account not found." });
      const [customerOrders, customerSubmissions] = await Promise.all([
        db.select({ id: orders.id, bookTitle: orders.bookTitle, bookPrice: orders.bookPrice, platformFee: orders.platformFee, deliveryFee: orders.deliveryFee, total: orders.total, buyerName: orders.buyerName, mobile: orders.mobile, address: orders.address, city: orders.city, pincode: orders.pincode, paymentMethod: orders.paymentMethod, paymentStatus: orders.paymentStatus, status: orders.status, createdAt: orders.createdAt }).from(orders).where(eq(orders.customerAccountId, input.id)).orderBy(desc(orders.createdAt)),
        db.select({ id: bookSubmissions.id, title: bookSubmissions.title, expectedPrice: bookSubmissions.expectedPrice, negotiatedPrice: bookSubmissions.negotiatedPrice, status: bookSubmissions.status, createdAt: bookSubmissions.createdAt }).from(bookSubmissions).where(eq(bookSubmissions.customerAccountId, input.id)).orderBy(desc(bookSubmissions.createdAt)),
      ]);
      const submissionIds = customerSubmissions.map(item => item.id);
      const customerBooks = submissionIds.length ? await db.select({ id: books.id }).from(books).where(inArray(books.submissionId, submissionIds)) : [];
      const bookIds = customerBooks.map(book => book.id);
      const fulfilledSales = bookIds.length ? await db.select({ id: orders.id, bookTitle: orders.bookTitle, total: orders.total, status: orders.status, createdAt: orders.createdAt }).from(orders).where(and(inArray(orders.bookId, bookIds), eq(orders.status, "fulfilled"))).orderBy(desc(orders.createdAt)) : [];
      return { account, orders: customerOrders, submissions: customerSubmissions, fulfilledSales };
    }),
    submissions: adminProcedure.query(async () => {
      const db = await requiredDb();
      return db.select({
        id: bookSubmissions.id,
        sellerName: bookSubmissions.sellerName,
        classLevel: bookSubmissions.classLevel,
        sellerClass: bookSubmissions.sellerClass,
        mobile: bookSubmissions.mobile,
        pickupPincode: bookSubmissions.pickupPincode,
        expectedPrice: bookSubmissions.expectedPrice,
        title: bookSubmissions.title,
        author: bookSubmissions.author,
        category: bookSubmissions.category,
        condition: bookSubmissions.condition,
        description: bookSubmissions.description,
        photoUrls: bookSubmissions.photoUrls,
        status: bookSubmissions.status,
        negotiatedPrice: bookSubmissions.negotiatedPrice,
        createdAt: bookSubmissions.createdAt,
        updatedAt: bookSubmissions.updatedAt,
      }).from(bookSubmissions).orderBy(desc(bookSubmissions.createdAt));
    }),
    updateSubmissionPickupPin: adminProcedure.input(z.object({ id: z.number().int().positive(), pickupPincode: pincodeSchema })).mutation(async ({ input, ctx }) => {
      const db = await requiredDb();
      const [submission] = await db.select({ id: bookSubmissions.id }).from(bookSubmissions).where(eq(bookSubmissions.id, input.id)).limit(1);
      if (!submission) throw new TRPCError({ code: "NOT_FOUND", message: "Seller submission not found." });
      await db.transaction(async tx => {
        await tx.update(bookSubmissions).set({ pickupPincode: input.pickupPincode }).where(eq(bookSubmissions.id, input.id));
        await tx.update(books).set({ pickupPincode: input.pickupPincode }).where(eq(books.submissionId, input.id));
        await recordAuditEvent(tx, { actorType: "owner", ownerUserId: ctx.user.id, action: "owner.pickup_pin_updated", entityType: "submission", entityId: input.id });
      });
      return { ok: true };
    }),
    orders: adminProcedure.query(async () => {
      const db = await requiredDb();
      await releaseExpiredReservations(db);
      return db.select({
        id: orders.id,
        bookId: orders.bookId,
        bookTitle: orders.bookTitle,
        bookPrice: orders.bookPrice,
        platformFee: orders.platformFee,
        deliveryFee: orders.deliveryFee,
        deliveryDistanceKm: orders.deliveryDistanceKm,
        total: orders.total,
        buyerName: orders.buyerName,
        mobile: orders.mobile,
        address: orders.address,
        city: orders.city,
        pincode: orders.pincode,
        paymentMethod: orders.paymentMethod,
        paymentStatus: orders.paymentStatus,
        status: orders.status,
        holdExpiresAt: orders.holdExpiresAt,
        createdAt: orders.createdAt,
        updatedAt: orders.updatedAt,
      }).from(orders).orderBy(desc(orders.createdAt));
    }),
    updateOrder: adminProcedure.input(z.object({ id: z.number().int().positive(), action: z.enum(["confirmed", "fulfilled", "cancelled"]) })).mutation(async ({ input, ctx }) => {
      const db = await requiredDb();
      await releaseExpiredReservations(db);
      return db.transaction(async tx => {
        const [order] = await tx.select().from(orders).where(eq(orders.id, input.id)).limit(1);
        if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Order not found." });
        if (order.status === "fulfilled" || order.status === "cancelled") throw new TRPCError({ code: "CONFLICT", message: "This order is already closed." });
        if (input.action === "confirmed" && order.status !== "received") throw new TRPCError({ code: "CONFLICT", message: "Only newly received orders can be confirmed." });
        if (input.action === "confirmed" && order.holdExpiresAt && order.holdExpiresAt.getTime() <= Date.now()) throw new TRPCError({ code: "CONFLICT", message: "This reservation has expired. Refresh the order list before retrying." });
        if (input.action === "fulfilled" && order.paymentMethod === "online" && order.paymentStatus !== "paid") throw new TRPCError({ code: "CONFLICT", message: "Verify online payment before marking this order delivered." });

        if (input.action === "fulfilled" || input.action === "cancelled") {
          const nextAvailability = input.action === "fulfilled" ? "sold" : "available";
          const inventoryUpdate = await tx.update(books).set({ availability: nextAvailability })
            .where(and(eq(books.id, order.bookId), eq(books.availability, "reserved")));
          if (affectedRows(inventoryUpdate) !== 1) throw new TRPCError({ code: "CONFLICT", message: "The book's reservation changed. Refresh the order list before retrying." });
        }

        const transitionWhere = input.action === "confirmed"
          ? and(eq(orders.id, input.id), eq(orders.status, order.status), or(isNull(orders.holdExpiresAt), gt(orders.holdExpiresAt, new Date())))
          : and(eq(orders.id, input.id), eq(orders.status, order.status));
        const orderUpdate = await tx.update(orders).set({
          status: input.action,
          holdExpiresAt: null,
          ...(input.action === "fulfilled" && order.paymentMethod === "cod" ? { paymentStatus: "paid" as const } : {}),
        }).where(transitionWhere);
        if (affectedRows(orderUpdate) !== 1) throw new TRPCError({ code: "CONFLICT", message: "This order was updated elsewhere. Refresh and try again." });
        await recordAuditEvent(tx, { actorType: "owner", ownerUserId: ctx.user.id, action: "owner.order_status_changed", entityType: "order", entityId: input.id, metadata: { from: order.status, to: input.action } });
        return { ok: true };
      });
    }),
    markOnlinePaymentReceived: adminProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ input, ctx }) => {
      const db = await requiredDb();
      await releaseExpiredReservations(db);
      const [order] = await db.select().from(orders).where(eq(orders.id, input.id)).limit(1);
      if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Order not found." });
      if (order.paymentStatus === "paid") throw new TRPCError({ code: "CONFLICT", message: "Payment is already recorded as received." });
      if (!mayRecordOnlinePayment(order)) throw new TRPCError({ code: "CONFLICT", message: "This order is closed or its reservation expired, so payment cannot be recorded." });
      await db.transaction(async tx => {
        const result = await tx.update(orders).set({ paymentStatus: "paid" }).where(and(
          eq(orders.id, input.id),
          eq(orders.paymentMethod, "online"),
          eq(orders.paymentStatus, "pending"),
          inArray(orders.status, ["received", "confirmed"]),
          or(isNull(orders.holdExpiresAt), gt(orders.holdExpiresAt, new Date())),
        ));
        if (affectedRows(result) !== 1) throw new TRPCError({ code: "CONFLICT", message: "This payment status changed. Refresh the order list." });
        await recordAuditEvent(tx, { actorType: "owner", ownerUserId: ctx.user.id, action: "owner.payment_received", entityType: "order", entityId: input.id });
      });
      return { ok: true };
    }),
    memberships: adminProcedure.query(async () => {
      const db = await requiredDb();
      return db.select({
        id: membershipRequests.id,
        memberType: membershipRequests.memberType,
        name: membershipRequests.name,
        mobile: membershipRequests.mobile,
        status: membershipRequests.status,
        createdAt: membershipRequests.createdAt,
      }).from(membershipRequests).orderBy(desc(membershipRequests.createdAt));
    }),
    settings: adminProcedure.query(async () => {
      const db = await requiredDb();
      const [whatsapp] = await db.select().from(settings).where(eq(settings.key, "whatsapp"));
      return { whatsapp: whatsapp?.value ?? "" };
    }),
    saveWhatsApp: adminProcedure.input(z.object({ whatsapp: z.string().trim().max(24) })).mutation(async ({ input, ctx }) => {
      const db = await requiredDb();
      await db.transaction(async tx => {
        await tx.insert(settings).values({ key: "whatsapp", value: input.whatsapp }).onDuplicateKeyUpdate({ set: { value: input.whatsapp } });
        await recordAuditEvent(tx, { actorType: "owner", ownerUserId: ctx.user.id, action: "owner.whatsapp_contact_updated", entityType: "business_settings" });
      });
      return { ok: true };
    }),
    reviewSubmission: adminProcedure.input(z.object({
      id: z.number().int().positive(),
      action: z.enum(["negotiating", "reject", "publish"]),
      negotiatedPrice: z.number().int().positive().max(100000).optional(),
      certified: z.boolean().default(false),
      priority: z.boolean().default(false),
    })).mutation(async ({ input, ctx }) => {
      const db = await requiredDb();
      const [submission] = await db.select().from(bookSubmissions).where(eq(bookSubmissions.id, input.id)).limit(1);
      if (!submission) throw new TRPCError({ code: "NOT_FOUND", message: "Seller submission not found." });
      if (input.action === "negotiating") {
        await db.transaction(async tx => {
          await tx.update(bookSubmissions).set({ status: "negotiating" }).where(eq(bookSubmissions.id, submission.id));
          await recordAuditEvent(tx, { actorType: "owner", ownerUserId: ctx.user.id, action: "owner.submission_status_changed", entityType: "submission", entityId: submission.id, metadata: { from: submission.status, to: "negotiating" } });
        });
        return { ok: true };
      }
      if (input.action === "reject") {
        await db.transaction(async tx => {
          await tx.update(bookSubmissions).set({ status: "rejected" }).where(eq(bookSubmissions.id, submission.id));
          await recordAuditEvent(tx, { actorType: "owner", ownerUserId: ctx.user.id, action: "owner.submission_status_changed", entityType: "submission", entityId: submission.id, metadata: { from: submission.status, to: "rejected" } });
        });
        return { ok: true };
      }
      if (!input.negotiatedPrice) throw new TRPCError({ code: "BAD_REQUEST", message: "Enter the agreed genuine price before publishing." });
      if (!submission.pickupPincode) throw new TRPCError({ code: "BAD_REQUEST", message: "Add the seller's 6-digit pickup PIN before publishing this listing." });
      await db.transaction(async tx => {
        const bookFields = {
          title: submission.title,
          author: submission.author,
          category: submission.category,
          classLevel: submission.classLevel,
          condition: submission.condition,
          description: submission.description,
          photoUrls: submission.photoUrls,
          sellerName: submission.sellerName,
          pickupPincode: submission.pickupPincode,
          price: input.negotiatedPrice!,
          sellerCertified: input.certified,
          isPriority: input.priority,
          availability: "available" as const,
        };
        const [existing] = await tx.select().from(books).where(eq(books.submissionId, submission.id)).limit(1);
        if (existing) {
          await tx.update(books).set(bookFields).where(eq(books.id, existing.id));
        } else {
          await tx.insert(books).values({ submissionId: submission.id, ...bookFields });
        }
        await tx.update(bookSubmissions).set({ status: "approved", negotiatedPrice: input.negotiatedPrice }).where(eq(bookSubmissions.id, submission.id));
        await recordAuditEvent(tx, { actorType: "owner", ownerUserId: ctx.user.id, action: "owner.submission_status_changed", entityType: "submission", entityId: submission.id, metadata: { from: submission.status, to: "approved" } });
      });
      return { ok: true };
    }),
    updateMembership: adminProcedure.input(z.object({ id: z.number().int().positive(), status: z.enum(["interested", "contacted", "active", "closed"]) })).mutation(async ({ input, ctx }) => {
      const db = await requiredDb();
      await db.transaction(async tx => {
        const [previous] = await tx.select({ status: membershipRequests.status }).from(membershipRequests).where(eq(membershipRequests.id, input.id)).limit(1);
        if (!previous) throw new TRPCError({ code: "NOT_FOUND", message: "Membership request not found." });
        await tx.update(membershipRequests).set({ status: input.status }).where(eq(membershipRequests.id, input.id));
        await recordAuditEvent(tx, { actorType: "owner", ownerUserId: ctx.user.id, action: "owner.membership_status_changed", entityType: "membership", entityId: input.id, metadata: { from: previous.status, to: input.status } });
      });
      return { ok: true };
    }),
  }),
});

export type AppRouter = typeof appRouter;
