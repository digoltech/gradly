import { randomUUID } from "node:crypto";
import { and,eq,sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { beforeAll,afterAll,expect,it } from "vitest";
import { connectDatabase } from "@/db/runtime";
import { admissionDocuments,applicationRevisions,applications,curriculumVersions,enrollments,inquiries,internProfiles,roleGrant,user } from "@/db/schema";
import { changeEnrollment,decideApplication,recordInquiry,saveBatch,saveCourse,saveCurriculum,saveStep,startApplication,submitApplication,updateInquiry } from "@/modules/admissions/service";
import { localDay } from "@/modules/admissions/rules";
import { testDatabaseUrl } from "../test-database";

let connection:ReturnType<typeof connectDatabase>;
const marker=randomUUID();
beforeAll(async()=>{
  const url=testDatabaseUrl();
  if(!url)throw new Error("Set TEST_DATABASE_URL to an isolated PostgreSQL database.");
  connection=connectDatabase(url);
  await migrate(connection.db,{migrationsFolder:"drizzle"});
});
afterAll(async()=>{
  if(!connection)return;
  // The account integration suite verifies bootstrap against a fixture-free admin table.
  await connection.db.delete(roleGrant).where(eq(roleGrant.userId,`admissions-admin-${marker}`));
  await connection.pool.end();
});
it("F03–F08 persists the admissions lifecycle and protects the final seat",async()=>{
  const db=connection.db;
  const admin=`admissions-admin-${marker}`,mentor=`admissions-mentor-${marker}`,first=`first-${marker}`,second=`second-${marker}`;
  await db.insert(user).values([admin,mentor,first,second].map(id=>({id,name:id,email:`${id}@example.test`,emailVerified:true})));
  await db.insert(roleGrant).values([{userId:admin,role:"admin"},{userId:mentor,role:"mentor"}]);
  const course=await saveCourse(db,admin,{title:"Data analysis",slug:`data-${marker}`,category:"Engineering",description:"Test",durationWeeks:4,
    objectives:"Learn analysis",prerequisites:"",stack:"",completionRules:"",thumbnail:"",opensOn:"",closesOn:"",status:"published"});
  await saveCurriculum(db,admin,course,"Read a data set.",true);
  const [version]=await db.select().from(curriculumVersions).where(eq(curriculumVersions.courseId,course));
  const batchDefaults={courseId:course,curriculumId:version.id,mentorId:mentor,startsOn:localDay(),endsOn:"2099-12-01",capacity:1,mode:"remote" as const,
    timeZone:"Asia/Kolkata",schedule:"Weekdays",holidays:"",policy:"",joiningInstructions:"Contact the mentor.",status:"active" as const};
  const batch=await saveBatch(db,admin,{...batchDefaults,label:`Batch ${marker}`});
  const nextBatch=await saveBatch(db,admin,{...batchDefaults,label:`Next ${marker}`});
  const inquiry=await recordInquiry(db,{name:"Applicant",email:`${first}@example.test`,phone:"9876543210",college:"University",courseId:course,source:"website",message:"Can I apply?",consent:"on"});
  await updateInquiry(db,admin,inquiry,{status:"interested",followUp:localDay(),ownerId:admin,note:"Responded.",convert:true});
  const [converted]=await db.select().from(inquiries).where(eq(inquiries.id,inquiry));
  const app1=await startApplication(db,first,course), app2=await startApplication(db,second,course);
  expect(converted.applicationId).toBe(app1);
  const steps:Record<string,string>[]=[{name:"Applicant",phone:"9876543210",address:""},{college:"University",degree:"BSc",branch:"",semester:"",graduationYear:"2027",cgpa:""},
    {skills:"SQL",experience:"",github:"",linkedin:"",portfolio:""},{batchId:batch,mode:"remote",joiningDate:"",duration:""}];
  for(const [actor,app] of [[first,app1],[second,app2]]){
    for(const [index,step] of steps.entries())await saveStep(db,actor,app,index+1,step);
    await expect(submitApplication(db,actor,app,{},true)).rejects.toThrow("clean scan");
    await db.insert(admissionDocuments).values({applicationId:app,objectKey:`fixture/${app}`,fileName:"resume.pdf",bytes:12,status:"clean",expiresAt:new Date()});
    await submitApplication(db,actor,app,{},true);
    await submitApplication(db,actor,app,{},true);
  }
  await expect(saveStep(db,second,app1,1,steps[0])).rejects.toThrow("unavailable");
  await decideApplication(db,admin,app1,{status:"revision",batchId:"",note:"Check your skills",internal:"Private"});
  await saveStep(db,first,app1,3,{...steps[2],skills:"SQL and Python"});
  await submitApplication(db,first,app1,{},true);
  expect(await db.select().from(applicationRevisions).where(eq(applicationRevisions.applicationId,app1))).toHaveLength(2);
  const decision={status:"approved" as const,batchId:batch,note:"",internal:""};
  const [a,b]=await Promise.allSettled([decideApplication(db,admin,app1,decision),decideApplication(db,admin,app2,decision)]);
  expect([a,b].filter(result=>result.status==="fulfilled")).toHaveLength(1);
  const winner=a.status==="fulfilled"?app1:app2;
  await decideApplication(db,admin,winner,decision);
  const [enrollment]=await db.select().from(enrollments).where(eq(enrollments.applicationId,winner));
  const count=await db.select({n:sql<number>`count(*)::int`}).from(enrollments).where(eq(enrollments.batchId,batch));
  expect(count[0].n).toBe(1);
  await changeEnrollment(db,admin,enrollment.id,{batchId:nextBatch,endsOn:"2099-12-02",state:"extended",reason:"Transfer"});
  const [moved]=await db.select().from(enrollments).where(and(eq(enrollments.applicationId,winner),eq(enrollments.batchId,nextBatch)));
  expect(moved.profileId).toBe(enrollment.profileId);
  expect((await db.select().from(applications).where(eq(applications.id,winner)))[0].status).toBe("approved");
  expect(await db.select().from(internProfiles).where(eq(internProfiles.id,moved.profileId))).toHaveLength(1);
});
