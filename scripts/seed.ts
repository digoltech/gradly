import { randomUUID } from "node:crypto";
import { loadEnvConfig } from "@next/env";
import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { connectDatabase } from "../src/db/runtime";
import { account, roleGrant, user } from "../src/db/schema";
import { ConfigurationError, databaseUrl } from "../src/lib/env";
import { type StaffRole } from "../src/modules/auth/roles";

const fixtures: { label: string; role: StaffRole | null }[] = [
  { label: "admin", role: "admin" },
  { label: "mentor", role: "mentor" },
  { label: "management", role: "management" },
  { label: "applicant", role: null },
];

async function main() {
  loadEnvConfig(process.cwd(), true);
  const url = databaseUrl("TEST_DATABASE_URL");
  const password = process.env.GRADMY_SEED_PASSWORD ?? "";
  if (
    process.env.NODE_ENV === "production" ||
    new URL(url).pathname !== "/gradmy_test"
  ) {
    throw new Error("Seed requires the isolated gradmy_test database.");
  }
  if (password.length < 12 || password.length > 128)
    throw new Error("Set GRADMY_SEED_PASSWORD to 12–128 characters.");
  const connection = connectDatabase(url);
  try {
    const hash = await hashPassword(password);
    await connection.db.transaction(async (tx) => {
      for (const { label, role } of fixtures) {
        const email = `${label}@gradmy.example`;
        const [existing] = await tx
          .select({ id: user.id })
          .from(user)
          .where(eq(user.email, email));
        if (existing) continue;

        const userId = randomUUID();
        await tx.insert(user).values({
          id: userId,
          name: `Demo ${label}`,
          email,
          emailVerified: true,
        });
        await tx.insert(account).values({
          id: randomUUID(),
          providerId: "credential",
          userId,
          accountId: userId,
          password: hash,
        });
        if (role) await tx.insert(roleGrant).values({ userId, role });
      }
    });
    console.log("Fictional accounts created on the isolated test database.");
  } finally {
    await connection.pool.end();
  }
}

main().catch((error: unknown) => {
  if (error instanceof ConfigurationError) console.error(error.message);
  else if (
    error instanceof Error &&
    /^(Seed requires|Set GRADMY_SEED_PASSWORD)/.test(error.message)
  )
    console.error(error.message);
  else console.error("Could not seed the isolated test database.");
  process.exitCode = 1;
});
