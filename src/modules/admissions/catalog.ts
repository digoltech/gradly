import {
  and,
  asc,
  desc,
  eq,
  gte,
  isNotNull,
  isNull,
  lte,
  or,
} from "drizzle-orm";
import { getDb } from "@/db";
import { courses, curriculumVersions, lessons } from "@/db/schema";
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

/** Public syllabus outline for the latest published curriculum version only (never drafts or lesson bodies/resources). */
export async function getPublishedCurriculumOutline(courseId: string) {
  const db = getDb();
  const [version] = await db
    .select({
      id: curriculumVersions.id,
      version: curriculumVersions.version,
    })
    .from(curriculumVersions)
    .where(
      and(
        eq(curriculumVersions.courseId, courseId),
        isNotNull(curriculumVersions.publishedAt),
      ),
    )
    .orderBy(desc(curriculumVersions.version))
    .limit(1);
  if (!version) return null;
  const items = await db
    .select({
      id: lessons.id,
      week: lessons.week,
      day: lessons.day,
      module: lessons.module,
      position: lessons.position,
      title: lessons.title,
      objectives: lessons.objectives,
      required: lessons.required,
    })
    .from(lessons)
    .where(eq(lessons.curriculumId, version.id))
    .orderBy(
      asc(lessons.week),
      asc(lessons.day),
      asc(lessons.position),
      asc(lessons.id),
    );
  return { version: version.version, lessons: items };
}
