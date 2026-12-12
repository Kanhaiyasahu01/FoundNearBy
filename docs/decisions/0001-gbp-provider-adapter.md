# 0001. Google Business Profile behind a Provider Adapter

Status: Accepted
Date: 2026-11-13

## Context

FoundNearBy's core promise is managing a business's Google presence. Real Google
Business Profile API access needs Google's approval and OAuth verification,
which takes time we do not control. We still must build, demo and test the
whole product now, and must not rebuild it when approval arrives.

## Decision

All Google-shaped traffic goes through a `GbpProvider` contract. Backends
(`local` replica, hosted `sandbox`, real `google`) differ only in configuration.
`getGbpProvider()` is the single place that reads `GBP_PROVIDER`. Moving to real
Google is an env change, enforced by tests that run the same flows against
every backend.

## Options considered

- **Call the sandbox directly from product code.** Fastest today, but every call
  site would need rewriting for real Google, and sandbox quirks would leak into
  the product.
- **Mock at test level only.** Tests pass, but the running app has no realistic
  path to demo, and the real integration is untested until launch.
- **Adapter with swappable backends (chosen).** More upfront structure; zero
  product-code change at go-live, and a realistic local environment for everyone.

## Consequences

- No provider-specific branching outside `src/server/channels/gbp/`; UI asks
  flags and capabilities. Product copy says "test environment", never a name.
- Credentials never cross backends; real Google hosts are code constants.
- A new capability extends the contract first and gets a test case per backend,
  including the `unsupported` answer.
- Test backends are labelled in data (`externalId` prefix, `isSandbox`) and never
  count as real Google evidence.

Details: [gbp-channel](../modules/gbp-channel.md).
