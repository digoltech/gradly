import { z } from "zod";
import { getIdentity } from "@/modules/auth/server";
import { appOrigin } from "@/lib/env";
import { maxExportRows } from "@/lib/table-data";
import { day, id } from "@/modules/admissions/rules";
import { rosterOptions, rosterRecords } from "@/modules/daily/roster";

const payload = z.object({
  query: z.string().max(4096),
  scope: z.enum(["selected", "filtered", "all"]),
  ids: z.array(id).max(maxExportRows),
});

export async function POST(request: Request) {
  const actor = await getIdentity();
  if (
    !actor?.emailVerified ||
    !(actor.roles.includes("admin") || actor.roles.includes("mentor"))
  ) {
    return new Response("Forbidden", { status: 403 });
  }
  if (
    request.headers.get("origin") !== appOrigin() ||
    !request.headers.get("content-type")?.startsWith("application/json")
  ) {
    return new Response("Invalid download request.", { status: 400 });
  }
  const input = payload.safeParse(await request.json().catch(() => null));
  if (!input.success)
    return new Response("Invalid download request.", { status: 400 });
  const { query, scope, ids } = input.data;
  const params = Object.fromEntries(new URLSearchParams(query));
  const batch = id.safeParse(params.batch);
  const date = day.safeParse(params.date);
  if (!batch.success || !date.success || (scope === "selected" && !ids.length))
    return new Response("Invalid roster.", { status: 400 });
  const filters = rosterOptions(
    scope === "filtered" ? params : { sort: params.sort, dir: params.dir },
  );
  const mentorId =
    actor.roles.includes("admin") && params.view === "admin"
      ? undefined
      : actor.id;
  const rows = await rosterRecords(
    { batchId: batch.data, date: date.data, mentorId },
    filters,
    maxExportRows + 1,
    0,
    scope === "selected" ? ids : undefined,
  );
  if (rows.length > maxExportRows)
    return new Response("Narrow your filters to export up to 5,000 records.", {
      status: 422,
    });
  return Response.json(rows, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
