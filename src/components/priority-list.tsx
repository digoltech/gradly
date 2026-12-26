import Link from "next/link";
import type { ReactNode } from "react";
import { StatusBadge } from "./status-badge";

export type PriorityItem = {
  id: string;
  title: string;
  meta?: string;
  status?: string;
  href?: string;
};

export function PriorityList({
  items,
  empty,
}: {
  items: PriorityItem[];
  empty: ReactNode;
}) {
  if (!items.length)
    return <p className="py-6 text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="priority-list">
      {items.map((item) => {
        const body = (
          <>
            <span className="grid min-w-0 gap-0.5">
              <span className="truncate font-semibold">{item.title}</span>
              {item.meta && (
                <span className="truncate text-sm text-muted-foreground">
                  {item.meta}
                </span>
              )}
            </span>
            {item.status && <StatusBadge status={item.status} />}
          </>
        );
        return (
          <li key={item.id}>
            {item.href ? (
              <Link href={item.href} className="priority-item">
                {body}
              </Link>
            ) : (
              <div className="priority-item">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
