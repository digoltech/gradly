import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getDb } from "@/db";
import { auditEvent } from "@/db/schema";
import { appOrigin } from "@/lib/env";
import { maxExportRows } from "@/lib/table-data";
import { adminChange } from "@/modules/admissions/service";
import { getIdentity } from "@/modules/auth/server";
import { readSettings } from "@/modules/settings/service";
import {
  workspaceFilters,
  workspaceReportName,
  workspaceReportRows,
  workspaceSort,
} from "@/modules/workspace-reports";

const headers = { "Cache-Control": "private, no-store" };
const bodyShape = z
  .object({
    query: z.string().max(2048),
    scope: z.enum(["selected", "filtered", "all"]),
    ids: z.array(z.string().min(1).max(160)).max(maxExportRows),
    format: z.enum(["csv", "xlsx", "pdf", "html"]),
  })
  .refine((body) => body.scope !== "selected" || body.ids.length > 0);

export async function POST(request: Request) {
  const kind = workspaceReportName.safeParse(
    new URL(request.url).searchParams.get("report"),
  );
  if (!kind.success)
    return new Response("Unknown report.", { status: 404, headers });
  const identity = await getIdentity();
  if (
    !identity?.emailVerified ||
    (kind.data !== "notifications" && !identity.roles.includes("admin"))
  ) {
    return new Response("Forbidden", { status: 403, headers });
  }
  if (
    request.headers.get("origin") !== appOrigin() ||
    !request.headers.get("content-type")?.startsWith("application/json")
  ) {
    return new Response("Invalid download request.", { status: 400, headers });
  }
  const input = bodyShape.safeParse(await request.json().catch(() => null));
  if (!input.success)
    return new Response("Invalid download request.", { status: 400, headers });
  const query = Object.fromEntries(new URLSearchParams(input.data.query));
  const filters = workspaceFilters(
    kind.data,
    input.data.scope === "all" ? {} : query,
  );
  const sort = workspaceSort(kind.data, query);
  const selected =
    input.data.scope === "selected" ? [...new Set(input.data.ids)] : undefined;
  const db = getDb();
  const settings =
    kind.data !== "notifications" ? await readSettings(db) : undefined;
  const rows =
    kind.data === "notifications"
      ? await workspaceReportRows(
          db,
          kind.data,
          identity.id,
          filters,
          sort,
          maxExportRows + 1,
          0,
          selected,
        )
      : await adminChange(db, identity.id, async (tx) => {
          const rows = await workspaceReportRows(
            tx,
            kind.data,
            identity.id,
            filters,
            sort,
            maxExportRows + 1,
            0,
            selected,
            settings?.timeZone,
          );
          if (rows.length > 0 && rows.length <= maxExportRows)
            await tx.insert(auditEvent).values({
              actorId: identity.id,
              action: "report.exported",
              targetType: "export",
              targetId: randomUUID(),
              changes: {
                report: kind.data,
                scope: input.data.scope,
                format: input.data.format,
                rows: String(rows.length),
              },
            });
          return rows;
        });
  if (rows.length > maxExportRows)
    return new Response("Narrow your filters to export up to 5,000 records.", {
      status: 422,
      headers,
    });
  return Response.json(rows, { headers });
}
