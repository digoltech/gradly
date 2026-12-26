import { ConfigurationError, emailConfig } from "@/lib/env";
import { getAuth } from "@/modules/auth/server";
import { scheduleEmailDelivery } from "@/modules/notifications/delivery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const emailPaths = new Set([
  "sign-up/email",
  "request-password-reset",
  "send-verification-email",
]);

async function handle(request: Request) {
  const path = new URL(request.url).pathname
    .replace(/^\/api\/auth\//, "")
    .replace(/\/$/, "");
  const sendsEmail = request.method === "POST" && emailPaths.has(path);

  try {
    if (sendsEmail) emailConfig();
    const response = await getAuth().handler(request);
    if (sendsEmail && response.ok) scheduleEmailDelivery();
    return response;
  } catch (error) {
    if (!(error instanceof ConfigurationError))
      console.error("Gradmy authentication request failed.");
    return Response.json(
      {
        code: "AUTH_UNAVAILABLE",
        message: "Account services are temporarily unavailable.",
      },
      { status: 503 },
    );
  }
}

export const GET = handle;
export const POST = handle;
