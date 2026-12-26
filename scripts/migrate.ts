import { loadEnvConfig } from "@next/env";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { grantRuntimePrivileges } from "../src/db/runtime-privileges";
import { connectDatabase } from "../src/db/runtime";
import { ConfigurationError, databaseUrl } from "../src/lib/env";

async function main() {
  loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");
  const url = databaseUrl("DATABASE_MIGRATION_URL");
  if (new URL(url).hostname.includes("-pooler.")) {
    throw new ConfigurationError("DATABASE_MIGRATION_URL");
  }

  const owner = new URL(url);
  const runtime = process.env.DATABASE_URL
    ? new URL(databaseUrl("DATABASE_URL"))
    : null;
  if (
    runtime &&
    (owner.username === runtime.username ||
      owner.pathname !== runtime.pathname ||
      owner.hostname !== runtime.hostname.replace("-pooler.", "."))
  ) {
    throw new ConfigurationError("DATABASE_URL");
  }

  const connection = connectDatabase(url);
  try {
    await migrate(connection.db, { migrationsFolder: "drizzle" });
    if (runtime)
      await grantRuntimePrivileges(
        connection.db,
        decodeURIComponent(runtime.username),
      );
    console.log("Gradmy migrations applied.");
  } finally {
    await connection.pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(
    error instanceof ConfigurationError
      ? error.message
      : "Migration failed. Check the database version, credentials and schema state.",
  );
  process.exitCode = 1;
});
