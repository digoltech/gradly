"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { saveSettings } from "./actions";

export function SettingsForm({ name, timeZone }: { name: string; timeZone: string }) {
  const [state, action, pending] = useActionState(saveSettings, null);
  return (
    <form action={action} className="surface grid max-w-2xl justify-items-start gap-4 p-5 sm:p-7">
      <div className="grid w-full gap-4 sm:grid-cols-2">
        <Field id="organization-name" name="name" label="Organization name" defaultValue={name} maxLength={100} required />
        <Field id="organization-timezone" name="timeZone" label="Default timezone" defaultValue={timeZone} maxLength={64} required />
      </div>
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save settings"}</Button>
      {state ? <p role={state.ok ? "status" : "alert"} className={state.ok ? "text-sm text-muted-foreground" : "text-sm text-destructive"}>{state.message}</p> : null}
    </form>
  );
}
