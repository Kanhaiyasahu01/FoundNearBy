# 0024. Multi-location: one Business per Google listing, grouped by Organization

Status: Accepted (product owner approved 2026-11-19)
Date: 2026-11-19

## Context

Competitors sell multi-location (Falcon Agent bulk updates, Fly Agent multi-location,
OpenGMB bulk edits; all vendor-reported, see
2026-11-19 found the schema allows many `Location` rows per `Business`, but every
creation path makes exactly one `Location` with `isPrimary: true`
(`business/onboarding.ts`, `business/gbp-import.ts`) and about 14 read sites assume it.

The more important finding: almost all state is keyed by `businessId`, not by location.
`Business` holds `description`, `website`, `automationPolicy`, `lastReviewsSyncAt`,
`lastPilotDailyAt`, `postAutomation` and `lastPostAutopilotAt`; `Review`, `Action`,
`ReplyTemplate`, `ImageAsset`, `EnquiryLink`, `Lead` and the rest all hang off
`Business` (about 47 `businessId` references in the schema). Google itself keeps
description and website per location, so a real second location needs its own of each.

Multi-business per organization already exists ([ADR 0010](./0010-nav-and-multi-business.md)),
and one `GbpConnection` per organization already covers every location the Google account
manages.

## Options considered

1. **One `Business` per Google listing; the Organization is the group.** Each imported
   Google location becomes its own `Business` (with its one `Location` and
   `ChannelProfile`). Per-location description, website, hours, reviews, policy and sync
   state are already per-business, so nothing is migrated. Add: import all (or a chosen
   subset of) the account's locations at once, an organization-level "All locations"
   overview, and bulk actions that fan out across businesses (roadmap F15).
2. **One `Business` = one brand with many `Location`s.** Matches the schema's shape, but
   moves description, website, sync timestamps, policy, reviews, actions, templates, photos
   and enquiry data to location scope: a large migration touching the job payloads, the
   action spine and every query, with data-leak risk across locations.

## Decision

Option 1. Treat "location" as "business" for all product features. Keep the `Location`
table (address, phone, hours) with its single row per business. Do not add `locationId` to
jobs, actions or reviews.

## Consequences

- No schema migration for F1. F1 shrinks from an L refactor to an M feature: bulk import,
  an org-level overview and a way to apply a change to several businesses.
- Brand-level settings (reply tone, guardrails, templates, policy) are duplicated per
  business at first. A later optional `BusinessGroup` (brand) can hold shared defaults
  without moving existing data. Bulk actions (F15) cover the most common need first.
- Quota: the Business Profile API limit is per Google Cloud project, not per business, so
  the rate limiter (roadmap F16) must be keyed by project/grant, not by business.
- A location can be linked to one business only (`ChannelProfile` is unique on
  channel plus external id). Import must skip locations already linked.
- The unused `Location.isPrimary` flag stays; it is always true. Revisit only if option 2
  is ever needed.

## When to revisit

If an owner needs several physical locations sharing one reply policy, template library
and website as a single brand with a single report, and `BusinessGroup` defaults are not
enough, move to option 2 then, with real usage to design from.
