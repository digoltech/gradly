import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTypescript,
  {
    // UI redesign guard (ui_guidelines.md): pages and modules use shared components and theme tokens.
    files: ["src/app/**/*.tsx", "src/modules/**/*.tsx"],
    ignores: ["src/app/dev/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "JSXAttribute[name.name='className'] Literal[value=/#[0-9a-fA-F]{3,8}\\b/]",
          message:
            "Use theme tokens (bg-primary, text-muted-foreground, var(--brand-*)) instead of hex colours.",
        },
        {
          selector:
            "JSXOpeningElement[name.name='input']:has(JSXAttribute[name.name='type'][value.value='checkbox'])",
          message:
            "Use <Checkbox> or <CheckboxGroup> from @/components/ui/checkbox.",
        },
        {
          selector:
            "JSXAttribute[name.name='className'] Literal[value=/(^|\\s)underline(\\s|$)/]",
          message:
            "Use <BackLink>, a Button or tool-links instead of underlined text links (hover:underline is fine).",
        },
      ],
    },
  },
  globalIgnores([
    ".next/**",
    "next-env.d.ts",
    "playwright-report/**",
    "test-results/**",
    "coverage/**",
    "drizzle/**",
  ]),
]);
