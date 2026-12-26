import "server-only";
import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNotNull,
  isNull,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { AnyPgColumn, PgSelect } from "drizzle-orm/pg-core";
import { z } from "zod";
import type { GradmyDb, GradmyTransaction } from "@/db/runtime";
import {
  auditEvent,
  emailOutbox,
  notification,
  roleGrant,
  staffInvitation,
  user,
} from "@/db/schema";
import { formatDate } from "@/lib/dates";
import { roleTitles } from "@/modules/auth/roles";
import type { TableColumn, TableRecord, TableSort } from "@/lib/table-data";

type Database = GradmyDb | GradmyTransaction;
const define = (title: string, sort: TableSort, columns: TableColumn[]) => ({
  title,
  sort,
  columns,
});
export const workspaceReports = {
  accounts: define("Account directory", { key: "name", direction: "asc" }, [
    { key: "name", label: "Name" },
    { key: "email", label: "Email" },
    { key: "status", label: "Status", status: true },
    { key: "verification", label: "Verification" },
    { key: "roles", label: "Roles" },
  ]),
  invitations: define(
    "Staff invitations",
    { key: "created", direction: "desc" },
    [
      { key: "email", label: "Email" },
      { key: "role", label: "Role" },
      { key: "status", label: "Status", status: true },
      { key: "delivery", label: "Email delivery" },
      { key: "created", label: "Created" },
    ],
  ),
  audit: define("Audit events", { key: "created", direction: "desc" }, [
    { key: "action", label: "Event" },
    { key: "type", label: "Target type" },
    { key: "target", label: "Target ID" },
    { key: "actor", label: "Actor" },
    { key: "created", label: "Time" },
    { key: "changes", label: "Changes" },
  ]),
  notifications: define("Inbox", { key: "created", direction: "desc" }, [
    { key: "title", label: "Notification" },
    { key: "body", label: "Message" },
    { key: "status", label: "Status", status: true },
    { key: "created", label: "Received" },
  ]),
};

export const workspaceReportName = z.enum([
  "accounts",
  "invitations",
  "audit",
  "notifications",
]);
export type WorkspaceReport = z.infer<typeof workspaceReportName>;

const accountStatus = z.enum(["active", "suspended"]);
const inviteStatus = z.enum(["pending", "accepted", "revoked", "expired"]);
const inboxStatus = z.enum(["read", "unread"]);
const filterStatus = {
  accounts: accountStatus,
  invitations: inviteStatus,
  audit: undefined,
  notifications: inboxStatus,
};

export function workspaceFilters(
  kind: WorkspaceReport,
  input: Record<string, unknown>,
) {
  const q = typeof input.q === "string" ? input.q.trim().slice(0, 100) : "";
  const status = filterStatus[kind]?.safeParse(input.status).data;
  const type =
    kind === "audit" && typeof input.type === "string"
      ? input.type.trim().slice(0, 100)
      : "";
  return { q, status, type };
}

export function workspaceSort(
  kind: WorkspaceReport,
  input: Record<string, unknown>,
): TableSort {
  const definition = workspaceReports[kind];
  const key = definition.columns.find(
    (column) => column.key === input.sort,
  )?.key;
  return key
    ? { key, direction: input.dir === "desc" ? "desc" : "asc" }
    : definition.sort;
}

const invitationState =
  sql<string>`case when ${staffInvitation.status} = 'pending' and ${staffInvitation.expiresAt} <= now()
  then 'expired' else ${staffInvitation.status} end`.as("invitation_state");
const accountRoles = sql<
  string | null
>`(select string_agg(${roleGrant.role}::text, ',' order by ${roleGrant.role}::text)
  from ${roleGrant} where ${roleGrant.userId} = ${user.id})`.as("roles");
const inboxState =
  sql<string>`case when ${notification.readAt} is null then 'Unread' else 'Read' end`.as(
    "inbox_state",
  );

const fields = {
  accounts: {
    id: user.id,
    name: user.name,
    email: user.email,
    status: user.status,
    verification: user.emailVerified,
    roles: accountRoles,
  },
  invitations: {
    id: staffInvitation.id,
    email: staffInvitation.email,
    role: staffInvitation.role,
    status: invitationState,
    delivery: emailOutbox.status,
    created: staffInvitation.createdAt,
  },
  audit: {
    id: auditEvent.id,
    action: auditEvent.action,
    type: auditEvent.targetType,
    target: auditEvent.targetId,
    actor: auditEvent.actorId,
    created: auditEvent.createdAt,
    changes: auditEvent.changes,
  },
  notifications: {
    id: notification.id,
    title: notification.title,
    body: notification.body,
    href: notification.href,
    status: inboxState,
    created: notification.createdAt,
  },
};

const auditTitles: Record<string, string> = {
  "staff.invited": "Staff invitation created",
  "staff.bootstrap_invited": "First admin invited",
  "staff.invitation_accepted": "Staff invitation accepted",
  "staff.invitation_revoked": "Staff invitation revoked",
  "staff.role_revoked": "Staff role revoked",
  "account.status_changed": "Account status changed",
  "settings.updated": "Organization settings updated",
  "directory.exported": "Intern directory downloaded",
  "report.exported": "Report downloaded",
};

function buildQuery(
  db: Database,
  kind: WorkspaceReport,
  actor: string,
  filters: ReturnType<typeof workspaceFilters>,
  ids?: string[],
) {
  const q = `%${filters.q}%`;
  const selected = (field: AnyPgColumn) =>
    ids ? inArray(field, ids) : undefined;
  const status = (field: AnyPgColumn) =>
    filters.status ? eq(field, filters.status) : undefined;
  switch (kind) {
    case "accounts":
      return db
        .select(fields.accounts)
        .from(user)
        .where(
          and(
            selected(user.id),
            filters.q
              ? or(ilike(user.name, q), ilike(user.email, q))
              : undefined,
            status(user.status),
          ),
        );
    case "invitations":
      return db
        .select(fields.invitations)
        .from(staffInvitation)
        .leftJoin(
          emailOutbox,
          eq(emailOutbox.relatedInvitationId, staffInvitation.id),
        )
        .where(
          and(
            selected(staffInvitation.id),
            filters.q ? ilike(staffInvitation.email, q) : undefined,
            filters.status
              ? eq(invitationState.sql, filters.status)
              : undefined,
          ),
        );
    case "audit":
      return db
        .select(fields.audit)
        .from(auditEvent)
        .where(
          and(
            selected(auditEvent.id),
            filters.type
              ? ilike(auditEvent.targetType, `%${filters.type}%`)
              : undefined,
            filters.q
              ? or(ilike(auditEvent.action, q), ilike(auditEvent.targetId, q))
              : undefined,
          ),
        );
    case "notifications":
      return db
        .select(fields.notifications)
        .from(notification)
        .where(
          and(
            selected(notification.id),
            eq(notification.userId, actor),
            filters.q
              ? or(ilike(notification.title, q), ilike(notification.body, q))
              : undefined,
            filters.status === "read"
              ? isNotNull(notification.readAt)
              : filters.status === "unread"
                ? isNull(notification.readAt)
                : undefined,
          ),
        );
  }
}

export async function workspaceReportCount(
  db: Database,
  kind: WorkspaceReport,
  actor: string,
  filters: ReturnType<typeof workspaceFilters>,
) {
  const [result] = await db
    .select({ total: count() })
    .from(buildQuery(db, kind, actor, filters).as("report"));
  return result.total;
}

function paginate<T extends PgSelect>(
  query: T,
  order: Record<string, AnyPgColumn | SQL.Aliased>,
  sorting: TableSort,
  limit: number,
  offset: number,
) {
  const field = order[sorting.key];
  return query
    .orderBy(
      sorting.direction === "asc" ? asc(field) : desc(field),
      asc(order.id),
    )
    .limit(limit)
    .offset(offset);
}

/** Notification links are stored data, so only known in-app destinations are rendered as links. */
export function safeNotificationHref(href: unknown) {
  return typeof href === "string" &&
    /^\/(?:notifications\/announcements\/[0-9a-f-]{36}|intern\/learning\/[0-9a-f-]{36}\?enrollment=[0-9a-f-]{36})$/i.test(
      href,
    )
    ? href
    : undefined;
}

export async function workspaceReportRows(
  db: Database,
  kind: WorkspaceReport,
  actor: string,
  filters: ReturnType<typeof workspaceFilters>,
  sorting: TableSort,
  limit: number,
  offset = 0,
  ids?: string[],
  timeZone?: string,
): Promise<TableRecord[]> {
  const query = buildQuery(db, kind, actor, filters, ids).$dynamic();
  const rows = await paginate(query, fields[kind], sorting, limit, offset);
  return rows.map(({ id, ...record }) => ({
    id,
    href: "href" in record ? safeNotificationHref(record.href) : undefined,
    cells: Object.fromEntries(
      Object.entries(record)
        .filter(([key]) => key !== "href")
        .map(([key, value]) => {
          if (value instanceof Date) return [key, formatDate(value, timeZone)];
          if (key === "verification")
            return [key, value ? "Email verified" : "Verification pending"];
          if (
            key === "role" &&
            typeof value === "string" &&
            Object.hasOwn(roleTitles, value)
          )
            return [key, roleTitles[value as keyof typeof roleTitles]];
          if (key === "roles")
            return [
              key,
              typeof value === "string" && value
                ? value.replaceAll(",", ", ")
                : "Applicant",
            ];
          if (key === "actor" && !value) return [key, "System"];
          if (key === "action" && typeof value === "string")
            return [key, auditTitles[value] ?? value];
          if (key === "changes" && value && typeof value === "object")
            return [
              key,
              Object.entries(value)
                .map(
                  ([key, value]) =>
                    `${key.replace(/([A-Z])/g, " $1").toLowerCase()}: ${String(value)}`,
                )
                .join(" · "),
            ];
          return [key, value];
        }),
    ),
  }));
}
