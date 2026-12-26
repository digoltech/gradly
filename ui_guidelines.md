# Gradmy | UI/UX implementation guidelines

**Version:** 2.0 · **Brand:** Gradmy — Learn. Build. Evolve. · **Style:** Minimal Bento Workspace on the Gradly visual system

> **What changed in v2:** the portal was redesigned to the Gradly reference kit (Phases 1–4, plan in `project-documentation/ui-redesign-phase-4-plan.md`). Cards are 20px (was 16px). Gradients and the "glass" button are gone. The component inventory (§5) now lists what exists, with paths and `/dev/ui` sections. §6 maps each kit page to the routes built from it. §2 records measured contrast for brand pairs.

## 1. Visual source of truth

The Gradly reference kit in `references/Ui/` (pages 1–10) is the visual source for layout and composition. The Gradmy wordmark and name stay; the Gradly visual system is adopted. For screens the kit does not draw (admin, management and intern gap screens), the three redesign artifacts made in planning (admin, management, intern gaps) are the agreed extension of the kit. Do not invent a new visual language for an undrawn screen: borrow the nearest kit pattern (see §6).

Read `references/Gradmy_Brand_Kit.pdf` and `references/Gradmy_UI_Example_Kit.pdf` before designing any page. Inspect `references/Gradmy_Dashboard_Preview.png` and `references/Gradmy_UI_Preview.png`. Use the actual assets in `references/assets/`: `design-tokens.json`, `gradmy-theme.css`, SVG logo variants and integration README. The screenshots are static concepts with fictional data, not final page dimensions. Extend their visual language to every screen in `project_features.md`; do not copy unrelated BrightPath branding or generate a generic admin template.

The application must look like a cohesive product: neutral canvas, energetic solid-colour signature cards, generous whitespace, compact icon-first navigation, readable typography, clear priorities and purposeful interactions. Intern screens are more expressive; mentor/admin screens prioritize efficient work; management emphasizes analytics. Use solid colour, not gradients: solid blue for heroes, primary actions and selected navigation; neutral secondary buttons for download, filter and creation controls. Keep record surfaces neutral and use Gradmy’s four colors as meaningful learning and work accents. Avoid repeated decorative icon tiles and arrows on dashboard metrics. Avoid dense shadows, ornamental animations, random colours or oversized decorative icons.

## 2. Identity, assets and tokens

Use the supplied four-tile modular mark and wordmark. Copy relevant SVGs to `public/brand/` without distorting/recolouring. Use `logo-primary.svg` on light surfaces, `logo-dark.svg` on dark surfaces, `logo-mark.svg` on icon rail, `logo-favicon.svg` for metadata, mono variants only as needed. Minimum wordmark width 140px and mark 24px; preserve clear space of roughly one tile width. Do not redraw the logo or use text in place of actual assets when available.

| Brand token | Value | Usage |
|---|---|---|
| blue | `#2D5DDC` | Learning card, primary brand action |
| orange | `#FF5734` | Assignment highlights, attention |
| lime | `#C4F03B` | Check-in and progress accent |
| carbon | `#151313` | Project card, contrast text |
| grey | `#E3E6E9` | Neutral surfaces |
| off-white | `#F7F8FA` | Light canvas |
| white | `#FFFFFF` | Light card/form |

Use the supplied CSS theme starter and JSON token file as the authoritative colour values, adapting syntax to installed Tailwind/shadcn versions without changing identity. Prefer semantic utility classes (`bg-background`, `bg-card`, `text-foreground`, `text-muted-foreground`, `border-border`, `bg-primary`, `text-primary-foreground`). Define explicit brand card tokens; no ad hoc hex values in feature components. Keep a single theme source and prevent CSS/JSON drift.

| Semantic UI token | Light | Dark |
|---|---|---|
| background | `#F7F8FA` | `#121417` |
| foreground | `#151313` | `#F4F5F7` |
| card/popover | `#FFFFFF` | `#1D2025` |
| primary | `#2D5DDC` | `#9CB5FF` |
| primary-foreground | `#FFFFFF` | `#101B3A` |
| secondary | `#E3E6E9` | `#292D35` |
| muted | `#EEF0F3` | `#292D35` |
| muted-foreground | `#526071` | `#B5BDC9` |
| accent | `#C4F03B` | `#C4F03B` |
| accent-foreground | `#151313` | `#151313` |
| border | `#D3D8DF` | `#3A414C` |
| input | `#8793A3` | `#798595` |
| ring | `#2D5DDC` | `#9CB5FF` |
| destructive | `#B91C1C` | `#FCA5A5` |

Status text/surface pairings (light → dark):

| Meaning | Light text / surface | Dark text / surface |
|---|---|---|
| Success | `#15803D` / `#DCFCE7` | `#86EFAC` / `#143D28` |
| Warning | `#92400E` / `#FEF3C7` | `#FCD34D` / `#442B14` |
| Error | `#B91C1C` / `#FEE2E2` | `#FCA5A5` / `#481F24` |
| Information | `#1D4ED8` / `#DBEAFE` | `#BFDBFE` / `#203460` |
| Inactive | `#475569` / `#F1F5F9` | `#CBD5E1` / `#303846` |
| Revision | `#6D28D9` / `#EDE9FE` | `#DDD6FE` / `#38265B` |

Use dark carbon text on orange/lime; white text on blue/carbon. Never use white normal-sized text on orange or lime. Verify actual contrast including disabled/focus states.

Measured brand pairs (WCAG 2.2, normal text needs 4.5:1, large text and UI boundaries 3:1):

| Pair | Ratio | Use |
|---|---|---|
| Carbon on lime | 13.99 | Pass — lime cards, check-in button |
| Carbon on orange | 5.88 | Pass — orange cards and buttons |
| White on blue | 5.66 | Pass — blue cards, primary buttons |
| White on carbon | 18.51 | Pass — project card, carbon buttons |
| Blue on lime | 4.28 | **Fail** for text — never put blue text on lime |
| White on orange | 3.15 | **Fail** for text — large display text only, never body or labels |
| White on 18% carbon over blue (hero pill) | 7.16 | Pass — use a darkening tint on blue, not a white one (16% white was 4.14) |

Tints of a brand colour behind text of the same colour lose contrast fast: a 12% blue chip with primary text measures about 4.5. Shift the text 15% toward the foreground (`color-mix(in srgb, var(--primary) 85%, var(--foreground))`) as `.stack-chip[data-tone="blue"]` does. Status uses text and optional icon, not colour alone. Reserve brand accents for meaningful actions, not every surface. Charts use approved chart tokens; legends, labels and patterns make meaning accessible.

## 3. Typography, spacing and layout

Satoshi is the intended UI typeface (400/500/700); obtain from a legitimate licensed source or use Inter fallback with system sans-serif. JetBrains Mono for code. The PDF uses Lato as specimen fallback only. **Status (v2): Satoshi is not installed.** `--font-ui` lists it first, but no font files ship, so every screen renders in Inter Variable (`@fontsource-variable/inter`). Adding Satoshi needs a confirmed licence and self-hosted woff2 files in `public/fonts/` loaded with `next/font/local`. Use optimized font loading; avoid layout shift. Tabular numbers for metrics, scores, dates and timers.

| Text role | Font size / line height | Weight |
|---|---|---|
| Hero | 48 / 56px | 700 |
| Page title | 32 / 40px | 700 |
| Section | 24 / 32px | 700 |
| Card | 20 / 28px | 500 |
| Body | 16 / 24px | 400 |
| Compact/table | 14 / 20px | 400 |
| Caption | 12 / 16px | 500 |

Use 4, 8, 12, 16, 20, 24, 32, 40, 48, 64px spacing. Card radius 20px (`--radius-card`, Tailwind `rounded-2xl`), control radius 12px (`--radius-control` / `--radius`, Tailwind `rounded-lg`), pill radius full. Do not hard-code other radii in feature code. Use 1px subtle borders and minimal elevation. Large forms/tables sit in white or dark card surfaces; avoid nesting cards unnecessarily. Desktop gutter 24–32px, mobile 16px. Keep form fields readable and aligned; prefer max-width prose/form content over full-width long lines.

| Width | Layout |
|---|---|
| < 768px | Single-column content; mobile bottom navigation for interns, drawer for full menu; 16px margin |
| 768–1279px | 6–8 column responsive grid; compact/collapsible rail and stacked detail panels |
| >= 1280px | 12-column grid, 24px gaps; 72px collapsed / 240px expanded sidebar |

Breakpoints sm 640, md 768, lg 1024, xl 1280, 2xl 1536. Verify at 360, 390, 768, 1024, 1280 and 1440px. Mobile primary actions should be reachable without scrolling unnecessarily. Check-in first on mobile dashboard. Tables become priority-field cards or use contained horizontal scrolling when required; no body-level overflow. Two-panel lesson/editor/review screens stack on mobile. Use sticky action bar only if it does not cover content or keyboard, and account for safe areas. Touch targets at least 44px where feasible. All routes usable on mobile; staff screens must not be desktop-only.

## 4. Global shell and navigation

Single protected layout with role-aware navigation generated from actual permissions. Public/auth shell separate. Desktop: logo, icon-first rail with labels on expand and accessible tooltips, compact top bar with search for permitted workspace pages, notifications and a profile menu. Remember the desktop sidebar preference. Mobile: top brand/profile/notifications, intern bottom tabs Overview/Learning/Attendance/Tasks/Projects, more menu for other routes; staff drawer with all permitted destinations. Use URL-based routing and active state, breadcrumbs on deep pages, page titles and contextual primary action. Preserve list filters in URL and restore when returning from details.

| Role | Menu groups |
|---|---|
| Public/applicant | Programs, Apply, Inquiry, Application status, Account |
| Intern | Overview, My profile, Learning, Attendance & leave, Assignments, Projects, Assessments, Performance, Announcements, Documents, Settings |
| Mentor | Overview, Assigned batches, Interns, Curriculum, Review queue, Projects, Attendance/leave, Assessments, Feedback, Announcements, Reports |
| Admin | Overview, Inquiries, Applications, Interns, Courses/Curriculum, Batches, Assignments, Projects, Assessments, Attendance, Performance, Announcements, Documents, Completion/Alumni, Reports, Staff/Settings/Audit |
| Management | Overview, Batches, Interns (permitted), Projects, Performance, Inquiry analytics, Mentor workload, Reports/History |

Role visibility is not authorization. Hide inaccessible controls, but enforce server-side permissions independently. If multi-role staff is supported, show an explicit workspace switch based on actual assignments; no user-controlled role escalation.

## 5. Reusable component system

Use Phosphor icons consistently for navigation, file formats, and actions. Use regular weight for controls and duotone for the active destination. Keep icons at 20px in navigation and 16–20px in controls. Omit icons that repeat a nearby label without aiding recognition.

Build shared primitives once with shadcn/Radix and accessible composition, not duplicate buttons/forms per module. Business-specific components stay in their modules. Every shared piece is shown, light and dark, on the dev-only kitchen sink at `/dev/ui` (enabled in production builds only with `GRADMY_UI_KIT=1`).

| Need | Component (in `src/components/`) | `/dev/ui` section |
|---|---|---|
| App shell, rail, top bar, intern bottom tabs and "More" sheet | `workspace-shell.tsx`, `nav-config.ts` | — |
| Public header, auth split layout | `public-header.tsx`, `auth-layout.tsx` | — |
| Page title, eyebrow, context chips, actions | `page-header.tsx`, `breadcrumbs.tsx`, `back-link.tsx` | top of page |
| Buttons | `ui/button.tsx` — `primary`, `secondary`, `outline`, `ghost`, `danger`, `lime`, `carbon`, `orange` | `#buttons` |
| Status and chips | `status-badge.tsx`, `chip-filter.tsx` | `#status` |
| KPI tiles and signature cards | `stat-tile.tsx`, `signature-card.tsx`, `progress-bar.tsx` | signature cards |
| Charts | `charts.tsx` — `BarChart`, `BarList` (both handle empty data) | `#bars`, `#barlist` |
| Tables | `data-table.tsx` (search, filter chips, sort, pagination, `bulkActions`, `selectionForm`, `rowActions`, `mobileCards`, separate empty vs no-results text), `workspace-report-table.tsx`, `export-dialog.tsx` | Applications table |
| Forms | `ui/field.tsx`, `ui/checkbox.tsx` (`Checkbox`, `CheckboxGroup`, `ToggleChip`), `ui/checkbox-search.tsx`, `form-section.tsx` (`FormSection`, `SaveBar`), `file-drop.tsx`, `stepper.tsx`; server actions through `modules/admissions/form.tsx` (`AdmissionForm`, `sticky`) | `#form-sections`, `#forms` |
| Dialogs and sheets | `confirm-dialog.tsx`, `form-dialog.tsx`, `detail-sheet.tsx` | `#overlays` |
| Lists and history | `timeline.tsx`, `priority-list.tsx`, `key-value-list.tsx`, `section-card.tsx` | `#overlays` |
| Empty, loading, error | `empty-state.tsx`; `page-skeleton.tsx` (`DashboardSkeleton`, `ListSkeleton`, `DetailSkeleton`, `FormSkeleton`, `CardSkeleton`); `status-screen.tsx`; `workspace-status.tsx` (in-shell error and 404) | `#overlays`, `#loading` |

Component classes in `globals.css` (`.section-card`, `.signature-card`, `.stat-tile` and others) are unlayered, so they beat Tailwind utilities. Never put `hidden`, `lg:hidden`, `lg:grid` or other display utilities on the same element as a component class that sets `display`; wrap it in a plain `div` and put the visibility on the wrapper.

ESLint (`no-restricted-syntax` in `eslint.config.mjs`) blocks hex colours in `className`, raw `<input type="checkbox">` and the `underline` class in `src/app` and `src/modules`. Use tokens, `Checkbox` and `BackLink`/`Button` instead.

**Route states.** Every route folder has a `loading.tsx` that re-exports the skeleton matching its page shape (overview → dashboard, index → list, record → detail, editor → form). A new route gets one too; if its parent already shows the right shape, it inherits it. `(workspace)/error.tsx`, `(workspace)/not-found.tsx`, `intern/error.tsx` and `intern/not-found.tsx` render inside the shell so navigation stays available; the root `error.tsx` / `not-found.tsx` cover public pages.

- Buttons: primary blue, neutral secondary, outline, ghost, destructive red (`danger`), accent lime for check-in, carbon, orange with carbon text. One main action per section; secondary actions subordinate. Use `secondary` for download, filter and creation controls. Spinner/pending state prevents double click, but server must also be idempotent. Disabled explains reason where relevant.
- Forms: visible labels, helper text, required indicators, inline validation plus accessible error summary, appropriate input types, keyboard support, no placeholder-only labels. Preserve valid entered data after errors. Confirmation for risky operations. Unsaved changes warning where appropriate.
- Registration: five steps Personal → Education → Skills/professional → Internship preferences → Documents/declaration. Progress stepper; Back/Continue, Save draft, review/submit. Mobile single column; desktop use split panel or centered card. Step validation; final validation server-side. Explain pending approval; correction request highlights fields. Never show sample student data in real form.
- Tables: use the shared table controls inside each table panel. Put search on its own first row and every filter beneath it in one horizontal row, with contained horizontal scrolling on narrow screens. Keep field sizing and Apply filters / Clear filters labels consistent. Include filter chips, sortable headers, pagination, selection and clear bulk actions; row actions via labeled menu. Show total if query provides it; handle no results separately from empty database. Avoid rendering sensitive columns by default. Confirm bulk mutations with count and failures. Use the shared download dialog for PDF, CSV, Excel (.xlsx), and HTML. Show the applied filters and record counts and let users choose selected rows, filtered results, or the full table scope. Let users adjust the selection inside the dialog.
- Upload: drag/drop plus accessible file picker, allowed format/size, progress, cancel/retry, quarantine/pending/failed/ready states; link GitHub/text alongside files. Explicit final submit distinct from upload. Never show success until server finalizes. Review shows file name, size, attempt and scan status; downloads only if authorized and clean.
- Dialogs/sheets: clear heading and description, focus trap/restore, Escape where safe, confirmation for reject, suspend, revoke, archive or manual corrections. Complex forms use dedicated pages. Do not use toast as only error feedback.
- Progress and metrics: display real numerator/denominator, scope and date range. Zero vs unavailable distinct. Chart empty/loading/error state; legends and accessible table alternative. No fake metrics or fabricated avatars.

## 6. Screen examples to implement from the kit

| Reference page | Screen | Required composition |
|---|---|---|
| 1 | Registration | Stepper, form panel, consent, document upload, draft/continue |
| 2 | Intern dashboard (light) | Blue course, orange tasks, carbon project, lime attendance, next priorities; mobile attendance first |
| 3 | Curriculum | Current topic, week/day navigation, Markdown/code/resources, progress, mark complete |
| 4 | Attendance | Daily check-in, server-confirmed status, schedule, monthly calendar/history, leave/correction |
| 5 | Assignment | Instructions, requirements, deadline, rubric, ZIP/link/text uploader, attempt history |
| 6 | Project workspace (dark) | Milestone list, progress, members, blockers, deliverables, repository links |
| 7 | Mentor review | Review queue, submission detail, files, rubric, marks/feedback, request revision/publish |
| 8 | Admin admissions | Filters, pending applications, preview/detail, approve/reject/request correction |
| 9 | Management analytics | KPI cards, date/course/batch filters, accessible charts, report/export |
| 10 | Intern dashboard (dark) | Same responsive layout as light, theme-aware controls and surfaces |

Where each kit page is built, and which undrawn screens borrow it:

| Kit page | Built at | Undrawn screens that borrow the pattern |
|---|---|---|
| 1 Registration split panel | `/apply`, `/inquiry`, `(auth)/*` via `auth-layout.tsx` | Login, register, password reset, invitation, onboarding stepper |
| 2 / 10 Intern dashboard | `/intern` | Intern assessments, performance, documents, completion (signature cards) |
| 3 Curriculum | `/intern/learning/[id]` | Staff curriculum builder (`/admin/courses/[id]/curriculum`, `/mentor/batches/[id]/curriculum`) |
| 4 Attendance | `/intern/attendance` | Staff attendance ops: lime "Today" card, request queue, heatmap |
| 5 Assignment | `/intern/assignments/[id]` | Staff assignment and assessment editors |
| 6 Project workspace | `/intern/projects/[id]` | Staff project pages, project library cards |
| 7 Mentor review | `/mentor/reviews/[id]`, `/admin/reviews/[id]` | Application review, assessment and project review |
| 8 Admin admissions | `/admin/applications` | Inquiries (with board view), interns (with preview sheet), courses, batches, staff, audit |
| 9 Management analytics | `/management` | Management batches, projects, performance, inquiry funnel, mentor workload, reports |

All other routes inherit these patterns. Build dashboards using actual queries and link every card to the correct filtered detail. In intern learning, do not impose a video-first layout: text, code and resource-based lessons are core. For projects use meaningful milestone progress, not an arbitrary decorative percentage. For mentor/admin keep action queues and tables compact, with larger colour blocks limited to highlights.

## 7. Theme, motion, accessibility and writing

Implement light/dark/system via theme provider; persist preference, avoid flash/mismatched hydration. Use correct logo and token pairings in both themes. Signature blue/orange/carbon/lime cards retain visual identity where contrast passes. Dark theme is not simple inversion. Use 150ms hover/focus, 220ms dialogs/rail/tabs, 300ms progress transitions; easing `cubic-bezier(0.2, 0.8, 0.2, 1)`. CSS transitions sufficient; Motion optional only where useful. Respect `prefers-reduced-motion`. No blocking animation, looping decorations, or layout shifts.

Target WCAG 2.2 AA: 4.5:1 normal text, 3:1 large text and meaningful UI boundaries/focus; semantic headings, landmarks, skip link, visible focus, keyboard navigation, screen-reader labels, live announcements for check-in/upload, non-colour status text. Test keyboard-only flows and zoom 200%, automated axe where practical and manual review. Do not claim compliance based solely on a tool. Automated checks in the repo: `npm run test:visual` (UI-kit screenshots and an axe scan of `/dev/ui`) and `expectNoAxeViolations` from `tests/axe.ts` inside the e2e flows; add it to any new core flow.

Use concise, friendly copy: “Check in for today”, “Continue learning”, “Submit your work”, “You're all caught up”, “We're reviewing your application”. Staff copy should be direct and explicit about consequences. Use consistent terms: applicant, intern, enrollment, batch, curriculum, assignment, project, submission, evaluation. Dates display local batch timezone (default Asia/Kolkata); avoid ambiguous numeric dates. No marketing claims or badges for decorative purposes.

## 8. UI completion gate

For each screen, verify actual authorized data, working navigation/controls, loading/skeleton, empty, no-results, failure/retry, validation, disabled, success, pending, revision and permission-denied as applicable. Capture desktop/mobile light/dark screenshots for core flows. Compare with reference examples; do not mark design done until alignment, responsiveness, readability, visual hierarchy, keyboard use and real actions are verified. Record evidence in implementation status. Never ship a beautiful but nonfunctional mockup.
