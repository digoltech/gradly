"use client";

import { useActionState } from "react";
import { FormSection, SaveBar } from "@/components/form-section";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { saveSettings } from "./actions";

export function SettingsForm({
  name,
  timeZone,
}: {
  name: string;
  timeZone: string;
}) {
  const [state, action, pending] = useActionState(saveSettings, null);
  const result = state ? (
    <span
      role={state.ok ? "status" : "alert"}
      className={state.ok ? "text-success" : "text-destructive"}
    >
      {state.message}
    </span>
  ) : (
    "Changes apply to documents and reports created after saving."
  );
  return (
    <form action={action} className="section-card max-w-4xl">
      <fieldset disabled={pending} className="grid min-w-0 gap-4">
        <FormSection
          title="Organization"
          description="The name printed on issued documents."
          columns={1}
        >
          <Field
            id="organization-name"
            name="name"
            label="Organization name"
            defaultValue={name}
            maxLength={100}
            required
          />
        </FormSection>
        <FormSection
          title="Regional defaults"
          description="Used to show dates and times in staff reports and the audit log."
          columns={1}
        >
          <Field
            id="organization-timezone"
            name="timeZone"
            label="Default timezone"
            defaultValue={timeZone}
            maxLength={64}
            required
            hint="An IANA name, for example Asia/Kolkata."
          />
        </FormSection>
        <SaveBar note={result}>
          <Button type="submit" aria-busy={pending}>
            {pending ? "Saving…" : "Save settings"}
          </Button>
        </SaveBar>
      </fieldset>
    </form>
  );
}
