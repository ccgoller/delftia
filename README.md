# The Delftia Project

[![Deploy](https://github.com/ccgoller/delftia/actions/workflows/deploy.yml/badge.svg)](https://github.com/ccgoller/delftia/actions/workflows/deploy.yml)
[![Browser checks](https://github.com/ccgoller/delftia/actions/workflows/browser-checks.yml/badge.svg)](https://github.com/ccgoller/delftia/actions/workflows/browser-checks.yml)

Source for [delftia.org](https://delftia.org/), a website exploring the biology and applications of *Delftia acidovorans* through undergraduate research, citizen science, and community collaboration.

## Features

- **Atlas**: interactive overview of *Delftia* genomics, capabilities, and distribution
- **Learn**: glossary and knowledge checks with progressive enhancement
- **Genome comparison dashboard** and a RevealJS presentation, *Delftia in Big Numbers*
- **Research, student projects, publications, and people** pages
- Light/dark themes, reading focus mode, and a motion toggle
- WCAG 2.2 AA/AAA accessibility safeguards (see [ACCESSIBILITY.md](ACCESSIBILITY.md))

## Getting started

Prerequisites: [Quarto](https://quarto.org/) and [Node.js](https://nodejs.org/).

```bash
quarto render      # build the site into _site/
quarto preview     # live-reload local preview
```

## Testing

Playwright runs visual (light/dark screenshot) and axe accessibility checks.

```bash
npm ci
npx playwright install --with-deps
npm test               # run checks against the rendered site
npm run test:update    # refresh visual baselines after intentional UI changes
```

Render the site with `quarto render` before running the tests. The same checks run on pull requests and before each deployment.

## Project structure

| Path | Purpose |
| --- | --- |
| `*.qmd` | Site pages (Quarto) |
| `_quarto.yml` | Site, navigation, and format configuration |
| `styles.css`, `theme.scss`, `presentation.css` | Styling and theme tokens |
| `*.js` | Client-side behavior (glossary, quizzes, genome comparison, site tools) |
| `images/` | Site images |
| `tests/` | Playwright specs and screenshot baselines |
| `.github/workflows/` | CI and GitHub Pages deployment |

## Contributing

Issues and pull requests are welcome at [github.com/ccgoller/delftia/issues](https://github.com/ccgoller/delftia/issues). Please keep changes accessible: use the documented color tokens and visible labels, and make sure the browser checks pass.
