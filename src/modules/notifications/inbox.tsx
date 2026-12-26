import "server-only";
import Link from "next/link";
import { and, count, desc, eq, isNull } from "drizzle-orm";
import { ChipFilter } from "@/components/chip-filter";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { notification } from "@/db/schema";
import { pageNumber, pageSize } from "@/lib/pagination";
import { requireIdentity } from "@/modules/auth/server";
import { NotificationSettings } from "@/modules/closure/announcement-ui";
import { safeNotificationHref } from "@/modules/workspace-reports";
import { markAllRead, markRead } from "./actions";

const zone = "Asia/Kolkata";
const dayKey = new Intl.DateTimeFormat("en-CA", {
  timeZone: zone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const dayLabel = new Intl.DateTimeFormat("en-IN", {
  timeZone: zone,
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const timeLabel = new Intl.DateTimeFormat("en-IN", {
  timeZone: zone,
  hour: "numeric",
  minute: "2-digit",
});

function heading(key: string, today: string, yesterday: string, date: Date) {
  if (key === today) return "Today";
  if (key === yesterday) return "Yesterday";
  return dayLabel.format(date);
}

/** The signed-in user's own notifications, newest first, grouped by day. Scope is always the actor's user id. */
export async function NotificationInbox({
  actorId,
  path,
  query,
}: {
  actorId: string;
  path: string;
  query: Record<string, string | undefined>;
}) {
  const unreadOnly = query.status === "unread";
  const page = pageNumber(query.page);
  const db = getDb();
  const mine = eq(notification.userId, actorId);
  const [[{ total }], [{ unread }], rows] = await Promise.all([
    db.select({ total: count() }).from(notification).where(mine),
    db
      .select({ unread: count() })
      .from(notification)
      .where(and(mine, isNull(notification.readAt))),
    db
      .select()
      .from(notification)
      .where(and(mine, unreadOnly ? isNull(notification.readAt) : undefined))
      .orderBy(desc(notification.createdAt), desc(notification.id))
      .limit(pageSize + 1)
      .offset((page - 1) * pageSize),
  ]);
  const more = rows.length > pageSize;
  const items = rows.slice(0, pageSize);
  const now = new Date();
  const today = dayKey.format(now);
  const yesterday = dayKey.format(new Date(now.getTime() - 86_400_000));
  const groups = new Map<string, { label: string; items: typeof items }>();
  for (const item of items) {
    const key = dayKey.format(item.createdAt);
    const group = groups.get(key) ?? {
      label: heading(key, today, yesterday, item.createdAt),
      items: [],
    };
    group.items.push(item);
    groups.set(key, group);
  }
  const link = (next: { status?: string; page?: number }) => {
    const params = new URLSearchParams();
    if (next.status) params.set("status", next.status);
    if (next.page && next.page > 1) params.set("page", String(next.page));
    const search = params.toString();
    return search ? `${path}?${search}` : path;
  };
  const status = unreadOnly ? "unread" : undefined;

  return (
    <section className="grid gap-4" aria-labelledby="inbox-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="inbox-heading" className="sr-only">
          Inbox
        </h2>
        <ChipFilter
          label="Filter notifications"
          options={[
            { label: "All", href: link({}), active: !unreadOnly, count: total },
            {
              label: "Unread",
              href: link({ status: "unread" }),
              active: unreadOnly,
              count: unread,
            },
          ]}
        />
        {unread > 0 && (
          <form action={markAllRead}>
            <Button variant="outline" type="submit">
              Mark all as read
            </Button>
          </form>
        )}
      </div>
      {items.length === 0 ? (
        <EmptyState
          title={
            unreadOnly && total
              ? "No unread notifications"
              : "You’re all caught up."
          }
          description={
            unreadOnly && total
              ? "Everything here has been read."
              : "Announcements, lesson releases and deadline reminders appear here."
          }
        />
      ) : (
        [...groups.entries()].map(([key, group]) => (
          <section
            key={key}
            className="grid gap-2"
            aria-labelledby={`day-${key}`}
          >
            <h3 id={`day-${key}`} className="notification-day">
              {group.label}
            </h3>
            <ul className="notification-list">
              {group.items.map((item) => {
                const href = safeNotificationHref(item.href);
                const isUnread = !item.readAt;
                return (
                  <li
                    key={item.id}
                    className="notification-item"
                    data-unread={isUnread || undefined}
                  >
                    <span className="notification-dot" aria-hidden="true" />
                    <div className="grid min-w-0 gap-0.5">
                      <p className="flex flex-wrap items-baseline gap-x-2 font-semibold">
                        {href ? (
                          <Link href={href} className="notification-link">
                            {item.title}
                          </Link>
                        ) : (
                          <span className="break-words">{item.title}</span>
                        )}
                        {isUnread && <span className="sr-only">(unread)</span>}
                      </p>
                      <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">
                        {item.body}
                      </p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        <time dateTime={item.createdAt.toISOString()}>
                          {timeLabel.format(item.createdAt)}
                        </time>
                      </p>
                    </div>
                    {isUnread && (
                      <form action={markRead} className="notification-action">
                        <input type="hidden" name="id" value={item.id} />
                        <Button
                          type="submit"
                          variant="ghost"
                          className="whitespace-nowrap"
                        >
                          Mark as read
                        </Button>
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
      {(page > 1 || more) && (
        <nav
          aria-label="Notification pages"
          className="flex flex-wrap items-center justify-between gap-3"
        >
          {page > 1 ? (
            <Button asChild variant="outline">
              <Link href={link({ status, page: page - 1 })}>Newer</Link>
            </Button>
          ) : (
            <span />
          )}
          <span className="text-sm text-muted-foreground tabular-nums">
            Page {page}
          </span>
          {more ? (
            <Button asChild variant="outline">
              <Link href={link({ status, page: page + 1 })}>Older</Link>
            </Button>
          ) : (
            <span />
          )}
        </nav>
      )}
    </section>
  );
}

/** Shared by /notifications (staff) and /intern/notifications; `path` keeps filter and page links on the current route. */
export async function NotificationsPage({
  path,
  query,
}: {
  path: string;
  query: Record<string, string | undefined>;
}) {
  const identity = await requireIdentity();
  return (
    <>
      <PageHeader
        title="Notifications"
        description="Updates sent to your Gradmy account."
      />
      <NotificationInbox actorId={identity.id} path={path} query={query} />
      <NotificationSettings />
    </>
  );
}
