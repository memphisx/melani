# Contributing to Melani

Read the [setup instructions](README.md#run) and [release checklist](REVIEW.md). Use the pinned Node version. Install dependencies in both the Electron subproject and repository root. Keep package tokens out of commits and logs.

Keep Markdown portable. Shared editing and export logic belongs in src/services. Native capabilities go through src-shared/host-api.ts and the Electron adapter. Preserve the browser fallback and existing Etesian controls. Check dark and light mode, document tabs, page layouts, keyboard navigation and phone widths.

## Before submitting

- Run `npm run typecheck`, `npm run check:boundary` and `npm test`.
- Build both editions with `npm run build -- --skip-pkg` and `npm run build:web`. Install matching Playwright engines using `npx playwright install chromium firefox webkit`.
- Run `npm run test:editor` and `npx playwright test -c playwright.compat.config.ts`. The default local editor suite uses installed Chrome. Set CI=true for Playwright Chromium. Use synthetic content and temporary profiles.
- Run `npm run test:visual` against the built SPA. It compares four images against the README captures with a 0.2% pixel budget. Review differences in test-results/visual. Fonts vary by platform, so compare on the same system. Regenerate with `node scripts/screenshots.mjs` only after reviewing intentional changes.
- For export changes use the [Office checks](docs/compatibility.md). For a native package built for the host architecture, run `node scripts/smoke-package.mjs`. The smoke test uses an isolated profile and temporary Unicode filename. It exercises the packaged executable, not the installer.
- Cover database migrations with populated older schemas. Include a rollback or conflicting-write test for new persistence paths. Do not use personal documents for fixtures.

Use Conventional Commits. A feature or fix on the release branches can trigger automated packaging and publication. Keep test builds local with `--publish never`. Contributions use AGPL-3.0-only.
