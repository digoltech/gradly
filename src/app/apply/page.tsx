import { AuthLayout } from "@/components/auth-layout";
import { Stepper } from "@/components/stepper";
import { Button } from "@/components/ui/button";
import { listPublishedCourses } from "@/modules/admissions/catalog";
import { begin } from "@/modules/admissions/actions";
import { Select } from "@/modules/admissions/fields";
export default async function Apply({
  searchParams,
}: {
  searchParams: Promise<{ course?: string; closed?: string }>;
}) {
  const params = await searchParams;
  const courses = await listPublishedCourses();
  return (
    <AuthLayout>
      <div className="grid gap-4">
        <h1 className="text-page-title">Apply for an internship</h1>
        <p className="text-sm text-muted-foreground">
          Pick a program to start. You can save your application and come back
          to it any time.
        </p>
        <Stepper
          steps={[
            "Program",
            "Personal details",
            "Education",
            "Professional details",
            "Preferences",
            "Documents",
          ]}
          current={0}
        />
      </div>
      {params.closed && (
        <p role="alert" className="status-panel">
          The selected program is unavailable. Choose an open program.
        </p>
      )}
      {courses.length > 0 ? (
        <form action={begin} className="grid gap-4">
          <Select
            name="courseId"
            label="Program"
            value={params.course}
            required
            options={courses.map((x) => ({ value: x.id, label: x.title }))}
          />
          <Button type="submit">Start or resume application</Button>
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">
          No programs are currently accepting applications.
        </p>
      )}
    </AuthLayout>
  );
}
