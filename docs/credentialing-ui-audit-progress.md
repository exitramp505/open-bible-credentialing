# Credentialing UI audit recovery log

Updated: 2026-11-04. Tracking issue: #92. Integration target: existing PR #91 (keep open/unmerged).

## Baseline and boundaries
- Read issue #92 in full; verified PR #91 OPEN and unmerged at `a5ee525758242f7155e27543b1b59f36060e121d`.
- PR branch: `feat/orientation-how-we-function-quizzes-20261103`.
- Recovery branch: `work/credentialing-ui-polish-20261104`, created from that exact head.
- No production publishing, migrations, applicant-record changes, or force pushes.
- Preserve cream outer background, white working surfaces, clear next action, five-phase model, compact Tools dropdown, permissions and note drafts.

## Stage status
- Recovery checkpoint: saved to GitHub before browsing/coding.
- A inventory/authenticated audit: not started.
- B shared visual system: not started.
- C staff workflows: not started.
- D regression/visual QA/integration: not started.

## Evidence and changes
- Pages/screenshots inspected: none.
- Concrete UI defects: not yet assessed.
- Files touched: this progress document only.
- Tests/build/visual QA: not run; no implementation changes.
- Netlify branch build configuration: not yet confirmed. Use `[skip netlify]` for recovery-only commits; inspect configuration before repeated pushes. No new preview deployment requested.

## Next exact actions
1. Fetch recovery branch locally; inspect repository instructions and confirm clean working tree/current PR head before changes.
2. Confirm Netlify ordinary-branch build policy without changing project configuration.
3. Inspect shared styling/components, then one planned read-only authenticated walkthrough covering dashboard, applicant identity/next action, phases, documents, orientation/doctrine/interviews, notes/tools, settings and responsive/error states. Do not save forms or mutate records.
4. Record specific findings and coverage here and in issue #92; commit/push Stage A before extensive implementation.
5. Implement shared system then workflow refinements in coherent stages. For each stage update this file with files, checks/results and remaining gaps and push durable recovery commits.
6. Run appropriate tests/build and visual QA. Recheck PR head for concurrent changes; integrate only stable reviewed changes into PR #91 with as few pushes as practical. Leave PR open and production unchanged.

## Resume protocol
Read issue #92 and this file on the remote recovery branch. Inspect commit history since baseline and local status. Continue only incomplete stages. Never interpret source inspection or synthetic fixtures as authenticated visual verification. Record latest checkpoint SHA in the issue after each stage; do not include applicant personal data or secrets in audit artifacts.

## Stage A — inspected (2026-11-04)
Authenticated baseline PR preview reviewed in the in-app browser after user sign-in: staff dashboard; supplied Test applicant identity/overview; Tools; submitted application expansion; uploads list; notes empty state; recent decisions; management actions (not invoked); interview packet prerequisites/versions (no build/delete); learning/orientation; doctrine panel; settings profile/navigation. Desktop screenshots inspected in chat, not committed because they contain private applicant data. Phone settings measured at 390px: document width 390px (no overflow). Additional responsive measurements and post-change visual QA remain.

Confirmed Netlify settings via read-only CLI: site 6fab1d90-59ce-4a7d-ae3d-157cd049def7, production repo_branch main, allowed_branches [main]. Recovery branch is outside allowlist; retain [skip netlify] on checkpoints. No settings changed.

### Prioritized findings
1. Dashboard tabs are a single non-wrapping inline-flex group; known 320px overflow documented by existing browser suite. Search/region filters lack explicit accessible labels and selected status is visual-only. Empty search offers no recovery action; refresh lacks busy feedback.
2. Applicant overview places the high-contrast tracker before the action queue. Prioritize actual assigned work; quiet tracker and redundant status decoration. Preserve all five phases and compact Tools.
3. Settings load catch leaves staff undefined, hiding errors behind perpetual loading. Applicant page has the same failure if staff context fails before it is set. Dashboard can misreport a request failure as lack of access.
4. Submitted application dates render as tel links (observed in DOB and signed date): permissive number inference in StaffResponseView. Restrict phone links to explicitly phone-labelled fields, including nested values.
5. Staff paper surfaces already exist but tokens are applicant-file-only; dashboard next-step band and controls retain cream. Extend one staff-scoped white/slate foundation to dashboard/settings; improve focus, wrapping, reading density and touch targets without altering global outer canvas.
6. Settings phone nav stacks seven large entries before content. Replace with compact labelled section select on narrow screens; preserve role-filtered availability and desktop navigation.
7. Orientation: baseline shows all 9 completed but individual detail unavailable until prior migration activation. Doctrine says no open attempt despite aggregate completion. Record as existing data/activation limits; do not apply migrations or invent verification.
8. Tools correctly preserve on-demand notes/history/manage and permission gating; retain behavior. Interview builder has actionable prerequisites and existing versions; build/delete controls deliberately untested against live records.

### Next implementation / verification
Stage B: reusable staff surface/focus/responsive styling in existing stylesheet; quiet tracker and readable settings. Stage C: dashboard labels/filter reset/refresh, action ordering, explicit loading errors, field-aware contact links, mobile settings selector. Stage D: existing regression suite/build; isolated local fixture review for desktop/tablet/phone and interaction/error states, plus one consolidated PR preview signed-in QA. Preserve live data. No implementation tests or post-change QA yet.

## Stage B — changes staged, build passed
Shared staff-only white/slate surfaces now cover dashboard and settings while the cream dotted outer canvas remains intact. Dashboard filters wrap into a two-column grid on phones; cards use calmer borders, neutral next-step bands and stronger staff-action buttons. Trackers use neutral current-phase styling so amber is reserved for work requiring attention. Applicant review surfaces inherit white paper, larger evidence disclosure targets, restrained phase spacing, and responsive group headers. Existing global applicant/public tokens and all action handlers unchanged.
Files: apps/web/src/styles.css; apps/web/src/staff/staff-applicant-overview.css. `npm run build` PASS (existing >500kB bundle warning). Visual QA pending until workflow pass is available locally; no claim of completed visual verification. Mobile selector styles prepared but desktop nav remains visible until selector implementation in Stage C.
Next: implement Stage C recorded fixes; run regressions and local read-only visual checks before integrating.

## Stage C — changes staged, tests passed
Workflow implementation: dashboard accessible labelled search/region/status selection, result counts, recoverable empty filters and busy refresh; applicant action queue before tracker; settings mobile section selector with same role permissions and current-page semantics; explicit initial request errors/retry for staff list/file/settings; phone links require phone-labelled fields (including nested response keys), so dates/IDs stay plain; five-phase list exposes current/completed state to assistive technology. All notes/management/verification handlers remain unchanged.
Checks: all 503 existing tests PASS; production build PASS (existing large bundle warning). Added isolated staff fixture for actual components with synthetic read-only service, no credentials and writes rejected; visual inspection next. Files touched: LiveStaffHome.tsx, StaffApplicantPage.tsx, StaffSettings.tsx, CredentialingPhaseTrack.tsx, StaffResponseView.tsx, styles.css, tests/browser/staff-fixture/*.
Next: launch `npx vite --config tests/browser/staff-fixture/vite.config.mjs`, inspect /staff, /staff/sample, /settings, /responses at 320/390/768/1024/desktop; exercise search/status/reset, Tools keyboard/drafts and error state (?state=error). After local review, recheck PR head and integrate once; verify signed-in preview without writes.

## Stage D: QA recovery checkpoint (November 4)
Work reported that all 503 tests and the production build passed. Its read-only fixture browser review covered widths 320–1440 pixels, filter reset and status switching, Tools Escape/focus, preserved notes drafts, mobile settings, and phone links versus plain-text dates and IDs. No overflow was found in tested views.

Work hit its usage limit before final screenshot evidence, initial-error/limited-role review, and integration. The synthetic fixture checks are not a replacement for an authenticated PR-preview review. No production deployment, applicant writes or database changes were made.

Next: integrate the seven modified source files and four fixture files into existing PR #91 in one commit; confirm new GitHub CI and Netlify preview, then perform final authenticated visual QA when available. Keep PR open.
