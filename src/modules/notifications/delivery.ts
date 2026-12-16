import "server-only";
import { after } from "next/server";
import { getDb } from "@/db";
import { deliverQueuedEmails } from "./outbox";

export function scheduleEmailDelivery() {
  after(async () => {
    try {
      const result = await deliverQueuedEmails(getDb(), 3);
      if (result.failed) console.error("Gradly email delivery reported failed messages.");
    } catch {
      console.error("Gradly could not process the email outbox.");
    }
  });
}
