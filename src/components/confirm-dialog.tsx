"use client";

import { useId, useRef, type ReactNode } from "react";
import { Button } from "./ui/button";

type Variant =
  "primary" | "secondary" | "danger" | "carbon" | "lime" | "orange" | "outline";

/**
 * Brand-kit confirmation dialog (p14): states the consequence before the action.
 * The confirm button submits the form named by `formId`, so the server action and its validation stay unchanged.
 * Extra fields (e.g. "Assigned batch") can go in `children` with `form={formId}`.
 */
export function ConfirmDialog({
  trigger,
  triggerVariant = "primary",
  title,
  description,
  confirmLabel,
  confirmVariant = "primary",
  formId,
  confirmName,
  confirmValue,
  children,
}: {
  trigger: ReactNode;
  triggerVariant?: Variant;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  confirmVariant?: Variant;
  formId: string;
  /** Sent with the form when confirming, e.g. name="duplicate" value="on". */
  confirmName?: string;
  confirmValue?: string;
  children?: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();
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
        aria-describedby={descId}
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
      >
        <div className="grid gap-4 p-6">
          <h2 id={titleId} className="text-xl font-bold">
            {title}
          </h2>
          <div id={descId} className="text-sm leading-6 text-muted-foreground">
            {description}
          </div>
          {children}
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => dialog.current?.close()}>
              Cancel
            </Button>
            <Button
              variant={confirmVariant}
              type="submit"
              form={formId}
              name={confirmName}
              value={confirmValue}
              onClick={() => dialog.current?.close()}
            >
              {confirmLabel}
            </Button>
          </div>
        </div>
      </dialog>
    </>
  );
}
