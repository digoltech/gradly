"use client";
import { useId, useState } from "react";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/ssr/MagnifyingGlass";
import { Checkbox, CheckboxGroup } from "./checkbox";
import { inputClass } from "./field";

/** Lists longer than this get the name filter and a scroll area. */
const searchFrom = 6;

type Item = {
  value: string;
  label: string;
  description?: string;
  checked?: boolean;
};

/**
 * A CheckboxGroup with a small name filter for long lists such as "Interns to allocate".
 * Filtering only hides rows: hidden boxes keep their checked state and still submit,
 * and the search box has no name, so the form posts exactly what a plain CheckboxGroup would.
 */
export function SearchableCheckboxGroup({
  legend,
  hint,
  name,
  items,
  searchLabel = "Filter by name",
}: {
  legend: string;
  hint?: string;
  name: string;
  items: Item[];
  searchLabel?: string;
}) {
  const searchId = useId();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(
    () =>
      new Set(items.filter((item) => item.checked).map((item) => item.value)),
  );
  const needle = query.trim().toLowerCase();
  const visible = items.filter(
    (item) => !needle || item.label.toLowerCase().includes(needle),
  );
  const toggle = (value: string, on: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      if (on) next.add(value);
      else next.delete(value);
      return next;
    });

  const search =
    items.length > searchFrom ? (
      <div className="relative">
        <label htmlFor={searchId} className="sr-only">
          {searchLabel}
        </label>
        <MagnifyingGlassIcon
          size={16}
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
        />
        <input
          id={searchId}
          type="search"
          className={`${inputClass} pl-9`}
          placeholder={searchLabel}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          autoComplete="off"
        />
      </div>
    ) : undefined;

  return (
    <div className="grid min-w-0 gap-2">
      <CheckboxGroup
        legend={legend}
        hint={hint}
        scroll={items.length > searchFrom}
        toolbar={search}
      >
        {items.map((item) => (
          <div key={item.value} hidden={!visible.includes(item)}>
            <Checkbox
              name={name}
              value={item.value}
              label={item.label}
              description={item.description}
              defaultChecked={item.checked}
              onChange={(event) => toggle(item.value, event.target.checked)}
            />
          </div>
        ))}
        {needle && !visible.length && (
          <p className="px-1 py-2 text-sm text-muted-foreground">
            No names match “{query.trim()}”.
          </p>
        )}
      </CheckboxGroup>
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {selected.size
          ? `${selected.size} of ${items.length} selected`
          : "None selected"}
        {needle ? ` · showing ${visible.length}` : ""}
      </p>
    </div>
  );
}
