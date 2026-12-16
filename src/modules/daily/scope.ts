import { and,eq,inArray } from "drizzle-orm";
import type { GradlyDb,GradlyTransaction } from "@/db/runtime";
import { batches,enrollments,internProfiles,roleGrant,user } from "@/db/schema";
import { lockStaffChanges } from "@/modules/staff/service";
import { serializeAdmissions } from "@/modules/admissions/service";
import { AdmissionError } from "@/modules/admissions/rules";

export type DailyDb=GradlyDb|GradlyTransaction;
export const participating=["upcoming","active","extended"] as const;

export async function ownedEnrollment(db:DailyDb,actor:string,id:string){
  const [row]=await db.select({enrollment:enrollments,batch:batches,profile:internProfiles}).from(enrollments)
    .innerJoin(batches,eq(batches.id,enrollments.batchId)).innerJoin(internProfiles,eq(internProfiles.id,enrollments.profileId))
    .where(and(eq(enrollments.id,id),eq(internProfiles.userId,actor)));
  if(!row)throw new AdmissionError("Enrollment is unavailable.");
  return row;
}
export async function canManageBatch(db:DailyDb,actor:string,batchId:string){
  const [row]=await db.select({batch:batches,role:roleGrant.role}).from(batches)
    .innerJoin(roleGrant,and(eq(roleGrant.userId,actor),inArray(roleGrant.role,["admin","mentor"])))
    .innerJoin(user,and(eq(user.id,actor),eq(user.status,"active"),eq(user.emailVerified,true))).where(eq(batches.id,batchId));
  if(row?.role==="admin")return row.batch;
  const roles=await db.select({role:roleGrant.role}).from(roleGrant)
    .innerJoin(user,and(eq(user.id,actor),eq(user.status,"active"),eq(user.emailVerified,true)))
    .where(and(eq(roleGrant.userId,actor),inArray(roleGrant.role,["admin","mentor"])));
  if(row&&(roles.some(x=>x.role==="admin")||(row.batch.mentorId===actor&&roles.some(x=>x.role==="mentor"))))return row.batch;
  throw new AdmissionError("This batch is outside your staff access.");
}
export async function staffChange<T>(db:GradlyDb,actor:string,batchId:string,fn:(tx:GradlyTransaction,batch:typeof batches.$inferSelect)=>Promise<T>){
  return db.transaction(async tx=>{
    await lockStaffChanges(tx);
    const batch=await canManageBatch(tx,actor,batchId);
    await serializeAdmissions(tx);
    return fn(tx,batch);
  });
}
