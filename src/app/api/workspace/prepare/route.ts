import { appOrigin } from "@/lib/env";
import { getSessionUser } from "@/modules/auth/server";

const headers = { "Cache-Control": "private, no-store" };

// A signed-in user resuming an editor can wake its TCP connection before saving.
// This performs the normal session lookup and never writes business records.
export async function POST(request: Request) {
  if (request.headers.get("origin") !== appOrigin()) {
    return new Response(null, { status: 403, headers });
  }
  try {
    const account = await getSessionUser();
    return new Response(null, {
      status: account?.emailVerified ? 204 : 403,
      headers,
    });
  } catch {
    // Preparation is optional; a save still runs its own full authentication.
    return new Response(null, { status: 503, headers });
  }
}
