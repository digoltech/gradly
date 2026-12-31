import { z } from "zod";
import { getDb } from "@/db";
import { getIdentity } from "@/modules/auth/server";
import { privateDocumentUrl } from "@/modules/closure/documents";

export const runtime = "nodejs";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const id = z.uuid().safeParse((await params).id);
  const identity = await getIdentity();
  const headers = { "Cache-Control": "private, no-store" };
  if (!identity?.emailVerified)
    return new Response("Sign in to download this document.", {
      status: 401,
      headers,
    });
  if (!id.success)
    return new Response("Document unavailable.", { status: 404, headers });
  try {
    const location = await privateDocumentUrl(
      getDb(),
      identity.id,
      id.data,
      identity.roles.includes("admin"),
    );
    return new Response(null, {
      status: 303,
      headers: { ...headers, Location: location },
    });
  } catch (error) {
    console.error(
      "Document download failed.",
      error instanceof Error ? error.name : "UnknownError",
    );
    return new Response("Document unavailable.", { status: 404, headers });
  }
}
