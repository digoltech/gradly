import { randomUUID } from "node:crypto";
import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { expect, test } from "@playwright/test";
import { loadEnvConfig } from "@next/env";
import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { connectDatabase } from "../../src/db/runtime";
import {
  account,
  rateLimit,
  admissionDocuments,
  allocations,
  assignmentAttempts,
  assignmentUploads,
  enrollments,
  lessonResources,
  lessons,
  roleGrant,
  user,
} from "../../src/db/schema";
import { localDay } from "../../src/modules/admissions/rules";
import { saveBatch, saveCourse } from "../../src/modules/admissions/service";
import { connectObjectStorage } from "../../src/modules/files/neon-storage";
import {
  newDraft,
  publishCurriculum,
  saveLesson,
} from "../../src/modules/daily/learning";
import { saveAttendancePolicy } from "../../src/modules/daily/attendance";
import {
  configureAssignment,
  saveReview,
} from "../../src/modules/daily/assignments";
import { getFixture, putFixture } from "../storage-fixture";
import { testDatabaseUrl } from "../test-database";
import { expectNoAxeViolations } from "../axe";

test("Verified applicant enrolls, completes a lesson and submits scanned work for review", async ({
  page,
  browser,
  baseURL,
}) => {
  const url = testDatabaseUrl();
  test.skip(
    !url || process.env.GRADLY_VERIFY_STORAGE !== "1",
    "Requires a disposable database, development storage and a running ClamAV service.",
  );
  if (!url) return;
  test.setTimeout(150_000);
  loadEnvConfig(process.cwd(), true);
  const connection = connectDatabase(url);
  const db = connection.db;
  const unique = randomUUID(),
    admin = `admin-${unique}`,
    mentor = `mentor-${unique}`,
    applicant = `applicant-${unique}`;
  const password = "Gradly browser fixture password";
  const email = `${applicant}@example.test`;
  let objectKey = "";
  const lessonKeys: string[] = [];
  const taskKeys: string[] = [];
  const storage = connectObjectStorage();
  try {
    await migrate(db, { migrationsFolder: "drizzle" });
    // This disposable database is shared by serial browser scenarios on one loopback address.
    await db.delete(rateLimit);
    const hash = await hashPassword(password);
    await db.transaction(async (tx) => {
      await tx.insert(user).values(
        [admin, mentor, applicant].map((id) => ({
          id,
          name: `Fixture ${id.split("-")[0]}`,
          email: `${id}@example.test`,
          emailVerified: true,
        })),
      );
      await tx.insert(account).values(
        [admin, applicant].map((userId) => ({
          id: randomUUID(),
          userId,
          accountId: userId,
          providerId: "credential",
          password: hash,
        })),
      );
      await tx.insert(roleGrant).values([
        { userId: admin, role: "admin" },
        { userId: mentor, role: "mentor" },
      ]);
    });
    const course = await saveCourse(db, admin, {
      slug: `smoke-${unique}`,
      title: "Data Foundations",
      category: "Engineering",
      durationWeeks: 4,
      description: "Practice reporting.",
      objectives: "Build a report.",
      prerequisites: "",
      stack: "",
      completionRules: "",
      thumbnail: "",
      opensOn: "",
      closesOn: "",
      status: "published",
    });
    const version = await newDraft(db, admin, course);
    const content = {
      week: 1,
      day: 1,
      module: "Introduction",
      position: 1,
      title: "Read a report",
      body: "Use **verified data**.",
      objectives: "Read the report.",
      releaseDay: 0,
    };
    await saveLesson(db, admin, version, content);
    await saveLesson(db, admin, version, {
      ...content,
      position: 2,
      title: "Later topic",
      body: "Still private",
      releaseDay: 35,
    });
    const items = await db
      .select()
      .from(lessons)
      .where(eq(lessons.curriculumId, version));
    const lesson = items.find((x) => x.position === 1)!;
    const locked = items.find((x) => x.position === 2)!;
    const fixture = Buffer.from(
      "%PDF-1.4\nGradly scanner integration fixture\n%%EOF",
    );
    const editing = await browser.newPage({ baseURL });
    try {
      await editing.goto("/login");
      await editing.getByLabel("Email address").fill(admin + "@example.test");
      await editing.getByLabel("Password", { exact: true }).fill(password);
      await editing
        .getByRole("button", { name: "Sign in", exact: true })
        .click();
      await expect(editing).toHaveURL(/\/admin$/);
      await editing.goto("/admin/courses/" + course + "/curriculum");
      await expect(
        // The curriculum builder titles the page with the course (eyebrow "Curriculum").
        editing.getByRole("heading", { level: 1, name: "Data Foundations" }),
      ).toBeVisible();
      for (const topic of [lesson, locked]) {
        const resource = "/api/daily/lesson-resource";
        const headers = { origin: new URL(editing.url()).origin };
        const intent = await editing.request.post(resource, {
          headers,
          data: {
            operation: "upload",
            lessonId: topic.id,
            name: "reading.pdf",
            bytes: fixture.length,
          },
        });
        expect(intent.ok()).toBe(true);
        const pending = await intent.json();
        const [file] = await db
          .select()
          .from(lessonResources)
          .where(eq(lessonResources.id, pending.id));
        lessonKeys.push(file.objectKey);
        await putFixture(pending.url, "application/pdf", fixture);
        const scan = await editing.request.post(resource, {
          headers,
          data: {
            operation: "scan",
            lessonId: topic.id,
            documentId: pending.id,
          },
        });
        expect(await scan.json()).toEqual({ status: "clean" });
      }
    } finally {
      await editing.close();
    }
    await publishCurriculum(db, admin, version, "Build and review a report.");
    const batch = await saveBatch(db, admin, {
      courseId: course,
      label: `Batch ${unique}`,
      curriculumId: version,
      mentorId: mentor,
      startsOn: localDay(),
      endsOn: "2099-10-01",
      capacity: 1,
      mode: "remote",
      timeZone: "Asia/Kolkata",
      schedule: "Weekdays",
      holidays: "",
      policy: "",
      joiningInstructions: "Meet your mentor on day one.",
      status: "active",
    });

    await page.goto("/login");
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/application\/status$/);
    await page.goto(`/apply?course=${course}`);
    await page
      .getByRole("button", { name: "Start or resume application" })
      .click();
    await page.getByLabel("Phone").fill("9876543210");
    await page.getByRole("button", { name: "Save and continue" }).click();
    await page.getByLabel("College or university").fill("Sample University");
    await page.getByLabel("Degree", { exact: true }).fill("BSc");
    await page.getByLabel("Graduation year").fill("2027");
    await page.getByRole("button", { name: "Save and continue" }).click();
    await page.getByLabel("Skills", { exact: true }).fill("Data analysis");
    await page.getByRole("button", { name: "Save and continue" }).click();
    await page.getByLabel("Preferred mode").selectOption("remote");
    await page.getByLabel("Preferred batch").selectOption(batch);
    await page.getByRole("button", { name: "Save and continue" }).click();
    await expect(
      page.getByRole("heading", { name: "Documents and declaration" }),
    ).toBeVisible();

    const applicationId =
      new URL(page.url()).searchParams.get("application") ?? "";
    const origin = new URL(page.url()).origin;
    const intent = await page.request.post("/api/admissions/resume", {
      headers: { origin },
      data: {
        operation: "upload",
        applicationId,
        name: "fixture.pdf",
        bytes: fixture.length,
      },
    });
    expect(intent.ok()).toBe(true);
    const { id, url: uploadUrl } = await intent.json();
    const [upload] = await db
      .select()
      .from(admissionDocuments)
      .where(eq(admissionDocuments.id, id));
    objectKey = upload.objectKey;
    await putFixture(uploadUrl, "application/pdf", fixture);
    const scan = await page.request.post("/api/admissions/resume", {
      headers: { origin },
      data: { operation: "scan", documentId: id },
    });
    expect(scan.ok()).toBe(true);
    expect(await scan.json()).toEqual({ status: "clean" });

    await page.reload();
    await page
      .getByRole("checkbox", { name: /I confirm these details/ })
      .check();
    await page.getByRole("button", { name: "Submit application" }).click();
    await expect(page).toHaveURL(/\/application\/status$/);
    const staff = await browser.newPage({ baseURL: origin });
    staff.setDefaultTimeout(8_000);
    try {
      await staff.goto("/login");
      await staff.getByLabel("Email address").fill(`${admin}@example.test`);
      await staff.getByLabel("Password", { exact: true }).fill(password);
      await staff.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(staff).toHaveURL(/\/admin$/);
      await staff.goto(`/admin/applications/${applicationId}`);
      await expect(
        staff.getByRole("heading", { name: "Application review" }),
      ).toBeVisible();
      await expectNoAxeViolations(staff);
      await staff.locator('select[name="status"]').selectOption("approved");
      await staff.locator('select[name="batchId"]').selectOption(batch);
      await staff.getByRole("button", { name: "Record decision" }).click();
      const confirm = staff.getByRole("dialog", {
        name: "Record this decision?",
      });
      await expect(confirm).toBeVisible();
      await expectNoAxeViolations(staff, "dialog[open]");
      await confirm.getByRole("button", { name: "Record decision" }).click();
      await expect(staff.getByText("approved", { exact: true })).toBeVisible();
    } finally {
      await staff.close();
    }
    await page.goto("/intern");
    await page
      .getByRole("link", { name: /Review your onboarding details/ })
      .click();
    await expect(page.getByText("Meet your mentor on day one.")).toBeVisible();
    await page.getByRole("button", { name: "Acknowledge onboarding" }).click();
    await expect(page.getByText("Onboarding acknowledged.")).toBeVisible();

    const [enrollment] = await db
      .select()
      .from(enrollments)
      .where(eq(enrollments.applicationId, applicationId));
    await saveAttendancePolicy(db, mentor, batch, {
      days: [0, 1, 2, 3, 4, 5, 6],
      holidays: [],
      openAt: 0,
      startAt: 0,
      graceAt: 1438,
      cutoffAt: 1439,
      endAt: 1439,
      checkout: false,
      verify: false,
      releaseOffset: 0,
    });
    await page.goto("/intern");
    await expect(
      page.getByRole("button", { name: "Check in now" }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole("button", { name: "Check in now" }).click();
    await expect(
      page.locator('input[name="intent"][value="checkin"]'),
    ).toHaveCount(0);
    await page.goto("/intern/attendance");
    await expect(page.getByText(/present · /i)).toBeVisible();
    await page.reload();
    await expect(page.getByText(/present · /i)).toBeVisible();
    const config = {
      batchId: batch,
      title: "Upload a practice report",
      instructions: "Submit your practice report as PDF.",
      difficulty: "beginner" as const,
      deliverable: "file" as const,
      rubric: "Accuracy",
      maxMarks: 10,
      attemptLimit: 2,
      opensAt: new Date(Date.now() - 3600000),
      dueAt: new Date(Date.now() + 3600000),
      allowLate: false,
    };
    const task = await configureAssignment(db, mentor, config, "published", [
      enrollment.id,
    ]);
    const [allocation] = await db
      .select()
      .from(allocations)
      .where(eq(allocations.assignmentId, task));
    const entry = "/api/daily/submission";

    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/intern/learning");
    await expect(
      page.getByRole("link", { name: "Read a report" }),
    ).toBeVisible();
    await expect(
      page
        .getByRole("navigation", { name: "Course outline" })
        .getByRole("listitem")
        .filter({ hasText: "Later topic" }),
    ).toContainText("Locked");
    await test.info().attach("learning-mobile-dark", {
      body: await page.screenshot(),
      contentType: "image/png",
    });
    const lockedResponse = await page.request.get(
      "/intern/learning/" + locked.id,
    );
    expect(await lockedResponse.text()).not.toContain("Still private");
    const getResource = (lessonId: string) =>
      page.request.post("/api/daily/lesson-resource", {
        headers: { origin },
        data: { operation: "download", lessonId, enrollmentId: enrollment.id },
      });
    expect((await getResource(locked.id)).status()).toBe(400);
    const resource = await getResource(lesson.id);
    expect(resource.ok()).toBe(true);
    expect(await getFixture((await resource.json()).url)).toEqual(fixture);
    await page.getByRole("link", { name: "Read a report" }).click();
    await page.getByRole("button", { name: "Mark topic complete" }).click();
    await expect(page.getByText("Lesson complete.")).toBeVisible();
    await page.reload();
    await expect(page.getByText("Lesson complete.")).toBeVisible();
    expect(
      await page.locator("body").evaluate((el) => el.scrollWidth),
    ).toBeLessThanOrEqual(390);

    const post = (operation: string, fields: Record<string, string | number>) =>
      page.request.post(entry, {
        headers: { origin },
        data: { operation, ...fields },
      });
    const createUpload = async (bytes: number) => {
      const response = await post("upload", {
        allocationId: allocation.id,
        name: "practice.pdf",
        bytes,
      });
      expect(response.ok()).toBe(true);
      const pending = await response.json();
      const [doc] = await db
        .select()
        .from(assignmentUploads)
        .where(eq(assignmentUploads.id, pending.id));
      taskKeys.push(doc.objectKey);
      return pending as { id: string; url: string };
    };
    const expired = await createUpload(fixture.length);
    expect((await post("download", { documentId: expired.id })).status()).toBe(
      400,
    );
    await db
      .update(assignmentUploads)
      .set({ expiresAt: new Date(0) })
      .where(eq(assignmentUploads.id, expired.id));
    expect((await post("scan", { documentId: expired.id })).status()).toBe(400);

    const invalid = Buffer.from("This document is plain text.");
    const malformed = await createUpload(invalid.length);
    await putFixture(malformed.url, "application/pdf", invalid);
    expect((await post("scan", { documentId: malformed.id })).status()).toBe(
      400,
    );

    const signed = await createUpload(fixture.length);
    await putFixture(signed.url, "application/pdf", fixture);
    expect(
      await (await post("scan", { documentId: signed.id })).json(),
    ).toEqual({ status: "clean" });

    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/intern/assignments/" + allocation.id);
    await expect(page.getByText("practice.pdf passed scanning.")).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole("button", { name: "Submit for review" }).click();
    await expect(
      page.getByRole("heading", { name: /Attempt 1/ }),
    ).toBeVisible();
    const [attempt] = await db
      .select()
      .from(assignmentAttempts)
      .where(eq(assignmentAttempts.allocationId, allocation.id));
    const feedback = {
      marks: 9,
      feedback: "A clear report.",
      privateNote: "Staff only.",
      revision: false,
      newDeadline: null,
      publish: false,
    };
    await saveReview(db, mentor, batch, attempt.id, feedback);
    await page.reload();
    await expect(page.getByText(feedback.feedback)).toHaveCount(0);
    await expect(page.getByText(feedback.privateNote)).toHaveCount(0);
    await saveReview(db, mentor, batch, attempt.id, {
      ...feedback,
      publish: true,
    });
    await page.reload();
    await expect(page.getByText(feedback.feedback)).toBeVisible();
    await expect(page.getByText("Mentor feedback · 9/10 marks")).toBeVisible();
    await test.info().attach("assignment-mobile-light", {
      body: await page.screenshot(),
      contentType: "image/png",
    });
    await expect(page.getByText(feedback.privateNote)).toHaveCount(0);
    const download = await post("download", { documentId: signed.id });
    expect(download.ok()).toBe(true);
    expect(await getFixture((await download.json()).url)).toEqual(fixture);
  } finally {
    if (objectKey)
      for (const prefix of ["quarantine", "clean"])
        await storage.client.send(
          new DeleteObjectCommand({
            Bucket: storage.buckets.documents,
            Key: `${prefix}/${objectKey}`,
          }),
        );
    for (const [Bucket, keys] of [
      [storage.buckets.projects, taskKeys],
      [storage.buckets.documents, lessonKeys],
    ] as const) {
      for (const key of keys)
        for (const prefix of ["quarantine", "clean"])
          await storage.client.send(
            new DeleteObjectCommand({ Bucket, Key: prefix + "/" + key }),
          );
    }
    storage.client.destroy();
    await connection.pool.end();
  }
});
