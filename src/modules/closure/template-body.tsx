"use client";

import { useId, useRef } from "react";
import { inputClass } from "@/components/ui/field";
import { cn } from "@/lib/classes";

/**
 * Document body textarea with a placeholder palette: each chip inserts `{{field}}` at the cursor.
 * The textarea keeps the `body` field name, so the template server action is unchanged.
 */
export function TemplateBody({
  fields,
  value,
}: {
  fields: string[];
  value: string;
}) {
  const area = useRef<HTMLTextAreaElement>(null);
  const id = useId();

  function insert(field: string) {
    const element = area.current;
    if (!element) return;
    element.focus();
    element.setRangeText(
      `{{${field}}}`,
      element.selectionStart,
      element.selectionEnd,
      "end",
    );
    element.dispatchEvent(new Event("input", { bubbles: true }));
  }

  return (
    <div className="grid min-w-0 gap-3">
      <div className="grid gap-2">
        <p className="text-sm font-semibold" id={`${id}-palette`}>
          Placeholders
        </p>
        <div
          className="chip-filter"
          role="group"
          aria-labelledby={`${id}-palette`}
        >
          {fields.map((field) => (
            <button
              key={field}
              type="button"
              className="chip font-mono"
              onClick={() => insert(field)}
              aria-label={`Insert ${field} placeholder`}
            >{`{{${field}}}`}</button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          Click a placeholder to insert it at the cursor. It&apos;s replaced
          with the intern&apos;s details when the document is issued.
        </p>
      </div>
      <label className="grid min-w-0 gap-1.5" htmlFor={id}>
        <span className="text-sm font-semibold">
          Document body
          <span aria-hidden="true" className="ml-0.5 text-destructive">
            *
          </span>
        </span>
        <textarea
          ref={area}
          id={id}
          name="body"
          defaultValue={value}
          rows={12}
          required
          className={cn(inputClass, "min-h-24 py-2.5 font-mono leading-6")}
        />
      </label>
    </div>
  );
}
