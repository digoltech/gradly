import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth";

const date = (name: string) => timestamp(name, { withTimezone: true });

export const staffRole = pgEnum("staff_role", [
  "admin",
  "mentor",
  "management",
]);
export const invitationStatus = pgEnum("invitation_status", [
  "pending",
  "accepted",
  "revoked",
  "expired",
]);
export const emailKind = pgEnum("email_kind", [
  "verify_email",
  "reset_password",
  "staff_invitation",
]);
export const deliveryStatus = pgEnum("delivery_status", [
  "pending",
  "processing",
  "sent",
  "failed",
]);

export const roleGrant = pgTable(
  "role_grants",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: staffRole("role").notNull(),
    grantedBy: text("granted_by").references(() => user.id),
    createdAt: date("created_at").notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.role] }),
    index("role_grants_role_idx").on(table.role),
    index("role_grants_actor_idx").on(table.grantedBy),
  ],
);

export const staffInvitation = pgTable(
  "staff_invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    role: staffRole("role").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    status: invitationStatus("status").notNull().default("pending"),
    invitedBy: text("invited_by").references(() => user.id),
    acceptedBy: text("accepted_by").references(() => user.id),
    expiresAt: date("expires_at").notNull(),
    createdAt: date("created_at").notNull().defaultNow(),
    decidedAt: date("decided_at"),
  },
  (table) => [
    index("staff_invitations_email_idx").on(table.email),
    index("staff_invitations_invited_by_idx").on(table.invitedBy),
    index("staff_invitations_accepted_by_idx").on(table.acceptedBy),
    check(
      "staff_invitations_email_normalized",
      sql`${table.email} = lower(btrim(${table.email}))`,
    ),
  ],
);

export const organizationSettings = pgTable(
  "organization_settings",
  {
    id: integer("id").primaryKey().default(1),
    name: text("name").notNull(),
    timeZone: text("time_zone").notNull(),
    updatedAt: date("updated_at").notNull().defaultNow(),
  },
  (table) => [check("organization_settings_singleton", sql`${table.id} = 1`)],
);

export const auditEvent = pgTable(
  "audit_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorId: text("actor_id").references(() => user.id),
    action: text("action").notNull(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull(),
    changes: jsonb("changes")
      .$type<Record<string, string | boolean>>()
      .notNull()
      .default({}),
    createdAt: date("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("audit_events_actor_idx").on(table.actorId),
    index("audit_events_target_idx").on(table.targetType, table.targetId),
    index("audit_events_time_idx").on(table.createdAt, table.id),
  ],
);

export const emailOutbox = pgTable(
  "email_outbox",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: emailKind("kind").notNull(),
    status: deliveryStatus("status").notNull().default("pending"),
    encryptedPayload: text("encrypted_payload"),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    relatedInvitationId: uuid("related_invitation_id").references(
      () => staffInvitation.id,
    ),
    attempts: integer("attempts").notNull().default(0),
    availableAt: date("available_at").notNull().defaultNow(),
    expiresAt: date("expires_at").notNull(),
    leaseExpiresAt: date("lease_expires_at"),
    leaseToken: uuid("lease_token"),
    providerMessageId: text("provider_message_id"),
    lastError: text("last_error"),
    createdAt: date("created_at").notNull().defaultNow(),
    sentAt: date("sent_at"),
  },
  (table) => [
    index("email_outbox_delivery_idx").on(
      table.status,
      table.availableAt,
      table.id,
    ),
    index("email_outbox_invitation_idx").on(table.relatedInvitationId),
    check("email_outbox_attempts_nonnegative", sql`${table.attempts} >= 0`),
  ],
);

export const notification = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    body: text("body").notNull(),
    href: text(),
    readAt: date("read_at"),
    createdAt: date("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("notifications_inbox_idx").on(
      table.userId,
      table.createdAt,
      table.id,
    ),
  ],
);
