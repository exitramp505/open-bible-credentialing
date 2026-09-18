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
- segmented progress bar
- current phase/status
- one Do next action
- click card to open dedicated file

### Applicant file
- dedicated page
- five subtle phases
- every credentialing requirement remains visible
- task details expand in place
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
