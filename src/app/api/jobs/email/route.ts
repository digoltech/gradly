import { getDb } from "@/db";
import { secretsMatch } from "@/lib/crypto";
import { cronSecret } from "@/lib/env";
import { deliverQueuedEmails } from "@/modules/notifications/outbox";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const header = request.headers.get("Authorization") ?? "";
  if (!header.startsWith("Bearer "))
    return Response.json({ code: "UNAUTHORIZED" }, { status: 401 });

  try {
    if (!secretsMatch(header, `Bearer ${cronSecret()}`)) {
      return Response.json({ code: "UNAUTHORIZED" }, { status: 401 });
    }
    return Response.json(await deliverQueuedEmails(getDb()));
  } catch {
    return Response.json({ code: "JOB_UNAVAILABLE" }, { status: 503 });
  }
}

export const GET = POST;
