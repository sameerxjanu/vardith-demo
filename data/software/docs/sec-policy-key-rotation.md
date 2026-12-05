---
id: sec-policy-key-rotation
title: Production key and credential rotation policy
type: policy
group: sec
matter: SEC-PROG
class: security
date: 2026-11-02
author: Omar Haddad
filename: Corvane_SEC-PROG_Policy-Key-Rotation_v4.pdf
version: v4
label: SYNTHETIC DEMO DATA
---
Corvane Systems | Security | SEC-PROG | Corvane_SEC-PROG_Policy-Key-Rotation_v4.pdf
This policy sets how often production secrets at Corvane Systems are changed and who may handle them. It is restricted to the security team and senior engineers because it describes the company's defences. The owner is the security lead, Omar Haddad. It applies from 2 November 2026.

Rotation periods. Production API keys, including the payment provider key, are rotated every 90 days. Database credentials are rotated every 30 days by an automated job. Signing secrets for payment events are rotated every 180 days, with the old and new secrets both accepted for 7 days.

Who may rotate. Rotation of the payment provider key needs 2 people: one engineer from the billing team and one from the security team. Each rotation is recorded in the security log with the date and both names. The last rotation of the payment provider key was on 19 October 2026.

Emergency access. There is one emergency production account. Its password is kept in a sealed entry in the password vault, and opening it alerts the security lead and the Head of Engineering. After any use the password is changed within 24 hours and the use is reviewed. Related file: Corvane_SEC-PROG_Postmortem-INC-2026-031_v1.pdf.
