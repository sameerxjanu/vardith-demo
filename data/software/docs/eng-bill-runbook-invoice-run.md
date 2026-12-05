---
id: eng-bill-runbook-invoice-run
title: billing-service runbook for a failed invoice run
type: runbook
group: eng
matter: REPO-BILL
date: 2026-11-12
author: Lena Fischer
filename: billing-service/docs/runbooks/invoice-run-failed.md
version: main@296a654
label: SYNTHETIC DEMO DATA
---
Runbook for the alert `BILL-INVOICE-RUN-FAILED` in the private `billing-service` repository. The invoice job runs every night at 02:15 UTC and creates the day's invoices. Customers are emailed their invoices at 07:00 UTC, so a failed run should be fixed before then where possible.

First checks. Open the job log and find the first error. Check the database dashboard for connection pool exhaustion and the payment provider's status page. If the job stopped because it reached its 90 minute limit, note how many invoices were created before it stopped.

Running the job again. The job is safe to run again because each invoice uses its invoice number as an idempotency key. Use `make invoice-run DATE=` with the date of the failed run. Do not run it again after 06:00 UTC without approval from the billing lead, Morwenna Tighe.

Escalation. If more than 50 invoices have failed, or if any customer has been charged twice, page the billing lead and open an incident. Tell the support team in `#support-leads` so that they can prepare a reply for customers. Write up the incident within 3 working days. Related file: billing-service/billing_service/proration.py.
