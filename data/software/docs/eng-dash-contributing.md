---
id: eng-dash-contributing
title: web-dashboard contributing guide
type: policy
group: eng
matter: REPO-DASH
date: 2026-10-20
author: Morwenna Tighe
filename: web-dashboard/CONTRIBUTING.md
version: main@5df1cb6
label: SYNTHETIC DEMO DATA
---
Contributing guide for the `web-dashboard` repository. It applies to employees and contractors. Read it with the company's engineering conventions. The dashboard team lead is Morwenna Tighe, and questions go to the channel `#dashboard-dev`, which the team checks during working hours.

Before you open a pull request. Run the unit tests and the linter. Add or update tests for the behaviour you changed. Attach screenshots at widths of 320, 768 and 1440 pixels for any change that can be seen. Keep a pull request under 400 changed lines where you can.

Accessibility. Every interactive element must be reachable by keyboard and must show a visible focus state. Run the automated accessibility check with `pnpm a11y` and fix every serious finding. Colour contrast for body text must be at least 4.5 to 1.

Review and release. A pull request needs 1 approving review from the dashboard team. Changes merged by Tuesday at 4pm go out in the Wednesday release. Do not merge on the day your contract or holiday starts, so that someone is there to deal with problems. Related file: web-dashboard/README.md.
