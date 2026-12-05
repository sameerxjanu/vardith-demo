---
id: eng-bill-adr-007-idempotency
title: billing-service decision record 007 on idempotency keys
type: memo
group: eng
matter: REPO-BILL
date: 2026-08-12
author: Lena Fischer
filename: billing-service/docs/adr/007-idempotency-keys.md
version: main@9620fd4
label: SYNTHETIC DEMO DATA
---
Architecture decision record 007 in the private `billing-service` repository. Status: accepted on 12 August 2026. The record explains why the payments API requires an idempotency key. It was written after 3 customers were charged twice in July 2026 when their requests were retried after a network timeout.

Decision. Every `POST /v1/payments` request must carry an `Idempotency-Key` header. The service stores each key with the response it produced. A second request with the same key returns the stored response with status 200 and does not create a second payment.

Details. Keys are stored for 24 hours and then deleted. A request without the header is rejected with status 400. If the same key arrives with a different request body, the service answers with status 409, because that points to a fault in the caller.

Consequences. Callers must generate a new key for each new payment and reuse the key when they retry. The web dashboard and the mobile app were updated in release 4.18. The nightly invoice run uses the invoice number as its key, which makes the job safe to run twice. Related file: billing-service/README.md.
