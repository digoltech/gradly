import { randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, expect, it } from "vitest";
import { connectDatabase } from "@/db/runtime";
import {
  admissionDocuments,
  announcementRecipients,
  applicationRevisions,
  applications,
  assessmentAllocations,
  assessmentAttempts,
  assessmentResults,
  enrollments,
  internProfiles,
  projectActivity,
  projectAttempts,
  projectEvaluations,
  projectMilestones,
  projects,
  projectTemplates,
  registrationForms,
  roleGrant,
  notification,
  scorecards,
  user,
  workFiles,
} from "@/db/schema";
import {
  changeEnrollment,
  decideApplication,
  saveBatch,
  saveCourse,
  saveCurriculum,
  startApplication,
} from "@/modules/admissions/service";
import { curriculumVersions } from "@/db/schema/admissions";
import {
  configureAssessment,
  createQuestion,
  finalizeExams,
  gradeExam,
  internQuestions,
  saveExam,
  startExam,
} from "@/modules/assessments/service";
import {
  createProject,
  evaluateProject,
  internUpdate,
  mentorActivity,
  projectScope,
  recordMilestone,
  saveTemplate,
  submitProject,
} from "@/modules/projects/service";
import {
  addFeedback,
  enrollmentRecord,
  performanceEvidence,
  publishRubric,
  publishScorecard,
} from "@/modules/closure/performance";
import {
  archiveBatch,
  decideClosure,
  recommend,
  recordHiring,
  submitReflection,
} from "@/modules/closure/service";
import {
  issueDocument,
  previewDocument,
  renderDocument,
} from "@/modules/closure/documents";
import {
  archiveAnnouncement,
  processCommunications,
  saveAnnouncement,
  saveNotificationPreferences,
} from "@/modules/closure/communications";
import {
  managementMetrics,
  reportCount,
  reportFilters,
  reportRows,
  reportSort,
} from "@/modules/closure/reports";
import { configureAssignment } from "@/modules/daily/assignments";
import { testDatabaseUrl } from "../test-database";

const key = randomUUID();
const admin = "evaluation-admin-" + key,
  mentor = "evaluation-mentor-" + key,
  outsider = "outside-mentor-" + key;
const one = "evaluation-one-" + key,
  two = "evaluation-two-" + key,
  third = "evaluation-third-" + key;
const date = "2026-12-04",
  due = "2027-01-05",
  now = new Date(date + "T04:30Z");
let db: ReturnType<typeof connectDatabase>["db"],
  pool: ReturnType<typeof connectDatabase>["pool"];
let batch: string, first: string, second: string, unassigned: string;

beforeAll(async () => {
  const url = testDatabaseUrl();
  if (!url)
    throw new Error(
      "Set TEST_DATABASE_URL to an isolated PostgreSQL database.",
    );
  ({ db, pool } = connectDatabase(url));
  await migrate(db, { migrationsFolder: "drizzle" });
  await db.insert(user).values(
    [admin, mentor, outsider, one, two, third].map((id) => ({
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
  const courseId = await saveCourse(db, admin, {
    slug: "evaluation-" + key,
    title: "Evaluation fixtures",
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
  await saveCurriculum(db, admin, courseId, "Practice.", true);
  const [version] = await db
    .select()
    .from(curriculumVersions)
    .where(eq(curriculumVersions.courseId, courseId));
  batch = await saveBatch(db, admin, {
    courseId,
    curriculumId: version.id,
    mentorId: mentor,
    label: "Evaluation " + key,
    startsOn: date,
    endsOn: "2027-12-31",
    timeZone: "Asia/Kolkata",
    mode: "remote",
    capacity: 3,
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
        courseId,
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
    const [enrollment] = await db
      .insert(enrollments)
      .values({
        applicationId: application.id,
        profileId: profile.id,
        batchId: batch,
        curriculumId: version.id,
        startsOn: date,
        endsOn: "2027-12-31",
        state: "active",
      })
      .returning();
    return enrollment.id;
  }
  [first, second, unassigned] = await Promise.all([
    enroll(one),
    enroll(two),
    enroll(third),
  ]);
});
afterAll(async () => {
  if (pool) {
    await db.delete(roleGrant).where(eq(roleGrant.userId, admin));
    await pool.end();
  }
});

it("F13–F15 isolates a team, tracks milestones and blockers, and retains reviewed revisions", async () => {
  const content = {
    name: "Research brief",
    category: "Data",
    description: "Analyze publicly available data.",
    goals: "Compare sources",
    stack: "Sheets",
    difficulty: "beginner",
    references: "",
    deliverables: "Deliver a PDF and reference link",
    requireFile: true,
    requireLink: true,
    milestones: [
      { title: "Outline", offset: 1 },
      { title: "Draft", offset: 4 },
    ],
    rubric: [
      { label: "Evidence", max: 5 },
      { label: "Clarity", max: 5 },
    ],
  };
  const version = await saveTemplate(db, admin, content);
  const create = {
    batchId: batch,
    templateId: version,
    title: "Team report",
    instructions: "Compare the sampled figures",
    startsOn: date,
    dueOn: due,
    publish: true,
    members: [
      { enrollmentId: first, responsibility: "Research" },
      { enrollmentId: second, responsibility: "Review" },
    ],
  };
  await expect(createProject(db, outsider, create)).rejects.toThrow(
    "staff access",
  );
  const team = await createProject(db, mentor, create);
  const individual = await createProject(db, mentor, {
    ...create,
    title: "Individual report",
    members: [{ enrollmentId: unassigned, responsibility: "Author" }],
  });
  const latest = await saveTemplate(
    db,
    admin,
    { ...content, milestones: [{ title: "Different milestone", offset: 1 }] },
    version,
  );
  expect(latest).not.toBe(version);
  const [older] = await db
    .select()
    .from(projectTemplates)
    .where(eq(projectTemplates.id, version));
  expect(older.milestones).toHaveLength(2);
  expect(
    await db
      .select()
      .from(projectMilestones)
      .where(eq(projectMilestones.projectId, individual)),
  ).toHaveLength(2);
  await expect(projectScope(db, third, team)).rejects.toThrow("unavailable");
  await expect(projectScope(db, two, individual)).rejects.toThrow(
    "unavailable",
  );

  const [milestone] = await db
    .select()
    .from(projectMilestones)
    .where(eq(projectMilestones.projectId, team))
    .orderBy(asc(projectMilestones.position));
  await recordMilestone(
    db,
    mentor,
    team,
    milestone.id,
    "pending",
    { batchId: batch, dueOn: milestone.dueOn, ownerId: first },
    now,
  );
  await expect(
    recordMilestone(db, two, team, milestone.id, "completed", undefined, now),
  ).rejects.toThrow("unavailable");
  await recordMilestone(
    db,
    one,
    team,
    milestone.id,
    "completed",
    undefined,
    now,
  );
  expect((await projectScope(db, two, team)).project.state).toBe("in_progress");
  await internUpdate(
    db,
    two,
    team,
    "blocker",
    "Awaiting source approval",
    undefined,
    now,
  );
  const [blocker] = await db
    .select()
    .from(projectActivity)
    .where(
      and(
        eq(projectActivity.projectId, team),
        eq(projectActivity.kind, "blocker"),
      ),
    );
  await mentorActivity(
    db,
    mentor,
    batch,
    team,
    "Approved source linked",
    blocker.id,
  );
  expect(
    (
      await db
        .select()
        .from(projectActivity)
        .where(eq(projectActivity.id, blocker.id))
    )[0].resolvedAt,
  ).toBeTruthy();

  const [file] = await db
    .insert(workFiles)
    .values({
      projectId: team,
      uploadedBy: one,
      objectKey: key + "-project",
      fileName: "work.pdf",
      contentType: "application/pdf",
      bytes: 10,
      expiresAt: new Date(),
    })
    .returning();
  const payload = {
    note: "Initial draft",
    links: ["https://example.test/report"],
    fileIds: [file.id],
  };
  await expect(submitProject(db, one, team, payload, now)).rejects.toThrow(
    "clean scan",
  );
  await db
    .update(workFiles)
    .set({ status: "clean" })
    .where(eq(workFiles.id, file.id));
  await Promise.all([
    submitProject(db, one, team, payload, now),
    submitProject(db, two, team, payload, now),
  ]);
  const filter = eq(projectAttempts.projectId, team);
  const attempts = await db.select().from(projectAttempts).where(filter);
  expect(attempts).toHaveLength(1);
  const review = {
    demoAt: now,
    demoRecord: "Presented summary.",
    points: [4, 4],
    feedback: "Clarify the sources.",
    privateNote: "Internal only.",
    contributions: [
      { enrollmentId: first, points: 8, feedback: "Research" },
      { enrollmentId: second, points: 7, feedback: "Editorial" },
    ],
    revisionBy: due,
    publish: false,
  };
  await expect(
    evaluateProject(db, outsider, batch, team, attempts[0].id, review, now),
  ).rejects.toThrow("staff access");
  await expect(
    evaluateProject(
      db,
      mentor,
      batch,
      team,
      attempts[0].id,
      { ...review, points: [6, 4] },
      now,
    ),
  ).rejects.toThrow("range");
  await evaluateProject(db, mentor, batch, team, attempts[0].id, review, now);
  expect(
    (
      await db
        .select()
        .from(projectEvaluations)
        .where(eq(projectEvaluations.attemptId, attempts[0].id))
    )[0].publishedAt,
  ).toBeNull();
  await evaluateProject(
    db,
    mentor,
    batch,
    team,
    attempts[0].id,
    { ...review, publish: true },
    now,
  );
  await submitProject(
    db,
    two,
    team,
    { ...payload, note: "Updated sources" },
    now,
  );
  const history = await db
    .select()
    .from(projectAttempts)
    .where(filter)
    .orderBy(asc(projectAttempts.number));
  expect(history.map((item) => item.note)).toEqual([
    "Initial draft",
    "Updated sources",
  ]);
  await evaluateProject(
    db,
    mentor,
    batch,
    team,
    history[1].id,
    { ...review, revisionBy: null, publish: true },
    now,
  );
  expect(
    (await db.select().from(projects).where(eq(projects.id, team)))[0].state,
  ).toBe("completed");
  await expect(
    internUpdate(db, one, team, "update", "After completion", undefined, now),
  ).rejects.toThrow("closed");
});

it("F17 fixes the blueprint and deadline, scores saved MCQs and publishes manual grades separately", async () => {
  const item = {
    kind: "mcq" as const,
    prompt: "Which label means complete?",
    choices: ["Done", "Pending"],
    correctChoice: 0,
    rubric: "",
    maxMarks: 4,
  };
  const mcq = await createQuestion(db, mentor, batch, item);
  const manual = await createQuestion(db, mentor, batch, {
    kind: "coding",
    prompt: "Explain how to sum three numbers.",
    choices: [],
    rubric: "Clear steps",
    maxMarks: 6,
  });
  const config = {
    batchId: batch,
    title: "Timed evaluation",
    instructions: "Answer both questions.",
    opensAt: new Date(date + "T04:00Z"),
    closesAt: new Date(date + "T05:00Z"),
    duration: 5,
    attemptLimit: 2,
    passMark: 6,
  };
  const exam = await configureAssessment(
    db,
    mentor,
    config,
    [mcq, manual],
    [first],
    true,
  );
  await createQuestion(
    db,
    mentor,
    batch,
    { ...item, prompt: "Updated wording", correctChoice: 1 },
    mcq,
  );
  const blueprint = await internQuestions(db, exam);
  expect(blueprint[0]).toMatchObject({ id: mcq, prompt: item.prompt });
  expect(blueprint[0]).not.toHaveProperty("correctChoice");
  expect(blueprint[1]).not.toHaveProperty("rubric");

  const [allocation] = await db
    .select()
    .from(assessmentAllocations)
    .where(eq(assessmentAllocations.assessmentId, exam));
  await expect(startExam(db, two, allocation.id, now)).rejects.toThrow();
  const sessions = await Promise.all([
    startExam(db, one, allocation.id, now),
    startExam(db, one, allocation.id, now),
  ]);
  expect(sessions[0]).toBe(sessions[1]);
  const attempt = sessions[0];
  const submitted = {
    [mcq]: { value: "0" },
    [manual]: { value: "Add the numbers in order." },
  };
  const saved = await saveExam(db, one, attempt, submitted, 0, false, now);
  expect(saved.deadline).toEqual(new Date(date + "T04:35Z"));
  await expect(saveExam(db, one, attempt, {}, 0, false, now)).rejects.toThrow(
    "another tab",
  );
  const expired = await saveExam(
    db,
    one,
    attempt,
    { [mcq]: { value: "1" } },
    1,
    true,
    new Date(date + "T04:36Z"),
  );
  expect(expired).toMatchObject({
    state: "expired",
    objectiveMarks: 4,
    answers: submitted,
  });
  const marks = [
    { questionId: manual, marks: 5, feedback: "Explain the order." },
  ];
  await expect(
    gradeExam(db, outsider, batch, attempt, marks, "Review", true),
  ).rejects.toThrow("staff access");
  await expect(
    gradeExam(
      db,
      mentor,
      batch,
      attempt,
      [{ ...marks[0], marks: 7 }],
      "Review",
      true,
    ),
  ).rejects.toThrow("range");
  await gradeExam(db, mentor, batch, attempt, marks, "Review", false);
  expect(
    (
      await db
        .select()
        .from(assessmentResults)
        .where(eq(assessmentResults.attemptId, attempt))
    )[0],
  ).toMatchObject({ total: 9, publishedAt: null });
  await gradeExam(db, mentor, batch, attempt, marks, "Review", true);
  await expect(
    gradeExam(db, mentor, batch, attempt, marks, "Change after publish", true),
  ).rejects.toThrow("locked");
  const next = await startExam(
    db,
    one,
    allocation.id,
    new Date(date + "T04:40Z"),
  );
  expect(next).not.toBe(attempt);
  expect(await finalizeExams(db, new Date(date + "T04:50Z"))).toEqual({
    expired: 1,
  });
  expect(await finalizeExams(db, new Date(date + "T04:50Z"))).toEqual({
    expired: 0,
  });
  expect(
    (
      await db
        .select()
        .from(assessmentAttempts)
        .where(eq(assessmentAttempts.id, next))
    )[0].state,
  ).toBe("expired");
  await expect(
    startExam(db, one, allocation.id, new Date(date + "T04:50Z")),
  ).rejects.toThrow("all allotted attempts");
});

it("F18–F23 closes eligible work, preserves evidence, reconciles reports and re-enrolls the same intern", async () => {
  const { course, profile, enrollment } = await enrollmentRecord(db, first);
  const weights = {
    attendance: 0,
    assignments: 0,
    assessments: 50,
    projects: 25,
    conduct: 25,
  };
  const rules = {
    attendance: 0,
    curriculum: false,
    assignments: false,
    assessments: true,
    projects: true,
    feedback: true,
  };
  await expect(
    publishRubric(db, admin, course.id, { ...weights, conduct: 26 }, rules),
  ).rejects.toThrow("totaling 100");
  const rubric = await publishRubric(db, admin, course.id, weights, rules);
  expect(rubric.version).toBe(1);
  expect(
    (await performanceEvidence(db, await enrollmentRecord(db, first), now))
      .overallBps,
  ).toBeNull();
  await expect(issueDocument(db, admin, first, "certificate")).rejects.toThrow(
    "Approve completion",
  );
  await expect(
    changeEnrollment(db, admin, first, {
      batchId: batch,
      endsOn: enrollment.endsOn,
      state: "completed",
      reason: "Bypass",
    }),
  ).rejects.toThrow("Completion");
  await expect(archiveBatch(db, admin, batch)).rejects.toThrow(
    "open enrollment",
  );
  await expect(
    addFeedback(
      db,
      outsider,
      batch,
      first,
      {
        weekOf: date,
        conduct: 88,
        strengths: "Analysis",
        improvements: "Precision",
        actions: "Review",
        privateNote: "Hidden",
      },
      now,
    ),
  ).rejects.toThrow("staff access");
  await recommend(db, mentor, batch, first, {
    kind: "hire",
    feedback: "Ready to graduate.",
    privateNote: "Private recommendation.",
  });
  await expect(
    decideClosure(
      db,
      admin,
      first,
      { kind: "completed", reason: "Complete" },
      now,
    ),
  ).rejects.toThrow("feedback");
  await submitReflection(db, one, first, "The team was helpful.");
  await addFeedback(
    db,
    mentor,
    batch,
    first,
    {
      weekOf: date,
      conduct: 88,
      strengths: "Analysis",
      improvements: "Precision",
      actions: "Review",
      privateNote: "Hidden",
    },
    now,
  );
  const original = await publishScorecard(db, mentor, batch, first);
  expect(original.overallBps).toBe(8700);
  await addFeedback(
    db,
    mentor,
    batch,
    first,
    {
      weekOf: date,
      conduct: 92,
      strengths: "Analysis",
      improvements: "Precision",
      actions: "Review",
      privateNote: "Hidden correction",
    },
    now,
  );
  const review = {
    kind: "completed" as const,
    reason: "The internship requirements were met.",
  };
  const [oneDecision, twoDecision] = await Promise.all([
    decideClosure(db, admin, first, review, now),
    decideClosure(db, admin, first, review, now),
  ]);
  expect(oneDecision.id).toBe(twoDecision.id);
  const cards = await db
    .select()
    .from(scorecards)
    .where(eq(scorecards.enrollmentId, first))
    .orderBy(asc(scorecards.version));
  expect(cards.map((card) => card.overallBps)).toEqual([8700, 8800]);
  expect(cards[0].components).toEqual(original.components);
  await expect(
    submitReflection(db, one, first, "Late feedback"),
  ).rejects.toThrow("closed");
  const preview = await previewDocument(db, admin, first, "certificate");
  expect(preview.body).toContain(profile.name);
  const bytes = await renderDocument(
    preview.title,
    preview.body,
    preview.context,
    true,
  );
  expect(bytes.subarray(0, 5).toString()).toEqual("%PDF-");

  await recordHiring(db, admin, first, "hired", "Accepted offer.");
  const manager = { role: "management" as const, id: outsider };
  const filters = reportFilters({
    batch,
    course: course.id,
    college: "Fixture",
    from: date,
    to: date,
  });
  const [counts, rows, result] = await Promise.all([
    reportCount(db, manager, "enrollments", filters),
    reportRows(
      db,
      manager,
      "enrollments",
      filters,
      reportSort("enrollments", {}),
      100,
    ),
    managementMetrics(db, manager, filters),
  ]);
  expect(counts).toBe(3);
  expect(rows).toHaveLength(counts);
  expect(result.metrics).toMatchObject({
    active_people: 2,
    active_enrollments: 2,
    closed: 1,
    completed: 1,
    hired: 1,
  });
  expect(rows.find((row) => row.id === first)?.cells).toMatchObject({
    status: "completed",
    hiring: "hired",
  });
  expect(
    rows.every(
      (row) =>
        !Object.hasOwn(row.cells, "email") &&
        !Object.hasOwn(row.cells, "phone"),
    ),
  ).toBe(true);
  const searched = reportFilters({ ...filters, q: profile.name });
  const matches = await reportRows(
    db,
    manager,
    "enrollments",
    searched,
    reportSort("enrollments", {}),
    100,
  );
  expect(matches.map((row) => row.id)).toEqual([first]);
  expect(await reportCount(db, manager, "enrollments", searched)).toBe(
    matches.length,
  );
  expect(
    await reportRows(
      db,
      manager,
      "enrollments",
      searched,
      reportSort("enrollments", {}),
      100,
      0,
      [second],
    ),
  ).toHaveLength(0);

  expect(
    await reportCount(
      db,
      { role: "mentor", id: outsider },
      "enrollments",
      filters,
    ),
  ).toBe(0);
  for (const kind of [
    "attendance",
    "assignments",
    "projects",
    "assessments",
    "performance",
    "inquiries",
    "batches",
    "mentors",
  ] as const) {
    const count = await reportCount(db, manager, kind, filters);
    expect(
      await reportRows(db, manager, kind, filters, reportSort(kind, {}), 100),
    ).toHaveLength(count);
  }

  await expect(
    decideClosure(
      db,
      admin,
      second,
      {
        kind: "extended",
        reason: "Outside the batch dates",
        endsOn: "2028-01-01",
      },
      now,
    ),
  ).rejects.toThrow("within");
  await db
    .update(enrollments)
    .set({ endsOn: "2027-06-01" })
    .where(eq(enrollments.id, second));
  const extended = await decideClosure(
    db,
    admin,
    second,
    {
      kind: "extended",
      reason: "Additional project time",
      endsOn: "2027-12-31",
    },
    now,
  );
  expect(extended.recordedEndsOn).toBe("2027-12-31");
  expect((await enrollmentRecord(db, second)).enrollment.state).toBe(
    "extended",
  );
  const next = await saveBatch(db, admin, {
    courseId: course.id,
    curriculumId: enrollment.curriculumId,
    mentorId: mentor,
    label: "Re-enrollment " + key,
    startsOn: "2027-02-01",
    endsOn: "2027-04-01",
    timeZone: "Asia/Kolkata",
    mode: "remote",
    capacity: 1,
    schedule: "Weekdays",
    policy: "",
    holidays: "",
    joiningInstructions: "Continue your studies.",
    status: "upcoming",
  });
  const app = await startApplication(db, one, course.id);
  expect(app).not.toBe(enrollment.applicationId);
  const [doc] = await db
    .insert(admissionDocuments)
    .values({
      applicationId: app,
      objectKey: "re-entry/" + key,
      fileName: "resume.pdf",
      bytes: 10,
      status: "clean",
      expiresAt: new Date(),
    })
    .returning();
  await db.insert(applicationRevisions).values({
    applicationId: app,
    batchId: next,
    documentId: doc.id,
    number: 1,
    snapshot: {},
    consentAt: now,
  });
  await db
    .update(applications)
    .set({ status: "pending" })
    .where(eq(applications.id, app));
  await decideApplication(db, admin, app, {
    status: "approved",
    batchId: next,
    note: "Welcome back.",
    internal: "",
  });
  const [reopened] = await db
    .select()
    .from(enrollments)
    .where(eq(enrollments.applicationId, app));
  expect(reopened.profileId).toBe(enrollment.profileId);
  expect(reopened.id).not.toBe(enrollment.id);
});

it("F19 limits announcements to eligible recipients and honors preferences on replay", async () => {
  const { course, enrollment } = await enrollmentRecord(db, first);
  const initial = await saveAnnouncement(
    db,
    admin,
    {
      scope: "course",
      target: course.id,
      title: "Course update " + key,
      body: "Check the materials.",
      draft: true,
      scheduledAt: now,
    },
    false,
    now,
  );
  expect(initial.draft).toBe(true);
  await expect(
    saveAnnouncement(
      db,
      outsider,
      {
        scope: "batch",
        target: batch,
        title: "Forbidden",
        body: "Hidden",
        scheduledAt: now,
      },
      true,
      now,
    ),
  ).rejects.toThrow("staff access");
  await saveNotificationPreferences(db, third, {
    announcements: false,
    reminders: false,
  });
  const { scheduleAnnouncement } =
    await import("@/modules/closure/communications");
  await scheduleAnnouncement(
    db,
    admin,
    initial.id,
    new Date(now.getTime() + 60000),
    false,
    undefined,
    now,
  );
  await configureAssignment(
    db,
    mentor,
    {
      batchId: batch,
      title: "Deadline fixture " + key,
      instructions: "Add your notes.",
      difficulty: "beginner",
      rubric: "Clear notes",
      deliverable: "text",
      maxMarks: 10,
      opensAt: now,
      dueAt: new Date(now.getTime() + 6 * 3600000),
      allowLate: false,
      attemptLimit: 1,
    },
    "published",
    [second, unassigned],
  );
  const sent = await processCommunications(
    db,
    new Date(now.getTime() + 120000),
  );
  expect(sent).toEqual({ announcements: 1, reminders: 1, lessonReleases: 0 });
  expect(
    await processCommunications(db, new Date(now.getTime() + 120000)),
  ).toEqual({ announcements: 0, reminders: 0, lessonReleases: 0 });
  const reminders = await db
    .select()
    .from(notification)
    .where(eq(notification.title, "Assignment deadline approaching"));
  expect(
    reminders
      .filter((item) => item.body.includes(key))
      .map((item) => item.userId),
  ).toEqual([two]);
  const recipients = await db
    .select()
    .from(announcementRecipients)
    .where(eq(announcementRecipients.announcementId, initial.id));
  expect(new Set(recipients.map((x) => x.userId))).toEqual(new Set([one, two]));
  const copies = await db
    .select()
    .from(notification)
    .where(eq(notification.title, initial.title));
  expect(copies).toHaveLength(2);
  expect(copies[0].href).toBe("/notifications/announcements/" + initial.id);
  await archiveAnnouncement(db, admin, initial.id, false, enrollment.batchId);
});
