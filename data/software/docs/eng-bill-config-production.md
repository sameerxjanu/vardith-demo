---
id: eng-bill-config-production
title: billing-service production configuration
type: code
group: eng
matter: REPO-BILL
date: 2026-11-10
author: Lena Fischer
filename: billing-service/config/production.yaml
version: main@15b025a
label: SYNTHETIC DEMO DATA
---
This document shows the production configuration file of the private `billing-service` repository, with comments. Secrets are not stored in the file. They are referenced by a vault path and loaded when the service starts. Changes to this file follow the normal review rules for the billing service.

The file `config/production.yaml` at 10 November 2026 reads as follows.
```yaml
service: billing-service
region: eu-west-2
database:
  pool_size: 20
  statement_timeout_ms: 4000
invoice_run:
  schedule_utc: "02:15"
  batch_size: 500
  max_runtime_minutes: 90
payments:
  provider: tillbridge
  api_key_ref: vault://billing/tillbridge-live
  currency: GBP
feature_flags:
  annual_plans: true
  usage_based_pricing: false
```

Notes on the values. The database pool was raised from 10 to 20 connections on 14 October 2026 after the invoice run slowed down. The statement timeout of 4000 milliseconds stops a slow query from holding a connection. The invoice job stops itself after 90 minutes and raises an alert.

Feature flags. The flag `annual_plans` has been on since 1 September 2026. The flag `usage_based_pricing` is off in production and on in staging. It must stay off until the pricing rules for metered transaction fees have been approved by the Head of Finance. Related file: billing-service/README.md.
