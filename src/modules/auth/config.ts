import { betterAuth } from "better-auth/minimal";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { GradmyDb } from "@/db/runtime";
import * as schema from "@/db/schema";
import { authConfig } from "@/lib/env";
import { queueEmail } from "@/modules/notifications/outbox";
import {
  emailFormSchema,
  resetPasswordSchema,
  signInSchema,
  signUpSchema,
} from "./schemas";

const oneHour = 60 * 60;
const resetExpiry = 30 * 60;

const validatedPaths = {
  "/sign-up/email": signUpSchema,
  "/sign-in/email": signInSchema,
  "/send-verification-email": emailFormSchema,
  "/request-password-reset": emailFormSchema,
  "/reset-password": z.object({
    newPassword: resetPasswordSchema.shape.password,
  }),
} as const;

async function activeUser(db: GradmyDb, id: string) {
  const [account] = await db
    .select({ status: schema.user.status })
    .from(schema.user)
    .where(eq(schema.user.id, id))
    .limit(1);
  return account?.status === "active";
}

export function createAuth(db: GradmyDb) {
  const { baseURL, secret } = authConfig();
  return betterAuth({
    appName: "Gradmy",
    baseURL,
    secret,
    trustedOrigins: [baseURL],
    database: drizzleAdapter(db, { provider: "pg", schema }),
    logger: { disabled: true },
    disabledPaths: ["/change-email", "/delete-user"],
    user: {
      additionalFields: {
        status: {
          type: ["active", "suspended"],
          required: false,
          defaultValue: "active",
          input: false,
        },
      },
    },
    advanced: {
      database: { joins: true },
      useSecureCookies: baseURL.startsWith("https://"),
    },
    session: { cookieCache: { enabled: false } },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/sign-up/email": { window: 600, max: 10 },
        "/sign-in/email": { window: 60, max: 8 },
        "/send-verification-email": { window: 600, max: 6 },
        "/request-password-reset": { window: 600, max: 6 },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (context) => {
        const path = context.path as keyof typeof validatedPaths;
        const rule = validatedPaths[path];
        if (!rule) return;
        const result = rule.safeParse(context.body);
        if (!result.success)
          throw new APIError("BAD_REQUEST", {
            message: "Check the information you entered.",
          });
        return { context: { body: { ...context.body, ...result.data } } };
      }),
    },
    databaseHooks: {
      session: {
        create: {
          before: async (session) =>
            (await activeUser(db, session.userId)) ? undefined : false,
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      autoSignIn: false,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: resetExpiry,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        if (!(await activeUser(db, user.id))) return;
        await queueEmail(
          db,
          "reset_password",
          { to: user.email, url },
          new Date(Date.now() + resetExpiry * 1_000),
        );
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: false,
      expiresIn: oneHour,
      sendVerificationEmail: async ({ user, url }) => {
        if (!(await activeUser(db, user.id))) return;
        await queueEmail(
          db,
          "verify_email",
          { to: user.email, url },
          new Date(Date.now() + oneHour * 1_000),
        );
      },
    },
  });
}
