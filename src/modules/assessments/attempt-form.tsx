"use client";

import { CheckCircleIcon } from "@phosphor-icons/react/dist/ssr/CheckCircle";
import { CircleNotchIcon } from "@phosphor-icons/react/dist/ssr/CircleNotch";
import { ClockIcon } from "@phosphor-icons/react/dist/ssr/Clock";
import { WarningCircleIcon } from "@phosphor-icons/react/dist/ssr/WarningCircle";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import type { ExamAnswer } from "@/db/schema/evaluation";
import type { internQuestions } from "./service";
import { saveExamAction } from "./actions";

type Question = Awaited<ReturnType<typeof internQuestions>>[number];
type SaveTone = "saved" | "pending" | "saving" | "error";
/** The timer bar turns orange once this many seconds are left. */
const warningSeconds = 5 * 60;

function answered(answer: ExamAnswer | undefined) {
  return Boolean(answer?.value?.trim() || answer?.fileId);
}

export function AttemptForm({
  attemptId,
  initialVersion,
  initialAnswers,
  questions,
  files,
  remainingSeconds,
}: {
  attemptId: string;
  initialVersion: number;
  initialAnswers: Record<string, ExamAnswer>;
  questions: Question[];
  files: { id: string; name: string }[];
  remainingSeconds: number;
}) {
  const router = useRouter();
  const [answers, setAnswers] = useState(initialAnswers);
  const [seconds, setSeconds] = useState(remainingSeconds);
  const [saved, setSaved] = useState("All answers saved.");
  const [tone, setTone] = useState<SaveTone>("saved");
  const [busy, setBusy] = useState(false);
  const [closed, setClosed] = useState(false);
  const version = useRef(initialVersion);
  const lastSaved = useRef(initialAnswers);
  const inFlight = useRef(false);
  const expiryChecked = useRef(false);
  const lastAuto = useRef(initialAnswers);
  const timedOut = seconds === 0;
  const [confirm, setConfirm] = useState(false);

  const save = useCallback(
    async (value: Record<string, ExamAnswer>, submit: boolean) => {
      if (inFlight.current) return;
      inFlight.current = true;
      setBusy(true);
      setTone("saving");
      setSaved(submit ? "Submitting…" : "Saving answers…");
      try {
        const result = await saveExamAction({
          attemptId,
          answerVersion: version.current,
          answers: value,
          submit,
        });
        if (!result.success) {
          setTone("error");
          setSaved(result.message);
          return;
        }
        version.current = result.answerVersion;
        lastSaved.current = value;
        setTone("saved");
        if (result.state !== "in_progress") {
          setClosed(true);
          setSaved(
            result.state === "expired"
              ? "Time expired. Your saved answers were recorded."
              : "Assessment submitted.",
          );
          router.refresh();
        } else setSaved("All answers saved.");
      } catch {
        setTone("error");
        setSaved("Answers could not be saved. Use Save answers to retry.");
      } finally {
        inFlight.current = false;
        setBusy(false);
      }
    },
    [attemptId, router],
  );

  useEffect(() => {
    const end = performance.now() + remainingSeconds * 1000;
    const timer = window.setInterval(
      () =>
        setSeconds(Math.max(0, Math.ceil((end - performance.now()) / 1000))),
      500,
    );
    return () => window.clearInterval(timer);
  }, [remainingSeconds]);

  useEffect(() => {
    if (!closed && timedOut && !busy && !expiryChecked.current) {
      const timer = window.setTimeout(() => {
        expiryChecked.current = true;
        void save(answers, false);
      }, 200);
      return () => window.clearTimeout(timer);
    }
  }, [answers, busy, closed, save, timedOut]);

  useEffect(() => {
    if (
      closed ||
      busy ||
      answers === lastSaved.current ||
      answers === lastAuto.current ||
      timedOut
    )
      return;
    const timer = window.setTimeout(() => {
      lastAuto.current = answers;
      void save(answers, false);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [answers, busy, closed, save, timedOut]);

  const update = (id: string, value: Partial<ExamAnswer>) => {
    setAnswers((previous) => ({
      ...previous,
      [id]: { ...previous[id], value: previous[id]?.value ?? "", ...value },
    }));
    setTone("pending");
    setSaved("Changes waiting to save.");
  };
  const time =
    Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  const done = questions.filter((question) =>
    answered(answers[question.id]),
  ).length;
  const warning = !closed && seconds <= warningSeconds;
  const SaveIcon = {
    saved: CheckCircleIcon,
    pending: ClockIcon,
    saving: CircleNotchIcon,
    error: WarningCircleIcon,
  }[tone];
  return (
    <div className="grid min-w-0 gap-4">
      {/* Sticky bar: the timer stays visible while scrolling; it turns orange in the last five minutes. */}
      <div className="attempt-bar" data-warning={warning || undefined}>
        <p className="flex items-center gap-2">
          <ClockIcon
            size={20}
            weight={warning ? "fill" : "regular"}
            aria-hidden="true"
          />
          <span>
            Time remaining{" "}
            <strong className="attempt-time tabular-nums">{time}</strong>
          </span>
          {warning && seconds > 0 && (
            <span className="sr-only">Less than five minutes left.</span>
          )}
        </p>
        <p className="attempt-progress tabular-nums">
          {done} of {questions.length} answered
        </p>
        <p className="attempt-save" data-tone={tone} role="status">
          <SaveIcon
            size={18}
            aria-hidden="true"
            className={tone === "saving" ? "animate-spin" : undefined}
          />
          <span>{saved}</span>
        </p>
      </div>
      <div className="attempt-layout">
        <nav aria-label="Questions" className="attempt-nav">
          <p className="attempt-nav-title">Questions</p>
          <ol className="attempt-nav-list">
            {questions.map((question, index) => {
              const isDone = answered(answers[question.id]);
              return (
                <li key={question.id}>
                  <a
                    href={`#question-${question.id}`}
                    className="attempt-nav-item"
                    data-answered={isDone || undefined}
                    aria-label={`Question ${index + 1}, ${isDone ? "answered" : "not answered"}`}
                  >
                    {index + 1}
                  </a>
                </li>
              );
            })}
          </ol>
          <p className="attempt-nav-legend">
            <span>
              <span
                className="attempt-nav-key"
                data-answered
                aria-hidden="true"
              />
              Answered
            </span>
            <span>
              <span className="attempt-nav-key" aria-hidden="true" />
              Not answered
            </span>
          </p>
        </nav>
        <fieldset
          className="grid min-w-0 gap-4"
          disabled={closed || seconds === 0}
        >
          {questions.map((question, index) => {
            const answer = answers[question.id];
            return (
              <section
                id={`question-${question.id}`}
                className="surface attempt-question grid min-w-0 gap-3 p-5"
                key={question.id}
              >
                <h2 className="font-semibold">
                  Question {index + 1} · {question.maxMarks} marks
                </h2>
                <p className="whitespace-pre-wrap break-words">
                  {question.prompt}
                </p>
                {question.kind === "mcq" ? (
                  <div className="grid gap-2">
                    {question.choices.map((choice, position) => (
                      <label className="attempt-choice" key={position}>
                        <input
                          type="radio"
                          name={question.id}
                          checked={answer?.value === String(position)}
                          onChange={() =>
                            update(question.id, { value: String(position) })
                          }
                        />
                        <span className="min-w-0 break-words">{choice}</span>
                      </label>
                    ))}
                  </div>
                ) : (
                  <>
                    <label className="grid gap-2 text-sm font-medium">
                      Answer {index + 1}
                      {question.kind === "coding" ||
                      question.kind === "practical"
                        ? " (text, code or link)"
                        : ""}
                      <textarea
                        className={inputClass + " py-2"}
                        rows={5}
                        maxLength={12000}
                        value={answer?.value ?? ""}
                        onChange={(event) =>
                          update(question.id, { value: event.target.value })
                        }
                      />
                    </label>
                    {(question.kind === "coding" ||
                      question.kind === "practical") &&
                      files.length > 0 && (
                        <label className="grid gap-2 text-sm font-medium">
                          File for answer {index + 1}
                          <select
                            className={inputClass}
                            value={answer?.fileId ?? ""}
                            onChange={(event) =>
                              update(question.id, {
                                fileId: event.target.value || undefined,
                              })
                            }
                          >
                            <option value="">No file</option>
                            {files.map((file) => (
                              <option value={file.id} key={file.id}>
                                {file.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                  </>
                )}
              </section>
            );
          })}
          <div className="attempt-actions">
            <p className="text-sm text-muted-foreground">
              {done < questions.length
                ? `${questions.length - done} question${questions.length - done === 1 ? "" : "s"} not answered yet.`
                : "Every question has an answer."}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                type="button"
                disabled={busy}
                onClick={() => void save(answers, false)}
              >
                Save answers
              </Button>
              {!confirm ? (
                <Button type="button" onClick={() => setConfirm(true)}>
                  Submit assessment
                </Button>
              ) : (
                <>
                  <Button
                    type="button"
                    disabled={busy}
                    onClick={() => void save(answers, true)}
                  >
                    Confirm submission
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setConfirm(false)}
                  >
                    Keep editing
                  </Button>
                </>
              )}
            </div>
          </div>
        </fieldset>
      </div>
      {seconds === 0 && !closed && (
        <Button
          variant="outline"
          type="button"
          disabled={busy}
          onClick={() => void save(answers, false)}
        >
          Refresh attempt status
        </Button>
      )}
    </div>
  );
}
