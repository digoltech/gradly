"use client";

/**
 * Client-side hint only: the server keeps its own password rules (schemas.ts).
 * Length counts most because it is the only rule the server enforces.
 */
export function passwordScore(value: string): 0 | 1 | 2 | 3 | 4 {
  if (!value) return 0;
  if (value.length < 12) return 1;
  const variety = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((pattern) =>
    pattern.test(value),
  ).length;
  if (value.length >= 16 && variety >= 3) return 4;
  if (variety >= 3 || value.length >= 16) return 3;
  return 2;
}

const words = ["", "Too short", "Fair", "Good", "Strong"] as const;
const advice = [
  "Use at least 12 characters.",
  "Keep going: at least 12 characters.",
  "Add numbers, symbols or capitals, or make it longer.",
  "Longer passphrases are even harder to guess.",
  "Great password.",
] as const;

export function PasswordStrength({ value, id }: { value: string; id: string }) {
  const score = passwordScore(value);
  return (
    <div className="password-meter" data-score={score} id={id}>
      <div className="password-meter-bars" aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
      </div>
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {score ? (
          <>
            <span className="font-semibold text-foreground">
              Strength: {words[score]}.
            </span>{" "}
            {advice[score]}
          </>
        ) : (
          advice[0]
        )}
      </p>
    </div>
  );
}
