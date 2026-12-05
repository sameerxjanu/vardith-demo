---
id: eng-bill-readme
title: billing-service README
type: code
group: eng
matter: REPO-BILL
date: 2026-11-03
author: Lena Fischer
filename: billing-service/README.md
version: main@638f999
label: SYNTHETIC DEMO DATA
---
README for the private repository `billing-service`. This service creates invoices, takes payments and sends payment events for Corvane Collect. It is owned by the billing team. Only members of the engineering team may read this repository, because it contains pricing logic and payment provider integration code.

Stack. The service is written in Python 3.12 with FastAPI and stores data in PostgreSQL 16. Payments go through Tillbridge, the company's card and bank payment provider. All amounts are integers in pence. The service runs in the London region and exposes its API on port 8080.

Running it locally. Use the commands below from the repository root. The test suite needs a local database, which the first command starts in a container.
```bash
make dev          # start the API and a local database on port 8080
make test         # run unit and integration tests
make lint         # run the formatter and the type checker
make invoice-run DATE=2026-11-30   # run the invoice job for one day
```

Layout. Pricing rules live in `billing_service/proration.py` and `billing_service/plans.py`. Outgoing payment events are in `billing_service/webhooks.py`. Database migrations are in `migrations/` and are applied automatically on deploy. Architecture decisions are recorded in `docs/adr/`, one numbered file for each decision, and runbooks for alerts are kept in `docs/runbooks/`.

Support. Questions go to the channel `#billing-oncall`. The on-call engineer answers within 30 minutes during working hours. Changes to pricing rules need sign-off from the Head of Finance, Leopold Garrick, as well as the usual 2 code reviews from engineers. Related file: billing-service/billing_service/proration.py.
