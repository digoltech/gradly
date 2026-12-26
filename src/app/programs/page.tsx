import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { PublicHeader } from "@/components/public-header";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { listPublishedCourses } from "@/modules/admissions/catalog";
import { ProgramCard } from "@/modules/admissions/program-card";

export const dynamic = "force-dynamic";

export default async function Programs() {
  const courses = await listPublishedCourses();
  return (
    <>
      <PublicHeader />
      <main id="main-content" className="public-main" data-density="compact">
        <PageHeader
          eyebrow="Programs"
          title="Internship programs"
          description="Hands-on, mentor-led internships. Each program runs in batches with daily lessons, assignments and a capstone project."
          actions={
            <Button asChild variant="outline">
              <Link href="/inquiry">Ask a question</Link>
            </Button>
          }
        />
        {courses.length ? (
          <div className="program-grid">
            {courses.map((course) => (
              <ProgramCard key={course.id} course={course} />
            ))}
          </div>
        ) : (
          <EmptyState
            title="No programs are open right now"
            description="Applications will open when a program is published. Send an inquiry and we will let you know."
            action={
              <Button asChild>
                <Link href="/inquiry">Send an inquiry</Link>
              </Button>
            }
          />
        )}
      </main>
    </>
  );
}
