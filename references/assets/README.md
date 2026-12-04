# Gradly — Brand assets v1.0

- `logo-primary.svg`: default horizontal mark; use on light surfaces.
- `logo-stacked.svg`: square-ish applications and print.
- `logo-dark.svg`: dark background lockup with white wordmark and third tile.
- `logo-mono-black.svg` / `logo-mono-white.svg`: one-colour print or constrained use.
- `logo-mark.svg` / `logo-favicon.svg`: mark-only assets. At very small sizes test actual raster rendering.
- `gradly-theme.css`: Tailwind CSS v4 / shadcn semantic variable starter. Merge with your existing globals.css and check component mappings.
- `design-tokens.json`: portable design tokens for design/development tools.

The wordmark is outlined vector lettering based on Inter Bold; the application UI uses Satoshi with Inter fallback. No font binaries are included. Obtain Satoshi from https://www.fontshare.com/fonts/satoshi and review its licence for your deployment. Use a licensed local copy via next/font/local or equivalent. The PDF typography specimen uses Lato because Satoshi was not installed in the creation environment.

Theme defaults to light; toggle `.dark` on the root. Preserve accessible contrast pairs, keyboard focus and reduced-motion behaviour. CSS is a starter, not a fully tested production UI. Validate all rendered components before shipping. Brand naming/trademark clearance is not performed.
