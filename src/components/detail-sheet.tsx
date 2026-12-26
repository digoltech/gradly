"use client";

import { XIcon } from "@phosphor-icons/react/dist/ssr/X";
import { useId, useRef, type ReactNode } from "react";
import { Button } from "./ui/button";

/** Side sheet for record previews (intern directory, applicant) without leaving the filtered list. */
export function DetailSheet({
  trigger,
  title,
  children,
  triggerClassName,
}: {
  trigger: ReactNode;
  title: string;
  children: ReactNode;
  triggerClassName?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  return (
    <>
      <button
        type="button"
        className={
          triggerClassName ?? "font-semibold text-primary hover:underline"
        }
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        {trigger}
      </button>
      <dialog
        ref={dialog}
        className="detail-sheet"
        aria-labelledby={titleId}
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
      >
        <div className="flex h-full flex-col">
          <div className="flex min-h-16 items-center justify-between gap-3 border-b border-border px-5">
            <h2 id={titleId} className="truncate text-lg font-bold">
              {title}
            </h2>
            <Button
              variant="ghost"
              className="w-11 px-0"
              aria-label="Close"
              onClick={() => dialog.current?.close()}
            >
              <XIcon size={20} aria-hidden="true" />
            </Button>
          </div>
          <div className="grid flex-1 content-start gap-4 overflow-y-auto p-5">
            {children}
          </div>
        </div>
      </dialog>
    </>
  );
}
