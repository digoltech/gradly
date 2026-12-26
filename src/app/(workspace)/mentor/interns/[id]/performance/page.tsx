import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { batches, enrollments } from "@/db/schema";
import { id } from "@/modules/admissions/rules";
import { requireWorkspace } from "@/modules/auth/server";
import { ClosureDetail } from "@/modules/closure/ui";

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
  if (!batch.success || !id.safeParse(route.id).success) notFound();
  const [record] = await getDb()
    .select({ id: enrollments.id })
    .from(enrollments)
    .innerJoin(batches, eq(batches.id, enrollments.batchId))
    .where(
      and(
        eq(batches.mentorId, actor.id),
        eq(batches.id, batch.data),
        eq(enrollments.profileId, route.id),
      ),
    )
    .limit(1);
  if (!record) notFound();
  return (
    <ClosureDetail role="mentor" area="performance" enrollmentId={record.id} />
  );
}
