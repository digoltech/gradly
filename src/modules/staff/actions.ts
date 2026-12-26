"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { ConfigurationError } from "@/lib/env";
import { requireIdentity, requirePermission } from "@/modules/auth/server";
import { staffRoles } from "@/modules/auth/roles";
import { emailSchema, invitationTokenSchema } from "@/modules/auth/schemas";
import { scheduleEmailDelivery } from "@/modules/notifications/delivery";
import {
  acceptInvitation,
  inviteStaff,
  revokeInvitation,
  revokeStaffRole,
  setAccountStatus,
  StaffActionError,
} from "./service";

type ActionState = { message: string; type: "success" | "error" } | null;

function failure(error: unknown): ActionState {
  if (error instanceof StaffActionError) {
    if (error.code === "LAST_ADMIN")
      return { type: "error", message: "Keep at least one active admin." };
    if (error.code === "CONFLICT")
      return { type: "error", message: "That account already has this role." };
    if (error.code === "FORBIDDEN")
      return {
        type: "error",
        message: "Your account cannot make this change.",
      };
    return { type: "error", message: "This record is unavailable." };
  }
  if (error instanceof ConfigurationError)
    return { type: "error", message: "Email delivery is not configured." };
  console.error("Gradmy staff action failed.");
  return {
    type: "error",
    message: "The change could not be saved. Try again shortly.",
  };
}

export async function sendStaffInvitation(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  const identity = await requirePermission("staff:manage");
  const data = z
    .object({ email: emailSchema, role: z.enum(staffRoles) })
    .safeParse({
      email: form.get("email"),
      role: form.get("role"),
    });
  if (!data.success)
    return {
      type: "error",
      message: "Enter a valid email address and select a role.",
    };
  try {
    await inviteStaff(getDb(), identity.id, data.data.email, data.data.role);
    scheduleEmailDelivery();
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/staff");
  return {
    type: "success",
    message: "Invitation queued. Check delivery in the invitations list.",
  };
}

export async function acceptStaffInvitation(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  const identity = await requireIdentity();
  const parsed = invitationTokenSchema.safeParse(form.get("token"));
  if (!parsed.success)
    return { type: "error", message: "This invitation link is unavailable." };

  try {
    await acceptInvitation(getDb(), identity.id, parsed.data);
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/staff");
  redirect("/workspace");
}

export async function updateStaff(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  const identity = await requirePermission("staff:manage");
  const schema = z.discriminatedUnion("intent", [
    z.object({ intent: z.literal("revoke-invitation"), id: z.uuid() }),
    z.object({
      intent: z.literal("revoke-role"),
      id: z.string().min(1).max(100),
      role: z.enum(staffRoles),
    }),
    z.object({
      intent: z.literal("change-status"),
      id: z.string().min(1).max(100),
      status: z.enum(["active", "suspended"]),
    }),
  ]);
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success)
    return { type: "error", message: "Check the information and try again." };

  try {
    const data = parsed.data;
    if (data.intent === "revoke-invitation")
      await revokeInvitation(getDb(), identity.id, data.id);
    if (data.intent === "revoke-role")
      await revokeStaffRole(getDb(), identity.id, data.id, data.role);
    if (data.intent === "change-status")
      await setAccountStatus(getDb(), identity.id, data.id, data.status);
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/staff");
  if (
    parsed.data.intent !== "revoke-invitation" &&
    parsed.data.id === identity.id
  )
    redirect("/workspace");
  return { type: "success", message: "Change saved." };
}
