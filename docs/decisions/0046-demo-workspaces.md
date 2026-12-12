# 0046: Reviewer demos are private workspaces with a stand-in Google

**Status:** accepted, 2026-12-12.

## Context

Trying the product needs a Google account that manages a verified business. A reviewer has neither.

## Options

1. One shared test account with a password. Reviewers would overwrite each other's work.
2. A separate demo deployment on the offline replica. The replica is read-only and has no reviews or insights.
3. A private workspace per visitor, served by a database-backed provider behind the existing `GbpProvider` port.

## Decision

Option 3. The provider is chosen per call from the workspace id, so a demo workspace has no path to Google
and one deployment serves both demos and real owners.

## Consequences

Product code is unchanged apart from the ranking screens and the banner. The stand-in can drift from Google's
behaviour, so it is evidence of the product's flows, never of Google's. Revisit if demos need photos or
history that the sample does not have.
