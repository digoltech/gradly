import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Theme } from "@/components/theme";
import "@fontsource-variable/inter";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Gradly", template: "%s | Gradly" },
  description: "Gradly brings internship applications, learning and progress into one workspace.",
  icons: { icon: "/brand/logo-favicon.svg" },
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <a href="#main-content" className="skip-link">Skip to content</a>
        <Theme>{children}</Theme>
      </body>
    </html>
  );
}
