import { getDb } from "@/db";
import { secretsMatch } from "@/lib/crypto";
import { cronSecret } from "@/lib/env";
import { finalizeExams } from "@/modules/assessments/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    if (
      !secretsMatch(
        request.headers.get("Authorization") ?? "",
        `Bearer ${cronSecret()}`,
      )
    )
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    return Response.json(await finalizeExams(getDb()));
  } catch {
    return Response.json(
      { error: "Assessment processing is unavailable." },
      { status: 503 },
    );
  }
}
export const GET = POST;
