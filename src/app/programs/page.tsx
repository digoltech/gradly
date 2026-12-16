import Link from "next/link";
import { PublicHeader } from "@/components/public-header";
import { PageHeader } from "@/components/page-header";
import { listPublishedCourses } from "@/modules/admissions/catalog";
export const dynamic="force-dynamic";
export default async function Programs(){
  const courses=await listPublishedCourses();
  return <><PublicHeader/><main id="main-content" className="mx-auto grid max-w-6xl gap-6 px-4 py-10 sm:px-8">
    <PageHeader title="Internship programs"/>
    {!courses.length&&<p className="surface p-5">Applications will open when a program is published.</p>}
    <div className="grid gap-4 sm:grid-cols-2">{courses.map(course=><Link key={course.id} href={`/programs/${course.slug}`} className="surface grid gap-2 p-5 hover:border-primary">
      <span className="text-sm text-muted-foreground">{course.category} · {course.durationWeeks} weeks</span><h2 className="text-xl font-semibold">{course.title}</h2><p>{course.description}</p>
    </Link>)}</div>
  </main></>;
}
