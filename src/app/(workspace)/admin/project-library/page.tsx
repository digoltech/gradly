import { ProjectLibrary } from "@/modules/projects/library";

export default async function Page({searchParams}:{searchParams:Promise<{search?:string}>}){
  const query=await searchParams;
  return <ProjectLibrary search={query.search}/>;
}
