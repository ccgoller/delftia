# Delftia Project - WCAG 2.2 Accessibility Documentation

## Summary

This document outlines the accessibility architecture and WCAG 2.2 Level AA/AAA compliance safeguards implemented across The Delftia Project website.

## Key Accessibility Features

### 1. Form Control & Interactive Labeling (WCAG 1.3.1, 2.5.3, 3.3.2, 4.1.2)
- All dashboard controls (`#growth-chart-year`, `#dashboard-search`, `#publications-chart-sort`, `#genomes-chart-sort`, `#genomes-sort`) and genome comparison controls (`#genome-first-filter`, `#genome-first`, `#genome-second-filter`, `#genome-second`) use explicit, visible `<label for="...">` elements so visible labels match accessible names (WCAG 2.5.3 Label in Name).
- Interactive Knowledge Checks use semantic `<fieldset>` and `<legend>` elements for each question (with floated `<legend class="kc-legend">` inside a `flow-root` container so multi-line questions stay cleanly inside their card rectangles), `<label>`-wrapped radio buttons with minimum 44px touch targets (WCAG 2.5.8), and `role="status" aria-live="polite"` regions for immediate answer feedback and score announcements.
- Progressive enhancement ensures Knowledge Checks remain fully usable without JavaScript via native `<details class="kc-answer-key">` disclosures.

### 2. Navigation, Bypass Blocks & Landmarks (WCAG 1.3.1, 2.4.1, 2.4.4, 3.2.3)
- A single high-contrast skip link (`.skip-link` -> `#quarto-document-content`) uses dark umber (`#1a1410`) with white text (`18.2:1` contrast) and a visible focus ring.
- Primary header navigation (`aria-label="Primary"`), the `Research` dropdown menu (`#1a1410` dark umber with cream/gold text), and single-row desktop/tablet footer links (`role="navigation" aria-label="Footer"`) follow a consistent site-wide order (`Home, Atlas, Learn, Research, Student Projects, Publications, People, About, Delftia Project on GitHub`) across every page (WCAG 3.2.3 Consistent Navigation).
- Footer navigation links enforce at least `28px` touch targets (WCAG 2.5.8 Target Size) and combine gold color with an underline indicator for the active page (`aria-current="page"`, WCAG 1.4.1).
- Active primary navigation links combine font-weight emphasis with a non-color border indicator (gold bottom rule on desktop, left bar on mobile) so current-page location never relies on color alone (WCAG 1.4.1).
- Mobile navigation toggle removes Quarto's non-standard `role="menu"` attribute (`aria-allowed-role`) and uses a minimum `44px` touch target alongside Atlas chapter jump controls (WCAG 2.5.8).
- The GitHub footer icon link includes `<span class="visually-hidden">Delftia Project on GitHub</span>` while marking the decorative `<svg>` with `aria-hidden="true"`.
- Major content sections (`discover-delftia`, `knowledge-check`, `site-sources`, `selected-genome-comparison`, `genome-comparison-table`) use semantic landmarks, `aria-labelledby`, or `aria-label`, and all 9 primary pages maintain a continuous heading hierarchy without skipped levels.
- The RevealJS presentation (`delftia-in-big-numbers.html`) preserves pinch/browser zoom (`user-scalable=yes`), provides `alt` text for the slide logo, and gives the slide menu toggle an accessible name.

### 3. Visual Presentation, Contrast & Focus (WCAG 1.4.1, 1.4.3, 1.4.11, 2.4.7)
- **Non-color link cues (WCAG 1.4.1)**: Inline links across main content (including the homepage) and active footer links are underlined so links never rely on color alone.
- **Non-color feedback cues (WCAG 1.4.1)**: Knowledge Check feedback pairs clear text verdicts (`✓ Correct!` / `✗ Not quite`) with borders and AAA-contrast surface colors.
- **Data tables in both themes**: Genome comparison tables explicitly override Quarto's `.page-columns .column-page table` background and map Bootstrap table tokens (`--bs-table-bg`, `--bs-table-color`, `--bs-table-border-color`) to the active light or dark surface palette so cells and captions remain high-contrast in both themes.
- **Universal focus indicators (WCAG 2.4.7)**: `:focus-visible` renders a `3px` high-contrast focus ring (`--delftia-focus`: `#0055B8` in light mode, `#FFDA73` in dark mode) across all interactive controls on every page.
- **High-contrast / Forced Colors**: `@media (forced-colors: active)` preserves visible borders on interactive quiz states.
- **Reduced Motion & Motion Toggle**: `@media (prefers-reduced-motion: reduce)` and the persistent header `Motion: On/Off` control disable decorative hero/toolbar animations and smooth scrolling.
- **Reading Focus Mode**: Available from the header without expanding mobile navigation; enforces single-column reading layout, `1.125rem` font size, generous line height (`1.85`), and persists via `localStorage` with `aria-pressed` state.

## Color Contrast Verification

### Light Mode
- **Body text**: `#1a1208` on `#ffffff` (`19:1`, WCAG AAA)
- **Links**: `#704A1F` on `#ffffff` (`7.81:1`, WCAG AAA)
- **Link hover**: `#5A3A15` on `#ffffff` (`10.24:1`, WCAG AAA)
- **Knowledge Check correct feedback**: `#13381F` on `#EEF7F0` (`>12:1`, WCAG AAA)
- **Knowledge Check incorrect feedback**: `#4A1212` on `#FDF1EE` (`>12:1`, WCAG AAA)

### Dark Mode
- **Body text**: `#F5E6D3` on `#0F0D0A` (`17.8:1`, WCAG AAA)
- **Links**: `#F4A854` on `#0F0D0A` (`12.3:1`, WCAG AAA)
- **Link hover**: `#FCE4C3` on `#0F0D0A` (`17.6:1`, WCAG AAA)
- **Knowledge Check correct feedback**: `#E6F9ED` on `#14261B` (`>13:1`, WCAG AAA)
- **Knowledge Check incorrect feedback**: `#FDECEC` on `#2E1616` (`>13:1`, WCAG AAA)

## Automated Testing

Run `quarto render && npm test` to execute the Playwright + `@axe-core/playwright` suite covering:
- `tests/accessibility-wcag.spec.js`: WCAG 2.2 checks, axe color-contrast scans in light and dark modes, heading hierarchy, labels, skip link, and focus visibility.
- `tests/pages.spec.js`: Interactive discovery cards, dashboard feeds/charts, presentation slides, people page, and Knowledge Check interactions (with and without JavaScript).
- `tests/genome-comparison.spec.js`: Live NCBI Datasets genome filtering, comparison table accessibility, and error recovery.
- `tests/styles.spec.js`: Theme switching, system preference fallback, reading focus mode, responsive reflow, and visual regression snapshots.

## References

- [WCAG 2.2 Quick Reference](https://www.w3.org/WAI/WCAG22/quickref/)
- [WAI-ARIA Authoring Practices Guide](https://www.w3.org/WAI/ARIA/apg/)
- [Axe DevTools](https://www.deque.com/axe/devtools/)
