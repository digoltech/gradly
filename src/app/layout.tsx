import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Theme } from "@/components/theme";
import "@fontsource-variable/inter";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Gradmy", template: "%s | Gradmy" },
  description:
    "Gradmy brings internship applications, learning and progress into one workspace.",
  icons: {
    icon: [
      { url: "/brand/favicon.png", sizes: "64x64", type: "image/png" },
      { url: "/brand/logo-icon.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/brand/logo-icon.png",
  },
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <a href="#main-content" className="skip-link">
          Skip to content
        </a>
        <Theme>{children}</Theme>
      </body>
    </html>
  );
}
