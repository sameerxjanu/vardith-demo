---
id: sec-pen-test-summary-2026
title: Penetration test summary, September 2026
type: report
group: sec
matter: SEC-PROG
class: security
date: 2026-10-21
author: Barnabas Yeo
label: SYNTHETIC DEMO DATA
---
SYNTHETIC DEMO DATA. Summary of the independent penetration test of Moorline carried out by Greywether Security Ltd, a fictional testing company, between 14 and 25 September 2026. This document is restricted to the security team and senior engineers. The full report is held by the security lead.

Results. The testers reported 0 critical findings, 2 high findings, 5 medium findings and 9 low findings. The scope covered the public API, the web dashboard and the mobile app. The billing service was tested through the API only and not from inside the network.

High findings. The first allowed a signed-in user to download another marina's invoice file by changing the invoice number in the address. It was fixed on 2 October 2026. The second was a missing limit on sign-in attempts, fixed on 6 October 2026 with a limit of 10 attempts in 15 minutes.

Retest. Greywether retested both high findings on 20 October 2026 and confirmed that they are closed. Of the medium findings, 3 are fixed and 2 are due by 31 January 2027. The next full test is planned for September 2027. A customer summary letter is available from the security lead on request.
