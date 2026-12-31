import { Field, inputClass } from "@/components/ui/field";
import { cn } from "@/lib/classes";

export type Option = { value: string; label: string; disabled?: boolean };

/** Label row shared by every field: semibold label plus a visual required marker (the input carries `required` for assistive tech). */
function Label({
  children,
  required,
}: {
  children: React.ReactNode;
  required?: boolean;
}) {
  return (
    <span className="text-sm font-semibold">
      {children}
      {required && (
        <span aria-hidden="true" className="ml-0.5 text-destructive">
          *
        </span>
      )}
    </span>
  );
}

export function Select({
  name,
  label,
  options,
  value = "",
  required = false,
  hint,
}: {
  name: string;
  label: string;
  options: Option[];
  value?: string;
  required?: boolean;
  hint?: string;
}) {
  return (
    <label className="grid min-w-0 gap-1.5">
      <Label required={required}>{label}</Label>
      <select
        name={name}
        defaultValue={value}
        required={required}
        className={cn(inputClass, "cursor-pointer")}
      >
        {!options.some((x) => x.value === "") && (
          <option value="">Select {label.toLowerCase()}</option>
        )}
        {options.map((option) => (
          <option
            key={option.value}
            value={option.value}
            disabled={option.disabled}
          >
            {option.label}
          </option>
        ))}
      </select>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}

export function Text({
  name,
  label,
  value = "",
  required = false,
  area = false,
  type = "text",
  list,
  fieldId,
  hint,
  rows = 4,
}: {
  name: string;
  fieldId?: string;
  label: string;
  value?: string | number | null;
  required?: boolean;
  area?: boolean;
  type?: string;
  list?: string;
  hint?: string;
  rows?: number;
}) {
  return area ? (
    <label className="grid min-w-0 gap-1.5">
      <Label required={required}>{label}</Label>
      <textarea
        name={name}
        defaultValue={value ?? ""}
        rows={rows}
        required={required}
        className={cn(inputClass, "min-h-24 py-2.5 leading-6")}
      />
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </label>
  ) : (
    <Field
      key={name}
      id={fieldId ?? name}
      label={label}
      name={name}
      defaultValue={value ?? ""}
      required={required}
      type={type}
      list={list}
      hint={hint}
    />
  );
}
export const options = (values: readonly string[]) =>
  values.map((value) => ({
    value,
    label: value.replaceAll("_", " ").replace(/^./, (x) => x.toUpperCase()),
  }));
