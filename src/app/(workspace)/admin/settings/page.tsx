import type { Metadata } from "next";
import { getDb } from "@/db";
import { PageHeader } from "@/components/page-header";
import { requirePermission } from "@/modules/auth/server";
import { readSettings } from "@/modules/settings/service";
import { SettingsForm } from "@/modules/settings/form";

export const metadata: Metadata = { title: "Settings" };

export default async function Settings() {
  await requirePermission("settings:manage");
  const settings = await readSettings(getDb());
  return (
    <>
      <PageHeader
        title="Organization settings"
        description="Set the defaults for this company’s workspace."
      />
      <SettingsForm {...settings} />
    </>
  );
}
