import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getDb } from "@/db";
import { auditEvent } from "@/db/schema";
import type { GradmyTransaction } from "@/db/runtime";
import { appOrigin } from "@/lib/env";
import { csvField, maxExportRows, type TableRecord } from "@/lib/table-data";
import {
  reportFilters,
  reportName,
  reportRows,
  reportSort,
  type AdmissionReport,
} from "@/modules/admissions/reports";
import { id } from "@/modules/admissions/rules";
import { adminChange } from "@/modules/admissions/service";
import { getIdentity } from "@/modules/auth/server";

const noStore = { "Cache-Control": "private, no-store" };
const exportBody = z
  .object({
    query: z.string().max(2048),
    scope: z.enum(["selected", "filtered", "all"]),
    ids: z.array(id).max(maxExportRows),
    format: z.enum(["pdf", "csv", "xlsx", "html"]),
  })
  .refine((input) => input.scope !== "selected" || input.ids.length > 0);

type RequestOptions = {
  actor: string;
  section: AdmissionReport;
  management: boolean;
  input: z.infer<typeof exportBody>;
};

async function loadExport({
  actor,
  section,
  management,
  input,
}: RequestOptions): Promise<TableRecord[] | null> {
  let query = Object.fromEntries(new URLSearchParams(input.query));
  if (management) {
    const { q, college, year, sort, dir } = query;
    query = { q, college, year, sort: sort === "degree" ? "" : sort, dir };
  }
  const filters = reportFilters(section, input.scope === "all" ? {} : query);
  const sort = reportSort(section, query);
  const selected =
    input.scope === "selected" ? [...new Set(input.ids)] : undefined;
  const db = getDb();

  const operation = async (tx: GradmyTransaction) => {
    const rows = await reportRows(
      tx,
      section,
      filters,
      sort,
      maxExportRows + 1,
      0,
      selected,
    );
    if (rows.length > maxExportRows) return null;
    if (rows.length)
      await tx.insert(auditEvent).values({
        actorId: actor,
        action:
          section === "interns" ? "directory.exported" : "report.exported",
        targetType: "export",
        targetId: randomUUID(),
        changes: {
          report: section,
          scope: input.scope,
          format: input.format,
          rows: String(rows.length),
          filters: Object.entries(filters)
            .filter(([, value]) => value)
            .map(([key]) => key)
            .join(", "),
        },
      });
    return management
      ? rows.map((row) => ({
          ...row,
          cells: {
            name: row.cells.name,
            code: row.cells.code,
            college: row.cells.college,
            year: row.cells.year,
          },
        }))
      : rows;
  };
  return management
    ? db.transaction(operation)
    : adminChange(db, actor, operation);
}

const tooMany = () =>
  new Response("Narrow your filters to export up to 5,000 records.", {
    status: 422,
    headers: noStore,
  });

export async function POST(request: Request) {
  const actor = await getIdentity();
  const params = new URL(request.url).searchParams;
  const section = reportName.safeParse(params.get("report"));
  if (!section.success)
    return new Response("Unknown report.", { status: 404, headers: noStore });
  const management = params.get("view") === "management";
  if (
    !actor?.emailVerified ||
    !actor.roles.includes(management ? "management" : "admin") ||
    (management && section.data !== "interns")
  ) {
    return new Response("Forbidden", { status: 403, headers: noStore });
  }
  if (
    request.headers.get("origin") !== appOrigin() ||
    !request.headers.get("content-type")?.startsWith("application/json")
  ) {
    return new Response("Invalid download request.", {
      status: 400,
      headers: noStore,
    });
  }
  const input = exportBody.safeParse(await request.json().catch(() => null));
  if (!input.success)
    return new Response("Invalid download request.", {
      status: 400,
      headers: noStore,
    });
  const rows = await loadExport({
    actor: actor.id,
    section: section.data,
    management,
    input: input.data,
  });
  if (!rows) return tooMany();
  return Response.json(rows, { headers: noStore });
}

export async function GET(request: Request) {
  const actor = await getIdentity();
  if (!actor?.emailVerified || !actor.roles.includes("admin"))
    return new Response("Forbidden", { status: 403, headers: noStore });
  const rows = await loadExport({
    actor: actor.id,
    section: "interns",
    management: false,
    input: {
      query: new URL(request.url).searchParams.toString(),
      format: "csv",
      scope: "filtered",
      ids: [],
    },
  });
  if (!rows) return tooMany();
  const csv = [
    "Intern ID,Name,College,Degree,Graduation year",
    ...rows.map(({ cells }) =>
      [cells.code, cells.name, cells.college, cells.degree, cells.year]
        .map(csvField)
        .join(","),
    ),
  ].join("\r\n");
  return new Response(csv, {
    headers: {
      ...noStore,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": "attachment; filename=gradmy-interns.csv",
    },
  });
}
