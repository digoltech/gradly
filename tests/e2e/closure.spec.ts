import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { loadEnvConfig } from "@next/env";
import { expect, test, type Page } from "@playwright/test";
import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { connectDatabase } from "../../src/db/runtime";
import {
  account,
  rateLimit,
  announcementAttachments,
  applications,
  auditEvent,
  collegeDocuments,
  curriculumVersions,
  enrollments,
  internProfiles,
  issuedDocuments,
  registrationForms,
  roleGrant,
  user,
} from "../../src/db/schema";
import {
  saveBatch,
  saveCourse,
  saveCurriculum,
} from "../../src/modules/admissions/service";
import { addDays, localClock } from "../../src/modules/daily/attendance";
import {
  addFeedback,
  publishRubric,
} from "../../src/modules/closure/performance";
import { connectObjectStorage } from "../../src/modules/files/neon-storage";
import { signedFixtureRequest } from "../storage-fixture";
import { testDatabaseUrl } from "../test-database";
import { expectNoAxeViolations } from "../axe";

test("F18–F23 completion, private certificates, scoped announcements and management exports", async ({
  page,
  browser,
  baseURL,
}, info) => {
  const url = testDatabaseUrl();
  test.skip(
    !url || process.env.GRADLY_VERIFY_STORAGE !== "1",
    "Requires disposable PostgreSQL, development object storage and ClamAV.",
  );
  if (!url || !baseURL) return;
  test.setTimeout(150_000);
  loadEnvConfig(process.cwd(), true);
  const { db, pool } = connectDatabase(url),
    storage = connectObjectStorage(),
    key = randomUUID();
  const [admin, mentor, manager, intern, other] = [
    "admin",
    "mentor",
    "manager",
    "intern",
    "other",
  ].map((role) => role + "-closure-" + key);
  const names = {
    [admin]: "Emma Admin",
    [mentor]: "Anika Mentor",
    [manager]: "Aarav Management",
    [intern]: "Isha Rao",
    [other]: "Ravi Intern",
  };
  const password = "Gradly closure browser fixture";
  const staff = await browser.newPage({ baseURL }),
    coach = await browser.newPage({ baseURL }),
    oversight = await browser.newPage({ baseURL }),
    outside = await browser.newPage({ baseURL });
  for (const tab of [page, staff, coach, oversight, outside])
    tab.setDefaultTimeout(10_000);
  const objectKeys = new Set<string>(),
    receipts: string[] = [];
  let id: string | undefined;
  const login = async (tab: Page, actor: string, landing: RegExp) => {
    await tab.goto("/login");
    await tab.getByLabel("Email address").fill(actor + "@example.test");
    await tab.getByLabel("Password", { exact: true }).fill(password);
    await tab.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(tab).toHaveURL(landing);
  };
  try {
    await migrate(db, { migrationsFolder: "drizzle" });
    // This disposable database is shared by serial browser scenarios on one loopback address.
    await db.delete(rateLimit);
    const hash = await hashPassword(password);
    for (const actor of [admin, mentor, manager, intern, other]) {
      await db.insert(user).values({
        id: actor,
        name: names[actor],
        email: actor + "@example.test",
        emailVerified: true,
      });
      await db.insert(account).values({
        id: randomUUID(),
        userId: actor,
        accountId: actor,
        providerId: "credential",
        password: hash,
      });
    }
    await db.insert(roleGrant).values([
      { userId: admin, role: "admin" },
      { userId: mentor, role: "mentor" },
      { userId: manager, role: "management" },
    ]);
    const course = await saveCourse(db, admin, {
      slug: "completion-" + key,
      title: "Applied Analytics",
      category: "Data",
      description: "A workplace analytics course.",
      durationWeeks: 4,
      objectives: "Practice evidence-based decisions.",
      prerequisites: "",
      stack: "",
      completionRules: "",
      thumbnail: "",
      opensOn: "",
      closesOn: "",
      status: "published",
    });
    await saveCurriculum(db, admin, course, "Closure fixture.", true);
    const [version] = await db
      .select()
      .from(curriculumVersions)
      .where(eq(curriculumVersions.courseId, course));
    const start = addDays(localClock(new Date(), "Asia/Kolkata").day, -21);
    const today = localClock(new Date(), "Asia/Kolkata").day;
    const batch = await saveBatch(db, admin, {
      courseId: course,
      curriculumId: version.id,
      mentorId: mentor,
      label: "Analytics " + key,
      startsOn: start,
      endsOn: today,
      capacity: 2,
      mode: "remote",
      timeZone: "Asia/Kolkata",
      schedule: "Weekdays",
      policy: "",
      holidays: "",
      joiningInstructions: "Join the practice session.",
      status: "active",
    });
    await db
      .insert(registrationForms)
      .values({ version: 1 })
      .onConflictDoNothing();
    for (const actor of [intern, other]) {
      const effectiveBatch =
        actor === intern
          ? batch
          : await saveBatch(db, admin, {
              courseId: course,
              curriculumId: version.id,
              mentorId: mentor,
              label: "Other " + key,
              startsOn: start,
              endsOn: today,
              capacity: 1,
              mode: "remote",
              timeZone: "Asia/Kolkata",
              schedule: "Weekdays",
              policy: "",
              holidays: "",
              joiningInstructions: "Contact your mentor.",
              status: "active",
            });
      const [application] = await db
        .insert(applications)
        .values({
          userId: actor,
          courseId: course,
          batchId: effectiveBatch,
          formVersion: 1,
          status: "approved",
        })
        .returning();
      const [profile] = await db
        .insert(internProfiles)
        .values({
          userId: actor,
          internCode: "GR-" + actor,
          name: names[actor],
          phone: "Fixture contact",
          college: "Fixture institute",
          degree: "BSc",
          graduationYear: "2027",
          skills: "Analytics",
          portfolio: "",
        })
        .returning();
      const [enrolled] = await db
        .insert(enrollments)
        .values({
          profileId: profile.id,
          applicationId: application.id,
          batchId: effectiveBatch,
          curriculumId: version.id,
          startsOn: start,
          endsOn: today,
          state: "active",
        })
        .returning();
      if (actor === intern) id = enrolled.id;
    }
    await publishRubric(
      db,
      admin,
      course,
      {
        attendance: 0,
        assignments: 0,
        assessments: 0,
        projects: 0,
        conduct: 100,
      },
      {
        attendance: 0,
        curriculum: true,
        assignments: false,
        assessments: false,
        projects: false,
        feedback: true,
      },
    );
    const enrollment = id!;

    await Promise.all([
      login(page, intern, /\/intern$/),
      login(staff, admin, /\/admin$/),
      login(coach, mentor, /\/mentor$/),
      login(oversight, manager, /\/management$/),
      login(outside, other, /\/intern$/),
    ]);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/intern/completion");
    await expect(
      page.getByRole("heading", { name: "Completion", exact: true }),
    ).toBeVisible();
    await page
      .getByLabel("What worked well and what should improve?")
      .fill("I appreciated the mentor sessions.");
    await page.getByRole("button", { name: "Submit final feedback" }).click();
    await expect(
      page.getByText("I appreciated the mentor sessions.", { exact: true }),
    ).toBeVisible();

    await staff.goto(
      "/admin/certificates/" + enrollment + "?preview=certificate",
    );
    await expect(
      staff.getByText("Approve completion before issuing this document."),
    ).toBeVisible();
    await addFeedback(db, mentor, batch, enrollment, {
      weekOf: today,
      conduct: 96,
      strengths: "Clear analysis",
      improvements: "Check source detail",
      actions: "Keep citing sources",
      privateNote: "Mentor-only fixture",
    });
    await coach.goto("/mentor/completion/" + enrollment);
    await coach.locator('select[name="kind"]').selectOption("complete");
    await coach
      .getByLabel("Final mentor feedback", { exact: true })
      .fill("Ready to complete.");
    await coach.getByRole("button", { name: "Record recommendation" }).click();
    await expect(
      coach.getByText("Ready to complete.", { exact: true }),
    ).toBeVisible();

    await staff.goto("/admin/announcements?scope=batch");
    await staff.locator('select[name="target"]').selectOption(batch);
    await staff.getByLabel("Title", { exact: true }).fill("Batch handoff");
    await staff
      .getByLabel("Announcement", { exact: true })
      .fill("Where to find your final materials.");
    await staff
      .getByRole("checkbox", {
        name: "Save a draft to add PDF attachments first",
      })
      .check();
    await staff.getByRole("button", { name: "Save announcement" }).click();
    const notice = staff
      .locator("section")
      .filter({
        has: staff.getByRole("heading", { name: "Batch handoff", exact: true }),
      })
      .last();
    await expect(
      notice.getByRole("button", { name: "Publish or schedule draft" }),
    ).toBeVisible();
    const announcementId = await notice
      .locator('input[name="announcement"]')
      .first()
      .inputValue();
    const handout = Buffer.from("%PDF-1.4\nAnnouncement sample\n%%EOF");
    const headers = { origin: baseURL },
      fileApi = "/api/announcements/attachments";
    const response = await staff.request.post(fileApi, {
      headers,
      data: {
        operation: "upload",
        scope: { announcementId },
        name: "handoff.pdf",
        bytes: handout.length,
      },
    });
    expect(response.ok()).toBe(true);
    const signed = await response.json();
    const [attachment] = await db
      .select()
      .from(announcementAttachments)
      .where(eq(announcementAttachments.id, signed.id));
    receipts.push(attachment.objectKey);
    expect(
      (
        await signedFixtureRequest(signed.url, {
          method: "PUT",
          headers: { "Content-Type": "application/pdf" },
          body: new Uint8Array(handout),
        })
      ).ok,
    ).toBe(true);
    await expect
      .poll(
        async () =>
          await (
            await staff.request.post(fileApi, {
              headers,
              data: { operation: "scan", documentId: attachment.id },
            })
          ).json(),
        { timeout: 10_000 },
      )
      .toEqual({ status: "clean" });
    await notice
      .getByRole("button", { name: "Publish or schedule draft" })
      .click();
    await expect(notice.getByText("Published", { exact: true })).toBeVisible();
    await page.goto("/intern/notifications");
    await page
      .getByRole("link", { name: "Batch handoff", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "Download handoff.pdf" }),
    ).toBeVisible();
    expect(
      (
        await outside.request.post(fileApi, {
          headers,
          data: { operation: "download", documentId: attachment.id },
        })
      ).status(),
    ).toBe(400);

    const collegeApi = "/api/documents/college";
    const proof = await page.request.post(collegeApi, {
      headers,
      data: {
        operation: "upload",
        scope: { collegeEnrollmentId: enrollment },
        name: "proof.pdf",
        bytes: handout.length,
      },
    });
    expect(proof.ok()).toBe(true);
    const signedCollege = await proof.json();
    const [college] = await db
      .select()
      .from(collegeDocuments)
      .where(eq(collegeDocuments.id, signedCollege.id));
    receipts.push(college.objectKey);
    expect(
      (
        await signedFixtureRequest(signedCollege.url, {
          method: "PUT",
          headers: { "Content-Type": "application/pdf" },
          body: new Uint8Array(handout),
        })
      ).ok,
    ).toBe(true);
    await expect
      .poll(
        async () =>
          await (
            await page.request.post(collegeApi, {
              headers,
              data: { operation: "scan", documentId: college.id },
            })
          ).json(),
        { timeout: 10_000 },
      )
      .toEqual({ status: "clean" });
    expect(
      (
        await outside.request.post(collegeApi, {
          headers,
          data: { operation: "download", documentId: college.id },
        })
      ).status(),
    ).toBe(400);

    await staff.goto("/admin/completion/" + enrollment);
    await staff.locator('select[name="kind"]').selectOption("completed");
    await staff
      .getByLabel("Decision reason shared with intern")
      .fill("All checks passed.");
    await staff
      .getByRole("button", { name: "Record enrollment decision" })
      .click();
    await staff
      .getByRole("link", { name: "Prepare completion certificate" })
      .click();
    await expect(
      staff.getByText(/Isha Rao completed the Applied Analytics internship/),
    ).toBeVisible();
    await staff.getByRole("button", { name: "Issue PDF" }).click();
    await staff
      .getByRole("dialog")
      .getByRole("button", { name: "Issue PDF" })
      .click();
    await expect(
      staff.getByRole("link", { name: "Download PDF", exact: true }),
    ).toBeVisible();
    const [original] = await db
      .select()
      .from(issuedDocuments)
      .where(eq(issuedDocuments.enrollmentId, enrollment));
    objectKeys.add(original.objectKey);
    const download = "/api/documents/" + original.id;
    expect(
      (await outside.request.get(download, { maxRedirects: 0 })).status(),
    ).toBe(404);
    expect(
      (await oversight.request.get(download, { maxRedirects: 0 })).status(),
    ).toBe(404);
    const authorized = await page.request.get(download, { maxRedirects: 0 });
    expect(authorized.status()).toBe(303);
    const pdf = await signedFixtureRequest(authorized.headers().location);
    const bytes = Buffer.from(await pdf.arrayBuffer());
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    const pdfPath = info.outputPath("completion-certificate.pdf");
    await writeFile(pdfPath, bytes);
    await info.attach("completion-certificate", {
      path: pdfPath,
      contentType: "application/pdf",
    });
    await page.goto("/intern/performance?enrollment=" + enrollment);
    await expect(page.getByText("96.00%", { exact: true })).toBeVisible();
    await expect(page.getByText("Mentor-only fixture")).toHaveCount(0);

    await staff
      .getByLabel("Reason for revocation")
      .fill("Replace the certificate.");
    await staff.getByRole("button", { name: "Revoke document" }).click();
    await staff
      .getByRole("dialog")
      .getByRole("button", { name: "Revoke document" })
      .click();
    await expect(staff.getByText("revoked", { exact: true })).toBeVisible();
    expect(
      (await page.request.get(download, { maxRedirects: 0 })).status(),
    ).toBe(404);
    await staff
      .getByRole("link", { name: "Replace " + original.number })
      .click();
    await staff.getByRole("button", { name: "Issue replacement" }).click();
    await staff
      .getByRole("dialog")
      .getByRole("button", { name: "Issue replacement" })
      .click();
    await expect(
      staff.getByRole("link", { name: "Download PDF", exact: true }),
    ).toBeVisible();
    const docs = await db
      .select()
      .from(issuedDocuments)
      .where(eq(issuedDocuments.enrollmentId, enrollment));
    for (const doc of docs) objectKeys.add(doc.objectKey);
    expect(docs).toHaveLength(2);
    expect(
      docs.some(
        (doc) =>
          doc.replacedId === original.id &&
          doc.number !== original.number &&
          !doc.revokedAt,
      ),
    ).toBe(true);

    await oversight.goto("/management?batch=" + batch);
    await expect(
      oversight.getByRole("heading", { name: "Program overview" }),
    ).toBeVisible();
    await expect(
      oversight.getByText("1 completed of 1 closed enrollments"),
    ).toBeVisible();
    await oversight.goto("/management/reports?kind=enrollments&batch=" + batch);
    await expect(
      oversight.getByRole("cell", { name: "Isha Rao", exact: true }),
    ).toBeVisible();
    await expect(
      oversight.getByRole("cell", { name: "Ravi Intern", exact: true }),
    ).toHaveCount(0);
    await expectNoAxeViolations(oversight);
    await oversight
      .getByRole("button", { name: "Download", exact: true })
      .click();
    await expect(oversight.getByRole("dialog")).toBeVisible();
    await expectNoAxeViolations(oversight, "dialog[open]");
    const [csv] = await Promise.all([
      oversight.waitForEvent("download"),
      oversight
        .getByRole("button", { name: "Download CSV", exact: true })
        .click(),
    ]);
    const data = await readFile((await csv.path())!, "utf8");
    expect(data).toContain("Isha Rao");
    expect(data).not.toContain("Ravi Intern");
    expect(data).not.toContain("Fixture contact");
    await oversight
      .getByRole("button", { name: "Download", exact: true })
      .click();
    await oversight
      .getByRole("dialog")
      .getByText("Excel", { exact: true })
      .click();
    await expect(
      oversight.getByRole("radio", { name: "Excel", exact: true }),
    ).toBeChecked();
    const [excel] = await Promise.all([
      oversight.waitForEvent("download"),
      oversight
        .getByRole("button", { name: "Download Excel", exact: true })
        .click(),
    ]);
    const workbook = await readFile((await excel.path())!);
    expect(workbook.subarray(0, 4).toString("hex")).toBe("504b0304");
    expect(
      await db
        .select()
        .from(auditEvent)
        .where(eq(auditEvent.action, "operations.report_exported")),
    ).not.toHaveLength(0);
    await oversight.goto("/admin/completion/" + enrollment);
    await expect(oversight).toHaveURL(/\/access-denied$/);
  } finally {
    if (id)
      for (const doc of await db
        .select()
        .from(issuedDocuments)
        .where(eq(issuedDocuments.enrollmentId, id)))
        objectKeys.add(doc.objectKey);
    await Promise.all([
      staff.close(),
      coach.close(),
      oversight.close(),
      outside.close(),
    ]);
    for (const objectKey of objectKeys)
      await storage.client.send(
        new DeleteObjectCommand({
          Bucket: storage.buckets.documents,
          Key: objectKey,
        }),
      );
    for (const key of receipts)
      for (const prefix of ["quarantine", "clean"])
        await storage.client.send(
          new DeleteObjectCommand({
            Bucket: storage.buckets.documents,
            Key: prefix + "/" + key,
          }),
        );
    storage.client.destroy();
    await pool.end();
  }
});
