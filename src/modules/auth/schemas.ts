import { z } from "zod";

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email());
const password = z.string().min(12, "Use at least 12 characters.").max(128);

export const signUpSchema = z.object({
  name: z.string().trim().min(2, "Enter your full name.").max(100),
  email: emailSchema,
  password,
});
export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password.").max(128),
});
export const emailFormSchema = z.object({ email: emailSchema });
export const resetPasswordSchema = z.object({ password });
export const invitationTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export function invitationPath(token: string) {
  return `/staff/invitation?token=${encodeURIComponent(token)}`;
}

export function safeAuthDestination(value: string | undefined) {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\")
  ) {
    return "/workspace";
  }
  const url = new URL(value, "https://gradmy.invalid");
  if (url.pathname === "/alumni" || url.pathname === "/alumni/register")
    return url.pathname;
  const course = z.uuid().safeParse(url.searchParams.get("course"));
  if (url.pathname === "/apply" && course.success)
    return "/apply?course=" + course.data;
  const token = invitationTokenSchema.safeParse(url.searchParams.get("token"));
  return url.pathname === "/staff/invitation" && token.success
    ? invitationPath(token.data)
    : "/workspace";
}
