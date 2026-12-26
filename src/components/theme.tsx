"use client";

import { MoonIcon as Moon } from "@phosphor-icons/react/dist/ssr/Moon";
import { SunIcon as Sun } from "@phosphor-icons/react/dist/ssr/Sun";
import { ThemeProvider, useTheme } from "next-themes";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

export function Theme({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="light"
      enableSystem
      disableTransitionOnChange
    >
      {children}
    </ThemeProvider>
  );
}

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button
      variant="ghost"
      aria-label="Toggle light or dark theme"
      className="w-11 px-0"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <Moon aria-hidden="true" size={19} className="dark:hidden" />
      <Sun aria-hidden="true" size={19} className="hidden dark:block" />
    </Button>
  );
}
