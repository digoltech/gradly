import type { GradmyDb } from "@/db/runtime";
import { courseFields, id } from "./rules";
import { saveCourse } from "./service";

export async function saveCourseForm(
  db: GradmyDb,
  actor: string,
  form: FormData,
) {
  const fields = Object.fromEntries(form);
  const key = fields.id ? id.parse(fields.id) : undefined;
  const data = courseFields.parse(fields);
  const duplicate = fields.duplicate === "on";
  return saveCourse(
    db,
    actor,
    duplicate ? { ...data, status: "draft" } : data,
    duplicate ? undefined : key,
  );
}
