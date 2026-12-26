import { sql } from "drizzle-orm";
import type { GradmyDb } from "@/db/runtime";

export type PendingReview = {
  id: string;
  name: string;
  title: string;
  created_at: string;
  number: number;
  late: boolean;
};

/**
 * Attempts that still need the mentor's review: the allocation is waiting on staff
 * (submitted or under review) and the attempt has no published review yet.
 * The dashboard tile and the "Review next" list both read this so their numbers always agree.
 */
const pendingReviews = (mentorId: string) => sql`
  FROM assignment_attempts at
  JOIN assignment_allocations al ON al.id = at.allocation_id
  JOIN assignments a ON a.id = al.assignment_id
  JOIN batches b ON b.id = a.batch_id AND b.mentor_id = ${mentorId}
  JOIN enrollments e ON e.id = al.enrollment_id
  JOIN intern_profiles p ON p.id = e.profile_id
  LEFT JOIN assignment_reviews r ON r.attempt_id = at.id
  WHERE al.status IN ('submitted', 'under_review') AND r.published_at IS NULL`;

/** Count of attempts awaiting review plus the oldest few, oldest first (kit p7). */
export async function mentorReviewQueue(
  db: GradmyDb,
  mentorId: string,
  limit = 6,
) {
  const [count, rows] = await Promise.all([
    db.execute<{ total: number }>(
      sql`SELECT count(*)::int AS total ${pendingReviews(mentorId)}`,
    ),
    db.execute<PendingReview>(sql`SELECT at.id, p.name, a.title, at.created_at, at.number, at.late
      ${pendingReviews(mentorId)} ORDER BY at.created_at ASC, at.id ASC LIMIT ${limit}`),
  ]);
  return { total: Number(count.rows[0]?.total ?? 0), items: rows.rows };
}
