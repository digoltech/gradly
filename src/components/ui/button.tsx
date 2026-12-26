import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/classes";

const buttonStyles = cva(
  "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-control)] px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-55",
  {
    variants: {
      variant: {
        primary: "bg-primary text-primary-foreground hover:bg-primary/90",
        secondary: "glass-button",
        glass: "glass-button",
        outline: "border border-border bg-card text-foreground hover:bg-muted",
        ghost: "text-foreground hover:bg-muted",
        danger: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        lime: "bg-accent text-accent-foreground hover:bg-accent/85",
        carbon: "bg-brand-carbon text-white hover:bg-brand-carbon/90 focus-visible:outline-brand-carbon",
        orange: "bg-brand-orange text-brand-carbon hover:bg-brand-orange/90",
      },
    },
    defaultVariants: { variant: "primary" },
  },
);

export function Button({ asChild, variant, className, type = "button", ...props }:
  ComponentProps<"button"> & VariantProps<typeof buttonStyles> & { asChild?: boolean }) {
  const classes = cn(buttonStyles({ variant }), className);
  if (asChild) return <Slot className={classes} {...props} />;
  return <button className={classes} type={type} {...props} />;
}
