# Open Bible Credentialing — UI & Design System

**Status:** Credentialing-specific application of the Open Bible/CMC shared design language
**Last updated:** 2026-10-23

**Upstream design authority:** [CMC Pathway STYLE-GUIDE.md](https://github.com/exitramp505/CMC-Pathway/blob/main/STYLE-GUIDE.md) and [CMC token foundation](https://github.com/exitramp505/CMC-Pathway/blob/main/styles/01-design-foundation.css), at CMC reference commit `920c8fce7701d1ba4b74a9d7196e112406ae2d28`.

The shared design language is **warm sand + slate + amber + calm progress accents**, with Montserrat. **Credentialing-specific palette exception (October 23, 2026):** The owner wants a grounded, **forest green for genuine completion and success**, but does **not** want CMC's mint/teal. Credentialing uses forest green with pale warm-olive surfaces for complete/successful items and neutral warm stone for non-success accents. Amber signals the next action or selection; slate provides structure. CMC Pathway itself is unchanged. CMC is the source of truth for platform color, type, spacing, control sizes, focus and component behaviors. Credentialing should maintain its own Open Bible East wordmark, information architecture and process-specific layouts; do not copy CMC's page structure just to match visually.

Credentialing imports the shared CMC tokens from `apps/web/src/cmc-design-tokens.css`. Existing `--obe-*` names in `styles.css` are semantic aliases; the legacy `--obe-sage` name resolves to **neutral warm stone**, not mint. Actual completion states use `--obe-complete` (`#356441`), `--obe-complete-soft`, `--obe-complete-border`, and `--obe-complete-on-dark`. `--obe-ok` aliases forest green. **Do not sync CMC's mint/teal colors into Credentialing.** Typography, spacing, radii and the remaining colors stay aligned. When CMC's canonical tokens change, synchronize that one file and verify `tests/platform-design-contract.test.js` before publishing. This is a manually synchronized token contract, **not** an automatic shared package.

This document keeps the interface visually coherent as features are added by different developers or AI coding sessions.

## Design character

The interface should feel calm, trustworthy, administrative without feeling bureaucratic, Open Bible branded without excessive decoration, readable on iPad and desktop, and simple at the list level with detail revealed only after opening a person or task.

Avoid dashboard clutter, excessive cards inside cards, and a separate top-level tab for every workflow.

## Progressive disclosure

**Just because information can be shown does not mean it should be shown.** Start with only what helps a person complete their current task; place secondary information behind an intentional “View activity” or details action.

- After a successful action, show one short confirmation, not repeated explanations of the same status.
- In applicant trackers, show name, meaningful status and the next available action. Exact timestamps, reminder counts and audit history are secondary.
- In reference forms, show one section heading, essential questions and a compact progress indicator. Do not repeat the section number, instructions and confidentiality language in multiple places.
- Keep meaningful safeguards visible: confidentiality, unsaved-work warnings and irreversible submission. Keep validation, data and 48-hour reminder enforcement unchanged.
- Favor readable type and generous touch targets over squeezing more metadata into a screen.
- The applicant home uses one thin progress indicator for applicant-owned actions and one concise Up next row, never a second status dashboard.
- Applicant submissions count toward applicant progress without claiming staff approvals are finished. Externally verified steps that cannot self-complete do not artificially depress the percentage.
- Default to the active category expanded and applicant-complete categories collapsed; allow applicants to reopen any section, remembering manual choices for the browser visit. A newly completed section collapses upon return, not while the person is filling out a task.



## Typography

Primary UI font:

Montserrat, Arial, system-ui, sans-serif

Use the shared CSS type tokens in apps/web/src/styles.css. Do not introduce arbitrary one-off pixel sizes for normal UI text.

Approved UI scale:

| Token | Purpose |
| --- | --- |
| --obe-type-micro | compact metadata / status microcopy |
| --obe-type-label | labels, eyebrow text, compact status |
| --obe-type-caption | supporting metadata |
| --obe-type-body-sm | controls, dense administrative text |
| --obe-type-body | normal content |
| --obe-type-body-lg | lead copy |
| --obe-type-title-sm | card / small section title |
| --obe-type-title | section title |
| --obe-type-section | major page section |
| --obe-type-page | page heading |

Normal UI should use the scale rather than one-off literal pixel values.

The printable credential packet is an exception. Print CSS may use point sizes because it is a document-output context rather than the application UI.

## Hierarchy

### Page
- one clear page heading
- short supporting explanation
- avoid multiple competing hero treatments

### Applicant list
- compact applicant card
- list-level identity stays to name, Region, and District once assigned
- labeled five-stage pathway rather than an unlabeled progress bar
- completed, current, and upcoming phases are visually distinct and text-labeled
- explicit action ownership; use **Waiting on us** when Open Bible staff owns the next move
- current workflow status
- one Do next action
- click card to open dedicated file

### Applicant file
- dedicated page
- five subtle phases, with completed phases clearly stronger than upcoming phases
- every credentialing requirement remains visible
- task details expand in place
- **Do next** expands to show brief guidance and a second action button that opens the exact task
- staff-owned next actions receive a restrained but stronger attention treatment
- submitted form responses use a distinct form-response treatment rather than reading like ordinary page copy
- conditional requirements show Not required rather than disappearing
- notes remain attached to the file

### Settings
One Settings destination. Internal sections are preferable to extra top navigation items.

## Color

Match the canonical CMC palette through `--obe-*` aliases:

| Shared CMC token | Credentialing alias | Role |
| --- | --- | --- |
| `--cmcInk` `#151616` | `--obe-ink` | Main body text, primary-button text |
| `--cmcSlate` `#293d48` | `--obe-navy` | Navigation, headers, strong pathway panels |
| `--cmcSlate2` `#20323b` | `--obe-navy-2` | Depth and dark structure |
| `--cmcSand` `#fbf0de` | `--obe-cream` | Warm dotted page background |
| `--cmcPaper` `#fffaf1` | `--obe-paper` | Cards, forms, reading surfaces |
| `--cmcEmber` `#ea9f43` | `--obe-gold` | Primary controls, attention borders, accents |
| `--cmcEmberText` `#935312` | `--obe-gold-text` | Readable amber-toned text on light panels |
| Credentialing-only `--cmcSage` `#b7a78a` | `--obe-sage` | Warm-stone neutral accent (not the complete/success indicator) |
| Credentialing-only `--cmcSageText` `#51493c` | no completion alias | Warm-stone ink for non-success treatments |
| Credentialing-only forest green `#356441` | `--obe-complete`, `--obe-ok` | **Completed and successful only**: checkmarks, badges, finished steps, fulfilled progress |
| Warm olive-cream `#f0f3e9` | `--obe-complete-soft` | Quiet success notices and completed badge backgrounds |
| Earthy green border `#b8cbb2` | `--obe-complete-border` | Restrained borders around completed states |
| Soft fern `#b9d5aa` | `--obe-complete-on-dark` | Completed-step labels on dark slate backgrounds |
| `--cmcTextMuted` `#607078` | `--obe-muted` | Supporting text |

**Primary buttons use ember/amber with dark ink text**, including hover/focus. Green completed circles use **paper text** on dark forest green; completed labels use dark forest green on light paper/olive-cream (at least 6:1 contrast). Amber, not green, distinguishes selected choices and current steps. Never use bright amber as tiny text on light cards; use `--obe-gold-text`. Slate is a structural color rather than the default button color. Errors remain red and include textual guidance. Do not add independent palettes inside pathway, staff or form CSS.


### Success color boundaries

Use green only when something is **done, received, sent successfully, approved, or otherwise confirmed**. Show a word or checkmark as well; never communicate state through color alone. Prefer a small green check/badge or one quiet success banner over a large green card. Use slate for upcoming items and amber for current actions, hover/focus, selected form answers and timed-work indicators. Keep the existing warm stone for non-success decorative accents. **Never introduce mint, teal, aqua or fluorescent greens.** This applies to applicant screens, staff steps, references and notification banners.

Contrast verification for Credentialing: forest green `#356441` on paper `#fffaf1` ≈ **6.6:1**, forest green on soft cream `#f0f3e9` ≈ **6.1:1**, paper on forest green ≈ **6.6:1**, and soft fern `#b9d5aa` on slate `#293d48` ≈ **7.1:1**.

## Spacing

Use the shared --obe-space-* tokens when adding new layouts.

Prefer breathing room and progressive disclosure over shrinking fonts to fit more information.

## Cards

CMC standard controls have a 13px radius, ordinary paper cards use a 24px radius, and large hero panels may use 32px. Shared Credentialing controls/cards use `--obe-radius-control` and `--obe-radius-card`, rather than arbitrary values.

Cards represent a meaningful applicant, settings section, packet, or secure workflow. Do not nest multiple visual card treatments unnecessarily. Reserve the dark slate focus panel for a genuinely important next step or progress moment, rather than every card.

Do not change printable credential-packet layouts or confidential background-check access boundaries merely to align the screen palette.

## Status

Status should be understandable without color alone.

Good examples:

- Complete — forest-green check or label plus text; subdued warm-olive background where useful
- Action required
- Waiting on applicant
- Not required
- External / manual verification

Avoid ambiguous labels such as only a colored dot.

For ownership/attention, prefer plain-language labels such as **Waiting on us** and **Waiting on applicant**. Color may reinforce the state but must not carry the meaning by itself.

## Responsive behavior

CMC's shared viewport checks now apply: 320–390px phone, 430px large phone, 768–820px tablet/iPad, 1024px laptop, 1440px desktop, 200% zoom, keyboard navigation and reduced-motion. iPad remains a first-class target.

At narrower widths:

- stack rather than shrink important text; 16px minimum for inputs and reading
- let status pills move below titles
- keep buttons and navigation targets at least 44×44px
- provide a focus-visible 2px warm amber outline, and a keyboard skip-to-content link
- do not make administrative forms rely on hover
- use dark ink on amber/warm-stone fills to retain readable contrast
- preserve purpose-built form, packet, and pathway layouts rather than force a CMC page clone


## Shared platform styling process

1. Read the canonical CMC [STYLE-GUIDE.md](https://github.com/exitramp505/CMC-Pathway/blob/main/STYLE-GUIDE.md) before changing UI styles.
2. Use `apps/web/src/cmc-design-tokens.css` for the exact canonical values and `--obe-*` aliases in `apps/web/src/styles.css` for Credentialing's semantic roles.
3. Reuse shared `.btn`, `.btn-primary`, `.btn-secondary`, `.card`, `.surface`, `.page-shell`, and form patterns. Do not introduce another app-specific theme.
4. Maintain keyboard focus, semantic labels, readable progress, and minimum tap target dimensions.
5. Run `npm test` (including `platform-design-contract.test.js`), `npm run build`, and compare public, applicant, and staff screens at the CMC viewport widths in a preview.
6. If CMC's palette/type scale changes, consciously sync the token file and its tests. Do not silently turn Credentialing into an independent variation.

## Product continuity

When adding a new UI pattern, ask:

1. Can this fit inside the existing applicant file or Settings model?
2. Does it need a new visual component, or can an existing pattern be reused?
3. Does it introduce a new font size, color, or spacing value unnecessarily?
4. Does it make the interface busier at the top level?
5. Is the same action appearing in multiple competing places?

If the answer suggests fragmentation, simplify before merging.


## Page width and flow

Use purposeful content widths rather than letting every page fill the same container.

- **Auth / single-purpose page:** approximately 560–680px content measure.
- **Long applicant form:** approximately 820–900px.
- **Standard content page:** approximately 1040–1120px.
- **Staff workspace / settings / packet:** up to 1180–1220px when the information genuinely benefits from width.

A page should normally flow in this order:

1. page header / identity
2. supporting lead copy
3. notice or status, if needed
4. primary content sections
5. final action / return path

Avoid scattering unrelated buttons above and below the same content unless the workflow needs both.

## Heading hierarchy

Use semantic heading elements and shared tokens.

- **H1:** one per page; page identity.
- **H2:** major section within the page or a primary card title.
- **H3:** subsection inside an H2 section.
- Labels/eyebrows are metadata, not substitutes for headings.

Do not use a visually large paragraph or a stat class to imitate a heading.

## Vertical rhythm

Prefer shared spacing tokens.

- Page header to first content section: space-5 or space-6.
- Between major sections/cards: space-4.
- Inside a card: space-3 to space-4.
- Label to heading: space-1.
- Heading to supporting copy: space-2.
- Supporting copy to controls: space-3 or space-4.

Do not use scattered inline margin styles to create page rhythm. Add or reuse a semantic class.

## Forms

Long forms should feel like a sequence of understandable sections rather than one uninterrupted sheet.

- keep labels close to their control
- use one consistent field spacing
- use helper copy below the related control
- keep Back / Continue / Submit actions together
- make checkboxes and radio choices comfortable tap targets
- keep select/drop-down controls visually comparable in height to text inputs; they may be slightly shorter, but never use the browser-native thin treatment
- use shared option lists for repeated standardized fields such as countries
- do not let very long text fields stretch unnecessarily wide

## Authentication screens

Sign in, invitation, password setup, and account-recovery screens should use the same narrow centered shell and card treatment. They should feel like one security/account experience.


## Implementation convention

Active routed pages should use shared semantic classes from the design system instead of component-local inline layout styling.

For normal routed UI:

- do not use React `style={{ ... }}` for spacing, typography, widths, or layout
- do not use inline `fontSize` values
- do not introduce literal pixel `font-size` declarations in application CSS
- add or reuse a semantic class when a layout pattern is needed
- update this guide if a genuinely new reusable pattern is introduced

Exceptions should be rare and tied to output behavior that cannot reasonably be represented by the shared UI system.

## Public welcome page

The public welcome route (/) is for prospective applicants. It should focus on one
clear action: **Begin Getting Acquainted**. Keep the lead copy to a short paragraph,
with the applicant's action visually primary and a quiet sign-in link for returning
users. Staff discover their workspace after signing in, not through promotional cards.

The optional "What happens after I get started?" section belongs below the main
welcome area. Keep it collapsed by default and present the pathway as plain,
non-clickable ordered text, never buttons or a second set of calls to action.

## Applicant task patterns

Applicant routes use the scoped `applicant-experience.css` layer with the same CMC
aliases; staff and public pages retain their existing layout. Use
`ApplicantPageHeader` for a single heading, a brief introduction, and the pathway
return link (omit that link on authentication screens). Use `ApplicantFeedback`
for announced inline errors and confirmations. Keep optional guidance in native
`details` disclosures. Existing form and card primitives remain authoritative.

`ApplicantStepNavigation` provides a labelled desktop list and a phone/iPad select.
Learning pages expose it inside a collapsed section outline. Doctrine keeps it
visible: at most five objective items per section, then one essay topic per section,
followed by expandable final review. Navigation must never remount the assessment,
reset the server deadline, discard pending answer saves, or change question objects.
The timer, responses, and submission/expiry logic stay in `DoctrineAssessment`.
The assessment navigation helper only groups the original question objects.

Use amber for the next action, restrained forest green plus a text label for completed work, and slate
for structure. Uploaded documents use secondary replacement controls; reference
status, reminder history and replacement controls remain progressively disclosed.
Do not reintroduce dashboard percentages or a second learning statistics panel.

## Our Statements responses

Each of the five readings in **Our Statements** now asks for a brief applicant reflection and offers an optional question/concern field. Drafts autosave; a substantive response is required before a new completion. These are learning responses, **not** substitutes for the formal affirmations in the ministerial application. Region-scoped credentialing administrators may read the responses in the applicant file; unrelated users may not. Generic noninteractive 'I am ready to begin' acknowledgement cards should not appear in learning pages.
