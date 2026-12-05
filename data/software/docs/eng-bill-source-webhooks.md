---
id: eng-bill-source-webhooks
title: billing-service source excerpt for webhook retries
type: code
group: eng
matter: REPO-BILL
date: 2026-11-05
author: Lena Fischer
filename: billing-service/billing_service/webhooks.py
version: main@d618618
label: SYNTHETIC DEMO DATA
---
This document reproduces the retry logic for outgoing payment events in the private `billing-service` repository. When a payment succeeds or fails, the service sends an event to the customer's own system. If that system does not answer, the service tries again with a growing delay.

The relevant part of `billing_service/webhooks.py` reads as follows.
```python
MAX_ATTEMPTS = 6
BASE_DELAY_SECONDS = 30
def next_retry_delay(attempt: int) -> int | None:
    """Seconds to wait before the next delivery attempt, or None to give up."""
    if attempt >= MAX_ATTEMPTS:
        return None
    return BASE_DELAY_SECONDS * (2 ** (attempt - 1))
def should_retry(status_code: int) -> bool:
    return status_code == 429 or status_code >= 500
```

How it behaves. The delay doubles each time. After the first failed attempt the service waits 30 seconds, then 60, 120, 240 and 480 seconds. After 6 attempts it gives up. An event is retried only when the receiver answers with status 429 or with a status of 500 or above.

What happens to failed events. An event that has used all its attempts is moved to the queue `billing-webhooks-dlq` and kept for 14 days. The on-call engineer can replay events from that queue with the command `make replay-dlq`. Events are signed, and the signing secret is rotated with the other production keys. Related file: billing-service/README.md.
