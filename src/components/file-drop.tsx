import { UploadSimpleIcon } from "@phosphor-icons/react/dist/ssr/UploadSimple";
import type { ComponentProps } from "react";

/** Kit p5 upload zone: a large label around a native file input, so click, keyboard and drop all work without script. */
export function FileDrop({
  title = "Drop a file or browse",
  hint,
  id,
  ...input
}: ComponentProps<"input"> & { id: string; title?: string; hint?: string }) {
  return (
    <label htmlFor={id} className="file-drop">
      <UploadSimpleIcon
        size={24}
        aria-hidden="true"
        className="shrink-0 text-primary"
      />
      <span className="grid min-w-0 gap-0.5">
        <span className="font-semibold">{title}</span>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </span>
      <input id={id} type="file" className="file-drop-input" {...input} />
    </label>
  );
}
