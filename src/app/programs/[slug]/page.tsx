import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { PublicHeader } from "@/components/public-header";
import { Button } from "@/components/ui/button";
import { listPublishedCourses } from "@/modules/admissions/catalog";
export default async function Program({params}:{params:Promise<{slug:string}>}){
  const [course]=await listPublishedCourses((await params).slug);
  if(!course)notFound();
  return <><PublicHeader/><main id="main-content" className="mx-auto grid max-w-3xl gap-6 px-4 py-10">
    <PageHeader title={course.title} description={`${course.category} · ${course.durationWeeks} weeks`}/>
    <p className="whitespace-pre-wrap">{course.description}</p>
    {[["Objectives",course.objectives],["Prerequisites",course.prerequisites],["Technology stack",course.stack],["Completion requirements",course.completionRules]].map(([label,value])=>value&&
      <section key={label} className="surface p-5"><h2 className="text-lg font-semibold">{label}</h2><p className="mt-2 whitespace-pre-wrap">{value}</p></section>)}
    <div className="flex flex-wrap gap-3"><Button asChild><Link href={`/apply?course=${course.id}`}>Apply</Link></Button><Button asChild variant="outline"><Link href="/inquiry">Ask a question</Link></Button></div>
  </main></>;
}
