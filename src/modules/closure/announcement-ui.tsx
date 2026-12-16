import { and,asc,desc,eq,inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { announcements,courses,notificationPreferences } from "@/db/schema";
import { PageHeader } from "@/components/page-header";
import { formatDate } from "@/lib/dates";
import { requireIdentity,requireWorkspace } from "@/modules/auth/server";
import { AdmissionForm } from "@/modules/admissions/form";
import { Select,Text } from "@/modules/admissions/fields";
import { assignedBatchIds } from "@/modules/daily/learning";
import { PrivateUpload } from "@/modules/daily/task-file";
import { Meta,Panel } from "@/modules/daily/ui";
import { closureAction } from "./actions";

export async function Announcements({role,scope}:{role:"admin"|"mentor";scope?:string}){
  const actor=await requireWorkspace(role),db=getDb();
  const batchChoices=await assignedBatchIds(db,actor.id,role==="admin");
  const audience=role==="mentor"?"batch":scope==="course"||scope==="batch"?scope:"company";
  const [courseChoices,entries]=await Promise.all([
    audience==="course"?db.select({id:courses.id,label:courses.title}).from(courses).orderBy(asc(courses.title)).limit(300):Promise.resolve([]),
    role==="admin"||batchChoices.length?db.select().from(announcements).where(role==="mentor"?and(eq(announcements.authorId,actor.id),
      inArray(announcements.batchId,batchChoices.map(x=>x.id))):undefined).orderBy(desc(announcements.createdAt),desc(announcements.id)).limit(100):Promise.resolve([]),
  ]);
  const targets=audience==="course"?courseChoices:batchChoices;
  return <><PageHeader title="Announcements" description="Send updates to a company, course, or batch audience."/>
    {role==="admin"&&<form method="get" className="surface flex flex-wrap items-end gap-3 p-4">
      <Select name="scope" label="Audience" value={audience} options={[{value:"company",label:"Company"},{value:"course",label:"Course"},{value:"batch",label:"Batch"}]}/>
      <button className="rounded-lg border border-border px-4 py-2" type="submit">Choose audience</button>
    </form>}
    {(audience==="company"||targets.length>0)&&<AdmissionForm action={closureAction} label="Save announcement"><Meta intent="announcement" fields={{scope:audience}}/>
      {audience!=="company"&&<Select name="target" label={audience==="course"?"Course":"Batch"} options={targets.map(x=>({value:x.id,label:x.label}))} required/>}
      <Text name="title" label="Title" required/><Text name="body" label="Announcement" area required/>
      <Text name="scheduledAt" label="Publish at (UTC). Leave blank to send now." type="datetime-local"/>
      <label><input name="draft" type="checkbox"/> Save a draft to add PDF attachments first</label>
    </AdmissionForm>}
    {entries.map(item=><Panel key={item.id}><h2 className="font-semibold">{item.title}</h2>
      <p className="capitalize">{item.scope} · {item.archivedAt?"Archived":item.publishedAt?"Published":item.draft?"Draft":"Scheduled"} · {formatDate(item.scheduledAt,"Asia/Kolkata")}</p>
      <p className="whitespace-pre-wrap">{item.body}</p>
      {item.draft&&!item.archivedAt&&<>
        <PrivateUpload scope={{announcementId:item.id}}/>
        <AdmissionForm action={closureAction} label="Publish or schedule draft">
          <Meta intent="publish-announcement" fields={{announcement:item.id,batch:item.batchId??""}}/>
          <Text name="scheduledAt" fieldId={"schedule-"+item.id} label="Publish at (UTC). Leave blank to send now." type="datetime-local"/>
        </AdmissionForm>
      </>}
      {!item.archivedAt&&<AdmissionForm action={closureAction} label="Archive announcement"><Meta intent="archive-announcement" fields={{announcement:item.id,batch:item.batchId??""}}/></AdmissionForm>}
    </Panel>)}
  </>;
}

export async function NotificationSettings(){
  const actor=await requireIdentity();
  const [current]=await getDb().select().from(notificationPreferences).where(eq(notificationPreferences.userId,actor.id));
  return <AdmissionForm action={closureAction} label="Save notification preferences"><Meta intent="preferences"/>
    <h2 className="font-semibold">Notification preferences</h2>
    <label><input name="announcements" type="checkbox" defaultChecked={current?.announcements??true}/> Announcements</label>
    <label><input name="reminders" type="checkbox" defaultChecked={current?.reminders??true}/> Lesson releases and upcoming deadlines</label>
  </AdmissionForm>;
}
