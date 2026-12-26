/** Segmented progress from kit p1 ("Step 2 of 5 / Education"). */
export function Stepper({
  steps,
  current,
  className,
}: {
  steps: string[];
  current: number;
  className?: string;
}) {
  const index = Math.min(Math.max(current, 0), steps.length - 1);
  return (
    <div className={className}>
      <p className="text-sm text-muted-foreground">
        Step {index + 1} of {steps.length} / {steps[index]}
      </p>
      <ol className="stepper mt-3" aria-label="Progress">
        {steps.map((step, i) => (
          <li
            key={step}
            data-state={i < index ? "done" : i === index ? "current" : "todo"}
            aria-current={i === index ? "step" : undefined}
          >
            <span className="sr-only">
              {step}
              {i < index ? " (done)" : ""}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
