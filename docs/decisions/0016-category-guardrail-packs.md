# 0016. Category guardrail packs

Status: Accepted
Date: 2026-11-16

## Context

Review-reply and post text already passes deterministic guardrails (links,
emails, hashtags, offers, duplicates) before approval and again before send.
Auto-send for 4 and 5 star replies means some text reaches Google with no human
reading it. For a pharmacy, clinic or law practice a polite reply can still do
harm: "glad your prescription was filled" or "thank you Priya" confirms that a
named person is a patient or client, and "cures" or "guaranteed result" are
claims those professions should not make. OpenGMB ships healthcare and legal
packs for this reason.

## Decision

1. **Packs, chosen from the business category.** `guardrailPackFor(category)`
   returns `healthcare`, `legal` or `general`. Unknown or missing means
   `general` (least restrictive), so a mislabelled category never blocks a
   business from replying.
2. **`pack` is a required input** to `runReplyGuardrails`. A call site that forgets
   it fails typecheck, so no path can quietly skip the category rules.
3. **Same rules everywhere.** Owner approve, series approve, post creation,
   auto-approve (unattended), the AI draft filter, the action page preview and
   the send-time apply jobs all pass the pack. The reviewer's name comes from
   the stored proposal so a reply cannot name them.
4. **Replies are stricter than posts.** Relationship, condition and reviewer-name
   rules apply to replies only (a health tip in a post is normal). Cure and
   guaranteed-outcome claims apply to both.
5. **Drafts are told the rules.** `packPromptNotes` adds plain instructions to
   the reply and post prompts so text is written inside the rules, not blocked
   afterwards. The deterministic check stays the authority.
6. **Block only.** A blocked reply stays in the owner's inbox to edit. Nothing
   is auto-rewritten.

## Options considered

- **Warn instead of block** - needs a new severity and acknowledgement UI; and a
  warning is not enough for text sent with no human. Deferred.
- **Ask the model to judge safety** - non-deterministic and unauditable. Rejected;
  the rules are plain patterns, the model only gets instructions.
- **Owner-toggled packs** - more UI before we know it is needed. Category-derived
  for now; an override can come later.

## Consequences

- Rules are conservative regular expressions; they will miss some phrasings and
  block some harmless ones (for example "your tests" in a lab reply). Treat them
  as a safety net, not a guarantee. The legal wording needs a lawyer's review
  before launch.
- The category is free text. The keyword list covers common Indian and Google
  category names; extend `packs.ts` as real categories show up.
- A pharmacy owner will see more replies waiting for them, by design.
- Revisit: add a warn severity, an owner override, and a Hindi phrase list.
