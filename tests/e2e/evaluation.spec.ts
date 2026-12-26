import { randomUUID } from "node:crypto";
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
  applications,
  assessmentAllocations,
  assessmentAttempts,
  curriculumVersions,
  enrollments,
  internProfiles,
  projectMilestones,
  registrationForms,
  roleGrant,
  user,
  workFiles,
} from "../../src/db/schema";
import { addDays } from "../../src/modules/daily/attendance";
import { localDay } from "../../src/modules/admissions/rules";
import {
  saveBatch,
  saveCourse,
  saveCurriculum,
} from "../../src/modules/admissions/service";
import {
  configureAssessment,
  createQuestion,
} from "../../src/modules/assessments/service";
import { connectObjectStorage } from "../../src/modules/files/neon-storage";
import {
  createProject,
  saveTemplate,
} from "../../src/modules/projects/service";
import { getFixture, putFixture } from "../storage-fixture";
import { testDatabaseUrl } from "../test-database";

test("F13–F17 team project and timed assessment complete through intern and mentor workspaces", async ({
  page,
  browser,
  baseURL,
}) => {
  const url = testDatabaseUrl();
  test.skip(
    !url || process.env.GRADLY_VERIFY_STORAGE !== "1",
    "Requires isolated Postgres, development object storage and ClamAV.",
  );
  if (!url || !baseURL) return;
  test.setTimeout(150_000);
  loadEnvConfig(process.cwd(), true);
  const { db, pool } = connectDatabase(url);
  const storage = connectObjectStorage();
  const key = randomUUID(),
    password = "Gradly evaluation browser fixture";
  const [admin, mentor, first, second, nonmember] = [
    "admin",
    "mentor",
    "intern",
    "team",
    "nonmember",
  ].map((role) => role + "-phase4-" + key);
  const names = {
    [first]: "Ada Fixture",
    [second]: "Grace Fixture",
    [nonmember]: "Linus Fixture",
    [admin]: "Admin Fixture",
    [mentor]: "Mentor Fixture",
  };
  const staff = await browser.newPage({ baseURL }),
    teammate = await browser.newPage({ baseURL }),
    outsider = await browser.newPage({ baseURL });
  const keys: string[] = [];
  const login = async (tab: Page, id: string, landing: RegExp) => {
    await tab.goto("/login");
    await tab.getByLabel("Email address").fill(id + "@example.test");
    await tab.getByLabel("Password", { exact: true }).fill(password);
    await tab.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(tab).toHaveURL(landing);
  };
  try {
    await migrate(db, { migrationsFolder: "drizzle" });
    // This disposable database is shared by serial browser scenarios on one loopback address.
    await db.delete(rateLimit);
    const hash = await hashPassword(password);
    for (const id of [admin, mentor, first, second, nonmember]) {
      await db.insert(user).values({
        id,
        name: names[id],
        email: id + "@example.test",
        emailVerified: true,
      });
      await db.insert(account).values({
        id: randomUUID(),
        userId: id,
        accountId: id,
        providerId: "credential",
        password: hash,
      });
    }
    await db.insert(roleGrant).values([
      { userId: admin, role: "admin" },
      { userId: mentor, role: "mentor" },
    ]);
    const courseId = await saveCourse(db, admin, {
      slug: "team-" + key,
      title: "Team project class",
      category: "Data",
      description: "Practice together.",
      durationWeeks: 4,
      objectives: "Build a short report",
      prerequisites: "",
      stack: "",
      completionRules: "",
      thumbnail: "",
      opensOn: "",
      closesOn: "",
      status: "published",
    });
    await saveCurriculum(db, admin, courseId, "Practice together", true);
    const [version] = await db
      .select()
      .from(curriculumVersions)
      .where(eq(curriculumVersions.courseId, courseId));
    const today = localDay();
    const batch = await saveBatch(db, admin, {
      courseId,
      curriculumId: version.id,
      mentorId: mentor,
      label: "Project batch " + key,
      startsOn: addDays(today, -1),
      endsOn: addDays(today, 30),
      capacity: 3,
      mode: "remote",
      timeZone: "Asia/Kolkata",
      schedule: "Work week",
      holidays: "",
      policy: "",
      joiningInstructions: "Start with the project.",
      status: "active",
    });
    await db
      .insert(registrationForms)
      .values({ version: 1 })
      .onConflictDoNothing();
    const enrollmentIds: Record<string, string> = {};
    for (const id of [first, second, nonmember]) {
      const [application] = await db
        .insert(applications)
        .values({
          userId: id,
          courseId,
          batchId: batch,
          formVersion: 1,
          status: "approved",
        })
        .returning();
      const [profile] = await db
        .insert(internProfiles)
        .values({
          userId: id,
          internCode: id,
          name: names[id],
          phone: "private phone",
          college: "Private college",
          degree: "Private degree",
          graduationYear: "2027",
          skills: "Test",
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
          startsOn: addDays(today, -1),
          endsOn: addDays(today, 30),
          state: "active",
        })
        .returning();
      enrollmentIds[id] = enrollment.id;
    }
    const template = await saveTemplate(db, admin, {
      name: "Service reporting",
      category: "Data",
      description: "Write a report.",
      goals: "Cite sources.",
      stack: "Spreadsheet",
      difficulty: "beginner",
      references: "",
      deliverables: "Include the ZIP and demo link.",
      requireFile: true,
      requireLink: true,
      milestones: [{ title: "First draft", offset: 1 }],
      rubric: [{ label: "Quality", max: 10 }],
    });
    const project = await createProject(db, mentor, {
      templateId: template,
      batchId: batch,
      title: "Service report",
      instructions: "Summarize data.",
      startsOn: today,
      dueOn: addDays(today, 8),
      members: [
        { enrollmentId: enrollmentIds[first], responsibility: "Writer" },
        { enrollmentId: enrollmentIds[second], responsibility: "Editor" },
      ],
      publish: true,
    });
    const question = await createQuestion(db, mentor, batch, {
      kind: "mcq",
      prompt: "Which value is the median of 1, 5 and 9?",
      choices: ["1", "5", "9"],
      correctChoice: 1,
      rubric: "",
      maxMarks: 4,
    });
    const practical = await createQuestion(db, mentor, batch, {
      kind: "coding",
      prompt: "Describe an average in one sentence.",
      choices: [],
      rubric: "Private grading rule: describe sum divided by count.",
      maxMarks: 6,
    });
    const exam = await configureAssessment(
      db,
      mentor,
      {
        batchId: batch,
        title: "Data check",
        instructions: "Answer both questions.",
        opensAt: new Date(Date.now() - 60_000),
        closesAt: new Date(Date.now() + 40 * 60_000),
        duration: 10,
        attemptLimit: 1,
        passMark: 6,
      },
      [question, practical],
      [enrollmentIds[first]],
      true,
    );
    const [allocation] = await db
      .select()
      .from(assessmentAllocations)
      .where(eq(assessmentAllocations.assessmentId, exam));
    await Promise.all([
      login(page, first, /\/intern$/),
      login(staff, mentor, /\/mentor$/),
      login(teammate, second, /\/intern$/),
      login(outsider, nonmember, /\/intern$/),
    ]);
    const projectPath = "/intern/projects/" + project;
    const staffPath = "/mentor/projects/" + project;
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/intern");
    await expect(
      page.getByText("0 of 1 milestones complete", { exact: true }),
    ).toBeVisible();
    await Promise.all([
      page.goto(projectPath),
      teammate.goto(projectPath),
      outsider.goto(projectPath),
    ]);
    await expect(
      page.getByRole("heading", { name: "Service report", exact: true }),
    ).toBeVisible();
    await expect(
      teammate.getByRole("listitem").filter({ hasText: "Ada Fixture" }),
    ).toContainText("Writer");
    await expect(teammate.getByText("Private college")).toHaveCount(0);
    await expect(
      outsider.getByRole("heading", { name: "Service report", exact: true }),
    ).toHaveCount(0);

    await page.getByText("Update status", { exact: true }).click();
    await page.getByLabel("Milestone status").selectOption("completed");
    await page.getByRole("button", { name: "Save milestone" }).click();
    await expect(
      page.getByText("1 of 1 complete", { exact: true }),
    ).toBeVisible();
    await teammate.reload();
    await expect(
      teammate.getByText("1 of 1 complete", { exact: true }),
    ).toBeVisible();
    await page.getByLabel("Activity type").selectOption("blocker");
    await page.getByLabel("Progress or blocker").fill("Need the sample data");
    await page.getByRole("button", { name: "Post update" }).click();
    await expect(page.getByText("Need the sample data")).toBeVisible();
    await staff.goto(staffPath);
    await staff
      .getByLabel("Resolution", { exact: true })
      .fill("Sample data is ready");
    await staff.getByRole("button", { name: "Resolve blocker" }).click();
    await expect(
      staff.getByText("Resolved · Sample data is ready"),
    ).toBeVisible();

    await page.goto(projectPath + "/submissions");
    const files = "/api/work/files",
      headers = { origin: baseURL };
    const zip = Buffer.from(
      "504b0506000000000000000000000000000000000000",
      "hex",
    );
    const input = {
      operation: "upload",
      scope: { projectId: project },
      name: "report.zip",
      bytes: zip.length,
    };
    expect(
      (await outsider.request.post(files, { headers, data: input })).status(),
    ).toBe(400);
    const created = await page.request.post(files, { headers, data: input });
    expect(created.ok()).toBe(true);
    const signed = await created.json();
    const [file] = await db
      .select()
      .from(workFiles)
      .where(eq(workFiles.id, signed.id));
    keys.push(file.objectKey);
    await putFixture(signed.url, "application/zip", zip);
    expect(
      await (
        await page.request.post(files, {
          headers,
          data: { operation: "scan", documentId: file.id },
        })
      ).json(),
    ).toEqual({ status: "clean" });
    expect(
      (
        await outsider.request.post(files, {
          headers,
          data: { operation: "download", documentId: file.id },
        })
      ).status(),
    ).toBe(400);
    await page.reload();
    await page
      .getByLabel("Submission note")
      .fill("The team reviewed the sample.");
    await page
      .getByLabel("Repository, demo or document links (one per line)")
      .fill("https://example.test/demo");
    await page.getByRole("checkbox", { name: "report.zip" }).check();
    await page.getByRole("button", { name: "Submit project" }).click();
    await expect(
      page.getByRole("heading", { name: "Attempt 1" }),
    ).toBeVisible();
    await staff.goto(staffPath + "/review");
    const download = await staff.request.post(files, {
      headers,
      data: { operation: "download", documentId: file.id },
    });
    expect(download.ok()).toBe(true);
    expect(await getFixture((await download.json()).url)).toEqual(zip);
    await staff
      .getByLabel("Demo or viva record", { exact: true })
      .fill("The team explained its process.");
    await staff.getByLabel("Quality (0 to 10)").fill("9");
    await staff
      .getByLabel("Ada Fixture contribution marks out of 10")
      .fill("9");
    await staff
      .getByLabel("Grace Fixture contribution marks out of 10")
      .fill("8");
    await staff.getByLabel("Feedback for Ada Fixture").fill("Strong writing.");
    await staff
      .getByLabel("Feedback for Grace Fixture")
      .fill("Detailed editing.");
    await staff.getByLabel("Feedback for the team").fill("Clear report.");
    await staff
      .getByLabel("Internal reviewer notes")
      .fill("Staff-only project note.");
    await staff
      .getByRole("checkbox", { name: "Publish evaluation to the team" })
      .check();
    await staff.getByRole("button", { name: "Save evaluation" }).click();
    await expect(staff.getByText("Approved · 9/10")).toBeVisible();
    await staff.emulateMedia({ colorScheme: "dark" });
    await test.info().attach("project-review-desktop-dark", {
      body: await staff.screenshot(),
      contentType: "image/png",
    });
    await page.reload();
    await expect(
      page.getByText("Strong writing.", { exact: false }),
    ).toBeVisible();
    await expect(
      page.getByText("Detailed editing.", { exact: false }),
    ).toHaveCount(0);
    await expect(page.getByText("Staff-only project note.")).toHaveCount(0);

    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/intern/assessments/" + allocation.id);
    await page.getByRole("button", { name: "Start timed attempt" }).click();
    await expect(page).toHaveURL(
      /\/intern\/assessments\/[^/]+\/attempt\?attempt=/,
    );
    await expect(
      page.getByText("Time remaining", { exact: false }),
    ).toBeVisible();
    expect(
      await page.locator("body").evaluate((element) => element.scrollWidth),
    ).toBeLessThanOrEqual(390);
    expect(await page.content()).not.toContain("Private grading rule");
    expect(await page.content()).not.toContain("correctChoice");
    const [opened] = await db
      .select()
      .from(assessmentAttempts)
      .where(eq(assessmentAttempts.allocationId, allocation.id));
    const readme = Buffer.from("%PDF-1.4\nGradly answer fixture\n%%EOF");
    const document = await page.request.post(files, {
      headers,
      data: {
        operation: "upload",
        scope: { attemptId: opened.id },
        name: "solution.pdf",
        bytes: readme.length,
      },
    });
    expect(document.ok()).toBe(true);
    const signedAnswer = await document.json();
    const [answerFile] = await db
      .select()
      .from(workFiles)
      .where(eq(workFiles.id, signedAnswer.id));
    keys.push(answerFile.objectKey);
    await putFixture(signedAnswer.url, "application/pdf", readme);
    expect(
      await (
        await page.request.post(files, {
          headers,
          data: { operation: "scan", documentId: answerFile.id },
        })
      ).json(),
    ).toEqual({ status: "clean" });
    expect(
      (
        await staff.request.post(files, {
          headers,
          data: { operation: "download", documentId: answerFile.id },
        })
      ).status(),
    ).toBe(400);
    await page.reload();
    await page.getByLabel("File for answer 2").selectOption(answerFile.id);
    await page.getByRole("radio", { name: "5", exact: true }).check();
    await page
      .getByRole("textbox", { name: /^Answer 2/ })
      .fill("Add all values and divide by the number of values.");
    await expect(
      page.getByText("All answers saved.", { exact: true }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole("radio", { name: "5", exact: true }),
    ).toBeChecked();
    await expect(page.getByRole("textbox", { name: /^Answer 2/ })).toHaveValue(
      "Add all values and divide by the number of values.",
    );
    await expect(page.getByLabel("File for answer 2")).toHaveValue(
      answerFile.id,
    );
    await page
      .getByRole("button", { name: "Submit assessment", exact: true })
      .click();
    await page.getByRole("button", { name: "Confirm submission" }).click();
    await expect(
      page.getByText("Results are awaiting publication."),
    ).toBeVisible();
    const [attempt] = await db
      .select()
      .from(assessmentAttempts)
      .where(eq(assessmentAttempts.allocationId, allocation.id));
    await staff.goto("/mentor/assessments/" + exam + "/review/" + attempt.id);
    await expect(
      staff.getByText("Objective marks 4", { exact: false }),
    ).toBeVisible();
    const answerDownload = await staff.request.post(files, {
      headers,
      data: { operation: "download", documentId: answerFile.id },
    });
    expect(answerDownload.ok()).toBe(true);
    expect(await getFixture((await answerDownload.json()).url)).toEqual(readme);
    await staff.getByLabel("Marks for question 2").fill("5");
    await staff.getByLabel("Feedback for question 2").fill("Correct approach.");
    await staff.getByLabel("Overall feedback").fill("Well explained.");
    await staff.getByRole("button", { name: "Save assessment result" }).click();
    await expect(staff.getByText("Saved.", { exact: true })).toBeVisible();
    await page.reload();
    await expect(
      page.getByText("Results are awaiting publication."),
    ).toBeVisible();
    await staff
      .getByRole("checkbox", { name: "Publish result to the intern" })
      .check();
    await staff.getByRole("button", { name: "Save assessment result" }).click();
    await expect(staff.getByText("Published result · 9/10")).toBeVisible();
    await page.reload();
    await expect(page.getByText("9/10 · Passed")).toBeVisible();
    await test.info().attach("assessment-result-mobile-light", {
      body: await page.screenshot(),
      contentType: "image/png",
    });
    const [milestone] = await db
      .select()
      .from(projectMilestones)
      .where(eq(projectMilestones.projectId, project));
    expect(milestone.state).toBe("completed");
  } finally {
    await Promise.all([staff.close(), teammate.close(), outsider.close()]);
    for (const key of keys)
      for (const prefix of ["quarantine", "clean"])
        await storage.client.send(
          new DeleteObjectCommand({
            Bucket: storage.buckets.projects,
            Key: prefix + "/" + key,
          }),
        );
    storage.client.destroy();
    await pool.end();
  }
});
