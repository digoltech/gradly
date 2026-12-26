import { and, asc, eq, gte, isNull, lte, or } from "drizzle-orm";
import { getDb } from "@/db";
import { courses } from "@/db/schema";
import { localDay } from "./rules";

export function listPublishedCourses(slug?: string) {
  const today = localDay();
  return getDb()
    .select()
    .from(courses)
    .where(
      and(
        eq(courses.status, "published"),
        or(isNull(courses.opensOn), lte(courses.opensOn, today)),
        or(isNull(courses.closesOn), gte(courses.closesOn, today)),
        slug ? eq(courses.slug, slug) : undefined,
      ),
    )
    .orderBy(asc(courses.title), asc(courses.id))
    .limit(100);
}
