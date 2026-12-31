import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { beforeAll, afterAll, expect, it } from "vitest";
import { connectDatabase } from "@/db/runtime";
import {
  courses,
  admissionDocuments,
  applicationRevisions,
  applications,
  curriculumVersions,
  enrollments,
  inquiries,
  internProfiles,
  roleGrant,
  user,
} from "@/db/schema";
import {
  auditedIndependentWrite,
  auditedWrite,
  lockIndependentChange,
  changeEnrollment,
  decideApplication,
  recordInquiry,
  saveBatch,
  saveCourse,
  saveCurriculum,
  saveStep,
  startApplication,
  submitApplication,
  updateInquiry,
} from "@/modules/admissions/service";
import { localDay } from "@/modules/admissions/rules";
import { testDatabaseUrl } from "../test-database";

let connection: ReturnType<typeof connectDatabase>;
const marker = randomUUID();
beforeAll(async () => {
  const url = testDatabaseUrl();
  if (!url)
    throw new Error(
      "Set TEST_DATABASE_URL to an isolated PostgreSQL database.",
    );
  connection = connectDatabase(url);
  await migrate(connection.db, { migrationsFolder: "drizzle" });
});
afterAll(async () => {
  if (!connection) return;
  // The account integration suite verifies bootstrap against a fixture-free admin table.
  await connection.db
    .delete(roleGrant)
    .where(eq(roleGrant.userId, `admissions-admin-${marker}`));
  await connection.pool.end();
});
it("F03–F08 persists the admissions lifecycle and protects the final seat", async () => {
  const db = connection.db;
  const admin = `admissions-admin-${marker}`,
    mentor = `admissions-mentor-${marker}`,
    first = `first-${marker}`,
    second = `second-${marker}`;
  await db.insert(user).values(
    [admin, mentor, first, second].map((id) => ({
      id,
      name: id,
      email: `${id}@example.test`,
      emailVerified: true,
    })),
  );
  await db.insert(roleGrant).values([
    { userId: admin, role: "admin" },
    { userId: mentor, role: "mentor" },
  ]);
  const course = await saveCourse(db, admin, {
    title: "Data analysis",
    slug: `data-${marker}`,
    category: "Engineering",
    description: "Test",
    durationWeeks: 4,
    objectives: "Learn analysis",
    prerequisites: "",
    stack: "",
    completionRules: "",
    thumbnail: "",
    opensOn: "",
    closesOn: "",
    status: "published",
  });
  await saveCurriculum(db, admin, course, "Read a data set.", true);
  const [version] = await db
    .select()
    .from(curriculumVersions)
    .where(eq(curriculumVersions.courseId, course));
  const batchDefaults = {
    courseId: course,
    curriculumId: version.id,
    mentorId: mentor,
    startsOn: localDay(),
    endsOn: "2099-12-01",
    capacity: 1,
    mode: "remote" as const,
    timeZone: "Asia/Kolkata",
    schedule: "Weekdays",
    holidays: "",
    policy: "",
    joiningInstructions: "Contact the mentor.",
    status: "active" as const,
  };
  const batch = await saveBatch(db, admin, {
    ...batchDefaults,
    label: `Batch ${marker}`,
  });
  const nextBatch = await saveBatch(db, admin, {
    ...batchDefaults,
    label: `Next ${marker}`,
  });
  const inquiry = await recordInquiry(db, {
    name: "Applicant",
    email: `${first}@example.test`,
    phone: "9876543210",
    college: "University",
    courseId: course,
    source: "website",
    message: "Can I apply?",
    consent: "on",
  });
  await updateInquiry(db, admin, inquiry, {
    status: "interested",
    followUp: localDay(),
    ownerId: admin,
    note: "Responded.",
    convert: true,
  });
  const [converted] = await db
    .select()
    .from(inquiries)
    .where(eq(inquiries.id, inquiry));
  const app1 = await startApplication(db, first, course),
    app2 = await startApplication(db, second, course);
  expect(converted.applicationId).toBe(app1);
  const steps: Record<string, string>[] = [
    { name: "Applicant", phone: "9876543210", address: "" },
    {
      college: "University",
      degree: "BSc",
      branch: "",
      semester: "",
      graduationYear: "2027",
      cgpa: "",
    },
    { skills: "SQL", experience: "", github: "", linkedin: "", portfolio: "" },
    { batchId: batch, mode: "remote", joiningDate: "", duration: "" },
  ];
  for (const [actor, app, status] of [
    [first, app1, "clean"],
    [second, app2, "pending"],
  ] as const) {
    for (const [index, step] of steps.entries())
      await saveStep(db, actor, app, index + 1, step);
    await db.insert(admissionDocuments).values({
      applicationId: app,
      objectKey: `fixture/${app}`,
      fileName: "resume.pdf",
      bytes: 12,
      status,
      expiresAt: new Date(),
    });
    await submitApplication(db, actor, app, {}, true);
    await submitApplication(db, actor, app, {}, true);
  }
  const [secondRevision] = await db
    .select()
    .from(applicationRevisions)
    .where(eq(applicationRevisions.applicationId, app2));
  expect(secondRevision.documentId).toBeNull();
  await expect(saveStep(db, second, app1, 1, steps[0])).rejects.toThrow(
    "unavailable",
  );
  await decideApplication(db, admin, app1, {
    status: "revision",
    batchId: "",
    note: "Check your skills",
    internal: "Private",
  });
  await saveStep(db, first, app1, 3, { ...steps[2], skills: "SQL and Python" });
  await submitApplication(db, first, app1, {}, true);
  expect(
    await db
      .select()
      .from(applicationRevisions)
      .where(eq(applicationRevisions.applicationId, app1)),
  ).toHaveLength(2);
  const decision = {
    status: "approved" as const,
    batchId: batch,
    note: "",
    internal: "",
  };
  const [a, b] = await Promise.allSettled([
    decideApplication(db, admin, app1, decision),
    decideApplication(db, admin, app2, decision),
  ]);
  expect([a, b].filter((result) => result.status === "fulfilled")).toHaveLength(
    1,
  );
  const winner = a.status === "fulfilled" ? app1 : app2;
  await decideApplication(db, admin, winner, decision);
  const [enrollment] = await db
    .select()
    .from(enrollments)
    .where(eq(enrollments.applicationId, winner));
  const count = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(enrollments)
    .where(eq(enrollments.batchId, batch));
  expect(count[0].n).toBe(1);
  await changeEnrollment(db, admin, enrollment.id, {
    batchId: nextBatch,
    endsOn: "2099-12-02",
    state: "extended",
    reason: "Transfer",
  });
  const [moved] = await db
    .select()
    .from(enrollments)
    .where(
      and(
        eq(enrollments.applicationId, winner),
        eq(enrollments.batchId, nextBatch),
      ),
    );
  expect(moved.profileId).toBe(enrollment.profileId);
  expect(
    (await db.select().from(applications).where(eq(applications.id, winner)))[0]
      .status,
  ).toBe("approved");
  expect(
    await db
      .select()
      .from(internProfiles)
      .where(eq(internProfiles.id, moved.profileId)),
  ).toHaveLength(1);

  const third = `third-${marker}`,
    fourth = `fourth-${marker}`;
  await db.insert(user).values(
    [third, fourth].map((id) => ({
      id,
      name: id,
      email: `${id}@example.test`,
      emailVerified: true,
    })),
  );
  const openBatch = await saveBatch(db, admin, {
    ...batchDefaults,
    capacity: 2,
    label: `Optional resume ${marker}`,
  });
  const app3 = await startApplication(db, third, course);
  const app4 = await startApplication(db, fourth, course);
  for (const [index, step] of steps.entries()) {
    await saveStep(db, third, app3, index + 1, step);
    await saveStep(db, fourth, app4, index + 1, step);
  }
  await submitApplication(db, third, app3, {}, true);
  const [noResumeRevision] = await db
    .select()
    .from(applicationRevisions)
    .where(eq(applicationRevisions.applicationId, app3));
  expect(noResumeRevision.documentId).toBeNull();
  await decideApplication(db, admin, app3, {
    status: "approved",
    batchId: openBatch,
    note: "",
    internal: "",
  });
  expect(
    await db
      .select()
      .from(enrollments)
      .where(eq(enrollments.applicationId, app3)),
  ).toHaveLength(1);

  const [pendingDoc] = await db
    .insert(admissionDocuments)
    .values({
      applicationId: app4,
      objectKey: `fixture/${app4}`,
      fileName: "resume.pdf",
      bytes: 12,
      status: "clean",
      expiresAt: new Date(),
    })
    .returning();
  await submitApplication(db, fourth, app4, {}, true);
  await db
    .update(admissionDocuments)
    .set({ status: "pending" })
    .where(eq(admissionDocuments.id, pendingDoc.id));
  await expect(
    decideApplication(db, admin, app4, {
      status: "approved",
      batchId: openBatch,
      note: "",
      internal: "",
    }),
  ).rejects.toThrow("must pass scanning");
});

it("F03 rolls back a course write when its audit entry cannot be saved", async () => {
  const db = connection.db;
  const id = randomUUID();
  await expect(
    db.transaction(async (tx) => {
      const write = tx
        .insert(courses)
        .values({
          id,
          slug: "rollback-" + id,
          title: "Rollback test",
          category: "Testing",
          description: "Disposable record",
          durationWeeks: 1,
          objectives: "Verify atomic audit",
        })
        .returning({ id: courses.id });
      await auditedWrite(
        tx,
        "missing-audit-actor-" + marker,
        "course.saved",
        "course",
        write,
      );
    }),
  ).rejects.toThrow();
  expect(
    await db.select({ id: courses.id }).from(courses).where(eq(courses.id, id)),
  ).toEqual([]);
});

it("F03 rolls back the pipelined write when its audit fails and leaves the pool usable", async () => {
  const db = connection.db,
    id = randomUUID();
  const write = db
    .insert(courses)
    .values({
      id,
      slug: "pipeline-rollback-" + id,
      title: "Rollback test",
      category: "Testing",
      description: "Disposable record",
      durationWeeks: 1,
      objectives: "Verify atomic audit",
    })
    .returning({ id: courses.id });
  await expect(
    auditedIndependentWrite(
      db,
      "missing-audit-actor-" + marker,
      "course.saved",
      "course",
      write,
    ),
  ).rejects.toThrow();
  expect(
    await db.select({ id: courses.id }).from(courses).where(eq(courses.id, id)),
  ).toEqual([]);
  expect(
    (await db.execute<{ value: number }>(sql`select 1::int as value`)).rows[0]
      .value,
  ).toBe(1);
});

it("F03 permits independent saves while excluding role and admissions changes", async () => {
  await connection.db.transaction(async (tx) => {
    await lockIndependentChange(tx);
    await connection.db.transaction(async (other) => {
      const result = await other.execute<{
        staff: boolean;
        admissions: boolean;
        independent: boolean;
      }>(sql`select
        pg_try_advisory_xact_lock(50885124) as staff,
        pg_try_advisory_xact_lock(50885125) as admissions,
        pg_try_advisory_xact_lock_shared(50885124) as independent`);
      expect(result.rows[0]).toEqual({
        staff: false,
        admissions: false,
        independent: true,
      });
    });
  });
});

it("F03 checks current admin access in course updates and leaves denied saves unchanged", async () => {
  const db = connection.db,
    actor = "course-access-" + marker;
  await db.insert(user).values({
    id: actor,
    name: "Disposable admin",
    email: actor + "@example.test",
    emailVerified: true,
  });
  await db.insert(roleGrant).values({ userId: actor, role: "admin" });
  const input = {
    title: "Authorized title",
    slug: "access-" + marker,
    category: "Testing",
    description: "Test",
    durationWeeks: 1,
    objectives: "Test",
    prerequisites: "",
    stack: "",
    completionRules: "",
    thumbnail: "",
    opensOn: "",
    closesOn: "",
    status: "draft" as const,
  };
  const id = await saveCourse(db, actor, input);
  await saveCourse(db, actor, { ...input, title: "Allowed update" }, id);
  await db.update(user).set({ status: "suspended" }).where(eq(user.id, actor));
  await expect(
    saveCourse(db, actor, { ...input, title: "Suspended update" }, id),
  ).rejects.toThrow("FORBIDDEN");
  await db
    .update(user)
    .set({ status: "active", emailVerified: false })
    .where(eq(user.id, actor));
  await expect(
    saveCourse(db, actor, { ...input, title: "Unverified update" }, id),
  ).rejects.toThrow("FORBIDDEN");
  await db.update(user).set({ emailVerified: true }).where(eq(user.id, actor));
  await db.delete(roleGrant).where(eq(roleGrant.userId, actor));
  await expect(
    saveCourse(db, actor, { ...input, title: "Revoked update" }, id),
  ).rejects.toThrow("FORBIDDEN");
  expect(
    (await db.select().from(courses).where(eq(courses.id, id)))[0].title,
  ).toBe("Allowed update");
});
