---
id: eng-dash-readme
title: web-dashboard README
type: code
group: eng
matter: REPO-DASH
date: 2026-11-04
author: Morwenna Tighe
filename: web-dashboard/README.md
version: main@915f250
label: SYNTHETIC DEMO DATA
---
README for the repository `web-dashboard`. This is the browser application that customers' finance teams use to manage invoices, payment runs and payers in Corvane Collect. It talks to the public API only and holds no pricing logic. Contractors working on the dashboard are given access to this repository.

Stack. The dashboard is written in TypeScript with React and is built with Vite. It needs Node 22 and uses `pnpm` for packages. Server data is fetched with a query library and cached in the browser. Styles use the design tokens in `src/styles/tokens.css`.

Running it locally. Use the commands below. The development server listens on port 5173 and expects the variable `VITE_API_BASE_URL` to point at the staging API.
```bash
pnpm install       # install packages
pnpm dev           # start the development server on port 5173
pnpm test          # run unit tests
pnpm e2e           # run browser tests against staging
```

Layout. Pages live in `src/pages/`, shared components in `src/components/` and hooks in `src/hooks/`. Feature flags are read through the hook `useFeatureFlag`. Browser tests are in `e2e/` and run on every pull request. The dashboard is released every Wednesday at 10am. Related file: web-dashboard/src/hooks/useFeatureFlag.ts.
