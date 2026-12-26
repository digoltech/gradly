import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getDb } from "@/db";
import { auditEvent } from "@/db/schema";
import { appOrigin } from "@/lib/env";
import { maxExportRows } from "@/lib/table-data";
import { getIdentity } from "@/modules/auth/server";
import {
  allowedReport,
  reportFilters,
  reportRows,
  reports,
  reportSort,
} from "@/modules/closure/reports";

const headers = { "Cache-Control": "private, no-store" };
const input = z.object({
  scope: z.enum(["all", "filtered", "selected"]),
  query: z.string().max(2048),
  format: z.enum(["csv", "xlsx", "pdf", "html"]),
  ids: z.array(z.string().min(1).max(160)).max(maxExportRows),
});
export async function POST(request: Request) {
  const url = new URL(request.url);
  const kind = reports.safeParse(url.searchParams.get("report"));
  const role = z
    .enum(["admin", "management", "mentor"])
    .safeParse(url.searchParams.get("role"));
  const actor = await getIdentity();
  if (
    !actor?.emailVerified ||
    !role.success ||
    !actor.roles.includes(role.data)
  )
    return new Response("Forbidden", { status: 403, headers });
  if (request.headers.get("origin") !== appOrigin())
    return new Response("Invalid request origin", { status: 400, headers });
  const viewer = { id: actor.id, role: role.data };
  if (!kind.success || !allowedReport(viewer, kind.data))
    return new Response("Unknown report.", { status: 404, headers });
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return new Response("Invalid export request.", { status: 400, headers });
  const values = parsed.data,
    query = Object.fromEntries(new URLSearchParams(values.query));
  const filters = reportFilters(values.scope === "all" ? {} : query);
  const db = getDb();
  const rows = await db.transaction(async (tx) => {
    const records = await reportRows(
      tx,
      viewer,
      kind.data,
      filters,
      reportSort(kind.data, query),
      maxExportRows + 1,
      0,
      values.scope === "selected" ? [...new Set(values.ids)] : undefined,
    );
    if (records.length && records.length <= maxExportRows)
      await tx.insert(auditEvent).values({
        actorId: actor.id,
        action: "operations.report_exported",
        targetType: "report",
        targetId: randomUUID(),
        changes: {
          report: kind.data,
          role: viewer.role,
          format: values.format,
          rows: String(records.length),
          filters: JSON.stringify(filters),
        },
      });
    return records;
  });
  if (rows.length > maxExportRows)
    return new Response("Narrow your filters to export up to 5,000 records.", {
      status: 422,
      headers,
    });
  return Response.json(rows, { headers });
}
