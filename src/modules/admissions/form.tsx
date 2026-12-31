"use client";
import { SaveBar } from "@/components/form-section";
import { UploadSimpleIcon } from "@phosphor-icons/react/dist/ssr/UploadSimple";
import { startTransition, useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import type { Result } from "./actions";
import { useSaveReadiness } from "./save-readiness";

export function AdmissionForm({
  action,
  children,
  label = "Save",
  id,
  bare = false,
  variant,
  className,
  actions,
  hideSubmit = false,
  sticky = false,
  note,
  submitUrl,
}: {
  id?: string;
  action: (old: Result | null, data: FormData) => Promise<Result>;
  children: React.ReactNode;
  label?: string;
  /** Render without the card surface, e.g. inside a signature card. */ bare?: boolean;
  variant?: "primary" | "outline" | "carbon" | "lime" | "secondary" | "danger";
  className?: string;
  /** Extra submit buttons beside the default one; the clicked button's name/value is sent. */ actions?: React.ReactNode;
  /** Hide the default submit button, e.g. when a ConfirmDialog submits the form. */ hideSubmit?: boolean;
  /** Long editors: keep the buttons and the result message in a sticky save bar. */ sticky?: boolean;
  note?: React.ReactNode;
  submitUrl?: string;
}) {
  const router = useRouter();
  const prepareSave = useSaveReadiness(Boolean(submitUrl));
  const [state, send, pending] = useActionState(
    async (previous: Result | null, data: FormData): Promise<Result> => {
      if (!submitUrl) return action(previous, data);
      try {
        const response = await fetch(submitUrl, { method: "POST", body: data });
        const result = (await response.json()) as Result;
        if (!response.ok)
          return {
            success: false,
            message: result.message || "The save could not be completed.",
          };
        return result;
      } catch {
        return {
          success: false,
          message:
            "The save could not be confirmed. Refresh the page before trying again.",
        };
      }
    },
    null,
  );
  useEffect(() => {
    if (!state?.success) return;
    if (
      state.next &&
      state.next !== window.location.pathname + window.location.search
    ) {
      router.push(state.next);
    } else if (submitUrl) {
      router.refresh();
    }
  }, [router, state, submitUrl]);
  return (
    <form
      id={id}
      className={className ?? (bare ? "grid gap-3" : "section-card")}
      onFocusCapture={(event) => {
        if (
          event.target instanceof HTMLInputElement ||
          event.target instanceof HTMLTextAreaElement ||
          event.target instanceof HTMLSelectElement
        )
          prepareSave();
      }}
      onInputCapture={prepareSave}
      onSubmit={(event) => {
        event.preventDefault();
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        const data = new FormData(event.currentTarget, submitter);
        startTransition(() => send(data));
      }}
    >
      <fieldset disabled={pending} className="grid min-w-0 gap-4">
        {children}
        {sticky ? (
          <SaveBar
            note={
              !pending && state ? (
                <span
                  role={state.success ? "status" : "alert"}
                  className={
                    state.success ? "text-success" : "text-destructive"
                  }
                >
                  {state.message}
                </span>
              ) : (
                note
              )
            }
          >
            {actions}
            {!hideSubmit && (
              <Button type="submit" variant={variant} aria-busy={pending}>
                {pending ? "Saving…" : label}
              </Button>
            )}
          </SaveBar>
        ) : (
          !hideSubmit && (
            <div className={actions ? "flex flex-wrap gap-2" : undefined}>
              <Button
                type="submit"
                variant={variant}
                className={bare && !actions ? "w-full sm:w-auto" : undefined}
                aria-busy={pending}
              >
                {pending ? "Saving…" : label}
              </Button>
              {actions}
            </div>
          )
        )}
      </fieldset>
      {state && !sticky && !pending && (
        <p
          role={state.success ? "status" : "alert"}
          className={`whitespace-pre-wrap break-words text-sm font-medium ${bare ? "" : state.success ? "text-success" : "text-destructive"}`}
        >
          {state.message}
        </p>
      )}
    </form>
  );
}

async function resumeRequest(data: unknown) {
  const result = await fetch("/api/admissions/resume", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const response = await result.json();
  if (!result.ok)
    throw new Error(response.error || "The document request failed.");
  return response as { id?: string; url?: string; status?: string };
}
export function ResumeControls({
  applicationId,
  pendingId,
}: {
  applicationId: string;
  pendingId?: string;
}) {
  const router = useRouter();
  const [file, setFile] = useState<File>();
  const [last, setLast] = useState(pendingId);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(upload: boolean) {
    setBusy(true);
    setMessage(upload ? "Uploading resume…" : "Scanning resume…");
    try {
      let documentId = last;
      if (upload && file) {
        const intent = await resumeRequest({
          operation: "upload",
          applicationId,
          name: file.name,
          bytes: file.size,
        });
        if (!intent.url || !intent.id)
          throw new Error("Upload could not start.");
        const sent = await fetch(intent.url, {
          method: "PUT",
          headers: { "Content-Type": "application/pdf" },
          body: file,
        });
        if (!sent.ok)
          throw new Error("The upload did not finish. Try uploading again.");
        documentId = intent.id;
        setLast(documentId);
      }
      if (!documentId) throw new Error("Choose a resume first.");
      setMessage("Scanning resume…");
      const result = await resumeRequest({ operation: "scan", documentId });
      setMessage(
        result.status === "clean"
          ? "Resume passed scanning."
          : "Choose a different resume. This file did not pass screening.",
      );
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="grid gap-3" aria-labelledby="resume-heading">
      <h2 id="resume-heading" className="text-lg font-semibold">
        Resume (optional)
      </h2>
      <label htmlFor="resume" className="file-drop">
        <UploadSimpleIcon
          size={24}
          aria-hidden="true"
          className="shrink-0 text-primary"
        />
        <span className="grid min-w-0 gap-0.5">
          <span className="truncate font-semibold">
            {file ? file.name : "Drop your resume or browse"}
          </span>
          <span className="text-xs text-muted-foreground">
            PDF, up to 10 MB · Optional. Only scanned PDFs are attached.
          </span>
        </span>
        <input
          id="resume"
          className="file-drop-input"
          type="file"
          accept="application/pdf,.pdf"
          onChange={(e) => setFile(e.target.files?.[0])}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void run(true)} disabled={!file || busy}>
          Upload and scan
        </Button>
        {last && (
          <Button
            variant="outline"
            onClick={() => void run(false)}
            disabled={busy}
          >
            Retry scan
          </Button>
        )}
      </div>
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </section>
  );
}
export function ResumeDownload({ id }: { id: string }) {
  const [error, setError] = useState("");
  return (
    <div>
      <Button
        variant="outline"
        onClick={async () => {
          try {
            const result = await resumeRequest({
              operation: "download",
              documentId: id,
            });
            if (result.url) window.location.assign(result.url);
          } catch {
            setError("Download is unavailable.");
          }
        }}
      >
        Download resume
      </Button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
