import { and, eq, isNotNull, lte, ne } from "drizzle-orm";
import { books, orders } from "../drizzle/schema";
import type { getDb } from "./db";

type BookletDb = NonNullable<Awaited<ReturnType<typeof getDb>>>;
export const ORDER_HOLD_MINUTES = 30;
export const ORDER_HOLD_MS = ORDER_HOLD_MINUTES * 60 * 1000;

export function newOrderHoldExpiry(now = new Date()) {
  return new Date(now.getTime() + ORDER_HOLD_MS);
}

export function mayRecordOnlinePayment(
  order: { status: "received" | "confirmed" | "fulfilled" | "cancelled"; paymentMethod: "online" | "cod"; paymentStatus: "pending" | "cod_due" | "paid"; holdExpiresAt: Date | null },
  now = new Date(),
) {
  if (order.paymentMethod !== "online" || order.paymentStatus !== "pending") return false;
  if (order.status === "confirmed") return true;
  return order.status === "received" && (order.holdExpiresAt === null || order.holdExpiresAt.getTime() > now.getTime());
}

function affectedRows(result: unknown): number | undefined {
  const header = Array.isArray(result) ? result[0] : result;
  if (!header || typeof header !== "object" || !("affectedRows" in header)) return undefined;
  const count = (header as { affectedRows?: unknown }).affectedRows;
  return typeof count === "number" ? count : undefined;
}

/** Release at most 50 expired, unpaid, unconfirmed reservations per call. */
export async function releaseExpiredReservations(db: BookletDb, now = new Date()) {
  const expired = await db.select({ id: orders.id, bookId: orders.bookId })
    .from(orders)
    .where(and(
      eq(orders.status, "received"),
      ne(orders.paymentStatus, "paid"),
      isNotNull(orders.holdExpiresAt),
      lte(orders.holdExpiresAt, now),
    ))
    .limit(50);

  for (const order of expired) {
    await db.transaction(async tx => {
      const result = await tx.update(orders)
        .set({ status: "cancelled", holdExpiresAt: null })
        .where(and(
          eq(orders.id, order.id),
          eq(orders.status, "received"),
          ne(orders.paymentStatus, "paid"),
          isNotNull(orders.holdExpiresAt),
          lte(orders.holdExpiresAt, now),
        ));
      const changed = affectedRows(result);
      if (changed === undefined) throw new Error("Booklet could not safely verify an expired reservation update.");
      if (changed === 0) return;
      if (changed !== 1) throw new Error("Booklet encountered an unexpected reservation update count.");
      const inventoryUpdate = await tx.update(books)
        .set({ availability: "available" })
        .where(and(eq(books.id, order.bookId), eq(books.availability, "reserved")));
      if (affectedRows(inventoryUpdate) !== 1) throw new Error("Booklet could not safely release the expired book reservation.");
    });
  }

  return expired.length;
}
