import { PublicHeader } from "@/components/public-header";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { listPublishedCourses } from "@/modules/admissions/catalog";
import { begin } from "@/modules/admissions/actions";
import { Select } from "@/modules/admissions/fields";
export default async function Apply({searchParams}:{searchParams:Promise<{course?:string;closed?:string}>}){
  const params=await searchParams;
  const courses=await listPublishedCourses();
  return <><PublicHeader/><main id="main-content" className="mx-auto grid max-w-3xl gap-5 px-4 py-10">
    <PageHeader title="Apply for an internship"/>
    {params.closed&&<p role="alert">The selected program is unavailable. Choose an open program.</p>}
    {courses.length>0?<form action={begin} className="surface grid gap-4 p-6">
      <Select name="courseId" label="Program" value={params.course} required options={courses.map(x=>({value:x.id,label:x.title}))}/>
      <Button type="submit">Start or resume application</Button>
    </form>:<p>No programs are currently accepting applications.</p>}
  </main></>;
}
