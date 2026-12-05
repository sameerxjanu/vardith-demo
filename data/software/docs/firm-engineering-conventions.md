---
id: firm-engineering-conventions
title: Engineering conventions
type: policy
group: firm
date: 2026-09-02
author: Lena Fischer
filename: Corvane_Engineering-Conventions_v2.pdf
version: v2
label: SYNTHETIC DEMO DATA
---
Corvane Systems | Company-wide | All staff | Corvane_Engineering-Conventions_v2.pdf
These are the engineering conventions of Corvane Systems, which makes Corvane Collect, an invoicing and payment collection platform for wholesale and distribution businesses. They apply to every repository and to employees and contractors alike. The owner is the Head of Engineering, Lena Fischer. Propose changes by pull request to the handbook repository.

Branches and commits. Branch names follow the pattern `type/ticket-short-name`, for example `fix/CC-482-duplicate-payout`. Commit messages use the form `type: description`. Every pull request needs at least 1 approving review. Pull requests to the billing service need 2 approving reviews, one of them from the billing team.

Code style. Python code targets version 3.12 and uses a line length of 100. TypeScript runs in strict mode. Money is always held as an integer number of pence and never as a floating point number. Tests must cover at least 80 per cent of lines in any file that is changed.

Releases. Production deployments happen on Tuesday, Wednesday and Thursday and never after 3pm. A release needs a green build and a named person on call. Emergency fixes outside those times need approval from the Head of Engineering or the Security Lead. Related file: Corvane_Policy-Contractor-Access_v2.pdf.
