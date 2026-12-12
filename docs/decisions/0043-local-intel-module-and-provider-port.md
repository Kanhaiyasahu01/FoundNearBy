# 0043. Rank, competitor and AI-visibility features are one self-contained module behind a provider port

**Status:** Proposed
**Date:** 2026-11-27

## Context

The owner chose to match a leading competitor's level on heat map, competitor analysis, AI search visibility, search volume,
reports, free audit, review requests and citations (social later), using DataForSEO's sandbox first, the Provider
Adapter pattern, and an architecture other apps can reuse. Facts about the repo today: one package (no workspaces), jobs
on Postgres with an optional BullMQ wake-up, no inbound callback route, nothing deployed, no plan enforcement, no
coordinates on `Location`. The plan is plan-local-intel.

## Decision

1. Build the features as one module, `src/server/local-intel/`, with a pure `core/`, `ports/`, `store/`, `jobs/` and
   `ledger/`, and one public interface file. The module has **no imports from the rest of the app** except named shared
   utilities, enforced by a lint rule.
2. Its tables are prefixed `LocalIntel` and keyed by plain text `appRef` and `subjectRef`, with **no foreign keys to
   `Business` or `Organization`**. FoundNearBy-specific mapping lives in a separate glue folder.
3. Data comes through a `LocalDataProvider` port with capability flags, an environment factory (`LOCAL_INTEL_PROVIDER`)
   that fails closed to "not configured", and a DataForSEO backend where **live and sandbox are the same backend with
   different base addresses**. No fake-data path in `src/`; fixtures live under `__tests__/helpers/local-intel-fake/`.
4. Results are collected by a sweep job on the existing job queue (no inbound callbacks yet). Every row is tagged
   `sandbox` or `live` and the two are never compared.
5. A spend ledger (estimate, reserve, settle, release, monthly cap per subject, daily platform cap, balance alert) ships
   before any real spend.
6. Messaging and citations get their own ports (`MessageSender`, `ListingsProvider`), built only when their separate
   decisions are made.

7. Added after the 2026-11-27 sandbox and live checks: the sandbox returns dummy reference data (locations, languages,
   balance), so a small reference client reads those three free calls from the live address (GET only, fixed allowlist,
   stop on any cost) and a location registry resolves country and city to vendor location codes. The module-level contract
   is unchanged; this is an exception inside the DataForSEO backend.
8. Global by default (owner, 2026-11-27): the module carries no default country, language, time zone, currency or unit. Every
   subject is registered with an ISO country, a language and a time zone by the host app; capabilities answer per market with
   an explicit "unavailable in this market"; messaging is allowed only for configured countries. See plan section 3.13.

## Options considered

- **A. Module now, extract when a second app needs it (chosen).** Cheap now, keeps the door open. Cost: discipline to keep
  the wall, and a later move.
- **B. A separate service now.** Cleanest reuse. But it needs its own login, deployment, monitoring and billing before there
  is a customer or even a public address, and we have no second app yet to shape its interface.
- **C. Plain feature folders inside FoundNearBy with no boundary.** Fastest first slice, but ties the data model to
  `Business` and makes later reuse a rewrite.

## Consequences

- Easier: extraction later (move the folder, same tables, same interface); swapping the data vendor; testing the core with no
  database.
- Harder: every slice must respect the wall; the glue layer is extra code; some FoundNearBy conveniences (direct joins to
  `Business`) are not available inside the module.
- To remember: the open decisions in the plan (competitor-data storage after the terms are read, messaging, citations, caps)
  each need their own record when made. Extraction should wait for a real second app.
