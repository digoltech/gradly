import Link from "next/link";
import { notFound } from "next/navigation";
import { desc,eq,ilike } from "drizzle-orm";
import { getDb } from "@/db";
import { projectTemplates } from "@/db/schema";
import { TableSearch } from "@/components/table-controls";
import { DataTable } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";
import { requireWorkspace } from "@/modules/auth/server";
import { AdmissionForm } from "@/modules/admissions/form";
import { Select,Text,options } from "@/modules/admissions/fields";
import { id } from "@/modules/admissions/rules";
import { Meta } from "@/modules/daily/ui";
import { projectAction } from "./actions";

export async function ProjectLibrary({templateId,search}:{templateId?:string;search?:string}){
  await requireWorkspace("admin");
  const db=getDb();
  if(templateId&&!id.safeParse(templateId).success)notFound();
  const query=typeof search==="string"?search.trim().slice(0,150):"";
  const templates=await db.select().from(projectTemplates).where(templateId?eq(projectTemplates.id,templateId):query?ilike(projectTemplates.name,"%"+query+"%"):undefined)
    .orderBy(desc(projectTemplates.createdAt),desc(projectTemplates.id)).limit(75);
  const template=templateId?templates[0]:undefined;
  if(templateId&&!template)notFound();
  const milestoneText=template?.milestones.map(x=>x.offset+" | "+x.title).join("\n");
  const rubricText=template?.rubric.map(x=>x.max+" | "+x.label).join("\n");
  return <><PageHeader title={template?template.name:"Project library"} description={template?"Template version "+template.version:"Reusable templates for individual and team projects"}/>
    {template?<Link className="text-primary underline" href="/admin/project-library">Back to project library</Link>:<>

      <DataTable key={query} title="Project templates"
        searchControl={<TableSearch name="search" defaultValue={query} form="project-template-search" label="Search templates" />}
        scopeFilters={<form id="project-template-search" method="get" className="table-scope-filters"><Button type="submit" variant="glass">Apply filters</Button></form>} context={query ? `Search “${query}”` : undefined} filterKeys={["category", "difficulty"]}
        columns={[{ key: "name", label: "Template" }, { key: "category", label: "Category" }, { key: "difficulty", label: "Difficulty" }, { key: "version", label: "Version" }]}
        rows={templates.map(item => ({ id: item.id, href: `/admin/project-library/${item.id}`,
          cells: { name: item.name, category: item.category, difficulty: item.difficulty, version: item.version },
        }))} empty="No matching templates." />
    </>}
    <AdmissionForm action={projectAction} label={template?"Save as a new version":"Create template"}>
      <Meta intent="template" fields={{previous:template?.id??""}}/>
      <Text name="name" label="Template name" value={template?.name} required/>
      <div className="grid gap-3 sm:grid-cols-2"><Text name="category" label="Category" value={template?.category} required/>
      <Select name="difficulty" label="Difficulty" value={template?.difficulty??"beginner"} options={options(["beginner","intermediate","advanced"])} required/></div>
      <Text name="stack" label="Technology stack" value={template?.stack} required/>
      <Text name="description" label="Description" value={template?.description} area required/>
      <Text name="goals" label="Goals" value={template?.goals} area required/>
      <Text name="references" label="Reference links and notes" value={template?.references} area/>
      <Text name="deliverables" label="Deliverable instructions" value={template?.deliverables} area required/>
      <label><input type="checkbox" name="requireFile" defaultChecked={template?.requireFile}/> Require a clean attachment</label>
      <label><input type="checkbox" name="requireLink" defaultChecked={template?.requireLink}/> Require a link</label>
      <Text name="milestones" label="Milestones (days from start | title, one per line)" value={milestoneText} area required/>
      <Text name="rubric" label="Rubric (max marks | criterion, one per line)" value={rubricText} area required/>
      {template&&<label><input type="checkbox" name="duplicate"/> Save as an independent template</label>}
    </AdmissionForm>
  </>;
}
