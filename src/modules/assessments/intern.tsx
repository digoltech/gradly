import Link from "next/link";
import { notFound } from "next/navigation";
import { and,asc,desc,eq,inArray,isNotNull } from "drizzle-orm";
import { getDb } from "@/db";
import { assessmentAllocations,assessmentAttempts,assessmentResults,assessments,workFiles } from "@/db/schema";
import { DataTable } from "@/components/data-table";
import { PageHeader } from "@/components/page-header";
import { formatDate } from "@/lib/dates";
import { AdmissionForm } from "@/modules/admissions/form";
import { AdmissionError,id } from "@/modules/admissions/rules";
import { loadInternPage,Meta,Panel,SafeMarkdown } from "@/modules/daily/ui";
import { PrivateUpload,TaskDownload } from "@/modules/daily/task-file";
import { assessmentAction } from "./actions";
import { AttemptForm } from "./attempt-form";
import { eligibleExam,examScope,internQuestions } from "./service";

export async function InternAssessments({selected,allocationId,attemptId,attemptPage=false}:{
  selected?:string;allocationId?:string;attemptId?:string;attemptPage?:boolean;
}){
  const {actor,choice,picker}=await loadInternPage(selected,"/intern/assessments");
  const db=getDb(),now=new Date();
  if(!allocationId){
    const rows=await db.select({id:assessmentAllocations.id,exam:assessments}).from(assessmentAllocations)
      .innerJoin(assessments,eq(assessments.id,assessmentAllocations.assessmentId)).where(and(eq(assessmentAllocations.enrollmentId,choice.id),
        inArray(assessments.state,["published","archived"]))).orderBy(asc(assessments.closesAt),asc(assessments.id)).limit(100);
    return <><PageHeader title="Assessments" description={choice.label}/>{picker}
      <DataTable key={choice.id} title="Allocated assessments" context={choice.label} filterKeys={["status"]}
        columns={[{ key: "title", label: "Assessment" }, { key: "status", label: "Availability", status: true }, { key: "duration", label: "Minutes" },
          { key: "marks", label: "Maximum marks" }, { key: "opens", label: "Opens" }, { key: "closes", label: "Closes" }]}
        rows={rows.map(({ id, exam }) => ({ id, href: `/intern/assessments/${id}?enrollment=${choice.id}`, cells: {
          title: exam.title, status: exam.opensAt > now ? "Upcoming" : exam.closesAt <= now ? "Closed" : "Open",
          duration: exam.duration, marks: exam.maxMarks, opens: formatDate(exam.opensAt, choice.zone), closes: formatDate(exam.closesAt, choice.zone),
        }, sortValues: { opens: exam.opensAt.toISOString(), closes: exam.closesAt.toISOString() } }))}
        empty="No assessments allocated to this enrollment." />
    </>;
  }
  if(!id.safeParse(allocationId).success||(attemptId&&!id.safeParse(attemptId).success))notFound();
  const scope=await examScope(db,actor.id,allocationId).catch(error=>{if(error instanceof AdmissionError)notFound();throw error;});
  const exam=scope.assessment;
  const attempts=await db.select({id:assessmentAttempts.id,number:assessmentAttempts.number,deadline:assessmentAttempts.deadline,state:assessmentAttempts.state,
    total:assessmentResults.total,publishedAt:assessmentResults.publishedAt}).from(assessmentAttempts).leftJoin(assessmentResults,
      and(eq(assessmentResults.attemptId,assessmentAttempts.id),isNotNull(assessmentResults.publishedAt)))
    .where(eq(assessmentAttempts.allocationId,allocationId)).orderBy(desc(assessmentAttempts.number));
  const active=attempts.find(item=>item.state==="in_progress"&&item.deadline>now);
  const base="/intern/assessments/"+allocationId;
  const selectedQuery="?enrollment="+scope.enrollment.id;
  const attemptUrl=(value:string)=>base+"/attempt"+selectedQuery+"&attempt="+value;
  if(attemptPage){
    const chosen=attemptId?attempts.find(item=>item.id===attemptId):attempts[0];
    if(!chosen)notFound();
    const [[record],items,files]=await Promise.all([
      db.select({answers:assessmentAttempts.answers,answerVersion:assessmentAttempts.answerVersion,total:assessmentResults.total,
        feedback:assessmentResults.feedback,manual:assessmentResults.manual}).from(assessmentAttempts)
        .leftJoin(assessmentResults,and(eq(assessmentResults.attemptId,assessmentAttempts.id),isNotNull(assessmentResults.publishedAt)))
        .where(and(eq(assessmentAttempts.id,chosen.id),eq(assessmentAttempts.allocationId,allocationId))),
      internQuestions(db,exam.id),
      active?.id===chosen.id?db.select({id:workFiles.id,name:workFiles.fileName}).from(workFiles)
        .where(and(eq(workFiles.attemptId,chosen.id),eq(workFiles.status,"clean"))).orderBy(desc(workFiles.createdAt)).limit(50):Promise.resolve([]),
    ]);
    const canAnswer=chosen.state==="in_progress"&&eligibleExam(scope,now);
    return <><PageHeader title={exam.title} description={"Attempt "+chosen.number+" · Deadline "+formatDate(chosen.deadline,scope.batch.timeZone)}/>
      <Link className="text-primary underline" href={base+selectedQuery}>Back to assessment</Link>
      {chosen.state==="in_progress"?<>
        {canAnswer&&chosen.deadline>now&&items.some(item=>item.kind==="coding"||item.kind==="practical")&&<PrivateUpload scope={{attemptId:chosen.id}}/>}
        {(canAnswer||chosen.deadline<=now)?<AttemptForm key={chosen.id} attemptId={chosen.id} initialVersion={record.answerVersion} initialAnswers={record.answers}
          questions={items} files={files} remainingSeconds={Math.max(0,Math.ceil((chosen.deadline.getTime()-now.getTime())/1000))}/>:
          <p>This assessment is unavailable for the current enrollment.</p>}
      </>:<>
        <Panel><h2 className="font-semibold">{chosen.state==="expired"?"Time expired":"Submitted"}</h2>
          {record.total===null?<p>Results are awaiting publication.</p>:<><p className="font-semibold">{record.total}/{exam.maxMarks} · {record.total>=exam.passMark?"Passed":"Below pass mark"}</p>
            {record.feedback&&<p className="whitespace-pre-wrap">{record.feedback}</p>}</>}
        </Panel>
        {items.map((item,index)=>{
          const answer=record.answers[item.id],grade=record.manual?.find(mark=>mark.questionId===item.id);
          return <Panel key={item.id}><h2 className="font-semibold">Question {index+1}</h2><p className="whitespace-pre-wrap">{item.prompt}</p>
            <p className="whitespace-pre-wrap break-words">{answer?.value?(item.kind==="mcq"?item.choices[Number(answer.value)]:answer.value):"No written answer"}</p>
            {answer?.fileId&&<TaskDownload workFileId={answer.fileId}/>}
            {grade&&<p>{grade.marks}/{item.maxMarks} · {grade.feedback}</p>}
          </Panel>;
        })}
      </>}
    </>;
  }
  return <><PageHeader title={exam.title} description={choice.label}/>
    <Link className="text-primary underline" href={"/intern/assessments"+selectedQuery}>Back to assessments</Link>
    <Panel><SafeMarkdown body={exam.instructions}/>
      <p>{exam.duration} minutes · {exam.maxMarks} marks · Pass mark {exam.passMark} · {exam.attemptLimit} attempts</p>
      <p>{formatDate(exam.opensAt,scope.batch.timeZone)} to {formatDate(exam.closesAt,scope.batch.timeZone)} · {scope.batch.timeZone}</p>
    </Panel>
    {eligibleExam(scope,now)&&(active?<Link className="text-primary underline" href={attemptUrl(active.id)}>Resume current attempt</Link>:
      attempts.length<exam.attemptLimit&&<AdmissionForm action={assessmentAction} label="Start timed attempt"><Meta intent="start" fields={{allocation:allocationId}}/></AdmissionForm>)}
    {attempts.map(item=><Panel key={item.id}><Link className="font-semibold text-primary" href={attemptUrl(item.id)}>Attempt {item.number}</Link>
      <p>{item.total!==null?item.total+"/"+exam.maxMarks:item.state==="in_progress"&&item.deadline>now?"In progress":"Results pending"}</p></Panel>)}
  </>;
}
