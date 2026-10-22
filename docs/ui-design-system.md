# Open Bible Credentialing — UI & Design System

**Status:** Current interface guidance  
**Last updated:** 2026-09-18

This document keeps the interface visually coherent as features are added by different developers or AI coding sessions.

## Design character

The interface should feel calm, trustworthy, administrative without feeling bureaucratic, Open Bible branded without excessive decoration, readable on iPad and desktop, and simple at the list level with detail revealed only after opening a person or task.

Avoid dashboard clutter, excessive cards inside cards, and a separate top-level tab for every workflow.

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

Use the existing Open Bible variables in styles.css.

- Navy = authority / primary action / active structure
- Gold = emphasis / current attention
- Green = completed / successful
- Muted gray-blue = secondary information
- Cream = warm background/supporting emphasis

Do not add new colors casually. Prefer semantic reuse.

## Spacing

Use the shared --obe-space-* tokens when adding new layouts.

Prefer breathing room and progressive disclosure over shrinking fonts to fit more information.

## Cards

Cards should represent a meaningful object such as an applicant, settings section, packet, or discrete secure workflow.

Do not nest multiple visual card treatments unless the hierarchy genuinely requires it.

## Status

Status should be understandable without color alone.

Good examples:

- Complete
- Action required
- Waiting on applicant
- Not required
- External / manual verification

Avoid ambiguous labels such as only a colored dot.

For ownership/attention, prefer plain-language labels such as **Waiting on us** and **Waiting on applicant**. Color may reinforce the state but must not carry the meaning by itself.

## Responsive behavior

iPad is a first-class target.

At narrower widths:

- stack rather than shrink important text
- let status pills move below titles
- keep buttons tappable
- do not make administrative forms rely on hover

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
