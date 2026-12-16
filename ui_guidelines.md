# Gradly | UI/UX implementation guidelines

**Version:** 1.0 · **Brand:** Gradly — Learn. Build. Evolve. · **Style:** Minimal Bento Workspace

## 1. Visual source of truth

Read `references/Gradly_Brand_Kit.pdf` and `references/Gradly_UI_Example_Kit.pdf` before designing any page. Inspect `references/Gradly_Dashboard_Preview.png` and `references/Gradly_UI_Preview.png`. Use the actual assets in `references/assets/`: `design-tokens.json`, `gradly-theme.css`, SVG logo variants and integration README. The screenshots are static concepts with fictional data, not final page dimensions. Extend their visual language to every screen in `project_features.md`; do not copy unrelated BrightPath branding or generate a generic admin template.

The application must look like a cohesive product: neutral canvas, energetic solid-colour signature cards, generous whitespace, compact icon-first navigation, readable typography, clear priorities and purposeful interactions. Intern screens are more expressive; mentor/admin screens prioritize efficient work; management emphasizes analytics. Use restrained blue gradients on compact dashboard introductions, selected navigation, primary actions, and download controls. Keep record surfaces neutral and use Gradly’s four colors as meaningful learning and work accents. Avoid repeated decorative icon tiles and arrows on dashboard metrics. Avoid dense shadows, ornamental animations, random colours or oversized decorative icons.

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

Use dark carbon text on orange/lime; white text on blue/carbon. Never use white normal-sized text on orange or lime. Verify actual contrast including disabled/focus states. Status uses text and optional icon, not colour alone. Reserve brand accents for meaningful actions, not every surface. Charts use approved chart tokens; legends, labels and patterns make meaning accessible.

## 3. Typography, spacing and layout

Satoshi is the production UI typeface (400/500/700); obtain from a legitimate licensed source or use Inter fallback with system sans-serif. JetBrains Mono for code. The PDF uses Lato as specimen fallback only. Do not claim Satoshi is installed until verified. Use optimized font loading; avoid layout shift. Tabular numbers for metrics, scores, dates and timers.

| Text role | Font size / line height | Weight |
|---|---|---|
| Hero | 48 / 56px | 700 |
| Page title | 32 / 40px | 700 |
| Section | 24 / 32px | 700 |
| Card | 20 / 28px | 500 |
| Body | 16 / 24px | 400 |
| Compact/table | 14 / 20px | 400 |
| Caption | 12 / 16px | 500 |

Use 4, 8, 12, 16, 20, 24, 32, 40, 48, 64px spacing. Card radius 16px, control radius 12px, pill radius full. Use 1px subtle borders and minimal elevation. Large forms/tables sit in white or dark card surfaces; avoid nesting cards unnecessarily. Desktop gutter 24–32px, mobile 16px. Keep form fields readable and aligned; prefer max-width prose/form content over full-width long lines.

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

Build shared primitives once with shadcn/Radix and accessible composition, not duplicate buttons/forms per module. Component inventory: AppShell, PageHeader, SectionHeader, Breadcrumbs, EmptyState, ErrorState, Skeleton, StatCard, SignatureCard, StatusBadge, ProgressBar, DateRangeFilter, DataTable, Pagination, FileUpload, ConfirmDialog, FormField, Stepper, AuditTimeline, NotificationList, Search/FilterBar, Tabs, MobileDetailSheet, ThemeToggle. Business-specific components stay in their modules.

- Buttons: primary blue, neutral secondary, outline, ghost, destructive red, accent lime for check-in; orange highlight with carbon text. One main action per section; secondary actions subordinate. Use a subtle blue-tinted glass treatment for download, filter and creation controls. Spinner/pending state prevents double click, but server must also be idempotent. Disabled explains reason where relevant.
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

All other routes inherit these patterns. Build dashboards using actual queries and link every card to the correct filtered detail. In intern learning, do not impose a video-first layout: text, code and resource-based lessons are core. For projects use meaningful milestone progress, not an arbitrary decorative percentage. For mentor/admin keep action queues and tables compact, with larger colour blocks limited to highlights.

## 7. Theme, motion, accessibility and writing

Implement light/dark/system via theme provider; persist preference, avoid flash/mismatched hydration. Use correct logo and token pairings in both themes. Signature blue/orange/carbon/lime cards retain visual identity where contrast passes. Dark theme is not simple inversion. Use 150ms hover/focus, 220ms dialogs/rail/tabs, 300ms progress transitions; easing `cubic-bezier(0.2, 0.8, 0.2, 1)`. CSS transitions sufficient; Motion optional only where useful. Respect `prefers-reduced-motion`. No blocking animation, looping decorations, or layout shifts.

Target WCAG 2.2 AA: 4.5:1 normal text, 3:1 large text and meaningful UI boundaries/focus; semantic headings, landmarks, skip link, visible focus, keyboard navigation, screen-reader labels, live announcements for check-in/upload, non-colour status text. Test keyboard-only flows and zoom 200%, automated axe where practical and manual review. Do not claim compliance based solely on a tool.

Use concise, friendly copy: “Check in for today”, “Continue learning”, “Submit your work”, “You're all caught up”, “We're reviewing your application”. Staff copy should be direct and explicit about consequences. Use consistent terms: applicant, intern, enrollment, batch, curriculum, assignment, project, submission, evaluation. Dates display local batch timezone (default Asia/Kolkata); avoid ambiguous numeric dates. No marketing claims or badges for decorative purposes.

## 8. UI completion gate

For each screen, verify actual authorized data, working navigation/controls, loading/skeleton, empty, no-results, failure/retry, validation, disabled, success, pending, revision and permission-denied as applicable. Capture desktop/mobile light/dark screenshots for core flows. Compare with reference examples; do not mark design done until alignment, responsiveness, readability, visual hierarchy, keyboard use and real actions are verified. Record evidence in implementation status. Never ship a beautiful but nonfunctional mockup.
