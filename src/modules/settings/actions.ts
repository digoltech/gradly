"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requirePermission } from "@/modules/auth/server";
import { StaffActionError } from "@/modules/staff/service";
import { settingsSchema, updateSettings } from "./service";

type SettingsState = { ok: boolean; message: string } | null;

export async function saveSettings(
  _: SettingsState,
  form: FormData,
): Promise<SettingsState> {
  const identity = await requirePermission("settings:manage");
  const result = settingsSchema.safeParse({
    name: form.get("name"),
    timeZone: form.get("timeZone"),
  });
  if (!result.success)
    return {
      ok: false,
      message:
        result.error.issues[0]?.message ?? "Check the settings and try again.",
    };

  try {
    await updateSettings(getDb(), identity.id, result.data);
  } catch (error) {
    if (error instanceof StaffActionError)
      return { ok: false, message: "Your account cannot make this change." };
    console.error("Gradmy organization settings update failed.");
    return {
      ok: false,
      message: "Settings could not be saved. Try again shortly.",
    };
  }
  revalidatePath("/admin/settings");
  revalidatePath("/admin/audit");
  return { ok: true, message: "Settings saved." };
}
