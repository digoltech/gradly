"use client";

import Link from "next/link";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { authClient } from "./client";
import { PasswordStrength } from "./password-strength";
import {
  emailFormSchema,
  resetPasswordSchema,
  signInSchema,
  signUpSchema,
} from "./schemas";

type Mode = "register" | "login" | "verify" | "forgot" | "reset";
type Fields = { name: string; email: string; password: string };
const schemas = {
  register: signUpSchema,
  login: signInSchema,
  verify: emailFormSchema,
  forgot: emailFormSchema,
  reset: resetPasswordSchema,
};

const labels: Record<Mode, string> = {
  register: "Create account",
  login: "Sign in",
  verify: "Send verification link",
  forgot: "Request reset link",
  reset: "Save new password",
};

function fieldName(key: unknown): key is keyof Fields {
  return key === "name" || key === "email" || key === "password";
}

export function AccountForm({
  mode,
  next = "/workspace",
  token,
}: {
  mode: Mode;
  next?: string;
  token?: string;
}) {
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { isSubmitting, errors },
  } = useForm<Fields>({
    defaultValues: { name: "", email: "", password: "" },
  });
  const [message, setMessage] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const nextQuery =
    next === "/workspace" ? "" : `?next=${encodeURIComponent(next)}`;
  const settingPassword = mode === "register" || mode === "reset";
  const password = useWatch({ control, name: "password" });

  async function submit(values: Fields) {
    setMessage("");
    const validation = schemas[mode].safeParse(values);
    if (!validation.success) {
      for (const issue of validation.error.issues) {
        const field = issue.path[0];
        if (fieldName(field)) setError(field, { message: issue.message });
      }
      return;
    }

    const email = values.email.trim().toLowerCase();
    try {
      if (mode === "login") {
        const { error } = await authClient.signIn.email({
          email,
          password: values.password,
        });
        if (error) {
          setMessage(
            error.code === "EMAIL_NOT_VERIFIED"
              ? "Verify your email before signing in."
              : error.status === 429
                ? "Too many attempts. Try again shortly."
                : error.status === 503
                  ? "Account services are temporarily unavailable."
                  : "Check your email and password and try again.",
          );
          return;
        }
        window.location.assign(next);
        return;
      }
      if (mode === "reset" && !token) {
        setMessage("Request a new password reset link to continue.");
        return;
      }

      const callbackURL = new URL(next, window.location.origin).href;
      const result =
        mode === "register"
          ? await authClient.signUp.email({
              name: values.name.trim(),
              email,
              password: values.password,
              callbackURL,
            })
          : mode === "verify"
            ? await authClient.sendVerificationEmail({ email, callbackURL })
            : mode === "forgot"
              ? await authClient.requestPasswordReset({
                  email,
                  redirectTo: new URL("/reset-password", window.location.origin)
                    .href,
                })
              : await authClient.resetPassword({
                  newPassword: values.password,
                  token,
                });
      if (result.error) {
        const { status } = result.error;
        if (mode === "verify" && status === 400) {
          setSubmitted(true);
        } else {
          setMessage(
            status === 429
              ? "Too many requests. Try again shortly."
              : status === 503
                ? "Account services are temporarily unavailable."
                : mode === "reset"
                  ? "Request a new reset link and try again."
                  : "Check the information you entered and try again.",
          );
        }
        return;
      }
      setSubmitted(true);
    } catch {
      setMessage("The request could not be completed. Try again shortly.");
    }
  }

  if (submitted) {
    return (
      <div className="grid justify-items-start gap-4">
        <p className="status-panel" role="status">
          {mode === "reset"
            ? "Your password has been updated."
            : mode === "forgot"
              ? "If the account can be reset, a link will arrive by email."
              : "Check your inbox for a verification link. If your address is already verified, sign in."}
        </p>
        <Button asChild>
          <Link href={`/login${nextQuery}`}>Go to sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <form noValidate className="grid gap-4" onSubmit={handleSubmit(submit)}>
      {mode === "register" ? (
        <Field
          id="name"
          label="Full name"
          autoComplete="name"
          maxLength={100}
          error={errors.name?.message}
          {...register("name")}
        />
      ) : null}
      {mode !== "reset" ? (
        <Field
          id="email"
          label="Email address"
          type="email"
          autoComplete="email"
          maxLength={254}
          error={errors.email?.message}
          {...register("email")}
        />
      ) : null}
      {mode === "login" ? (
        <Field
          id="password"
          label="Password"
          type="password"
          autoComplete="current-password"
          maxLength={128}
          error={errors.password?.message}
          {...register("password")}
        />
      ) : null}
      {settingPassword ? (
        <div className="grid gap-2">
          <Field
            id="password"
            label={mode === "reset" ? "New password" : "Password"}
            type="password"
            autoComplete="new-password"
            maxLength={128}
            error={errors.password?.message}
            aria-describedby={
              errors.password
                ? "password-detail password-strength"
                : "password-strength"
            }
            {...register("password")}
          />
          <PasswordStrength id="password-strength" value={password} />
        </div>
      ) : null}
      {message ? (
        <p
          role="alert"
          className="rounded-[var(--radius-control)] border border-destructive/25 bg-[var(--error-surface)] px-3 py-2.5 text-sm font-medium text-[var(--error)]"
        >
          {message}
        </p>
      ) : null}
      <Button type="submit" disabled={isSubmitting} className="w-full">
        {isSubmitting ? "Please wait…" : labels[mode]}
      </Button>
      {mode === "login" ? (
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <Link
            href="/forgot-password"
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            Forgot password?
          </Link>
          <Link
            href={`/verify-email${nextQuery}`}
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            Resend verification
          </Link>
        </div>
      ) : null}
    </form>
  );
}
