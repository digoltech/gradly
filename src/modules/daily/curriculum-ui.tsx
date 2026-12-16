import Link from "next/link";
import { notFound } from "next/navigation";
import { and,asc,desc,eq,sql } from "drizzle-orm";
import { getDb } from "@/db";
import { batches,courses,curriculumVersions,enrollments,internProfiles,lessonCompletions,lessons } from "@/db/schema";
import { requireWorkspace } from "@/modules/auth/server";
import { DataTable } from "@/components/data-table";
import { PageHeader } from "@/components/page-header";
import { AdmissionForm } from "@/modules/admissions/form";
import { Select,Text } from "@/modules/admissions/fields";
import { id } from "@/modules/admissions/rules";
import { PrivateUpload } from "./task-file";
import { dailyStaff } from "./actions";
import { Meta,SafeMarkdown } from "./ui";

function LessonFields({item}:{item?:typeof lessons.$inferSelect}){
  return <>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Text name="week" label="Week" type="number" value={item?.week??1} required/>
      <Text name="day" label="Day" type="number" value={item?.day??1} required/>
      <Text name="position" label="Position" type="number" value={item?.position??1} required/>
      <Text name="releaseDay" label="Release days after joining" type="number" value={item?.releaseDay??0} required/>
    </div>
    <Text name="module" label="Module" value={item?.module} required/><Text name="title" label="Lesson title" value={item?.title} required/>
    <Text name="objectives" label="Objectives" area value={item?.objectives} required/>
    <Text name="body" label="Lesson Markdown" area value={item?.body} required/>
    <Text name="resourceUrl" label="Resource or video link" value={item?.resourceUrl} type="url"/>
    <label><input name="required" type="checkbox" defaultChecked={item?.required??true}/> Required for progress</label>
  </>;
}
export async function CurriculumEditor({role,target,versionId}:{role:"admin"|"mentor";target:string;versionId?:string}){
  const actor=await requireWorkspace(role);
  if(!id.safeParse(target).success)notFound();
  const db=getDb();
  const [batch]=role==="mentor"?await db.select().from(batches).where(and(eq(batches.id,target),eq(batches.mentorId,actor.id))):[];
  if(role==="mentor"&&!batch)notFound();
  const [course]=await db.select().from(courses).where(eq(courses.id,batch?.courseId??target));
  if(!course)notFound();
  const versions=await db.select().from(curriculumVersions).where(eq(curriculumVersions.courseId,course.id)).orderBy(desc(curriculumVersions.version));
  const selected=versionId?versions.find(x=>x.id===versionId):versions.find(x=>!x.publishedAt)??versions.find(x=>x.id===batch?.curriculumId)??versions[0];
  if(versionId&&!selected)notFound();
  if(role==="mentor"&&selected?.publishedAt&&selected.id!==batch?.curriculumId)notFound();
  const shown=role==="mentor"?versions.filter(x=>!x.publishedAt||x.id===batch?.curriculumId):versions;
  const items=selected?await db.select().from(lessons).where(eq(lessons.curriculumId,selected.id)).orderBy(asc(lessons.week),asc(lessons.day),asc(lessons.position),asc(lessons.id)):[];
  const path=role==="admin"?`/admin/courses/${target}/curriculum`:`/mentor/batches/${target}/curriculum`;
  const context=batch?{batchId:batch.id}:{batchId:""};
  const progress=batch?await db.select({id:enrollments.id,name:internProfiles.name,total:sql<number>`count(${lessons.id})::int`,
      completed:sql<number>`count(${lessonCompletions.lessonId})::int`})
    .from(enrollments).innerJoin(internProfiles,eq(internProfiles.id,enrollments.profileId))
    .innerJoin(batches,and(eq(batches.id,enrollments.batchId),eq(batches.mentorId,actor.id))).leftJoin(lessons,and(eq(lessons.curriculumId,enrollments.curriculumId),eq(lessons.required,true)))
    .leftJoin(lessonCompletions,and(eq(lessonCompletions.enrollmentId,enrollments.id),eq(lessonCompletions.lessonId,lessons.id)))
    .where(eq(enrollments.batchId,batch.id)).groupBy(enrollments.id,internProfiles.name).orderBy(asc(internProfiles.name)).limit(250):[];
  return <><PageHeader title="Curriculum editor" description={course.title}/>
    <nav className="flex flex-wrap gap-3 text-sm" aria-label="Curriculum versions">{shown.map(x=><Link className="rounded-lg border border-border px-3 py-2" key={x.id} href={`${path}?version=${x.id}`}>
      Version {x.version} · {x.publishedAt?"Published":"Draft"}</Link>)}</nav>
    {!shown.some(x=>!x.publishedAt)&&<AdmissionForm action={dailyStaff} label="Create draft version">
      <Meta intent="draft-curriculum" fields={{...context,courseId:course.id}}/>
      <Select name="sourceId" label="Copy lessons from" options={[{value:"",label:"Latest version"},...(role==="admin"?versions.filter(x=>x.publishedAt):versions.filter(x=>x.id===batch?.curriculumId)).map(x=>({value:x.id,label:`Version ${x.version}`}))]}/>
    </AdmissionForm>}
    {selected&&!selected.publishedAt&&<AdmissionForm action={dailyStaff} label="Add lesson"><Meta intent="lesson" fields={{...context,versionId:selected.id}}/><LessonFields/></AdmissionForm>}
    {selected&&items.map(item=><details className="surface p-5" key={item.id}>
      <summary className="cursor-pointer font-medium">Week {item.week} · Day {item.day} · {item.module} · {item.title}</summary>
      {selected.publishedAt?<div className="mt-4"><SafeMarkdown body={item.body}/></div>:<div className="mt-3 grid gap-4">
        <AdmissionForm action={dailyStaff} label="Save lesson"><Meta intent="lesson" fields={{...context,versionId:selected.id,lessonId:item.id}}/><LessonFields item={item}/></AdmissionForm>
        <div><h3 className="mb-2 font-semibold">Private lesson resource</h3>{item.resourceId&&<p className="mb-2 text-sm">A scanned file is attached.</p>}
          <PrivateUpload scope={{lessonId:item.id,batchId:batch?.id}}/>
        </div>
        <AdmissionForm action={dailyStaff} label="Remove draft lesson"><Meta intent="remove-lesson" fields={{...context,versionId:selected.id,lessonId:item.id}}/></AdmissionForm>
      </div>}
    </details>)}
    {role==="admin"&&selected&&!selected.publishedAt&&<AdmissionForm action={dailyStaff} label="Publish version">
      <Meta intent="publish-curriculum" fields={{versionId:selected.id}}/><Text name="overview" label="Curriculum overview" value={selected.overview} area required/>
      <p className="text-sm">Publishing locks the lessons in this version. Existing batches keep the version already assigned to them.</p>
    </AdmissionForm>}
    {batch && <DataTable key={batch.id} title="Required lesson progress" context={batch.label}
      columns={[{ key: "name", label: "Intern" }, { key: "completed", label: "Completed lessons" }, { key: "total", label: "Required lessons" }]}
      rows={progress.map(row => ({ id: row.id, cells: { name: row.name, completed: row.completed, total: row.total } }))}
      empty="No enrollments in this batch." />}
  </>;
}
