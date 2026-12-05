---
id: eng-dash-source-feature-flags
title: web-dashboard source excerpt for feature flags
type: code
group: eng
matter: REPO-DASH
date: 2026-11-04
author: Morwenna Tighe
filename: web-dashboard/src/hooks/useFeatureFlag.ts
version: main@8893096
label: SYNTHETIC DEMO DATA
---
This document reproduces the feature flag hook from the `web-dashboard` repository. Components use the hook to decide whether to show a feature that is still being rolled out. The hook asks the API for the flags once and then reuses the answer for a short time.

The file `src/hooks/useFeatureFlag.ts` reads as follows.
```ts
import { useQuery } from "@tanstack/react-query";
const FLAG_CACHE_MS = 60_000;
export function useFeatureFlag(name: string, fallback = false): boolean {
  const { data } = useQuery({
    queryKey: ["flags"],
    queryFn: () => fetch("/api/flags").then((r) => r.json()),
    staleTime: FLAG_CACHE_MS,
  });
  return data?.[name] ?? fallback;
}
```

How it behaves. All components share one request, because they use the same query key. The flags are treated as fresh for 60 seconds. While the request is loading, or if a flag is missing from the answer, the hook returns the fallback, which is false unless the caller passes another value.

Using it. Call the hook with the flag name, for example `useFeatureFlag("payment_timeline_v2")`. Do not read flags straight from the API in a component. When a flag has been on for every customer for 30 days, remove the flag and the old code path in the same pull request. Related file: web-dashboard/README.md.
