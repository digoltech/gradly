import { notFound } from "next/navigation";
import Link from "next/link";
import { and, asc, desc, eq, ilike, or } from "drizzle-orm";
import { getDb } from "@/db";
import { projectTemplates } from "@/db/schema";
import { TableSearch } from "@/components/table-controls";
import { ChipFilter } from "@/components/chip-filter";
import { EmptyState } from "@/components/empty-state";
import { FormSection } from "@/components/form-section";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";
import { requireWorkspace } from "@/modules/auth/server";
import { AdmissionForm } from "@/modules/admissions/form";
import { Select, Text, options } from "@/modules/admissions/fields";
import { id } from "@/modules/admissions/rules";
import { Meta } from "@/modules/daily/ui";
import { projectAction } from "./actions";
import { Checkbox } from "@/components/ui/checkbox";
import { BackLink } from "@/components/back-link";

const difficulties = ["beginner", "intermediate", "advanced"] as const;

export async function ProjectLibrary({
  templateId,
  search,
  difficulty: rawDifficulty,
  category: rawCategory,
}: {
  templateId?: string;
  search?: string;
  difficulty?: string;
  category?: string;
}) {
  await requireWorkspace("admin");
  const db = getDb();
  if (templateId && !id.safeParse(templateId).success) notFound();
  const query = typeof search === "string" ? search.trim().slice(0, 150) : "";
  const difficulty = difficulties.find((value) => value === rawDifficulty);
  const category =
    typeof rawCategory === "string" ? rawCategory.trim().slice(0, 100) : "";
  const [templates, categoryRows] = await Promise.all([
    db
      .select()
      .from(projectTemplates)
      .where(
        templateId
          ? eq(projectTemplates.id, templateId)
          : and(
              query
                ? or(
                    ilike(projectTemplates.name, "%" + query + "%"),
                    ilike(projectTemplates.stack, "%" + query + "%"),
                  )
                : undefined,
              difficulty
                ? eq(projectTemplates.difficulty, difficulty)
                : undefined,
              category ? eq(projectTemplates.category, category) : undefined,
            ),
      )
      .orderBy(desc(projectTemplates.createdAt), desc(projectTemplates.id))
      .limit(75),
    templateId
      ? []
      : db
          .selectDistinct({ category: projectTemplates.category })
          .from(projectTemplates)
          .orderBy(asc(projectTemplates.category))
          .limit(12),
  ]);
  const template = templateId ? templates[0] : undefined;
  if (templateId && !template) notFound();
  const milestoneText = template?.milestones
    .map((x) => x.offset + " | " + x.title)
    .join("\n");
  const rubricText = template?.rubric
    .map((x) => x.max + " | " + x.label)
    .join("\n");
  const href = (changes: Record<string, string>) => {
    const params = new URLSearchParams(
      Object.entries({
        search: query,
        difficulty: difficulty ?? "",
        category,
        ...changes,
      }).filter(([, value]) => value),
    );
    return params.size
      ? "/admin/project-library?" + params
      : "/admin/project-library";
  };
  const filtered = Boolean(query || difficulty || category);
  return (
    <>
      <PageHeader
        title={template ? template.name : "Project library"}
        description={
          template
            ? "Template version " + template.version
            : "Reusable templates for individual and team projects"
        }
      />
      {template ? (
        <BackLink href="/admin/project-library">Project library</BackLink>
      ) : (
        <>
          <div className="grid gap-3">
            <form
              method="get"
              className="flex flex-wrap items-end gap-2"
              role="search"
            >
              {difficulty && (
                <input type="hidden" name="difficulty" value={difficulty} />
              )}
              {category && (
                <input type="hidden" name="category" value={category} />
              )}
              <div className="min-w-0 flex-1 sm:max-w-sm">
                <TableSearch
                  name="search"
                  defaultValue={query}
                  label="Search templates by name or stack"
                  placeholder="Search templates…"
                />
              </div>
              <Button type="submit" variant="secondary">
                Search
              </Button>
              {filtered && (
                <Button asChild variant="ghost">
                  <Link href="/admin/project-library">Clear filters</Link>
                </Button>
              )}
            </form>
            <ChipFilter
              label="Difficulty"
              options={[
                {
                  label: "All levels",
                  href: href({ difficulty: "" }),
                  active: !difficulty,
                },
                ...difficulties.map((value) => ({
                  label: value[0].toUpperCase() + value.slice(1),
                  href: href({ difficulty: value }),
                  active: difficulty === value,
                })),
              ]}
            />
            {categoryRows.length > 1 && (
              <ChipFilter
                label="Category"
                options={[
                  {
                    label: "All categories",
                    href: href({ category: "" }),
                    active: !category,
                  },
                  ...categoryRows.map((row) => ({
                    label: row.category,
                    href: href({ category: row.category }),
                    active: category === row.category,
                  })),
                ]}
              />
            )}
          </div>
          {templates.length ? (
            <ul
              className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
              aria-label="Project templates"
            >
              {templates.map((item) => (
                <li key={item.id}>
                  <Link
                    href={"/admin/project-library/" + item.id}
                    className="section-card h-full content-start gap-3 transition-colors hover:border-primary"
                  >
                    <span className="flex items-start justify-between gap-3">
                      <span className="font-semibold text-primary">
                        {item.name}
                      </span>
                      <StatusBadge
                        status={item.difficulty}
                        tone={
                          item.difficulty === "advanced"
                            ? "warning"
                            : item.difficulty === "intermediate"
                              ? "info"
                              : "success"
                        }
                      />
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {item.category} · Version {item.version}
                    </span>
                    <span className="line-clamp-3 text-sm leading-6">
                      {item.description}
                    </span>
                    {item.stack && (
                      <span className="text-xs font-semibold text-muted-foreground">
                        Stack · {item.stack}
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              title={
                filtered
                  ? "No templates match these filters"
                  : "No project templates yet"
              }
              description={
                filtered
                  ? "Try another difficulty or category, or clear the search."
                  : "Create the first template below."
              }
            />
          )}
          <h2 className="text-lg font-semibold">New template</h2>
        </>
      )}
      <AdmissionForm
        action={projectAction}
        label={template ? "Save as a new version" : "Create template"}
        sticky
        note={
          template
            ? "Saving creates a new version. Projects already assigned keep their version."
            : undefined
        }
      >
        <Meta intent="template" fields={{ previous: template?.id ?? "" }} />
        <FormSection
          title="Basics"
          description="How the template appears in the library."
        >
          <div className="form-wide">
            <Text
              name="name"
              label="Template name"
              value={template?.name}
              required
            />
          </div>
          <Text
            name="category"
            label="Category"
            value={template?.category}
            required
          />
          <Select
            name="difficulty"
            label="Difficulty"
            value={template?.difficulty ?? "beginner"}
            options={options(difficulties)}
            required
          />
          <div className="form-wide">
            <Text
              name="stack"
              label="Technology stack"
              value={template?.stack}
              required
            />
          </div>
        </FormSection>
        <FormSection
          title="Brief"
          description="What interns build and why."
          columns={1}
        >
          <Text
            name="description"
            label="Description"
            value={template?.description}
            area
            required
          />
          <Text
            name="goals"
            label="Goals"
            value={template?.goals}
            area
            required
          />
          <Text
            name="references"
            label="Reference links and notes"
            value={template?.references}
            area
          />
        </FormSection>
        <FormSection
          title="Deliverables"
          description="What a submission must include."
          columns={1}
        >
          <Text
            name="deliverables"
            label="Deliverable instructions"
            value={template?.deliverables}
            area
            required
          />
          <Checkbox
            name="requireFile"
            defaultChecked={template?.requireFile}
            label="Require a clean attachment"
          />
          <Checkbox
            name="requireLink"
            defaultChecked={template?.requireLink}
            label="Require a link"
          />
        </FormSection>
        <FormSection
          title="Milestones and rubric"
          description="One entry per line, with a pipe between the number and the text."
          columns={1}
        >
          <Text
            name="milestones"
            label="Milestones (days from start | title, one per line)"
            value={milestoneText}
            area
            required
          />
          <Text
            name="rubric"
            label="Rubric (max marks | criterion, one per line)"
            value={rubricText}
            area
            required
          />
          {template && (
            <Checkbox
              name="duplicate"
              label="Save as an independent template"
            />
          )}
        </FormSection>
      </AdmissionForm>
    </>
  );
}
