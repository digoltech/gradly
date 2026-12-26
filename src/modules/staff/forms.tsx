"use client";

import { useActionState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { roleTitles, staffRoles, type StaffRole } from "@/modules/auth/roles";
import {
  acceptStaffInvitation,
  sendStaffInvitation,
  updateStaff,
} from "./actions";

function Feedback({
  state,
}: {
  state: { type: "success" | "error"; message: string } | null;
}) {
  return state ? (
    <p
      role={state.type === "error" ? "alert" : "status"}
      className={`text-xs ${state.type === "error" ? "text-destructive" : "text-muted-foreground"}`}
    >
      {state.message}
    </p>
  ) : null;
}

export function InvitationForm() {
  const [state, action, pending] = useActionState(sendStaffInvitation, null);
  return (
    <form action={action} className="grid gap-4">
      <Field
        id="staff-email"
        name="email"
        label="Staff email"
        type="email"
        autoComplete="email"
        required
        maxLength={254}
      />
      <div className="grid gap-1.5">
        <label htmlFor="staff-role" className="text-sm font-semibold">
          Workspace role
        </label>
        <select
          className={inputClass}
          id="staff-role"
          name="role"
          defaultValue="mentor"
        >
          {staffRoles.map((role) => (
            <option key={role} value={role}>
              {roleTitles[role]}
            </option>
          ))}
        </select>
      </div>
      <div className="flex justify-end">
        <Button type="submit" disabled={pending}>
          {pending ? "Queuing…" : "Send invitation"}
        </Button>
      </div>
      <Feedback state={state} />
    </form>
  );
}

export function AcceptInvitationForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(acceptStaffInvitation, null);
  return (
    <form action={action} className="grid justify-items-start gap-2">
      <input type="hidden" name="token" value={token} />
      <Button type="submit" disabled={pending}>
        {pending ? "Accepting…" : "Accept invitation"}
      </Button>
      <Feedback state={state} />
    </form>
  );
}

type Mutation =
  | { intent: "revoke-invitation" }
  | { intent: "revoke-role"; role: StaffRole }
  | { intent: "change-status"; status: "active" | "suspended" };

export function StaffMutation({
  fields,
  id,
  label,
  confirmation,
}: {
  fields: Mutation;
  id: string;
  label: string;
  confirmation: string;
}) {
  const [state, action, pending] = useActionState(updateStaff, null);
  function confirmChange(event: FormEvent<HTMLFormElement>) {
    if (!window.confirm(confirmation)) event.preventDefault();
  }
  return (
    <form
      action={action}
      onSubmit={confirmChange}
      className="grid justify-items-start gap-1"
    >
      <input type="hidden" name="id" value={id} />
      {Object.entries(fields).map(([name, value]) => (
        <input type="hidden" name={name} value={value} key={name} />
      ))}
      <Button
        variant="outline"
        type="submit"
        className="min-h-9 px-2.5 text-xs"
        disabled={pending}
      >
        {pending ? "Saving…" : label}
      </Button>
      <Feedback state={state} />
    </form>
  );
}
