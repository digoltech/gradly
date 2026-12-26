"use client";

import { XIcon } from "@phosphor-icons/react/dist/ssr/X";
import { useId, useRef, type ReactNode } from "react";
import { Button } from "./ui/button";

/**
 * A modal that holds a whole form (e.g. a bulk decision). Unlike ConfirmDialog it stays open after submit,
 * so validation errors and the result message stay visible. Close with Esc, the backdrop or the close button.
 */
export function FormDialog({
  trigger,
  triggerVariant = "secondary",
  title,
  description,
  children,
}: {
  trigger: ReactNode;
  triggerVariant?: "primary" | "secondary" | "outline" | "lime" | "carbon";
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  return (
    <>
      <Button
        variant={triggerVariant}
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        {trigger}
      </Button>
      <dialog
        ref={dialog}
        className="confirm-dialog"
        aria-labelledby={titleId}
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
      >
        <div className="grid gap-4 p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="grid gap-1">
              <h2 id={titleId} className="text-xl font-bold">
                {title}
              </h2>
              {description && (
                <div className="text-sm leading-6 text-muted-foreground">
                  {description}
                </div>
              )}
            </div>
            <Button
              variant="ghost"
              className="w-11 shrink-0 px-0"
              aria-label="Close"
              onClick={() => dialog.current?.close()}
            >
              <XIcon size={18} aria-hidden="true" />
            </Button>
          </div>
          {children}
        </div>
      </dialog>
    </>
  );
}
