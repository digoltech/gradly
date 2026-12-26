"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { notification } from "@/db/schema";
import { requireIdentity } from "@/modules/auth/server";

export async function markRead(form: FormData) {
  const identity = await requireIdentity();
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return;

  await getDb()
    .update(notification)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notification.id, id.data),
        eq(notification.userId, identity.id),
        isNull(notification.readAt),
      ),
    );
  revalidatePath("/notifications");
  revalidatePath("/intern/notifications");
}

export async function markAllRead() {
  const identity = await requireIdentity();
  await getDb()
    .update(notification)
    .set({ readAt: new Date() })
    .where(
      and(eq(notification.userId, identity.id), isNull(notification.readAt)),
    );
  revalidatePath("/notifications");
  revalidatePath("/intern/notifications");
}
