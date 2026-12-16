import Link from "next/link";
import { notFound } from "next/navigation";
import { and,asc,desc,eq,inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { admissionDocuments, applications, batches, colleges,courses,registrationForms } from "@/db/schema";
import { PageHeader } from "@/components/page-header";
import { requireIdentity } from "@/modules/auth/server";
import { editApplication } from "@/modules/admissions/actions";
import { AdmissionForm,ResumeControls } from "@/modules/admissions/form";
import { Select,Text,options } from "@/modules/admissions/fields";
import { id,isEditable } from "@/modules/admissions/rules";

const titles=["Personal details","Education","Professional details","Internship preferences","Documents and declaration"];
export default async function Application({searchParams}:{searchParams:Promise<{application?:string;step?:string}>}){
  const actor=await requireIdentity();
  const query=await searchParams;
  const key=id.safeParse(query.application);
  if(!key.success)return <><PageHeader title="Your application"/><Link className="text-primary" href="/application/status">View your applications</Link></>;
  const db=getDb();
  const [row]=await db.select().from(applications).innerJoin(courses,eq(courses.id,applications.courseId)).where(and(eq(applications.id,key.data),eq(applications.userId,actor.id)));
  if(!row)notFound();
  const app=row.applications;
  if(!isEditable(app.status))return <><PageHeader title={row.courses.title}/><Link className="text-primary" href="/application/status">View application status</Link></>;
  const requested=Number(query.step)||app.step;
  const step=Math.max(1,Math.min(app.step,Number.isInteger(requested)?requested:app.step,5));
  const [batchList,collegeList,forms,docs]=await Promise.all([
    step===4?db.select().from(batches).where(and(eq(batches.courseId,app.courseId),inArray(batches.status,["upcoming","active"]))).orderBy(asc(batches.startsOn)):[],
    step===2?db.select().from(colleges).where(eq(colleges.archived,false)).orderBy(asc(colleges.name)):[],
    step===5?db.select().from(registrationForms).where(eq(registrationForms.version,app.formVersion)):[],
    step===5?db.select().from(admissionDocuments).where(eq(admissionDocuments.applicationId,app.id)).orderBy(desc(admissionDocuments.createdAt)):[],
  ]);
  const draft=app.draft;
  return <>
    <PageHeader title={titles[step-1]} description={`${row.courses.title} · Step ${step} of 5`}/>
    {app.applicantFeedback&&<p className="status-panel">{app.applicantFeedback}</p>}
    <nav aria-label="Application steps" className="flex flex-wrap gap-2 text-sm">{titles.slice(0,app.step).map((title,index)=>
      <Link className="rounded-lg border border-border p-2" aria-current={index+1===step?"step":undefined} key={title}
        href={`/application?application=${app.id}&step=${index+1}`}>{title}</Link>)}</nav>
    {step===5&&<>
      <ResumeControls applicationId={app.id} pendingId={docs.find(d=>d.status==="pending"&&d.expiresAt>new Date())?.id}/>
      {docs.filter(d=>d.status==="clean").slice(0,1).map(d=><p key={d.id} className="status-panel">{d.fileName} passed scanning.</p>)}
    </>}
    <AdmissionForm key={step} action={editApplication} label={step===5?"Submit application":"Save and continue"}>
      <input type="hidden" name="applicationId" value={app.id}/>
      <input type="hidden" name="step" value={step}/>
      {step===5?<input type="hidden" name="intent" value="submit"/>:null}
      {step===1&&<>
        <Text name="name" label="Full name" value={draft.name||actor.name} required/>
        <p className="text-sm">Verified email · {actor.email}</p>
        <Text name="phone" label="Phone" value={draft.phone} required type="tel"/><Text name="address" label="Address" value={draft.address} area/>
      </>}
      {step===2&&<>
        <Text name="college" label="College or university" required value={draft.college} list="college-options"/>
        <datalist id="college-options">{collegeList.map(x=><option key={x.id} value={x.name}/>)}</datalist>
        <Text name="degree" label="Degree" value={draft.degree} required/><Text name="branch" label="Branch" value={draft.branch}/>
        <Text name="semester" label="Semester" value={draft.semester}/><Text name="graduationYear" label="Graduation year" value={draft.graduationYear} required/>
        <Text name="cgpa" label="CGPA" value={draft.cgpa}/>
      </>}
      {step===3&&<>
        <Text name="skills" label="Skills" value={draft.skills} area required/><Text name="experience" label="Experience" value={draft.experience} area/>
        <Text name="github" label="GitHub" value={draft.github} type="url"/><Text name="linkedin" label="LinkedIn" value={draft.linkedin} type="url"/>
        <Text name="portfolio" label="Portfolio" value={draft.portfolio} type="url"/>
      </>}
      {step===4&&<>
        <Select name="batchId" label="Preferred batch" value={app.batchId??""} options={[{value:"",label:"Any available batch"},...batchList.map(x=>({value:x.id,label:x.label}))]}/>
        <Select name="mode" label="Preferred mode" value={draft.mode} options={options(["remote","onsite","hybrid"])} required/>
        <Text name="joiningDate" label="Preferred joining date" type="date" value={draft.joiningDate}/><Text name="duration" label="Preferred duration" value={draft.duration}/>
      </>}
      {step===5&&<>
        <dl className="grid gap-2 text-sm">{Object.entries(draft).filter(([key,value])=>key!=="batchId"&&value).map(([key,value])=><div key={key}>
          <dt className="font-semibold capitalize">{key==="graduationYear"?"Graduation year":key}</dt><dd className="whitespace-pre-wrap break-words">{value}</dd>
        </div>)}</dl>
        {forms[0]?.extraFields.map((field,index)=><Text key={field.label} name={`extra${index}`} label={field.label} required={field.required}/>)}
        <label className="text-sm"><input name="consent" type="checkbox" required/> I confirm these details are accurate and agree to their use to review my internship application.</label>
      </>}
      {step<5&&<div><button name="intent" value="save" className="rounded-lg border border-border px-3 py-2 text-sm" type="submit">Save draft</button></div>}
    </AdmissionForm>
  </>;
}
