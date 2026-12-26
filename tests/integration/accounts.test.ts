import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { connectDatabase } from "@/db/runtime";
import { emailOutbox, roleGrant, user } from "@/db/schema";
import { decryptEmail } from "@/lib/crypto";
import { createAuth } from "@/modules/auth/config";
import { canAccessWorkspace } from "@/modules/auth/roles";
import { deliverQueuedEmails } from "@/modules/notifications/outbox";
import {
  acceptInvitation,
  bootstrapAdmin,
  inviteStaff,
  setAccountStatus,
  StaffActionError,
} from "@/modules/staff/service";

import { testDatabaseUrl } from "../test-database";

const baseURL = "http://127.0.0.1:3000";
const password = "test-password-for-gradly-only";
const changedPassword = "new-test-password-for-gradly";
const dbUrl = testDatabaseUrl();
let connection: ReturnType<typeof connectDatabase>;
let auth: ReturnType<typeof createAuth>;

let fixtureClient = 1;

class AuthBrowser {
  private readonly ip = "127.0.0." + fixtureClient++;
  private cookies = new Map<string, string>();

  get headers() {
    return new Headers({
      origin: baseURL,
      "x-forwarded-for": this.ip,
      cookie: [...this.cookies]
        .map(([key, value]) => `${key}=${value}`)
        .join("; "),
    });
  }

  async fetch(path: string, data?: unknown) {
    const headers = this.headers;
    if (data) headers.set("Content-Type", "application/json");
    const response = await auth.handler(
      new Request(new URL(path, baseURL), {
        method: data ? "POST" : "GET",
        headers,
        body: data ? JSON.stringify(data) : undefined,
      }),
    );
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(";")[0];
      const cut = pair.indexOf("=");
      const name = pair.slice(0, cut);
      const value = pair.slice(cut + 1);
      if (!value) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    return response;
  }
}

async function emailLink(
  kind: (typeof emailOutbox.$inferSelect)["kind"],
  to: string,
) {
  const rows = await connection.db
    .select()
    .from(emailOutbox)
    .where(eq(emailOutbox.kind, kind));
  for (const row of rows) {
    if (!row.encryptedPayload) continue;
    const payload = z
      .object({ to: z.email(), url: z.url() })
      .parse(JSON.parse(decryptEmail(row.encryptedPayload)));
    if (payload.to === to) return payload.url;
  }
  throw new Error("Expected email was not queued.");
}

async function register(browser: AuthBrowser, email: string) {
  const signup = await browser.fetch("/api/auth/sign-up/email", {
    name: "Gradly Test",
    email,
    password,
    callbackURL: `${baseURL}/workspace`,
  });
  expect(signup.status, "signup").toBe(200);
}

async function verify(browser: AuthBrowser, email: string) {
  const verifyResponse = await browser.fetch(
    await emailLink("verify_email", email),
  );
  expect(verifyResponse.status, "email verification").toBe(302);
  const [account] = await connection.db
    .select()
    .from(user)
    .where(eq(user.email, email));
  expect(account.emailVerified).toBe(true);
  return account;
}

async function authenticate(
  browser: AuthBrowser,
  email: string,
  value = password,
) {
  return browser.fetch("/api/auth/sign-in/email", { email, password: value });
}

beforeAll(async () => {
  if (
    !dbUrl ||
    !/^\/gradly_test(?:_[a-z0-9]+)?$/.test(new URL(dbUrl).pathname)
  ) {
    throw new Error(
      "Set TEST_DATABASE_URL to a fresh isolated gradly_test database.",
    );
  }
  vi.stubEnv("APP_URL", baseURL);
  vi.stubEnv("BETTER_AUTH_URL", baseURL);
  vi.stubEnv("BETTER_AUTH_SECRET", "gradly-isolated-integration-auth-key");
  vi.stubEnv("EMAIL_FROM", "sender@example.test");
  vi.stubEnv("RELOOP_API_KEY", "test-transport-only");
  connection = connectDatabase(dbUrl);
  await migrate(connection.db, { migrationsFolder: "drizzle" });
  // Re-running committed migrations should be a no-op.
  await migrate(connection.db, { migrationsFolder: "drizzle" });
  auth = createAuth(connection.db);
});

afterAll(async () => {
  await connection?.pool.end();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe.sequential("F01, F02 and F19 persisted account journeys", () => {
  const adminEmail = `admin-${randomUUID()}@example.test`;
  const mentorEmail = `mentor-${randomUUID()}@example.test`;

  it("verifies accounts and enforces invitation, role and suspension boundaries", async () => {
    const admin = new AuthBrowser();
    await register(admin, adminEmail);
    expect(
      (await authenticate(admin, adminEmail)).status,
      "unverified account",
    ).toBe(403);
    const account = await verify(admin, adminEmail);
    expect((await authenticate(admin, adminEmail)).status).toBe(200);

    const [first, repeated] = await Promise.all([
      bootstrapAdmin(connection.db, adminEmail),
      bootstrapAdmin(connection.db, adminEmail),
    ]);
    expect(first).toBe(repeated);
    const invitation = new URL(
      await emailLink("staff_invitation", adminEmail),
    ).searchParams.get("token");
    expect(invitation).toBeTruthy();
    await acceptInvitation(connection.db, account.id, invitation ?? "");
    await acceptInvitation(connection.db, account.id, invitation ?? "");
    expect(
      await connection.db
        .select()
        .from(roleGrant)
        .where(eq(roleGrant.userId, account.id)),
    ).toHaveLength(1);

    await connection.db
      .update(user)
      .set({ twoFactorEnabled: true })
      .where(eq(user.id, account.id));
    const reauth = new AuthBrowser();
    expect((await authenticate(reauth, adminEmail)).status).toBe(200);
    expect(
      (await auth.api.getSession({ headers: reauth.headers }))?.user.id,
    ).toBe(account.id);
    expect(
      (await reauth.fetch("/api/auth/two-factor/enable", { password })).status,
    ).toBe(404);

    await expect(
      setAccountStatus(connection.db, account.id, account.id, "suspended"),
    ).rejects.toMatchObject({ code: "LAST_ADMIN" });

    const mentor = new AuthBrowser();
    await register(mentor, mentorEmail);
    const mentorAccount = await verify(mentor, mentorEmail);
    await inviteStaff(connection.db, account.id, mentorEmail, "mentor");
    const mentorToken =
      new URL(
        await emailLink("staff_invitation", mentorEmail),
      ).searchParams.get("token") ?? "";
    await expect(
      acceptInvitation(connection.db, account.id, mentorToken),
    ).rejects.toBeInstanceOf(StaffActionError);
    await acceptInvitation(connection.db, mentorAccount.id, mentorToken);
    const grants = await connection.db
      .select()
      .from(roleGrant)
      .where(eq(roleGrant.userId, mentorAccount.id));
    expect(
      canAccessWorkspace(
        grants.map(({ role }) => role),
        "admin",
      ),
    ).toBe(false);

    expect((await authenticate(mentor, mentorEmail)).status).toBe(200);
    expect(
      await auth.api.getSession({ headers: mentor.headers }),
    ).not.toBeNull();
    await setAccountStatus(
      connection.db,
      account.id,
      mentorAccount.id,
      "suspended",
    );
    expect(await auth.api.getSession({ headers: mentor.headers })).toBeNull();
    expect((await authenticate(mentor, mentorEmail)).status).not.toBe(200);
  });

  it("resets passwords through a queued, single-use link", async () => {
    const email = `applicant-${randomUUID()}@example.test`;
    const applicant = new AuthBrowser();
    await register(applicant, email);
    await verify(applicant, email);
    expect((await authenticate(applicant, email)).status).toBe(200);
    const request = await applicant.fetch("/api/auth/request-password-reset", {
      email,
      redirectTo: `${baseURL}/reset-password`,
    });
    expect(request.status).toBe(200);
    const callback = await applicant.fetch(
      await emailLink("reset_password", email),
    );
    const redirectTo = callback.headers.get("location");
    const token = redirectTo
      ? new URL(redirectTo).searchParams.get("token")
      : null;
    expect(token).toBeTruthy();
    expect(
      (
        await applicant.fetch("/api/auth/reset-password", {
          token,
          newPassword: changedPassword,
        })
      ).status,
    ).toBe(200);
    expect(
      await auth.api.getSession({ headers: applicant.headers }),
    ).toBeNull();
    expect((await authenticate(applicant, email)).status).not.toBe(200);
    expect((await authenticate(applicant, email, changedPassword)).status).toBe(
      200,
    );
    expect(
      (
        await applicant.fetch("/api/auth/reset-password", {
          token,
          newPassword: password,
        })
      ).status,
    ).not.toBe(200);
  });

  it("claims queued messages once across sibling workers", async () => {
    const capturedIds = new Set<string>();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        expect(url).toBe("https://reloop.sh/api/mail/v1/send");
        const key = new Headers(init.headers).get("Idempotency-Key") ?? "";
        expect(key).not.toBe("");
        expect(capturedIds.has(key)).toBe(false);
        capturedIds.add(key);
        return Response.json({ success: true, messageId: randomUUID() });
      }),
    );
    try {
      const outcomes = await Promise.all([
        deliverQueuedEmails(connection.db),
        deliverQueuedEmails(connection.db),
      ]);
      expect(
        outcomes.reduce((total, outcome) => total + outcome.sent, 0),
      ).toBeGreaterThan(0);
      expect(outcomes.every((outcome) => outcome.failed === 0)).toBe(true);
      const delivered = await connection.db
        .select()
        .from(emailOutbox)
        .where(eq(emailOutbox.status, "sent"));
      expect(delivered.every((item) => item.encryptedPayload === null)).toBe(
        true,
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
