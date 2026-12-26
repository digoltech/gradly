import { z } from "zod";

type DatabaseVariable =
  "DATABASE_URL" | "DATABASE_MIGRATION_URL" | "TEST_DATABASE_URL";

export class ConfigurationError extends Error {
  constructor(readonly variable: string) {
    super(`Gradmy configuration is missing or invalid for ${variable}.`);
    this.name = "ConfigurationError";
  }
}

function checked<T>(
  variable: string,
  schema: z.ZodType<T>,
  value = process.env[variable],
): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new ConfigurationError(variable);
  return parsed.data;
}

const originSchema = z.url().transform((value, context) => {
  const url = new URL(value);
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  const validProtocol =
    url.protocol === "https:" || (url.protocol === "http:" && loopback);
  if (
    !validProtocol ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    context.addIssue({
      code: "custom",
      message: "Use an HTTPS origin or local HTTP origin.",
    });
    return z.NEVER;
  }
  return url.origin;
});

const postgresSchema = z.url().refine((value) => {
  const url = new URL(value);
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  const postgres =
    url.protocol === "postgresql:" || url.protocol === "postgres:";
  const tls = ["require", "verify-ca", "verify-full"].includes(
    url.searchParams.get("sslmode") ?? "",
  );
  return postgres && Boolean(url.hostname) && (loopback || tls);
});

export function databaseUrl(variable: DatabaseVariable) {
  return checked(variable, postgresSchema);
}

export function appOrigin() {
  return checked("APP_URL", originSchema);
}

export function authConfig() {
  const baseURL = checked("BETTER_AUTH_URL", originSchema);
  if (baseURL !== appOrigin()) throw new ConfigurationError("BETTER_AUTH_URL");
  const secret = checked("BETTER_AUTH_SECRET", z.string().trim().min(32));
  return { baseURL, secret };
}

const sender = z
  .string()
  .trim()
  .max(320)
  .refine((value) => {
    const namedAddress = /^[^<>\r\n]+<([^<>\r\n]+)>$/.exec(value);
    return z.email().safeParse(namedAddress?.[1].trim() ?? value).success;
  });

export function emailConfig() {
  return {
    from: checked("EMAIL_FROM", sender),
    apiKey: checked("RELOOP_API_KEY", z.string().trim().min(1)),
  };
}

export function cronSecret() {
  return checked("CRON_SECRET", z.string().trim().min(32));
}

const storageEndpoint = z.url().refine((value) => {
  const url = new URL(value);
  return (
    url.protocol === "https:" &&
    url.hostname.endsWith(".neon.tech") &&
    url.hostname.includes(".storage.") &&
    !url.username &&
    !url.password &&
    url.pathname === "/" &&
    !url.search &&
    !url.hash
  );
});

const bucketName = z
  .string()
  .trim()
  .regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/);

export function storageConfig() {
  return {
    endpoint: checked("AWS_ENDPOINT_URL_S3", storageEndpoint),
    region: checked(
      "AWS_REGION",
      z
        .string()
        .trim()
        .regex(/^[a-z0-9-]+$/),
    ),
    credentials: {
      accessKeyId: checked("AWS_ACCESS_KEY_ID", z.string().trim().min(1)),
      secretAccessKey: checked(
        "AWS_SECRET_ACCESS_KEY",
        z.string().trim().min(1),
      ),
    },
    buckets: {
      documents: checked("NEON_STORAGE_DOCUMENTS_BUCKET", bucketName),
      projects: checked("NEON_STORAGE_PROJECTS_BUCKET", bucketName),
    },
  };
}
