import { activityEvents } from "../drizzle/schema";

export type AuditAction =
  | "customer.registered"
  | "customer.signed_in"
  | "customer.signed_out"
  | "seller.submission_created"
  | "buyer.order_placed"
  | "membership.interest_requested"
  | "owner.submission_status_changed"
  | "owner.pickup_pin_updated"
  | "owner.order_status_changed"
  | "owner.payment_received"
  | "owner.membership_status_changed"
  | "owner.whatsapp_contact_updated"
  | "owner.customer_activity_viewed";

export type AuditEntity = "customer" | "submission" | "order" | "membership" | "business_settings";
export type AuditActor = "customer" | "owner" | "visitor";
export type AuditMetadata = Record<string, string | number | boolean | null>;

export type AuditEventInput = {
  actorType: AuditActor;
  customerAccountId?: number | null;
  ownerUserId?: number | null;
  action: AuditAction;
  entityType: AuditEntity;
  entityId?: number | null;
  metadata?: AuditMetadata;
};

// Intentionally accepts the Drizzle database or transaction executor; callers should use
// the same transaction as the action where one already exists.
export async function recordAuditEvent(executor: Pick<any, "insert">, event: AuditEventInput) {
  await executor.insert(activityEvents).values({
    actorType: event.actorType,
    customerAccountId: event.customerAccountId ?? null,
    ownerUserId: event.ownerUserId ?? null,
    action: event.action,
    entityType: event.entityType,
    entityId: event.entityId ?? null,
    metadata: event.metadata ?? null,
  });
}
