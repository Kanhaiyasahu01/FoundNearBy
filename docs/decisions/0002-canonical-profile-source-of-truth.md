# 0002. The canonical profile is the source of truth

Status: Accepted
Date: 2026-11-10

## Context

A local business exists on Google, directories, its own website and social
pages, and those copies drift. Owners need one place to say what is true, and the
product needs a stable thing to measure and fix against.

## Decision

FoundNearBy stores the business facts itself (`Business`, `Location`, `Service`).
External platforms are **channels** (`ChannelProfile`) that mirror that record.
Imports from Google fill the canonical profile once, after the owner reviews
them; afterwards, differences are proposed as owner-approved changes, in either
direction of intent but never silently.

## Options considered

- **Treat Google as the source of truth.** Simple for Google-only owners, but
  breaks for the owners with no listing, and ties the product to one vendor.
- **Sync both ways automatically.** Fewer taps, but one wrong edit can overwrite
  the owner's public presence, which violates the approval rule.
- **Canonical record plus approved sync (chosen).**

## Consequences

- Tenancy hangs off `Organization`; every query carries the tenant filter.
- A listing may belong to exactly one workspace (unique `(channel, externalId)`).
- Manual onboarding and Google import produce the same profile, so everything
  downstream (audit, actions, future websites) has one input.
- We must keep the profile data model additive and minimal; optional facts (hours,
  photos) join only with their own models.

Details: [onboarding-and-profile](../modules/onboarding-and-profile.md),
[data-model](../data-model.md).
