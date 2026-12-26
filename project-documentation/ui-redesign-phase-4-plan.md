# UI redesign — Phase 4 plan (finish and harden)

Phases 1–3 (PR #11) delivered the design system, the intern journey and the staff overviews. Phase 4 converts every remaining screen to the Gradly kit, replaces the last legacy patterns, and brings back automated checks so the UI stays consistent.

Visual spec: `references/Ui/` (kit pages 1–10, brand kit), the three design artifacts (admin, management, intern), and `/dev/ui` for the shared components.

## Delivery log

| Package | PR | Notes |
|---|---|---|
| 4.1–4.3 | #12, then #13 into `main` | #12 merged into `codex/gradly-phase-1` after #11 had already merged it into `main`, so #13 carried it over |
| 4.4 Mentor and review | #14 | |
| 4.5 Staff, settings, audit, closure | #15 | |
| 4.6 Public and auth | #16 | The `globals.css` conflict resolution dropped its CSS block; restored in 4.8 |
| 4.7 Intern leftovers | #17 | The `globals.css` conflict resolution dropped its CSS block; restored in 4.8 |
| 4.8 Quality pass and docs | this PR | Route skeletons, in-shell error and 404 pages, contrast fixes, `ui_guidelines.md` v2 |

Open after 4.8: the Satoshi font decision (still Inter), and browser checks of admin-only screens (no demo admin account).

## Where things stand

| Area | Status after PR #11 |
| --- | --- |
| Tokens, shell, logo, buttons, KPI cards, tables, chips, dialogs, charts | Done |
| Intern: overview, learning, attendance, assignments, projects, assessments, performance, documents, completion | Done (attempt form, onboarding, profile, notifications pending) |
| Apply + application steps | Done |
| Admin / mentor / management overviews, admissions lists, management reports | Done |
| Staff editors, curriculum builder, review detail, attendance ops, inquiries board, staff/settings/audit, announcements, closure staff screens, project library | **Old layouts** |
| Public: home, programs, program detail, inquiry, login/register/reset/verify, error pages | **Partly old** |
| Automated tests | **Missing** — `tests/` was deleted in `5a96cfc`; `playwright.config.ts` no longer typechecks |

Legacy patterns still in the code (from a scan of `src/`):

| Pattern | Where it's used most |
| --- | --- |
| `Panel` / `Card` stacks of plain text | `closure/ui.tsx` (15), `projects/workspace.tsx`, `admissions/admin-ui.tsx`, `assessments/staff.tsx` |
| Raw `<label><input type=checkbox>` | `admissions/admin-ui.tsx` (6), `closure/ui.tsx`, `assessments/staff.tsx`, `projects/library.tsx`, `closure/announcement-ui.tsx` |
| Underlined text links used as buttons or nav | `projects/workspace.tsx`, `auth/account-form.tsx`, `mentor/interns/[id]`, `notifications/announcements/[id]` |
| `variant="glass"` (now just grey) | `daily/assignment-ui.tsx`, `daily/ui.tsx`, `assessments/staff.tsx`, `projects/library.tsx` |
| `.surface` boxes | `programs/*`, `assessments/attempt-form.tsx`, `admin/staff`, `settings/form.tsx` |

## Decisions needed before starting

1. **Tests:** restore the deleted `tests/` folder from `c0f2763` and update the selectors, or write a new, smaller suite? *(Recommended: restore and update. CI and `check:push` expect it.)*
2. **Satoshi font:** confirm we have a licence and add the woff2 files to `public/fonts/`, or keep Inter permanently.
3. **Inquiries board:** drag-and-drop between columns, or status buttons on each card (simpler, keyboard-friendly)? *(Recommended: buttons.)*
4. **Intern detail for staff:** side sheet over the directory (artifact) or keep a full page? *(Recommended: sheet for preview, page for editing.)*
5. **Branching:** per `GIT-STANDARD.md`, one issue per branch, so Phase 4 lands as the small PRs below rather than one big one.

## Work packages (one issue + PR each, in order)

### 4.1 Form system and legacy cleanup (foundation)
- Restyle `admissions/fields.tsx` `Text` / `Select` to match `ui/field.tsx`: label, hint, error and required marker, at 12px radius.
- Add `Checkbox`, `RadioGroup` and `Switch` components and replace every raw `<label><input>` (about 25 places).
- Add a `FormSection` (title, description, two-column grid) and a sticky `SaveBar` for long editors.
- Remove the `glass` button variant; replace `Panel` / `Card` with `SectionCard`; turn underlined nav links into `tool-links` or buttons.
- Add the Satoshi font if decision 2 is yes.
- Add a lint rule (or grep check in `scripts/check-files.mjs`) that blocks new hex colours and `variant="glass"` in pages.

### 4.2 Tests back, plus visual baseline
- Restore `tests/` and fix `playwright.config.ts`.
- Update selectors that changed:
  - "Submit this attempt" checkbox → **Submit for review** button;
  - application decision → confirm dialog;
  - "Clear selection" now lives in the bulk bar.
- Add Playwright screenshot tests for `/dev/ui` and one screen per role (light and dark, 1440 and 390 widths).
- Add an axe check on the core flows: check-in, submit assignment, approve application, export report.

### 4.3 Admin operations
- **Course and batch editors:** `FormSection` groups (basics, schedule, capacity, policy) with a sticky save bar. Duplicate and archive actions go through `ConfirmDialog`.
- **Curriculum builder:** modelled on the kit p3 lesson view, with the week/day outline on the left and the lesson editor on the right. Includes a publish dialog that explains that publishing locks the version.
- **Inquiries:** board view (New → Contacted → Interested → Registered → Enrolled → Closed) with a toggle back to the table; follow-up due badges.
- **Intern directory:** row opens a `DetailSheet` with profile, enrollments and attendance. The full page keeps enrollment editing, with history shown as a `Timeline`.
- **Bulk decisions on applications:** move into the table's bulk bar (approve / request revision / reject with confirm).

### 4.4 Mentor and review work
- Review detail exactly per kit p7: submission and files on the left; rubric scoring, marks, feedback and a publish toggle on the right; previous/next submission navigation.
- Attendance operations: a lime "today" card, the request queue with approve/decline, and a batch heatmap (present/late/absent/leave colours from brand kit p15).
- Staff assignment and assessment editors use `FormSection`; the intern allocation picker becomes a searchable checkbox list.
- Fix the "Submissions to review" tile so it counts only attempts that still need review.

### 4.5 Staff, settings, audit, announcements, closure
- **Staff & access:** neutral table, role chips, invite dialog.
- **Settings:** grouped `FormSection`s.
- **Audit log:** filter chips plus a `Timeline` view.
- **Announcements:** composer with audience chips and an attachment drop zone; list as cards.
- **Completion, certificates, documents (staff):**
  - KPI row and a queue of interns ready to complete;
  - issue and revoke through `ConfirmDialog`;
  - template editor with a placeholder palette.
- **Project library:** template cards with a stack/difficulty filter.

### 4.6 Public and auth
- **Home:**
  - hero in the brand style (no gradients);
  - program cards;
  - the "how it works" steps;
  - an inquiry CTA.
- **Programs list and detail:** course cards with duration and stack; the detail page has a sticky apply card.
- **Inquiry form:** kit p1 split layout.
- **Login, register, forgot/reset, verify, staff invitation, 2FA, account security:** a consistent auth card with inline errors and password-strength hints.
- **Pages to restyle:** `not-found`, `error`, `access-denied` and `application/status` (application status becomes a timeline).

### 4.7 Intern leftovers
- **Assessment attempt:** sticky timer bar (turns orange at five minutes left), a question navigator, and autosave status.
- **Onboarding:** stepper (profile → documents → batch joining info).
- **Profile:** `FormSection` layout.
- **Enrollments list:** cards.
- **Notifications:** grouped by day, unread dot, mark-all-read.
- **Mobile pass at 360/390:** bottom tab bar, "More" sheet, and no sideways scrolling on any intern page.

### 4.8 Quality pass and documentation
- Dark mode review of every route.
- Keyboard and focus order check.
- WCAG 2.2 AA contrast check on every brand pair.
- Loading skeletons for each route group; empty, no-results and error states on every list.
- Update `ui_guidelines.md` to v2: 20/12 radius, the component inventory with `/dev/ui` links, and Gradly kit page references.
- Final side-by-side screenshot review against kit pages 1–10 and the artifacts.

## Process for every screen
1. Screenshot the current screen; list the differences from the kit page or artifact.
2. Build only with shared components (no page-level hex, no new one-off CSS unless added to the component layer).
3. Cover the states: loading, empty, no results, error, pending, disabled, permission denied.
4. Check 360 / 768 / 1280 / 1440, light and dark, keyboard only.
5. `npm run check:push` (typecheck plus tests) and lint pass. Before/after screenshots go in the PR description.

## Verification for the phase
- `npm run verify` and `npm run check:push` green; CI green, including the commitlint title check.
- Playwright e2e and screenshot suite passing for intern, mentor, admin (test admin from fixtures, not the real bootstrap account) and management.
- axe: no serious or critical issues on the core flows.
- Every route in `nav-config.ts` reviewed against the kit/artifact and signed off by a human reviewer.

## Order and rough size
4.1 → 4.2 first (they unblock everything and catch regressions); then 4.3, 4.4 and 4.5 in any order, since they touch different modules; 4.6 and 4.7 can run alongside them; 4.8 last.
Rough size: 4.1 ~2 days · 4.2 ~2 days · 4.3 ~3 days · 4.4 ~2 days · 4.5 ~2 days · 4.6 ~2 days · 4.7 ~2 days · 4.8 ~1–2 days.
