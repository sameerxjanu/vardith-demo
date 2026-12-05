---
id: eng-bill-source-proration
title: billing-service source excerpt for proration
type: code
group: eng
matter: REPO-BILL
date: 2026-11-05
author: Lena Fischer
filename: billing-service/billing_service/proration.py
version: main@8930042
label: SYNTHETIC DEMO DATA
---
This document reproduces the proration module of the private `billing-service` repository. Proration is how Corvane Collect charges a customer who joins or changes plan part way through a billing cycle. The module is short, but mistakes here change what every customer pays, so it has its own tests.

The file `billing_service/proration.py` reads as follows.
```python
from decimal import Decimal, ROUND_HALF_UP
DAYS_IN_CYCLE = 30
MINIMUM_CHARGE_PENCE = 50
def prorated_charge_pence(monthly_price_pence: int, days_used: int) -> int:
    """Charge for part of a billing cycle, in pence."""
    if days_used <= 0:
        return 0
    days = min(days_used, DAYS_IN_CYCLE)
    raw = Decimal(monthly_price_pence) * days / DAYS_IN_CYCLE
    pence = int(raw.quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    return max(pence, MINIMUM_CHARGE_PENCE)
```

How it behaves. Every billing cycle is treated as 30 days, whatever the calendar month. The result is rounded half up to a whole number of pence. If any days were used, the charge is never less than 50 pence. If no days were used, the charge is zero.

Worked example. A plan priced at 9000 pence a month that was used for 10 days is charged 3000 pence. A plan priced at 100 pence a month that was used for 1 day works out at 3 pence, so the minimum applies and the charge is 50 pence. Days used above 30 are treated as 30. Related file: billing-service/billing_service/webhooks.py.
