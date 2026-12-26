import { createConnection, isIP } from "node:net";
import { Client } from "pg";
import { HeadBucketCommand, S3Client } from "@aws-sdk/client-s3";
import {
  appOrigin,
  authConfig,
  ConfigurationError,
  cronSecret,
  databaseUrl,
  emailConfig,
  storageConfig,
} from "../src/lib/env";

export type Check = {
  name: string;
  status: "pass" | "fail" | "not configured";
  detail: string;
};
export const timeoutMs = 10_000;

// No provider errors, URLs, response bodies, or environment values reach the reporter.
export const probes = {
  async database(connectionString: string) {
    const client = new Client({
      connectionString,
      connectionTimeoutMillis: timeoutMs,
      query_timeout: timeoutMs,
      statement_timeout: timeoutMs,
    });
    client.on("error", () => {
      /* Query/connect report a fixed diagnostic below. */
    });
    try {
      await client.connect();
      await client.query("SELECT 1");
    } finally {
      await client.end();
    }
  },
  async http(url: string, init: RequestInit = {}) {
    return fetch(url, {
      ...init,
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
  },
  async bucket(config: ReturnType<typeof storageConfig>, bucket: string) {
    const client = new S3Client({
      ...config,
      forcePathStyle: true,
      maxAttempts: 1,
    });
    try {
      await client.send(new HeadBucketCommand({ Bucket: bucket }), {
        abortSignal: AbortSignal.timeout(timeoutMs),
      });
    } finally {
      client.destroy();
    }
  },
  async scanner(host: string, port: number) {
    return new Promise<void>((resolve, reject) => {
      const socket = createConnection({ host, port });
      const timer = setTimeout(() => finish(false), timeoutMs);
      let reply = "";
      let settled = false;
      function finish(ok: boolean) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        socket.destroy();
        if (ok) resolve();
        else reject(new Error("Scanner probe failed."));
      }
      socket.on("error", () => finish(false));
      socket.on("end", () => finish(false));
      socket.on("close", () => finish(false));
      socket.once("connect", () => socket.write("zPING\0"));
      socket.on("data", (chunk) => {
        reply += chunk.toString("utf8");
        if (reply.length > 1024) finish(false);
        else if (reply.includes("\0") || reply.includes("\n"))
          finish(reply.replace(/[\0\r\n]+$/, "") === "PONG");
      });
    });
  },
};

async function ready(response: Response) {
  if (response.status !== 200 || !response.body) {
    await response.body?.cancel();
    return false;
  }
  const reader = response.body.getReader();
  let body = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (body.length + value.length > 1024) return false;
      body += new TextDecoder().decode(value);
    }
    return JSON.parse(body).status === "ready";
  } finally {
    await reader.cancel();
  }
}

function hostedOrigin(value: string) {
  const url = new URL(value);
  return (
    url.protocol === "https:" &&
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  );
}

export async function runPreflight(
  report: (check: Check) => void,
): Promise<boolean> {
  let passed = true;
  function result(name: string, status: Check["status"], detail: string) {
    if (status !== "pass") passed = false;
    report({ name, status, detail });
  }
  function configuration<T>(
    name: string,
    variables: string[],
    read: () => T,
  ): T | undefined {
    const missing = variables.filter((key) => !process.env[key]?.trim());
    if (missing.length) {
      result(
        name,
        "not configured",
        `Set ${missing.join(", ")} in the staging environment.`,
      );
      return;
    }
    try {
      const value = read();
      result(name, "pass", `${variables.join(", ")} validated locally.`);
      return value;
    } catch (error) {
      const variable =
        error instanceof ConfigurationError
          ? error.variable
          : variables.join(", ");
      result(
        name,
        "fail",
        `Correct ${variable}; see .env.example and docs/release-runbook.md.`,
      );
    }
  }
  async function probe(
    name: string,
    configured: boolean,
    action: string,
    work: () => Promise<boolean | void>,
  ) {
    if (!configured) {
      result(name, "not configured", action);
      return;
    }
    try {
      if ((await work()) === false)
        throw new Error("Unexpected probe response.");
      result(name, "pass", "Read-only probe succeeded.");
    } catch {
      result(name, "fail", action);
    }
  }

  const origin = configuration("App origin", ["APP_URL"], () => {
    const value = appOrigin();
    if (!hostedOrigin(value)) throw new ConfigurationError("APP_URL");
    return value;
  });
  configuration(
    "Authentication",
    ["APP_URL", "BETTER_AUTH_URL", "BETTER_AUTH_SECRET"],
    authConfig,
  );
  const database = configuration("Runtime database", ["DATABASE_URL"], () => {
    const value = databaseUrl("DATABASE_URL");
    if (["localhost", "127.0.0.1", "[::1]"].includes(new URL(value).hostname))
      throw new ConfigurationError("DATABASE_URL");
    return value;
  });
  configuration("Email", ["EMAIL_FROM", "RELOOP_API_KEY"], emailConfig);
  configuration("Job authorization", ["CRON_SECRET"], cronSecret);
  const storage = configuration(
    "Object storage",
    [
      "AWS_ENDPOINT_URL_S3",
      "AWS_REGION",
      "AWS_ACCESS_KEY_ID",
      "AWS_SECRET_ACCESS_KEY",
      "NEON_STORAGE_DOCUMENTS_BUCKET",
      "NEON_STORAGE_PROJECTS_BUCKET",
    ],
    storageConfig,
  );
  const scanner = configuration("Scanner", ["CLAMAV_HOST"], () => {
    const host = process.env.CLAMAV_HOST!;
    const port = Number(process.env.CLAMAV_PORT || 3310);
    if (
      !isIP(host) &&
      !/^(?=.{1,253}$)[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i.test(host)
    )
      throw new ConfigurationError("CLAMAV_HOST");
    if (["localhost", "127.0.0.1", "::1", "[::1]"].includes(host.toLowerCase()))
      throw new ConfigurationError("CLAMAV_HOST");
    if (!Number.isInteger(port) || port < 1 || port > 65535)
      throw new ConfigurationError("CLAMAV_PORT");
    return { host, port };
  });

  await probe(
    "Database connectivity",
    !!database,
    "Check DATABASE_URL, the restricted runtime role, TLS and network access (SELECT 1 only).",
    async () => {
      await probes.database(database!);
    },
  );
  await probe(
    "Hosted readiness",
    !!origin,
    "Set APP_URL to the hosted staging HTTPS origin; deploy the candidate and require /api/health to return HTTP 200 with status ready.",
    async () => ready(await probes.http(`${origin}/api/health`)),
  );
  for (const job of ["email", "attendance", "assessments", "communications"]) {
    await probe(
      `Job denial: ${job}`,
      !!origin,
      `Check APP_URL and deploy /api/jobs/${job}; an unauthenticated GET must return 401. Never send CRON_SECRET from this command.`,
      async () => {
        const response = await probes.http(`${origin}/api/jobs/${job}`);
        await response.body?.cancel();
        return response.status === 401;
      },
    );
  }
  for (const purpose of ["documents", "projects"] as const) {
    await probe(
      `Storage access: ${purpose}`,
      !!storage,
      `Correct AWS_* and NEON_STORAGE_${purpose.toUpperCase()}_BUCKET; grant staging bucket HEAD access and check network reachability.`,
      async () => {
        await probes.bucket(storage!, storage!.buckets[purpose]);
      },
    );
    await probe(
      `Storage CORS: ${purpose}`,
      !!storage && !!origin,
      `Configure ${purpose} bucket CORS for the exact APP_URL origin, PUT, and Content-Type; check AWS_ENDPOINT_URL_S3.`,
      async () => {
        const response = await probes.http(
          `${storage!.endpoint.replace(/\/$/, "")}/${storage!.buckets[purpose]}/gradmy-preflight`,
          {
            method: "OPTIONS",
            headers: {
              Origin: origin!,
              "Access-Control-Request-Method": "PUT",
              "Access-Control-Request-Headers": "content-type",
            },
          },
        );
        await response.body?.cancel();
        const methods = response.headers
          .get("access-control-allow-methods")
          ?.split(",")
          .map((item) => item.trim());
        const headers = response.headers
          .get("access-control-allow-headers")
          ?.toLowerCase()
          .split(",")
          .map((item) => item.trim());
        return (
          response.ok &&
          response.headers.get("access-control-allow-origin") === origin &&
          !!methods?.includes("PUT") &&
          !!(headers?.includes("content-type") || headers?.includes("*"))
        );
      },
    );
  }
  await probe(
    "ClamAV PING",
    !!scanner,
    "Set CLAMAV_HOST to a hosted trusted-network scanner and CLAMAV_PORT to its TCP port (default 3310); allow reachability and require PONG.",
    async () => {
      await probes.scanner(scanner!.host, scanner!.port);
    },
  );
  report({
    name: "Email delivery evidence",
    status: "not configured",
    detail:
      "Confirm EMAIL_FROM in Reloop and record receipt in the approved staging inbox in a separate authorized delivery exercise; not verified by preflight.",
  });
  report({
    name: "Scheduler evidence",
    status: "not configured",
    detail:
      "Configure all four runbook schedules with CRON_SECRET on the host; separately record successful execution and replay evidence; not verified by preflight.",
  });
  return passed;
}
