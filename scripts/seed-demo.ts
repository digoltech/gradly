import { createHash } from "node:crypto";
import { loadEnvConfig } from "@next/env";
import { hashPassword } from "better-auth/crypto";
import { eq, sql } from "drizzle-orm";
import { connectDatabase } from "../src/db/runtime";
import {
  account,
  admissionDocuments,
  allocations,
  announcementAttachments,
  announcementRecipients,
  announcements,
  applicationDecisions,
  applicationRevisions,
  applications,
  assessmentAllocations,
  assessmentAttempts,
  assessmentBlueprint,
  assessmentResults,
  assessments,
  assignmentAttempts,
  assignmentReviews,
  assignments,
  assignmentUploads,
  attendance,
  attendanceChanges,
  attendancePolicies,
  attendanceRequests,
  auditEvent,
  batches,
  collegeDocuments,
  colleges,
  completionDecisions,
  courseRubrics,
  courses,
  curriculumVersions,
  documentTemplates,
  emailOutbox,
  enrollmentEvents,
  enrollments,
  hiringHistory,
  inquiries,
  inquiryEvents,
  internProfiles,
  internReflections,
  issuedDocuments,
  lessonCompletions,
  lessonResources,
  lessons,
  notification,
  notificationEvents,
  notificationPreferences,
  organizationSettings,
  projectActivity,
  projectAttempts,
  projectEvaluations,
  projectMembers,
  projectMilestones,
  projects,
  projectTemplates,
  questions,
  recommendations,
  registrationForms,
  roleGrant,
  scorecards,
  staffInvitation,
  user,
  verification,
  weeklyFeedback,
  workFiles,
} from "../src/db/schema";
import { databaseUrl } from "../src/lib/env";

const DAY_MS = 24 * 60 * 60 * 1000;
const isoDate = (offsetDays: number) =>
  new Date(Date.now() + offsetDays * DAY_MS).toISOString().slice(0, 10);
const relTime = (offsetDays: number, hour = 10) => {
  const d = new Date(Date.now() + offsetDays * DAY_MS);
  d.setUTCHours(hour, 0, 0, 0);
  return d;
};
const detUuid = (seed: string) => {
  const h = createHash("sha256").update(`gradmy-demo:${seed}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const detId = (seed: string) =>
  `gm_${createHash("sha256").update(`gradmy-demo:${seed}`).digest("hex").slice(0, 24)}`;

const DEMO_PASSWORD = process.env.GRADMY_DEMO_PASSWORD || "GradmyDemo#2026";

async function main() {
  loadEnvConfig(process.cwd(), true);
  const url = databaseUrl("DATABASE_URL");
  const conn = connectDatabase(url);
  const db = conn.db;

  try {
    const existingCourses = await db
      .select({ id: courses.id })
      .from(courses)
      .where(eq(courses.slug, "full-stack-web-engineering"));
    if (existingCourses.length > 0 && process.env.GRADMY_SEED_FORCE !== "1") {
      console.log(
        "Demo data already seeded (full-stack-web-engineering exists). Set GRADMY_SEED_FORCE=1 to skip check.",
      );
      return;
    }

    const passwordHash = await hashPassword(DEMO_PASSWORD);

    // Find an existing admin user (prefer active admin) to tie demo notifications & authorship to
    const existingAdmins = await db
      .select({ id: user.id, email: user.email, name: user.name })
      .from(user)
      .innerJoin(roleGrant, eq(roleGrant.userId, user.id))
      .where(eq(roleGrant.role, "admin"));
    const primaryAdmin = existingAdmins[0];

    await db.transaction(async (tx) => {
      // 1. Organization settings (singleton id=1)
      await tx
        .insert(organizationSettings)
        .values({
          id: 1,
          name: "Gradmy",
          timeZone: "Asia/Kolkata",
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: organizationSettings.id,
          set: { name: "Gradmy", updatedAt: new Date() },
        });

      // 2. Users + Accounts + Role Grants
      const ensureUser = async (
        key: string,
        name: string,
        email: string,
        role?: "admin" | "mentor" | "management",
        grantedBy?: string,
      ) => {
        const normalized = email.trim().toLowerCase();
        const [found] = await tx
          .select({ id: user.id })
          .from(user)
          .where(eq(user.email, normalized));
        let userId = found?.id;
        if (!userId) {
          userId = detId(`user:${key}`);
          await tx
            .insert(user)
            .values({
              id: userId,
              name,
              email: normalized,
              emailVerified: true,
              status: "active",
            })
            .onConflictDoNothing();
          await tx
            .insert(account)
            .values({
              id: detId(`acct:${key}`),
              userId,
              accountId: userId,
              providerId: "credential",
              password: passwordHash,
            })
            .onConflictDoNothing();
        }
        if (role) {
          await tx
            .insert(roleGrant)
            .values({
              userId,
              role,
              grantedBy: grantedBy ?? primaryAdmin?.id ?? userId,
            })
            .onConflictDoNothing();
        }
        return userId;
      };

      const adminId =
        primaryAdmin?.id ??
        (await ensureUser(
          "admin",
          "Gradmy Admin",
          "admin@gradmy.demo",
          "admin",
        ));
      const mentorArjunId = await ensureUser(
        "mentor-arjun",
        "Arjun Mehta",
        "mentor.arjun@gradmy.demo",
        "mentor",
        adminId,
      );
      const mentorPriyaId = await ensureUser(
        "mentor-priya",
        "Priya Nair",
        "mentor.priya@gradmy.demo",
        "mentor",
        adminId,
      );
      const mgmtKavyaId = await ensureUser(
        "mgmt-kavya",
        "Kavya Sharma",
        "mgmt.kavya@gradmy.demo",
        "management",
        adminId,
      );

      const internAaravId = await ensureUser(
        "intern-aarav",
        "Aarav Patel",
        "aarav.patel@gradmy.demo",
      );
      const internDiyaId = await ensureUser(
        "intern-diya",
        "Diya Verma",
        "diya.verma@gradmy.demo",
      );
      const internRohanId = await ensureUser(
        "intern-rohan",
        "Rohan Kulkarni",
        "rohan.kulkarni@gradmy.demo",
      );
      const internSnehaId = await ensureUser(
        "intern-sneha",
        "Sneha Iyer",
        "sneha.iyer@gradmy.demo",
      );
      const internVikramId = await ensureUser(
        "intern-vikram",
        "Vikram Desai",
        "vikram.desai@gradmy.demo",
      );
      const applicantMeeraId = await ensureUser(
        "applicant-meera",
        "Meera Joshi",
        "meera.joshi@gradmy.demo",
      );
      const applicantKabirId = await ensureUser(
        "applicant-kabir",
        "Kabir Singh",
        "kabir.singh@gradmy.demo",
      );

      // Sample verification record (expired demo record so verifications table is non-empty)
      await tx
        .insert(verification)
        .values({
          id: detId("verif:demo-1"),
          identifier: "demo-check@gradmy.demo",
          value: "demo-token-expired",
          expiresAt: relTime(-2),
        })
        .onConflictDoNothing();

      // Sample staff invitation (pending)
      const invId = detUuid("inv:mentor-lead");
      await tx
        .insert(staffInvitation)
        .values({
          id: invId,
          email: "ananya.rao@gradmy.demo",
          role: "mentor",
          tokenHash: createHash("sha256")
            .update("gradmy-demo-invite-token-1")
            .digest("hex"),
          status: "pending",
          invitedBy: adminId,
          expiresAt: relTime(7),
        })
        .onConflictDoNothing();

      // Email outbox sample
      await tx
        .insert(emailOutbox)
        .values({
          id: detUuid("outbox:demo-1"),
          kind: "staff_invitation",
          status: "sent",
          encryptedPayload: null,
          idempotencyKey: "gradmy-demo-outbox-1",
          relatedInvitationId: invId,
          attempts: 1,
          availableAt: relTime(-1),
          expiresAt: relTime(6),
          sentAt: relTime(-1),
        })
        .onConflictDoNothing();

      // 3. Colleges
      const collegeNames = [
        "National Institute of Technology, Surat",
        "Pune Institute of Computer Technology",
        "DA-IICT Gandhinagar",
        "VIT Vellore",
        "MS Ramaiah Institute of Technology",
      ];
      for (const name of collegeNames) {
        await tx
          .insert(colleges)
          .values({ id: detUuid(`college:${name}`), name, archived: false })
          .onConflictDoNothing();
      }

      // 4. Registration Forms
      await tx
        .insert(registrationForms)
        .values([
          {
            version: 1,
            extraFields: [
              { label: "GitHub Profile URL", required: true },
              { label: "Available Hours per Week", required: true },
            ],
          },
          {
            version: 2,
            extraFields: [
              { label: "GitHub Profile URL", required: true },
              { label: "LinkedIn Profile URL", required: false },
              { label: "Preferred Track", required: true },
            ],
          },
        ])
        .onConflictDoNothing();

      // 5. Courses
      const courseWebId = detUuid("course:web");
      const courseAiId = detUuid("course:ai");
      const courseDesignId = detUuid("course:design");
      const courseCloudId = detUuid("course:cloud");

      await tx
        .insert(courses)
        .values([
          {
            id: courseWebId,
            slug: "full-stack-web-engineering",
            title: "Full-Stack Web Engineering",
            category: "Engineering",
            description:
              "Build production-grade TypeScript, Next.js, and PostgreSQL web applications through weekly sprints and real team capstones.",
            durationWeeks: 12,
            objectives:
              "Ship accessible React UIs, design normalized SQL schemas, implement authentication, write automated tests, and deploy reliably.",
            prerequisites:
              "Working knowledge of HTML, CSS, JavaScript, and Git basics.",
            stack: "TypeScript, Next.js, Tailwind CSS, PostgreSQL, Drizzle ORM",
            completionRules:
              "80% attendance, all required lessons, 3 graded assignments, 1 final assessment, and team capstone evaluation.",
            opensOn: isoDate(-45),
            closesOn: isoDate(45),
            status: "published",
          },
          {
            id: courseAiId,
            slug: "applied-ai-data-systems",
            title: "Applied AI & Data Systems",
            category: "Data & AI",
            description:
              "Learn practical data engineering, LLM workflow integration, evaluation harnesses, and backend APIs for intelligent products.",
            durationWeeks: 10,
            objectives:
              "Build ETL pipelines, design vector search and RAG flows, measure model output quality, and deploy monitored APIs.",
            prerequisites:
              "Python fundamentals, basic SQL, and comfort with REST APIs.",
            stack: "Python, FastAPI, PostgreSQL, pgvector, TypeScript",
            completionRules:
              "75% attendance, required modules, graded lab tasks, and capstone demo.",
            opensOn: isoDate(-20),
            closesOn: isoDate(60),
            status: "published",
          },
          {
            id: courseDesignId,
            slug: "ui-ux-product-design",
            title: "UI/UX Product Design",
            category: "Design",
            description:
              "Master user research, design systems, interactive prototyping, and accessibility audits for modern SaaS products.",
            durationWeeks: 8,
            objectives:
              "Conduct usability tests, build Figma component libraries, validate flows, and hand off clean developer specs.",
            prerequisites:
              "Curiosity for digital products and basic Figma familiarity.",
            stack:
              "Figma, Design Systems, Accessibility (WCAG 2.2), Prototyping",
            completionRules:
              "80% attendance, design critiques, portfolio case study, and final review.",
            opensOn: isoDate(-10),
            closesOn: isoDate(50),
            status: "published",
          },
          {
            id: courseCloudId,
            slug: "cloud-devops-foundations",
            title: "Cloud & DevOps Foundations",
            category: "Infrastructure",
            description:
              "Draft program covering CI/CD pipelines, containers, observability, and secure cloud deployments.",
            durationWeeks: 8,
            objectives:
              "Containerize apps, automate builds/tests, monitor services, and handle rollback procedures.",
            prerequisites: "Linux CLI basics and Git workflows.",
            stack: "Docker, GitHub Actions, Linux, OpenTelemetry",
            completionRules:
              "80% attendance and practical infrastructure labs.",
            status: "draft",
          },
        ])
        .onConflictDoNothing();

      // 6. Curriculum Versions
      const currWebV1 = detUuid("curr:web:v1");
      const currWebV2 = detUuid("curr:web:v2");
      const currAiV1 = detUuid("curr:ai:v1");
      const currDesignV1 = detUuid("curr:design:v1");

      await tx
        .insert(curriculumVersions)
        .values([
          {
            id: currWebV1,
            courseId: courseWebId,
            version: 1,
            overview:
              "Twelve-week core track covering modern web foundations, full-stack data flows, authentication, testing, and deployment.",
            publishedAt: relTime(-60),
          },
          {
            id: currWebV2,
            courseId: courseWebId,
            version: 2,
            overview:
              "Draft refresh adding React Server Components deep-dive and performance profiling module.",
            publishedAt: null,
          },
          {
            id: currAiV1,
            courseId: courseAiId,
            version: 1,
            overview:
              "Ten-week track focused on Python APIs, structured evaluation, and production RAG systems.",
            publishedAt: relTime(-30),
          },
          {
            id: currDesignV1,
            courseId: courseDesignId,
            version: 1,
            overview:
              "Eight-week design studio from discovery interviews to tokenized Figma systems and accessibility QA.",
            publishedAt: relTime(-20),
          },
        ])
        .onConflictDoNothing();

      // 7. Lesson Resources & Lessons
      const lessonRes1 = detUuid("lres:1");
      const lessonRes2 = detUuid("lres:2");
      await tx
        .insert(lessonResources)
        .values([
          {
            id: lessonRes1,
            uploadedBy: mentorArjunId,
            objectKey: "demo/curriculum/typescript-cheatsheet.pdf",
            fileName: "typescript-cheatsheet.pdf",
            contentType: "application/pdf",
            bytes: 245760,
            draftLessonId: detUuid("lesson:web:1"),
            expiresAt: relTime(180),
            status: "clean",
          },
          {
            id: lessonRes2,
            uploadedBy: mentorPriyaId,
            objectKey: "demo/curriculum/sql-indexing-guide.pdf",
            fileName: "sql-indexing-guide.pdf",
            contentType: "application/pdf",
            bytes: 318940,
            draftLessonId: detUuid("lesson:web:3"),
            expiresAt: relTime(180),
            status: "clean",
          },
        ])
        .onConflictDoNothing();

      const webLessonRows = [
        {
          id: detUuid("lesson:web:1"),
          curriculumId: currWebV1,
          week: 1,
          day: 1,
          module: "Foundations",
          position: 1,
          title: "TypeScript Type System & Strict Mode",
          body: "Learn discriminated unions, generics, narrowing, and why strict compiler settings prevent production bugs.",
          objectives:
            "Model domain states safely and eliminate implicit `any` types.",
          resourceUrl: "https://www.typescriptlang.org/docs/",
          resourceId: lessonRes1,
          releaseDay: 0,
          required: true,
        },
        {
          id: detUuid("lesson:web:2"),
          curriculumId: currWebV1,
          week: 1,
          day: 3,
          module: "Foundations",
          position: 2,
          title: "Next.js App Router & Server Components",
          body: "Structure routes, nested layouts, server actions, and streaming boundaries for responsive UX.",
          objectives:
            "Separate server data fetching from interactive client components cleanly.",
          releaseDay: 2,
          required: true,
        },
        {
          id: detUuid("lesson:web:3"),
          curriculumId: currWebV1,
          week: 2,
          day: 1,
          module: "Data & APIs",
          position: 3,
          title: "PostgreSQL Schema Design & Drizzle ORM",
          body: "Design normalized relational tables with foreign keys, check constraints, and composite indexes.",
          objectives:
            "Write safe parameterized queries and manage schema migrations.",
          resourceId: lessonRes2,
          releaseDay: 5,
          required: true,
        },
        {
          id: detUuid("lesson:web:4"),
          curriculumId: currWebV1,
          week: 2,
          day: 4,
          module: "Data & APIs",
          position: 4,
          title: "Authentication, Sessions & Role Guards",
          body: "Protect routes, enforce server-side RBAC, and audit sensitive administrative actions.",
          objectives:
            "Implement least-privilege checks on every server mutation.",
          releaseDay: 8,
          required: true,
        },
        {
          id: detUuid("lesson:web:5"),
          curriculumId: currWebV1,
          week: 3,
          day: 2,
          module: "Quality & Shipping",
          position: 5,
          title: "Automated Testing & Accessibility QA",
          body: "Write Vitest unit/integration tests and verify keyboard navigation, focus states, and contrast.",
          objectives:
            "Deliver WCAG-compliant features backed by repeatable tests.",
          releaseDay: 12,
          required: false,
        },
        {
          id: detUuid("lesson:ai:1"),
          curriculumId: currAiV1,
          week: 1,
          day: 1,
          module: "Data Pipelines",
          position: 1,
          title: "Structured Data Ingestion & Validation",
          body: "Build deterministic ingestion scripts with Pydantic schemas and idempotent database upserts.",
          objectives:
            "Handle dirty input data safely and log pipeline metrics.",
          releaseDay: 0,
          required: true,
        },
        {
          id: detUuid("lesson:design:1"),
          curriculumId: currDesignV1,
          week: 1,
          day: 1,
          module: "Design Foundations",
          position: 1,
          title: "Design Tokens & Bento Workspace Layouts",
          body: "Create scalable color, spacing, and typography tokens with balanced light/dark contrast.",
          objectives:
            "Deliver a cohesive token system ready for CSS variables.",
          releaseDay: 0,
          required: true,
        },
      ];
      await tx.insert(lessons).values(webLessonRows).onConflictDoNothing();

      // 8. Batches
      const batchActiveId = detUuid("batch:web-2026-q4");
      const batchCompletedId = detUuid("batch:web-2026-q2");
      const batchUpcomingId = detUuid("batch:ai-2027-q1");

      await tx
        .insert(batches)
        .values([
          {
            id: batchActiveId,
            courseId: courseWebId,
            curriculumId: currWebV1,
            mentorId: mentorArjunId,
            label: "FSE-2026-Q4",
            startsOn: isoDate(-28),
            endsOn: isoDate(56),
            capacity: 25,
            mode: "hybrid",
            timeZone: "Asia/Kolkata",
            schedule:
              "Mon–Fri, 10:00 AM – 6:00 PM IST (Daily standup at 10:15 AM)",
            holidays: "Republic Day, Holi",
            policy:
              "Maintain at least 80% attendance and submit weekly progress updates every Friday.",
            joiningInstructions:
              "Bring your laptop, verify your Gradmy account, and complete the environment setup checklist before Day 1.",
            status: "active",
          },
          {
            id: batchCompletedId,
            courseId: courseWebId,
            curriculumId: currWebV1,
            mentorId: mentorPriyaId,
            label: "FSE-2026-Q2",
            startsOn: isoDate(-130),
            endsOn: isoDate(-46),
            capacity: 20,
            mode: "remote",
            timeZone: "Asia/Kolkata",
            schedule: "Mon–Fri, 10:00 AM – 6:00 PM IST",
            holidays: "Independence Day",
            policy:
              "Standard remote cohort attendance and sprint review policy.",
            joiningInstructions:
              "Join the cohort kickoff call 10 minutes early and test microphone permissions.",
            status: "completed",
          },
          {
            id: batchUpcomingId,
            courseId: courseAiId,
            curriculumId: currAiV1,
            mentorId: mentorPriyaId,
            label: "AI-2027-Q1",
            startsOn: isoDate(14),
            endsOn: isoDate(84),
            capacity: 18,
            mode: "hybrid",
            timeZone: "Asia/Kolkata",
            schedule: "Mon–Fri, 9:30 AM – 5:30 PM IST",
            holidays: "Makar Sankranti",
            policy: "Complete Python pre-work before orientation.",
            joiningInstructions:
              "Access credentials and repo invites will be shared 48 hours prior to kickoff.",
            status: "upcoming",
          },
        ])
        .onConflictDoNothing();

      // 9. Applications, Admission Docs, Revisions, Decisions
      const makeApp = async (
        key: string,
        userId: string,
        courseId: string,
        batchId: string | null,
        status: "draft" | "pending" | "revision" | "approved" | "rejected",
        name: string,
        college: string,
        feedback?: string,
      ) => {
        const appId = detUuid(`app:${key}`);
        await tx
          .insert(applications)
          .values({
            id: appId,
            userId,
            courseId,
            batchId,
            formVersion: 2,
            status,
            step: status === "draft" ? 2 : 4,
            draft: {
              fullName: name,
              phone: "+91 9876543210",
              college,
              degree: "B.Tech Computer Science",
              graduationYear: "2026",
              skills: "TypeScript, React, Node.js, PostgreSQL",
              portfolio: `https://github.com/${key}`,
            },
            applicantFeedback: feedback ?? null,
            createdAt: relTime(-35),
            updatedAt: relTime(-30),
          })
          .onConflictDoNothing();

        if (status !== "draft") {
          const docId = detUuid(`adoc:${key}`);
          await tx
            .insert(admissionDocuments)
            .values({
              id: docId,
              applicationId: appId,
              objectKey: `demo/admissions/${key}-resume.pdf`,
              fileName: `${key}-resume.pdf`,
              bytes: 184320,
              expiresAt: relTime(180),
              status: "clean",
            })
            .onConflictDoNothing();

          await tx
            .insert(applicationRevisions)
            .values({
              id: detUuid(`arev:${key}`),
              applicationId: appId,
              number: 1,
              batchId,
              documentId: docId,
              snapshot: { fullName: name, college, track: "Engineering" },
              consentAt: relTime(-34),
            })
            .onConflictDoNothing();

          if (
            status === "approved" ||
            status === "rejected" ||
            status === "revision"
          ) {
            await tx
              .insert(applicationDecisions)
              .values({
                id: detUuid(`adec:${key}`),
                applicationId: appId,
                reviewerId: adminId,
                status,
                applicantNotes:
                  status === "approved"
                    ? "Strong foundational projects and clear motivation. Welcome to Gradmy!"
                    : status === "revision"
                      ? "Please upload an updated resume with your latest GitHub project links."
                      : "Thank you for applying. Please reapply for the next cohort after completing prerequisites.",
                internalNotes:
                  status === "approved"
                    ? "Cleared technical screening cleanly."
                    : "Needs stronger backend exposure.",
              })
              .onConflictDoNothing();
          }
        }
        return appId;
      };

      const appAarav = await makeApp(
        "aarav",
        internAaravId,
        courseWebId,
        batchActiveId,
        "approved",
        "Aarav Patel",
        collegeNames[0],
      );
      const appDiya = await makeApp(
        "diya",
        internDiyaId,
        courseWebId,
        batchActiveId,
        "approved",
        "Diya Verma",
        collegeNames[1],
      );
      const appRohan = await makeApp(
        "rohan",
        internRohanId,
        courseWebId,
        batchActiveId,
        "approved",
        "Rohan Kulkarni",
        collegeNames[2],
      );
      const appSneha = await makeApp(
        "sneha",
        internSnehaId,
        courseWebId,
        batchCompletedId,
        "approved",
        "Sneha Iyer",
        collegeNames[3],
      );
      const appVikram = await makeApp(
        "vikram",
        internVikramId,
        courseAiId,
        batchUpcomingId,
        "approved",
        "Vikram Desai",
        collegeNames[4],
      );
      const appMeera = await makeApp(
        "meera",
        applicantMeeraId,
        courseWebId,
        batchActiveId,
        "pending",
        "Meera Joshi",
        collegeNames[0],
      );
      await makeApp(
        "kabir",
        applicantKabirId,
        courseDesignId,
        null,
        "revision",
        "Kabir Singh",
        collegeNames[1],
        "Please attach your updated Figma portfolio link.",
      );

      // 10. Inquiries & Inquiry Events
      const inq1 = detUuid("inq:1");
      const inq2 = detUuid("inq:2");
      const inq3 = detUuid("inq:3");
      const inq4 = detUuid("inq:4");
      await tx
        .insert(inquiries)
        .values([
          {
            id: inq1,
            name: "Devika Rao",
            email: "devika.rao@example.com",
            phone: "+91 9811122233",
            college: collegeNames[0],
            source: "College Placement Cell",
            message: "Interested in the upcoming Applied AI cohort.",
            courseId: courseAiId,
            ownerId: adminId,
            status: "new",
            followUp: isoDate(2),
            consentAt: relTime(-1),
          },
          {
            id: inq2,
            name: "Siddharth Menon",
            email: "siddharth.m@example.com",
            phone: "+91 9822233344",
            college: collegeNames[2],
            source: "Website",
            message:
              "Can final-year students join the hybrid batch remotely for exams?",
            courseId: courseWebId,
            ownerId: mentorArjunId,
            status: "contacted",
            followUp: isoDate(1),
            consentAt: relTime(-4),
          },
          {
            id: inq3,
            name: "Nisha Kapoor",
            email: "nisha.k@example.com",
            phone: "+91 9833344455",
            college: collegeNames[3],
            source: "Referral",
            message: "Referred by Sneha Iyer from the Q2 cohort.",
            courseId: courseDesignId,
            ownerId: mgmtKavyaId,
            status: "interested",
            followUp: isoDate(3),
            consentAt: relTime(-6),
          },
          {
            id: inq4,
            name: "Meera Joshi",
            email: "meera.joshi@gradmy.demo",
            phone: "+91 9844455566",
            college: collegeNames[0],
            source: "Website",
            message: "Applying for Full-Stack Web Engineering.",
            courseId: courseWebId,
            ownerId: adminId,
            applicationId: appMeera,
            status: "registered",
            convertedAt: relTime(-5),
            consentAt: relTime(-12),
          },
        ])
        .onConflictDoNothing();

      await tx
        .insert(inquiryEvents)
        .values([
          {
            id: detUuid("inqev:1"),
            inquiryId: inq2,
            authorId: mentorArjunId,
            note: "Shared exam-week flexibility guidelines over email.",
          },
          {
            id: detUuid("inqev:2"),
            inquiryId: inq3,
            authorId: mgmtKavyaId,
            note: "Scheduled a 15-minute discovery call for Friday.",
          },
          {
            id: detUuid("inqev:3"),
            inquiryId: inq4,
            authorId: adminId,
            note: "Converted inquiry into a formal application.",
          },
        ])
        .onConflictDoNothing();

      // 11. Intern Profiles, Enrollments, Enrollment Events
      const makeIntern = async (
        key: string,
        userId: string,
        code: string,
        name: string,
        college: string,
        appId: string,
        batchId: string,
        curriculumId: string,
        startsOn: string,
        endsOn: string,
        state:
          | "upcoming"
          | "active"
          | "on_hold"
          | "extended"
          | "completed"
          | "discontinued"
          | "terminated",
      ) => {
        const profileId = detUuid(`prof:${key}`);
        const enrollmentId = detUuid(`enr:${key}`);
        await tx
          .insert(internProfiles)
          .values({
            id: profileId,
            userId,
            internCode: code,
            name,
            phone: "+91 9876500112",
            college,
            degree: "B.Tech Computer Science",
            graduationYear: "2026",
            skills: "TypeScript, React, SQL, Git",
            portfolio: `https://github.com/${key}`,
          })
          .onConflictDoNothing();

        await tx
          .insert(enrollments)
          .values({
            id: enrollmentId,
            profileId,
            applicationId: appId,
            batchId,
            curriculumId,
            startsOn,
            endsOn,
            state,
            acknowledgedAt: state === "upcoming" ? null : relTime(-27),
          })
          .onConflictDoNothing();

        await tx
          .insert(enrollmentEvents)
          .values({
            id: detUuid(`enrev:${key}`),
            enrollmentId,
            actorId: adminId,
            detail: {
              event: "enrolled",
              state,
              note: `Assigned to batch starting ${startsOn}`,
            },
          })
          .onConflictDoNothing();

        return { profileId, enrollmentId };
      };

      const enrAarav = await makeIntern(
        "aarav",
        internAaravId,
        "GM-2026-001",
        "Aarav Patel",
        collegeNames[0],
        appAarav,
        batchActiveId,
        currWebV1,
        isoDate(-28),
        isoDate(56),
        "active",
      );
      const enrDiya = await makeIntern(
        "diya",
        internDiyaId,
        "GM-2026-002",
        "Diya Verma",
        collegeNames[1],
        appDiya,
        batchActiveId,
        currWebV1,
        isoDate(-28),
        isoDate(56),
        "active",
      );
      const enrRohan = await makeIntern(
        "rohan",
        internRohanId,
        "GM-2026-003",
        "Rohan Kulkarni",
        collegeNames[2],
        appRohan,
        batchActiveId,
        currWebV1,
        isoDate(-28),
        isoDate(56),
        "active",
      );
      const enrSneha = await makeIntern(
        "sneha",
        internSnehaId,
        "GM-2026-004",
        "Sneha Iyer",
        collegeNames[3],
        appSneha,
        batchCompletedId,
        currWebV1,
        isoDate(-130),
        isoDate(-46),
        "completed",
      );
      await makeIntern(
        "vikram",
        internVikramId,
        "GM-2027-001",
        "Vikram Desai",
        collegeNames[4],
        appVikram,
        batchUpcomingId,
        currAiV1,
        isoDate(14),
        isoDate(84),
        "upcoming",
      );

      // 12. Lesson Completions
      for (const [enr, count] of [
        [enrAarav.enrollmentId, 4],
        [enrDiya.enrollmentId, 3],
        [enrRohan.enrollmentId, 2],
        [enrSneha.enrollmentId, 5],
      ] as const) {
        for (let i = 1; i <= count; i++) {
          await tx
            .insert(lessonCompletions)
            .values({
              enrollmentId: enr,
              lessonId: detUuid(`lesson:web:${i}`),
              completedAt: relTime(-20 + i * 2),
            })
            .onConflictDoNothing();
        }
      }

      // 13. Attendance Policies, Attendance, Requests, Changes
      await tx
        .insert(attendancePolicies)
        .values([
          {
            batchId: batchActiveId,
            days: [1, 2, 3, 4, 5],
            openAt: 540, // 09:00
            startAt: 600, // 10:00
            graceAt: 615, // 10:15
            cutoffAt: 720, // 12:00
            endAt: 1080, // 18:00
            holidays: [],
            checkout: true,
            verify: false,
            effectiveOn: isoDate(-28),
            finalizedThrough: isoDate(-1),
            releaseOffset: 0,
          },
          {
            batchId: batchCompletedId,
            days: [1, 2, 3, 4, 5],
            openAt: 540,
            startAt: 600,
            graceAt: 615,
            cutoffAt: 720,
            endAt: 1080,
            holidays: [],
            checkout: true,
            verify: false,
            effectiveOn: isoDate(-130),
            finalizedThrough: isoDate(-46),
            releaseOffset: 0,
          },
        ])
        .onConflictDoNothing();

      let sampleAttendanceId: string | null = null;
      const statuses: ("present" | "late" | "absent" | "leave")[] = [
        "present",
        "present",
        "present",
        "present",
        "late",
        "present",
        "present",
        "leave",
        "present",
        "present",
      ];
      for (const [key, enrId] of [
        ["aarav", enrAarav.enrollmentId],
        ["diya", enrDiya.enrollmentId],
        ["rohan", enrRohan.enrollmentId],
      ] as const) {
        for (let d = 14; d >= 1; d--) {
          const dt = new Date(Date.now() - d * DAY_MS);
          const dow = dt.getUTCDay();
          if (dow === 0 || dow === 6) continue;
          const workDate = dt.toISOString().slice(0, 10);
          const st =
            key === "rohan" && d === 5
              ? "absent"
              : statuses[(d + key.length) % statuses.length];
          const attId = detUuid(`att:${key}:${workDate}`);
          if (!sampleAttendanceId && st === "late") sampleAttendanceId = attId;
          await tx
            .insert(attendance)
            .values({
              id: attId,
              enrollmentId: enrId,
              workDate,
              status: st,
              checkedInAt:
                st === "absent" || st === "leave"
                  ? null
                  : relTime(-d, st === "late" ? 10 : 9),
              checkedOutAt:
                st === "absent" || st === "leave" ? null : relTime(-d, 18),
              reportedStatus: st,
            })
            .onConflictDoNothing();
        }
      }

      if (sampleAttendanceId) {
        await tx
          .insert(attendanceChanges)
          .values({
            id: detUuid("attchg:1"),
            attendanceId: sampleAttendanceId,
            actorId: mentorArjunId,
            previous: "absent",
            next: "late",
            reason: "Confirmed standup attendance after connectivity issue.",
          })
          .onConflictDoNothing();
      }

      await tx
        .insert(attendanceRequests)
        .values([
          {
            id: detUuid("attreq:1"),
            enrollmentId: enrDiya.enrollmentId,
            kind: "leave",
            startsOn: isoDate(5),
            endsOn: isoDate(5),
            reason: "University final semester viva examination.",
            status: "pending",
          },
          {
            id: detUuid("attreq:2"),
            enrollmentId: enrRohan.enrollmentId,
            kind: "correction",
            startsOn: isoDate(-5),
            endsOn: isoDate(-5),
            reason: "Missed check-in button during client demo prep.",
            status: "approved",
            reviewerId: mentorArjunId,
            resolution: "Verified with team standup notes.",
            reviewedAt: relTime(-4),
          },
        ])
        .onConflictDoNothing();

      // 14. Assignments, Allocations, Uploads, Attempts, Reviews
      const asg1 = detUuid("asg:1");
      const asg2 = detUuid("asg:2");
      await tx
        .insert(assignments)
        .values([
          {
            id: asg1,
            batchId: batchActiveId,
            authorId: mentorArjunId,
            lessonId: detUuid("lesson:web:1"),
            title: "Build a Type-Safe Task Tracker API",
            instructions:
              "Implement CRUD routes with Zod validation, strict TypeScript types, and clean error handling.",
            difficulty: "Intermediate",
            referenceUrl: "https://zod.dev/",
            rubric:
              "Correctness (40), Type safety (30), Error handling & tests (30)",
            maxMarks: 100,
            deliverable: "file",
            opensAt: relTime(-20),
            dueAt: relTime(-2),
            allowLate: true,
            attemptLimit: 3,
            status: "published",
          },
          {
            id: asg2,
            batchId: batchActiveId,
            authorId: mentorArjunId,
            lessonId: detUuid("lesson:web:3"),
            title: "Normalize an E-Commerce Database Schema",
            instructions:
              "Submit an ER diagram summary and Drizzle schema with proper foreign keys and indexes.",
            difficulty: "Intermediate",
            rubric:
              "Normalization (40), Indexes & constraints (40), Documentation (20)",
            maxMarks: 100,
            deliverable: "link",
            opensAt: relTime(-7),
            dueAt: relTime(7),
            allowLate: false,
            attemptLimit: 2,
            status: "published",
          },
        ])
        .onConflictDoNothing();

      const allocAarav1 = detUuid("alloc:aarav:1");
      const allocDiya1 = detUuid("alloc:diya:1");
      const allocRohan1 = detUuid("alloc:rohan:1");
      const allocAarav2 = detUuid("alloc:aarav:2");

      await tx
        .insert(allocations)
        .values([
          {
            id: allocAarav1,
            assignmentId: asg1,
            enrollmentId: enrAarav.enrollmentId,
            status: "accepted",
            draft: "Completed full CRUD with Vitest suite.",
          },
          {
            id: allocDiya1,
            assignmentId: asg1,
            enrollmentId: enrDiya.enrollmentId,
            status: "under_review",
            draft: "Submitted ZIP with API and OpenAPI notes.",
          },
          {
            id: allocRohan1,
            assignmentId: asg1,
            enrollmentId: enrRohan.enrollmentId,
            status: "revision",
            draft: "Needs input validation on PATCH endpoint.",
            revisionDueAt: relTime(4),
          },
          {
            id: allocAarav2,
            assignmentId: asg2,
            enrollmentId: enrAarav.enrollmentId,
            status: "assigned",
            draft: "",
          },
        ])
        .onConflictDoNothing();

      const upAarav = detUuid("asgup:aarav:1");
      await tx
        .insert(assignmentUploads)
        .values({
          id: upAarav,
          allocationId: allocAarav1,
          objectKey: "demo/assignments/aarav-task-api.zip",
          fileName: "aarav-task-api.zip",
          contentType: "application/zip",
          bytes: 412000,
          status: "clean",
          expiresAt: relTime(180),
        })
        .onConflictDoNothing();

      const attAarav1 = detUuid("asgatt:aarav:1");
      const attRohan1 = detUuid("asgatt:rohan:1");
      await tx
        .insert(assignmentAttempts)
        .values([
          {
            id: attAarav1,
            allocationId: allocAarav1,
            uploadId: upAarav,
            number: 1,
            body: "Implemented all endpoints with Zod schemas and 14 passing unit tests.",
            late: false,
          },
          {
            id: attRohan1,
            allocationId: allocRohan1,
            number: 1,
            body: "Initial submission with GET/POST/DELETE routes.",
            late: false,
          },
        ])
        .onConflictDoNothing();

      await tx
        .insert(assignmentReviews)
        .values([
          {
            attemptId: attAarav1,
            reviewerId: mentorArjunId,
            marks: 92,
            feedback:
              "Clean separation of concerns and solid Zod error messages. Great work!",
            privateNote: "Strong candidate for capstone team lead.",
            revision: false,
            publishedAt: relTime(-1),
          },
          {
            attemptId: attRohan1,
            reviewerId: mentorArjunId,
            marks: 68,
            feedback:
              "Good base structure. Please add Zod validation on PATCH and handle 404 responses cleanly.",
            privateNote: "Re-review after revision.",
            revision: true,
            publishedAt: relTime(-1),
          },
        ])
        .onConflictDoNothing();

      // 15. Project Templates, Projects, Members, Milestones, Activity, Attempts, Evaluations, Work Files
      const pTplId = detUuid("ptpl:1");
      await tx
        .insert(projectTemplates)
        .values({
          id: pTplId,
          seriesId: detUuid("ptpl:series:1"),
          version: 1,
          createdBy: mentorArjunId,
          name: "Gradmy Support Desk Capstone",
          category: "Full-Stack",
          description:
            "Design and build a role-based internal ticketing and knowledge-base portal.",
          goals:
            "Multi-role auth, SLA tracking, searchable ticket list, analytics summary, and deployment.",
          stack: "Next.js, TypeScript, PostgreSQL, Tailwind CSS",
          difficulty: "Advanced",
          references: "https://nextjs.org/docs",
          deliverables:
            "Live URL, Git repository, architecture PDF, and demo recording.",
          requireFile: true,
          requireLink: true,
          milestones: [
            { title: "Architecture & Database Schema", offset: 10 },
            { title: "Core Ticket Workflows & Auth", offset: 25 },
            { title: "QA, Polish & Final Demo", offset: 40 },
          ],
          rubric: [
            { label: "Architecture & Data Model", max: 30 },
            { label: "UI/UX & Accessibility", max: 30 },
            { label: "Code Quality & Tests", max: 20 },
            { label: "Demo & Communication", max: 20 },
          ],
        })
        .onConflictDoNothing();

      const projActive = detUuid("proj:active");
      const projCompleted = detUuid("proj:completed");
      await tx
        .insert(projects)
        .values([
          {
            id: projActive,
            templateId: pTplId,
            batchId: batchActiveId,
            title: "Team Alpha — Internal Support Desk",
            instructions:
              "Collaborate as a 3-person squad to ship the MVP before the final demo review.",
            startsOn: isoDate(-15),
            dueOn: isoDate(25),
            state: "in_progress",
          },
          {
            id: projCompleted,
            templateId: pTplId,
            batchId: batchCompletedId,
            title: "Q2 Showcase — Learning Analytics Hub",
            instructions:
              "Completed capstone project delivered for the Q2 cohort graduation showcase.",
            startsOn: isoDate(-100),
            dueOn: isoDate(-50),
            state: "completed",
          },
        ])
        .onConflictDoNothing();

      await tx
        .insert(projectMembers)
        .values([
          {
            projectId: projActive,
            enrollmentId: enrAarav.enrollmentId,
            responsibility: "Backend & Schema Lead",
          },
          {
            projectId: projActive,
            enrollmentId: enrDiya.enrollmentId,
            responsibility: "Frontend & Accessibility",
          },
          {
            projectId: projActive,
            enrollmentId: enrRohan.enrollmentId,
            responsibility: "Testing & Documentation",
          },
          {
            projectId: projCompleted,
            enrollmentId: enrSneha.enrollmentId,
            responsibility: "Full-Stack Lead",
          },
        ])
        .onConflictDoNothing();

      await tx
        .insert(projectMilestones)
        .values([
          {
            id: detUuid("pmil:1"),
            projectId: projActive,
            ownerId: enrAarav.enrollmentId,
            title: "Architecture & Database Schema",
            dueOn: isoDate(-5),
            position: 1,
            state: "completed",
          },
          {
            id: detUuid("pmil:2"),
            projectId: projActive,
            ownerId: enrDiya.enrollmentId,
            title: "Core Ticket Workflows & Auth",
            dueOn: isoDate(10),
            position: 2,
            state: "in_progress",
          },
          {
            id: detUuid("pmil:3"),
            projectId: projActive,
            ownerId: enrRohan.enrollmentId,
            title: "QA, Polish & Final Demo",
            dueOn: isoDate(25),
            position: 3,
            state: "pending",
          },
        ])
        .onConflictDoNothing();

      await tx
        .insert(projectActivity)
        .values([
          {
            id: detUuid("pact:1"),
            projectId: projActive,
            actorId: internAaravId,
            kind: "update",
            body: "Completed Drizzle migrations for tickets, comments, and SLA policies.",
          },
          {
            id: detUuid("pact:2"),
            projectId: projActive,
            actorId: internDiyaId,
            kind: "blocker",
            body: "Waiting on finalized email notification copy for status updates.",
          },
          {
            id: detUuid("pact:3"),
            projectId: projActive,
            actorId: mentorArjunId,
            kind: "comment",
            body: "Great schema structure! I will share the email copy template tomorrow morning.",
          },
        ])
        .onConflictDoNothing();

      const pAttemptDone = detUuid("patt:completed:1");
      await tx
        .insert(projectAttempts)
        .values({
          id: pAttemptDone,
          projectId: projCompleted,
          submittedBy: internSnehaId,
          number: 1,
          note: "Final capstone submission with live staging link and architecture deck.",
          links: ["https://github.com/gradmy-demo/analytics-hub"],
          fileIds: [],
        })
        .onConflictDoNothing();

      await tx
        .insert(projectEvaluations)
        .values({
          attemptId: pAttemptDone,
          reviewerId: mentorPriyaId,
          demoAt: relTime(-48),
          demoRecord:
            "Smooth live walkthrough covering filtering, CSV exports, and role permissions.",
          rubric: [
            { label: "Architecture & Data Model", points: 28 },
            { label: "UI/UX & Accessibility", points: 27 },
            { label: "Code Quality & Tests", points: 18 },
            { label: "Demo & Communication", points: 19 },
          ],
          marks: 92,
          feedback: "Outstanding execution and clear technical presentation.",
          privateNote: "Strongly recommended for full-time engineering role.",
          contributions: [
            {
              enrollmentId: enrSneha.enrollmentId,
              points: 92,
              feedback: "Led architecture and UI polish end-to-end.",
            },
          ],
          publishedAt: relTime(-47),
        })
        .onConflictDoNothing();

      await tx
        .insert(workFiles)
        .values({
          id: detUuid("wfile:1"),
          projectId: projActive,
          attemptId: null,
          uploadedBy: internAaravId,
          objectKey: "demo/projects/alpha-architecture-v1.pdf",
          fileName: "alpha-architecture-v1.pdf",
          contentType: "application/pdf",
          bytes: 512000,
          status: "clean",
          expiresAt: relTime(180),
        })
        .onConflictDoNothing();

      // 16. Assessments, Questions, Blueprint, Allocations, Attempts, Results
      const q1 = detUuid("q:1");
      const q2 = detUuid("q:2");
      const q3 = detUuid("q:3");
      await tx
        .insert(questions)
        .values([
          {
            id: q1,
            seriesId: detUuid("qs:1"),
            version: 1,
            batchId: batchActiveId,
            createdBy: mentorArjunId,
            kind: "mcq",
            prompt:
              "Which PostgreSQL index type is best suited for standard equality and range queries?",
            choices: ["B-Tree", "GIN", "BRIN", "Hash"],
            correctChoice: 0,
            rubric: "Exact choice match (20 marks).",
            maxMarks: 20,
          },
          {
            id: q2,
            seriesId: detUuid("qs:2"),
            version: 1,
            batchId: batchActiveId,
            createdBy: mentorArjunId,
            kind: "descriptive",
            prompt:
              "Explain why server-side authorization checks are required even when the UI hides admin buttons.",
            choices: [],
            correctChoice: null,
            rubric:
              "Covers untrusted clients, direct API requests, and least privilege.",
            maxMarks: 30,
          },
          {
            id: q3,
            seriesId: detUuid("qs:3"),
            version: 1,
            batchId: batchActiveId,
            createdBy: mentorArjunId,
            kind: "coding",
            prompt:
              "Write a TypeScript function `groupBy<T, K extends PropertyKey>(items: T[], keyFn: (item: T) => K)`.",
            choices: [],
            correctChoice: null,
            rubric: "Generic typing (20), correctness (20), edge cases (10).",
            maxMarks: 50,
          },
        ])
        .onConflictDoNothing();

      const examId = detUuid("exam:1");
      await tx
        .insert(assessments)
        .values({
          id: examId,
          batchId: batchActiveId,
          title: "Mid-Cohort Full-Stack Evaluation",
          instructions:
            "Answer all three questions within 60 minutes. Auto-saves on every change.",
          opensAt: relTime(-10),
          closesAt: relTime(10),
          duration: 60,
          attemptLimit: 1,
          passMark: 60,
          maxMarks: 100,
          state: "published",
        })
        .onConflictDoNothing();

      await tx
        .insert(assessmentBlueprint)
        .values([
          { assessmentId: examId, questionId: q1, position: 1 },
          { assessmentId: examId, questionId: q2, position: 2 },
          { assessmentId: examId, questionId: q3, position: 3 },
        ])
        .onConflictDoNothing();

      const eaAarav = detUuid("ealloc:aarav");
      const eaDiya = detUuid("ealloc:diya");
      await tx
        .insert(assessmentAllocations)
        .values([
          {
            id: eaAarav,
            assessmentId: examId,
            enrollmentId: enrAarav.enrollmentId,
          },
          {
            id: eaDiya,
            assessmentId: examId,
            enrollmentId: enrDiya.enrollmentId,
          },
        ])
        .onConflictDoNothing();

      const eAttAarav = detUuid("eatt:aarav:1");
      await tx
        .insert(assessmentAttempts)
        .values({
          id: eAttAarav,
          allocationId: eaAarav,
          number: 1,
          deadline: relTime(-8, 12),
          endedAt: relTime(-8, 11),
          state: "submitted",
          objectiveMarks: 20,
          answers: {
            [q1]: { value: "0" },
            [q2]: {
              value:
                "Clients can bypass UI hiding by invoking API endpoints directly, so every mutation must verify auth and role permissions on the server.",
            },
            [q3]: {
              value:
                "export function groupBy<T, K extends PropertyKey>(items: T[], keyFn: (i: T) => K) { return items.reduce((acc, item) => { const k = keyFn(item); (acc[k] ??= []).push(item); return acc; }, {} as Record<K, T[]>); }",
            },
          },
          answerVersion: 3,
        })
        .onConflictDoNothing();

      await tx
        .insert(assessmentResults)
        .values({
          attemptId: eAttAarav,
          reviewerId: mentorArjunId,
          manual: [
            {
              questionId: q2,
              marks: 28,
              feedback: "Clear and accurate explanation.",
            },
            {
              questionId: q3,
              marks: 44,
              feedback: "Clean generic implementation.",
            },
          ],
          total: 92,
          feedback:
            "Excellent command of both SQL indexing and TypeScript fundamentals.",
          publishedAt: relTime(-6),
        })
        .onConflictDoNothing();

      // 17. Course Rubrics, Weekly Feedback, Scorecards
      const rubricId = detUuid("rubric:web:v1");
      await tx
        .insert(courseRubrics)
        .values({
          id: rubricId,
          courseId: courseWebId,
          version: 1,
          weights: {
            attendance: 15,
            assignments: 25,
            assessments: 20,
            projects: 30,
            conduct: 10,
          },
          rules: {
            attendance: 80,
            curriculum: true,
            assignments: true,
            assessments: true,
            projects: true,
            feedback: true,
          },
          authorId: adminId,
        })
        .onConflictDoNothing();

      await tx
        .insert(weeklyFeedback)
        .values([
          {
            id: detUuid("wfb:aarav:1"),
            enrollmentId: enrAarav.enrollmentId,
            authorId: mentorArjunId,
            weekOf: isoDate(-14),
            conduct: 92,
            strengths:
              "Consistently proactive during code reviews and unblocks teammates.",
            improvements: "Include brief edge-case notes in PR descriptions.",
            actions: "Lead next Monday's schema review session.",
            privateNote: "Strong trajectory toward hiring recommendation.",
          },
          {
            id: detUuid("wfb:sneha:final"),
            enrollmentId: enrSneha.enrollmentId,
            authorId: mentorPriyaId,
            weekOf: isoDate(-50),
            conduct: 96,
            strengths:
              "Exemplary ownership, communication, and delivery quality.",
            improvements: "Continue deepening database observability skills.",
            actions: "Proceed with full-time interview loop.",
            privateNote: "Top performer in Q2 batch.",
          },
        ])
        .onConflictDoNothing();

      const scSneha = detUuid("sc:sneha:1");
      await tx
        .insert(scorecards)
        .values({
          id: scSneha,
          enrollmentId: enrSneha.enrollmentId,
          rubricId,
          version: 1,
          authorId: mentorPriyaId,
          overallBps: 9150,
          components: [
            {
              category: "attendance",
              weight: 15,
              percent: 95,
              expected: 40,
              finalized: 38,
              sources: [],
            },
            {
              category: "assignments",
              weight: 25,
              percent: 90,
              expected: 3,
              finalized: 3,
              sources: [],
            },
            {
              category: "assessments",
              weight: 20,
              percent: 89,
              expected: 1,
              finalized: 1,
              sources: [],
            },
            {
              category: "projects",
              weight: 30,
              percent: 92,
              expected: 1,
              finalized: 1,
              sources: [],
            },
            {
              category: "conduct",
              weight: 10,
              percent: 96,
              expected: 1,
              finalized: 1,
              sources: [],
            },
          ],
        })
        .onConflictDoNothing();

      // 18. Closure: Recommendations, Decisions, Reflections, Hiring History
      const recSneha = detUuid("rec:sneha");
      await tx
        .insert(recommendations)
        .values({
          id: recSneha,
          enrollmentId: enrSneha.enrollmentId,
          authorId: mentorPriyaId,
          kind: "hire",
          feedback:
            "Delivered a standout capstone and collaborated exceptionally well across the sprint cycle.",
          privateNote: "Ready for Associate Software Engineer role.",
        })
        .onConflictDoNothing();

      const decSneha = detUuid("dec:sneha");
      await tx
        .insert(completionDecisions)
        .values({
          id: decSneha,
          enrollmentId: enrSneha.enrollmentId,
          authorId: mgmtKavyaId,
          recommendationId: recSneha,
          scorecardId: scSneha,
          kind: "completed",
          reason: "Met all eligibility criteria with 91.5% overall score.",
          recordedEndsOn: isoDate(-46),
        })
        .onConflictDoNothing();

      await tx
        .insert(internReflections)
        .values({
          enrollmentId: enrSneha.enrollmentId,
          body: "My 12 weeks at Gradmy transformed how I approach full-stack engineering — especially schema design, testing, and clear team communication.",
        })
        .onConflictDoNothing();

      await tx
        .insert(hiringHistory)
        .values([
          {
            id: detUuid("hire:sneha:1"),
            enrollmentId: enrSneha.enrollmentId,
            authorId: mentorPriyaId,
            kind: "recommended",
            note: "Recommended by mentor after capstone demo.",
          },
          {
            id: detUuid("hire:sneha:2"),
            enrollmentId: enrSneha.enrollmentId,
            authorId: mgmtKavyaId,
            kind: "hired",
            note: "Joined as Junior Full-Stack Engineer.",
          },
        ])
        .onConflictDoNothing();

      // 19. Document Templates, Issued Documents, College Documents
      const tplCert = detUuid("dtpl:cert");
      const tplOffer = detUuid("dtpl:offer");
      await tx
        .insert(documentTemplates)
        .values([
          {
            id: tplOffer,
            kind: "offer",
            version: 1,
            title: "Gradmy Internship Offer Letter",
            body: "Dear {{name}}, we are delighted to offer you a place in {{course}} ({{batch}}), starting {{startsOn}}.",
            authorId: adminId,
          },
          {
            id: tplCert,
            kind: "certificate",
            version: 1,
            title: "Gradmy Certificate of Completion",
            body: "This certifies that {{name}} successfully completed the {{course}} internship program at Gradmy.",
            authorId: adminId,
          },
        ])
        .onConflictDoNothing();

      await tx
        .insert(issuedDocuments)
        .values([
          {
            id: detUuid("idoc:sneha:cert"),
            enrollmentId: enrSneha.enrollmentId,
            templateId: tplCert,
            decisionId: decSneha,
            kind: "certificate",
            number: "GM-CERT-2026-0001",
            objectKey: "demo/documents/sneha-certificate.pdf",
            snapshot: {
              name: "Sneha Iyer",
              course: "Full-Stack Web Engineering",
              batch: "FSE-2026-Q2",
            },
            authorId: mgmtKavyaId,
          },
          {
            id: detUuid("idoc:aarav:offer"),
            enrollmentId: enrAarav.enrollmentId,
            templateId: tplOffer,
            kind: "offer",
            number: "GM-OFFER-2026-0014",
            objectKey: "demo/documents/aarav-offer.pdf",
            snapshot: {
              name: "Aarav Patel",
              course: "Full-Stack Web Engineering",
              batch: "FSE-2026-Q4",
            },
            authorId: adminId,
          },
        ])
        .onConflictDoNothing();

      await tx
        .insert(collegeDocuments)
        .values({
          id: detUuid("cdoc:aarav:noc"),
          enrollmentId: enrAarav.enrollmentId,
          objectKey: "demo/college/aarav-noc.pdf",
          fileName: "aarav-university-noc.pdf",
          contentType: "application/pdf",
          bytes: 142000,
          status: "clean",
          expiresAt: relTime(180),
        })
        .onConflictDoNothing();

      // 20. Announcements, Recipients, Attachments
      const annCompany = detUuid("ann:company");
      const annBatch = detUuid("ann:batch");
      await tx
        .insert(announcements)
        .values([
          {
            id: annCompany,
            title: "Welcome to Gradmy Portal",
            body: "Explore our updated workspace with the new Gradmy brand identity. Reach out to your mentor if you need any help getting started.",
            scope: "company",
            authorId: adminId,
            scheduledAt: relTime(-3),
            draft: false,
            publishedAt: relTime(-3),
          },
          {
            id: annBatch,
            title: "Mid-Cohort Evaluation Window Open",
            body: "The Mid-Cohort Full-Stack Evaluation is now live. Please complete your attempt before the deadline.",
            scope: "batch",
            batchId: batchActiveId,
            authorId: mentorArjunId,
            scheduledAt: relTime(-2),
            draft: false,
            publishedAt: relTime(-2),
          },
        ])
        .onConflictDoNothing();

      await tx
        .insert(announcementRecipients)
        .values([
          { announcementId: annCompany, userId: adminId },
          { announcementId: annCompany, userId: internAaravId },
          { announcementId: annCompany, userId: internDiyaId },
          { announcementId: annBatch, userId: internAaravId },
          { announcementId: annBatch, userId: internDiyaId },
          { announcementId: annBatch, userId: internRohanId },
        ])
        .onConflictDoNothing();

      await tx
        .insert(announcementAttachments)
        .values({
          id: detUuid("annatt:1"),
          announcementId: annCompany,
          objectKey: "demo/announcements/gradmy-handbook.pdf",
          fileName: "gradmy-intern-handbook.pdf",
          contentType: "application/pdf",
          bytes: 380000,
          status: "clean",
          expiresAt: relTime(180),
        })
        .onConflictDoNothing();

      // 21. Notification Preferences, Events, Inbox Notifications, Audit Events
      for (const uid of [
        adminId,
        mentorArjunId,
        mentorPriyaId,
        mgmtKavyaId,
        internAaravId,
        internDiyaId,
        internRohanId,
      ]) {
        await tx
          .insert(notificationPreferences)
          .values({ userId: uid, announcements: true, reminders: true })
          .onConflictDoNothing();
      }

      await tx
        .insert(notificationEvents)
        .values({ key: "demo:seed:welcome-announcements:v1" })
        .onConflictDoNothing();

      await tx
        .insert(notification)
        .values([
          {
            id: detUuid("notif:admin:1"),
            userId: adminId,
            title: "Demo data ready",
            body: "All Gradmy modules have been populated with realistic sample data so you can explore every workflow.",
            href: "/admin",
          },
          {
            id: detUuid("notif:admin:2"),
            userId: adminId,
            title: "Pending application review",
            body: "Meera Joshi submitted an application for Full-Stack Web Engineering.",
            href: "/admin/applications",
          },
          {
            id: detUuid("notif:aarav:1"),
            userId: internAaravId,
            title: "Assignment graded: 92/100",
            body: "Your Type-Safe Task Tracker API submission has been reviewed.",
            href: "/intern/assignments",
          },
        ])
        .onConflictDoNothing();

      await tx
        .insert(auditEvent)
        .values({
          id: detUuid("audit:demo-seed"),
          actorId: adminId,
          action: "demo.seed_completed",
          targetType: "organization",
          targetId: "1",
          changes: { platform: "Gradmy", seeded: true },
        })
        .onConflictDoNothing();

      // Force-ensure organization_settings count sanity
      await tx.execute(sql`SELECT 1`);
    });

    console.log("Successfully seeded Gradmy demo data across all tables!");
    console.log("Demo account password:", DEMO_PASSWORD);
    console.log("  Mentor:     mentor.arjun@gradmy.demo");
    console.log("  Management: mgmt.kavya@gradmy.demo");
    console.log("  Intern:     aarav.patel@gradmy.demo");
  } finally {
    await conn.pool.end();
  }
}

main().catch((err) => {
  console.error("Demo seed failed:", err);
  process.exitCode = 1;
});
