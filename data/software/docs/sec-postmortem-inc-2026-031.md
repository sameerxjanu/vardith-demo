---
id: sec-postmortem-inc-2026-031
title: Incident review INC-2026-031, deploy token in build log
type: report
group: sec
matter: SEC-PROG
class: security
date: 2026-10-16
author: Barnabas Yeo
label: SYNTHETIC DEMO DATA
---
SYNTHETIC DEMO DATA. Incident review INC-2026-031 for Lanternquay Software Ltd. This document is restricted to the security team and senior engineers. On 9 October 2026 a deploy token for the staging environment was printed in a build log that all engineers and contractors with repository access could read.

Timeline. The token appeared in the log at 10.05am. A dashboard engineer noticed it and reported it at 1.45pm, so it was exposed for 3 hours and 40 minutes. The security lead, Barnabas Yeo, revoked the token at 1.52pm and issued a new one at 2.30pm.

Impact. The token gave deploy rights to staging only. Access logs show it was not used by anyone other than the build system. Staging holds synthetic data, so no customer data was at risk. Production was not affected.

Cause and actions. A debugging flag was left switched on in a build script. There are 4 actions: mask secrets in all build logs, remove the debugging flag, shorten the life of deploy tokens from 30 days to 24 hours, and add a secret scan to every build. All were completed by 30 October 2026.
