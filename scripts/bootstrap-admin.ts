import { loadEnvConfig } from "@next/env";
import { connectDatabase } from "../src/db/runtime";
import { ConfigurationError, databaseUrl } from "../src/lib/env";
import { emailSchema } from "../src/modules/auth/schemas";
import { deliverQueuedEmails } from "../src/modules/notifications/outbox";
import { bootstrapAdmin, StaffActionError } from "../src/modules/staff/service";

async function main() {
  loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");
  const result = emailSchema.safeParse(process.argv[2]);
  if (
    !result.success ||
    process.argv.slice(3).some((argument) => argument !== "--send")
  ) {
    console.error(
      "Usage: npm run db:bootstrap-admin -- <admin-email> [--send]",
    );
    process.exitCode = 1;
    return;
  }

  const connection = connectDatabase(databaseUrl("DATABASE_URL"));
  try {
    await bootstrapAdmin(connection.db, result.data);
    console.log("The first admin invitation is queued.");
    if (process.argv.includes("--send")) {
      const outcome = await deliverQueuedEmails(connection.db);
      console.log(
        `Outbox processed. Sent: ${outcome.sent}. Retrying: ${outcome.rescheduled}. Failed: ${outcome.failed}.`,
      );
      if (!outcome.sent || outcome.failed) process.exitCode = 1;
    }
  } finally {
    await connection.pool.end();
  }
}

main().catch((error: unknown) => {
  const message =
    error instanceof ConfigurationError
      ? error.message
      : error instanceof StaffActionError
        ? "An admin or a first-admin invitation already exists."
        : "The first admin invitation could not be queued.";
  console.error(message);
  process.exitCode = 1;
});
