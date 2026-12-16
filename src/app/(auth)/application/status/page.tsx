import Link from "next/link";
import { desc,eq } from "drizzle-orm";
import { getDb } from "@/db";
import { applications,courses } from "@/db/schema";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { SignOut } from "@/modules/auth/sign-out";
import { requireIdentity } from "@/modules/auth/server";
import { isEditable } from "@/modules/admissions/rules";
export default async function ApplicationStatus(){
  const actor=await requireIdentity();
  const list=await getDb().select({app:applications,title:courses.title}).from(applications).innerJoin(courses,eq(courses.id,applications.courseId))
    .where(eq(applications.userId,actor.id)).orderBy(desc(applications.createdAt)).limit(50);
  return <><PageHeader title="Application status" description={actor.email}/>
    {!list.length&&<p>You haven’t started an application.</p>}
    {list.map(({app,title})=><article className="surface grid gap-2 p-4" key={app.id}><h2 className="font-semibold">{title}</h2>
      <p className="capitalize">{app.status==="revision"?"Changes requested":app.status}</p>
      <p className="break-all text-xs text-muted-foreground">Reference {app.id}</p>
      {app.applicantFeedback&&<p className="whitespace-pre-wrap text-sm">{app.applicantFeedback}</p>}
      {isEditable(app.status)&&<Link className="text-primary" href={`/application?application=${app.id}`}>Resume application</Link>}
      {app.status==="approved"&&<Link className="text-primary" href="/intern">Open intern workspace</Link>}
    </article>)}
    <div className="flex flex-wrap gap-2"><Button asChild variant="outline"><Link href="/programs">Browse programs</Link></Button><SignOut/></div>
  </>;
}
