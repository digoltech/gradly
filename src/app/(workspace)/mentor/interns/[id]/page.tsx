import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { PageHeader } from "@/components/page-header";
import { getDb } from "@/db";
import { batches, enrollments, internProfiles } from "@/db/schema";
import { requireWorkspace } from "@/modules/auth/server";
import { id } from "@/modules/admissions/rules";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ batch?: string }>;
}) {
  const actor = await requireWorkspace("mentor");
  const [route, query] = await Promise.all([params, searchParams]);
  const batch = id.safeParse(query.batch);
  if (!id.safeParse(route.id).success || !batch.success) notFound();
  const [row] = await getDb()
    .select({
      p: internProfiles,
      state: enrollments.state,
      enrollmentId: enrollments.id,
    })
    .from(enrollments)
    .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
    .innerJoin(batches, eq(batches.id, enrollments.batchId))
    .where(
      and(
        eq(batches.mentorId, actor.id),
        eq(batches.id, batch.data),
        eq(internProfiles.id, route.id),
      ),
    );
  if (!row) notFound();
  return (
    <>
      <PageHeader title={row.p.name} description={row.p.internCode} />
      <section className="surface grid gap-3 p-5">
        <nav className="tool-links" aria-label="Intern records">
          <Link href={`/mentor/performance/${row.enrollmentId}`}>
            Performance
          </Link>
          <Link href={`/mentor/completion/${row.enrollmentId}`}>
            Completion recommendation
          </Link>
        </nav>
        <p>
          {row.p.college} · {row.p.degree} · {row.p.graduationYear}
        </p>
        <p>{row.state.replaceAll("_", " ")}</p>
        <p className="whitespace-pre-wrap">{row.p.skills}</p>
      </section>
    </>
  );
}
