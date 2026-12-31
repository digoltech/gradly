import type { Metadata } from "next";
import Link from "next/link";
import { asc, desc, eq } from "drizzle-orm";
import { PublicHeader } from "@/components/public-header";
import { Stepper } from "@/components/stepper";
import { getDb } from "@/db";
import { alumniProfiles, colleges, courses } from "@/db/schema";
import { AdmissionForm } from "@/modules/admissions/form";
import { Select, Text } from "@/modules/admissions/fields";
import { requireIdentity } from "@/modules/auth/server";
import { saveAlumni } from "@/modules/alumni/actions";
import {
  alumniBatchOptions,
  degreeOptions,
  internshipYears,
} from "@/modules/alumni/rules";

export const metadata: Metadata = { title: "Student registration" };
export const dynamic = "force-dynamic";

const titles = ["Personal details", "Internship & education"];

export default async function AlumniRegister({
  searchParams,
}: {
  searchParams: Promise<{ step?: string }>;
}) {
  const actor = await requireIdentity("/alumni/register");
  const query = await searchParams;
  const db = getDb();
  const [profile] = await db
    .select()
    .from(alumniProfiles)
    .where(eq(alumniProfiles.userId, actor.id))
    .limit(1);

  const maxStep = profile?.step ?? 1;
  const requested = Number(query.step) || maxStep;
  const step = Math.max(
    1,
    Math.min(maxStep, Number.isInteger(requested) ? requested : maxStep, 2),
  );

  const [programList, collegeList] =
    step === 2
      ? await Promise.all([
          db
            .select({ id: courses.id, title: courses.title })
            .from(courses)
            .orderBy(desc(courses.status), asc(courses.title))
            .limit(100),
          db
            .select({ id: colleges.id, name: colleges.name })
            .from(colleges)
            .where(eq(colleges.archived, false))
            .orderBy(asc(colleges.name))
            .limit(200),
        ])
      : [[], []];

  const yearValues: number[] = [...internshipYears];
  if (profile?.internshipYear && !yearValues.includes(profile.internshipYear)) {
    yearValues.push(profile.internshipYear);
    yearValues.sort((a, b) => a - b);
  }
  const yearOptions = yearValues.map((year) => ({
    value: String(year),
    label: String(year),
  }));
  const batchValues: string[] = [...alumniBatchOptions];
  if (profile?.batch && !batchValues.includes(profile.batch)) {
    batchValues.push(profile.batch);
  }
  const batchSelectOptions = batchValues.map((batch) => ({
    value: batch,
    label: batch,
  }));

  return (
    <>
      <PublicHeader signedIn />
      <main id="main-content" className="public-main" data-density="compact">
        <div className="mx-auto grid max-w-2xl gap-6">
          <div className="auth-card grid gap-5" data-align="start">
            <div className="grid gap-4">
              <p className="text-eyebrow text-primary">Student Corner</p>
              <h1 className="text-page-title">{titles[step - 1]}</h1>
              <Stepper steps={titles} current={step - 1} />
            </div>

            {maxStep > 1 && (
              <nav aria-label="Jump to a step" className="chip-filter">
                {titles.map((title, index) => (
                  <Link
                    key={title}
                    className="chip"
                    aria-current={index + 1 === step ? "true" : undefined}
                    href={`/alumni/register?step=${index + 1}`}
                  >
                    {index + 1}. {title}
                  </Link>
                ))}
              </nav>
            )}

            <AdmissionForm
              key={step}
              action={saveAlumni}
              className="grid gap-4"
              label={
                step === 1
                  ? "Save and continue"
                  : profile?.completedAt
                    ? "Save changes"
                    : "Complete registration"
              }
            >
              <input type="hidden" name="step" value={step} />
              {step === 1 && (
                <>
                  <Text
                    name="name"
                    label="Full name"
                    value={profile?.name || actor.name}
                    required
                  />
                  <p className="rounded-[var(--radius-control)] bg-muted px-3 py-2.5 text-sm">
                    <span className="text-muted-foreground">
                      Verified email ·{" "}
                    </span>
                    <span className="font-semibold">{actor.email}</span>
                  </p>
                  <Text
                    name="phone"
                    label="Phone number"
                    type="tel"
                    value={profile?.phone}
                    required
                  />
                </>
              )}
              {step === 2 && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Text
                    name="program"
                    label="Internship program"
                    value={profile?.program}
                    list="alumni-program-options"
                    required
                  />
                  <datalist id="alumni-program-options">
                    {programList.map((course) => (
                      <option key={course.id} value={course.title} />
                    ))}
                  </datalist>
                  <Select
                    name="internshipYear"
                    label="Internship year"
                    value={
                      profile?.internshipYear
                        ? String(profile.internshipYear)
                        : ""
                    }
                    options={yearOptions}
                    required
                  />
                  <Select
                    name="batch"
                    label="Batch"
                    value={profile?.batch ?? ""}
                    options={batchSelectOptions}
                  />
                  <Text
                    name="college"
                    label="College name"
                    value={profile?.college}
                    list="alumni-college-options"
                    required
                  />
                  <datalist id="alumni-college-options">
                    {collegeList.map((college) => (
                      <option key={college.id} value={college.name} />
                    ))}
                  </datalist>
                  <Text
                    name="degree"
                    label="Degree name"
                    value={profile?.degree}
                    list="alumni-degree-options"
                    required
                  />
                  <datalist id="alumni-degree-options">
                    {degreeOptions.map((degree) => (
                      <option key={degree} value={degree} />
                    ))}
                  </datalist>
                </div>
              )}
            </AdmissionForm>
          </div>
        </div>
      </main>
    </>
  );
}
