import { randomUUID } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, expect, it } from "vitest";
import { connectDatabase } from "@/db/runtime";
import {
  allocations,
  applications,
  assignmentAttempts,
  assignmentReviews,
  assignmentUploads,
  attendance,
  attendanceChanges,
  attendancePolicies,
  attendanceRequests,
  enrollments,
  internProfiles,
  lessonCompletions,
  lessons,
  notification,
  registrationForms,
  roleGrant,
  user,
} from "@/db/schema";
import { saveBatch, saveCourse } from "@/modules/admissions/service";
import {
  checkInOrOut,
  decideAttendance,
  finalizeAttendance,
  localClock,
  markAttendance,
  requestAttendance,
  saveAttendancePolicy,
} from "@/modules/daily/attendance";
import {
  completeLesson,
  newDraft,
  publishCurriculum,
  saveLesson,
} from "@/modules/daily/learning";
import {
  configureAssignment,
  saveAttempt,
  saveReview,
} from "@/modules/daily/assignments";
import { mentorReviewQueue } from "@/modules/daily/review-queue";
import { processCommunications } from "@/modules/closure/communications";
import { testDatabaseUrl } from "../test-database";

const key = randomUUID();
const admin = "daily-admin-" + key,
  mentor = "daily-mentor-" + key,
  outsider = "daily-outsider-" + key;
const intern = "daily-intern-" + key,
  otherIntern = "daily-second-" + key;
const date = "2026-12-04",
  dayTwo = "2026-12-05",
  holiday = "2026-12-06";
const morning = new Date(date + "T04:30Z");
let db: ReturnType<typeof connectDatabase>["db"],
  pool: ReturnType<typeof connectDatabase>["pool"];
let course: string,
  batch: string,
  version: string,
  firstLesson: string,
  lockedLesson: string,
  enrollment: string,
  otherEnrollment: string;
const lesson = {
  week: 1,
  day: 1,
  position: 1,
  title: "First lesson",
  module: "Foundations",
  objectives: "Read",
  body: "Public lesson",
  required: true,
  releaseDay: 0,
};

beforeAll(async () => {
  const url = testDatabaseUrl();
  if (!url)
    throw new Error(
      "Set TEST_DATABASE_URL to an isolated PostgreSQL database.",
    );
  ({ db, pool } = connectDatabase(url));
  await migrate(db, { migrationsFolder: "drizzle" });
  await db.insert(user).values(
    [admin, mentor, outsider, intern, otherIntern].map((id) => ({
      id,
      name: id,
      email: id + "@example.test",
      emailVerified: true,
    })),
  );
  await db.insert(roleGrant).values([
    { userId: admin, role: "admin" },
    { userId: mentor, role: "mentor" },
    { userId: outsider, role: "mentor" },
  ]);
  course = await saveCourse(db, admin, {
    slug: "daily-" + key,
    title: "Daily test course",
    category: "Engineering",
    description: "Test",
    durationWeeks: 4,
    objectives: "Practice",
    prerequisites: "",
    stack: "",
    completionRules: "",
    thumbnail: "",
    opensOn: "",
    closesOn: "",
    status: "published",
  });
  version = await newDraft(db, admin, course);
  await saveLesson(db, admin, version, lesson);
  await saveLesson(db, admin, version, {
    ...lesson,
    title: "Locked topic",
    position: 2,
    body: "Locked content",
    releaseDay: 2,
  });
  [firstLesson, lockedLesson] = (
    await db
      .select({ id: lessons.id })
      .from(lessons)
      .where(eq(lessons.curriculumId, version))
      .orderBy(asc(lessons.position))
  ).map((x) => x.id);
  await publishCurriculum(db, admin, version, "Practice and review.");
  batch = await saveBatch(db, admin, {
    courseId: course,
    curriculumId: version,
    mentorId: mentor,
    label: "Daily " + key,
    startsOn: date,
    endsOn: "2099-12-31",
    timeZone: "Asia/Kolkata",
    mode: "remote",
    capacity: 2,
    schedule: "Test",
    policy: "",
    holidays: "",
    joiningInstructions: "Start here",
    status: "active",
  });
  await db
    .insert(registrationForms)
    .values({ version: 1 })
    .onConflictDoNothing();
  async function enroll(actor: string) {
    const [application] = await db
      .insert(applications)
      .values({
        userId: actor,
        courseId: course,
        batchId: batch,
        formVersion: 1,
        status: "approved",
      })
      .returning();
    const [profile] = await db
      .insert(internProfiles)
      .values({
        userId: actor,
        internCode: actor,
        name: actor,
        phone: "fixture",
        college: "Fixture",
        degree: "BSc",
        graduationYear: "2027",
        skills: "Practice",
        portfolio: "",
      })
      .returning();
    const [row] = await db
      .insert(enrollments)
      .values({
        applicationId: application.id,
        profileId: profile.id,
        batchId: batch,
        curriculumId: version,
        startsOn: date,
        endsOn: "2099-12-31",
        state: "active",
      })
      .returning();
    return row.id;
  }
  enrollment = await enroll(intern);
  otherEnrollment = await enroll(otherIntern);
});
afterAll(async () => {
  if (pool) {
    await db.delete(roleGrant).where(eq(roleGrant.userId, admin));
    await pool.end();
  }
});

it.each(["Asia/Kolkata", "America/Los_Angeles", "+05:30", "-0530"])(
  "keeps the schedule's initial local day and finalization boundary in %s",
  async (timeZone) => {
    const id = await saveBatch(db, admin, {
      courseId: course,
      curriculumId: version,
      mentorId: mentor,
      label: `Policy ${timeZone} ${key}`,
      startsOn: date,
      endsOn: "2099-12-31",
      timeZone,
      mode: "remote",
      capacity: 2,
      schedule: "Test",
      policy: "",
      holidays: "",
      joiningInstructions: "Test",
      status: "active",
    });
    const schedule = {
      days: [1, 3, 5],
      holidays: [holiday],
      openAt: 540,
      startAt: 600,
      graceAt: 615,
      cutoffAt: 720,
      endAt: 1080,
      checkout: true,
      verify: false,
      releaseOffset: 2,
    };
    const first = new Date("2026-12-03T23:30:00Z");
    await saveAttendancePolicy(db, mentor, id, schedule, first);
    await db
      .update(attendancePolicies)
      .set({ finalizedThrough: date })
      .where(eq(attendancePolicies.batchId, id));
    await saveAttendancePolicy(
      db,
      mentor,
      id,
      { ...schedule, releaseOffset: 4 },
      new Date("2026-12-10T12:00:00Z"),
    );
    const [saved] = await db
      .select()
      .from(attendancePolicies)
      .where(eq(attendancePolicies.batchId, id));
    expect(saved).toMatchObject({
      ...schedule,
      releaseOffset: 4,
      effectiveOn: localClock(first, timeZone).day,
      finalizedThrough: date,
    });
  },
);

it("uses the batch-local work date, preserves raw timestamps and does not duplicate records", async () => {
  const schedule = {
    days: [0, 1, 2, 3, 4, 5, 6],
    holidays: [holiday],
    openAt: 590,
    startAt: 600,
    graceAt: 615,
    cutoffAt: 660,
    endAt: 1000,
    checkout: true,
    verify: true,
    releaseOffset: 0,
  };
  expect(localClock(new Date("2026-12-03T22:00Z"), "Asia/Kolkata").day).toBe(
    date,
  );
  await expect(
    saveAttendancePolicy(db, outsider, batch, schedule, morning),
  ).rejects.toThrow();
  await saveAttendancePolicy(db, mentor, batch, schedule, morning);
  await expect(
    checkInOrOut(db, intern, enrollment, false, new Date(date + "T04:00Z")),
  ).rejects.toThrow("not opened");
  await expect(
    checkInOrOut(db, intern, enrollment, false, new Date(date + "T05:30Z")),
  ).rejects.toThrow("closed");
  await Promise.all([
    checkInOrOut(db, intern, enrollment, false, morning),
    checkInOrOut(db, intern, enrollment, false, morning),
  ]);
  const out = new Date(date + "T10:00Z");
  await checkInOrOut(db, intern, enrollment, true, out);
  await checkInOrOut(db, intern, enrollment, true, new Date(date + "T10:30Z"));
  await checkInOrOut(
    db,
    otherIntern,
    otherEnrollment,
    false,
    new Date(date + "T05:00Z"),
  );
  await markAttendance(
    db,
    mentor,
    batch,
    [enrollment],
    date,
    "present",
    "Mentor verified",
    morning,
  );
  const recorded = await db
    .select()
    .from(attendance)
    .where(eq(attendance.enrollmentId, enrollment));
  expect(recorded).toHaveLength(1);
  expect(recorded[0]).toMatchObject({
    reportedStatus: "present",
    status: "present",
    checkedInAt: morning,
    checkedOutAt: out,
  });
  expect(
    (
      await db
        .select()
        .from(attendance)
        .where(eq(attendance.enrollmentId, otherEnrollment))
    )[0],
  ).toMatchObject({ reportedStatus: "late", status: "pending" });
  expect(
    (
      await db
        .select()
        .from(attendanceChanges)
        .where(eq(attendanceChanges.attendanceId, recorded[0].id))
    )[0],
  ).toMatchObject({ previous: "pending", next: "present" });
  await requestAttendance(
    db,
    intern,
    enrollment,
    "leave",
    dayTwo,
    holiday,
    "Medical leave",
    morning,
  );
  const [request] = await db
    .select()
    .from(attendanceRequests)
    .where(eq(attendanceRequests.enrollmentId, enrollment));
  await decideAttendance(
    db,
    mentor,
    batch,
    request.id,
    true,
    "Approved",
    "absent",
  );
  await expect(
    checkInOrOut(db, intern, enrollment, false, new Date(dayTwo + "T04:30Z")),
  ).rejects.toThrow("approved leave");
  const cutoff = new Date(holiday + "T06:00Z");
  expect(await finalizeAttendance(db, cutoff)).toEqual({ marked: 1 });
  expect(await finalizeAttendance(db, cutoff)).toEqual({ marked: 0 });
  const rows = await db
    .select()
    .from(attendance)
    .where(eq(attendance.workDate, dayTwo));
  expect(rows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ enrollmentId: enrollment, status: "leave" }),
      expect.objectContaining({
        enrollmentId: otherEnrollment,
        status: "absent",
      }),
    ]),
  );
  expect(
    await db.select().from(attendance).where(eq(attendance.workDate, holiday)),
  ).toHaveLength(0);
  await requestAttendance(
    db,
    otherIntern,
    otherEnrollment,
    "correction",
    dayTwo,
    dayTwo,
    "Attended an offline session",
    cutoff,
  );
  const [correction] = await db
    .select()
    .from(attendanceRequests)
    .where(eq(attendanceRequests.enrollmentId, otherEnrollment));
  await decideAttendance(
    db,
    mentor,
    batch,
    correction.id,
    true,
    "Confirmed by mentor",
    "present",
  );
  const changed = rows.find((row) => row.enrollmentId === otherEnrollment)!;
  expect(
    (
      await db
        .select()
        .from(attendanceChanges)
        .where(eq(attendanceChanges.attendanceId, changed.id))
    )[0],
  ).toMatchObject({
    previous: "absent",
    next: "present",
    reason: "Confirmed by mentor",
  });
});

it("keeps published curriculum immutable, protects locked lessons and completes only once", async () => {
  await expect(
    completeLesson(db, intern, enrollment, lockedLesson, morning),
  ).rejects.toThrow("unavailable");
  await expect(
    completeLesson(db, otherIntern, enrollment, firstLesson, morning),
  ).rejects.toThrow();
  await Promise.all([
    completeLesson(db, intern, enrollment, firstLesson, morning),
    completeLesson(db, intern, enrollment, firstLesson, morning),
  ]);
  expect(
    await db
      .select()
      .from(lessonCompletions)
      .where(eq(lessonCompletions.enrollmentId, enrollment)),
  ).toHaveLength(1);
  await expect(
    saveLesson(db, mentor, version, null, firstLesson, batch),
  ).rejects.toThrow("draft");
  await expect(
    newDraft(db, outsider, course, batch, version),
  ).rejects.toThrow();
  const copy = await newDraft(db, mentor, course, batch, version);
  expect(copy).not.toBe(version);
  const copied = await db
    .select()
    .from(lessons)
    .where(eq(lessons.curriculumId, copy));
  expect(copied).toHaveLength(2);
  await expect(
    publishCurriculum(db, mentor, copy, "Revision"),
  ).rejects.toThrow();
  await publishCurriculum(db, admin, copy, "Revision");
  expect(
    (
      await db.select().from(enrollments).where(eq(enrollments.id, enrollment))
    )[0].curriculumId,
  ).toBe(version);
  expect((await processCommunications(db, morning)).lessonReleases).toBe(1);
  expect((await processCommunications(db, morning)).lessonReleases).toBe(0);
  const notices = await db
    .select()
    .from(notification)
    .where(eq(notification.title, "Lesson available"));
  expect(notices.filter((item) => item.userId === otherIntern)).toEqual([
    expect.objectContaining({
      href:
        "/intern/learning/" + firstLesson + "?enrollment=" + otherEnrollment,
    }),
  ]);
});

it("publishes scoped allocations, requires a clean upload and preserves reviewed revisions", async () => {
  const config = {
    batchId: batch,
    title: "Report",
    instructions: "Upload a PDF",
    rubric: "Accuracy",
    maxMarks: 10,
    attemptLimit: 2,
    difficulty: "beginner",
    allowLate: false,
    deliverable: "file" as const,
    opensAt: new Date(date + "T00:00Z"),
    dueAt: new Date("2099-12-01T00:00Z"),
  };
  await expect(
    configureAssignment(db, outsider, config, "published", []),
  ).rejects.toThrow();
  const assignment = await configureAssignment(db, mentor, config, "draft", []);
  expect(
    await db
      .select()
      .from(allocations)
      .where(eq(allocations.assignmentId, assignment)),
  ).toHaveLength(0);
  await configureAssignment(
    db,
    mentor,
    config,
    "published",
    [enrollment],
    assignment,
  );
  const [allocation] = await db
    .select()
    .from(allocations)
    .where(eq(allocations.assignmentId, assignment));
  await expect(
    saveAttempt(db, otherIntern, allocation.id, "", true, morning),
  ).rejects.toThrow();
  await expect(
    saveAttempt(db, intern, allocation.id, "", true, morning),
  ).rejects.toThrow("clean scan");
  const insertFile = (suffix: string) =>
    db.insert(assignmentUploads).values({
      allocationId: allocation.id,
      objectKey: key + suffix,
      fileName: "test.pdf",
      bytes: 10,
      status: "clean",
      expiresAt: new Date(),
      contentType: "application/pdf",
    });
  await insertFile("-first");
  await Promise.all([
    saveAttempt(db, intern, allocation.id, "first", true, morning),
    saveAttempt(db, intern, allocation.id, "first", true, morning),
  ]);
  const filter = eq(assignmentAttempts.allocationId, allocation.id);
  const [first] = await db.select().from(assignmentAttempts).where(filter);
  // The mentor dashboard tile counts only attempts that still need review, matching the "Review next" list.
  const queue = async () => {
    const result = await mentorReviewQueue(db, mentor);
    return { total: result.total, ids: result.items.map((x) => x.id) };
  };
  expect(await queue()).toEqual({ total: 1, ids: [first.id] });
  expect((await mentorReviewQueue(db, outsider)).total).toBe(0);
  const draft = {
    marks: 5,
    feedback: "Needs revision",
    privateNote: "Private",
    revision: true,
    newDeadline: null,
    publish: false,
  };
  await expect(
    saveReview(db, outsider, batch, first.id, draft),
  ).rejects.toThrow();
  await expect(
    saveReview(db, mentor, batch, first.id, { ...draft, marks: 11 }),
  ).rejects.toThrow("range");
  await saveReview(db, mentor, batch, first.id, draft);
  expect(
    (
      await db
        .select()
        .from(assignmentReviews)
        .where(eq(assignmentReviews.attemptId, first.id))
    )[0].publishedAt,
  ).toBeNull();
  expect(await queue()).toEqual({ total: 1, ids: [first.id] });
  await saveReview(db, mentor, batch, first.id, { ...draft, publish: true });
  expect(await queue()).toEqual({ total: 0, ids: [] });
  await expect(
    saveAttempt(db, intern, allocation.id, "second", true, morning),
  ).rejects.toThrow("new deliverable");
  await insertFile("-second");
  await saveAttempt(db, intern, allocation.id, "second", true, morning);
  const attempts = await db
    .select()
    .from(assignmentAttempts)
    .where(filter)
    .orderBy(asc(assignmentAttempts.number));
  expect(attempts.map((x) => x.body)).toEqual(["first", "second"]);
  expect(await queue()).toEqual({ total: 1, ids: [attempts[1].id] });
  await saveReview(db, mentor, batch, attempts[1].id, {
    ...draft,
    marks: 9,
    revision: false,
    publish: true,
  });
  expect(
    (
      await db
        .select()
        .from(allocations)
        .where(eq(allocations.id, allocation.id))
    )[0].status,
  ).toBe("accepted");
  expect(await queue()).toEqual({ total: 0, ids: [] });
});
