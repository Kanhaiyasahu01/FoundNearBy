# 0008. Automation policy per action type

Status: Accepted
Date: 2026-11-13

## Context

a leading competitor lets owners choose **Auto-approve** or **Require approval** per content
type (reviews vs posts vs profile). FoundNearBy already has an approve→verify
spine; without per-type policy, every draft stays manual and cannot match that
control model.

Google policy expects express consent before automated replies or edits.

## Decision

Store a JSON `Business.automationPolicy` map of `ActionType` →
`REQUIRE_APPROVAL` | `AUTO_APPROVE`. Default every type to **REQUIRE_APPROVAL**.
When a job creates an `AWAITING_APPROVAL` action and the policy is
`AUTO_APPROVE`, the server freezes the proposal and enqueues apply (same
transaction pattern as human approve), sets `Action.autoApproved = true`, and
still requires read-back `VERIFIED`.

## Options considered

- **One global autopilot switch** — simpler, but a leading competitor’s value is per-type
  risk (replies vs branded posts). Rejected.
- **Auto-send without Action rows** — skips audit and verify. Rejected.
- **Per-type policy on Business JSON** — small schema, extensible. Chosen.

## Consequences

- Account UI owns consent; jobs never invent AUTO_APPROVE from missing JSON.
- New action types must be added to `AUTOMATION_ACTION_TYPES` before they can
  autopilot.
- Autopilot never bypasses Provider Adapter capabilities or verify.
- `GBP_LOCAL_POST` joined the governed types (see [0015](./0015-post-autopilot.md)). Manual posts and "Write with AI" never auto-approve; only the autopilot job calls the policy approver for posts.
