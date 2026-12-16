import { StaffAttendance } from "@/modules/daily/ui";

export default async function Page({searchParams}:{searchParams:Promise<{batch?:string;date?:string}>}){
  const query=await searchParams;
  return <StaffAttendance role="mentor" batchId={query.batch} date={query.date}/>;
}
