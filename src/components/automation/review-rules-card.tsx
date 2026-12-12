import { MessageSquareReplyIcon } from "lucide-react";
import Link from "next/link";
import { inputClass } from "@/components/forms/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import { saveBrandVoiceAction, saveReviewReplyRulesAction } from "@/server/reputation/reply-rules-actions";
import { BACKLOG_PER_DAY } from "@/server/reputation/backlog-model";
import { VOICE_SIGN_OFF_MAX, VOICE_TONE_MAX, VOICE_WORDS_MAX } from "@/server/reputation/voice";
import {
  AUTO_MIN_STARS,
  REPLY_MODES,
  STARS,
  TONE_MAX,
  type ReplyMode,
  type Star,
} from "@/server/reputation/reply-rules";
import { loadBrandVoice, loadReviewReplyRules } from "@/server/reputation/reply-rules-store";
import { listReplyTemplates } from "@/server/reputation/templates";

/** Same footprint so Suspense does not shift the Automation page. */
export function ReviewRulesCardSkeleton() {
  return <div className="mt-4 h-64 animate-pulse rounded-3xl bg-paper-deep" />;
}

/** The choices offered at a rating. Low ratings can only ask the owner, never send alone or be ignored. */
function modesFor(star: Star): readonly ReplyMode[] {
  return star >= AUTO_MIN_STARS ? REPLY_MODES : ["AI_APPROVAL", "TEMPLATE"];
}

function modeLabel(mode: ReplyMode, star: Star): string {
  switch (mode) {
    case "AI_AUTO":
      return "AI writes it and sends it";
    case "AI_APPROVAL":
      return "AI writes it, I approve";
    case "TEMPLATE":
      return star >= AUTO_MIN_STARS ? "Send my template" : "My template, I approve";
    case "IGNORE":
      return "Do not reply";
  }
}

const selectClass = `${inputClass} appearance-auto`;

/**
 * "Review replies by star" (ADR 0029): what happens for each rating. One row per
 * star with the mode, the template to use, and a one-line tone note for the AI.
 * 1-3 star replies can only wait for you (the choices are limited here, and the
 * server enforces it again). Plain form fields, no script needed. Own Suspense
 * leaf with two small reads (the rules and the template list).
 */
export async function ReviewRulesCard() {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) return null;

  const [rules, templates, voice] = await Promise.all([
    loadReviewReplyRules(workspace.business.id),
    listReplyTemplates(workspace.business.id),
    loadBrandVoice(workspace.business.id),
  ]);

  return (
    <section className="mt-4 rounded-3xl border border-line bg-card p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-lime/50 text-accent-ink">
          <MessageSquareReplyIcon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-ink">Review replies by star</h2>
          <p className="mt-0.5 text-xs text-brand-muted">
            Choose what happens for each rating. 1–3★ replies always wait for
            you: we never send them alone. Replies to reviews older than a week are
            drafted {BACKLOG_PER_DAY} a day and always wait for you, so a long list never floods you.
          </p>
        </div>
      </div>

      {rules.updatedAt === null ? (
        <p className="mt-3 rounded-xl bg-paper-deep px-4 py-3 text-xs text-brand-muted">
          Right now this follows your earlier auto-send setting. Save to set
          each star yourself. New rules apply to reviews that arrive after you
          save, not to replies already waiting.
        </p>
      ) : (
        <p className="mt-3 text-xs text-brand-muted">
          Rules apply to reviews that arrive after you save, not to replies
          already waiting.
        </p>
      )}

      <form action={saveBrandVoiceAction} className="mt-4 flex flex-col gap-3 rounded-2xl border border-line px-4 py-3">
        <div>
          <h3 className="text-sm font-semibold text-ink">Your voice (all replies)</h3>
          <p className="mt-0.5 text-xs text-brand-muted">
            Set once. Every reply is written in your customer’s own language, in this voice, and never
            word for word like an earlier one.
          </p>
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-brand-muted">How it should sound (optional)</span>
          <input
            type="text"
            name="voice_tone"
            defaultValue={voice.tone ?? ""}
            maxLength={VOICE_TONE_MAX}
            placeholder="e.g. warm, like a neighbourhood shop owner"
            autoComplete="off"
            className={inputClass}
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-brand-muted">Sign-off (optional)</span>
            <input
              type="text"
              name="voice_signoff"
              defaultValue={voice.signOff ?? ""}
              maxLength={VOICE_SIGN_OFF_MAX}
              placeholder="e.g. — Team Sharma Medical"
              autoComplete="off"
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-brand-muted">Words that suit you (optional)</span>
            <input
              type="text"
              name="voice_words"
              defaultValue={voice.words.join(", ")}
              maxLength={VOICE_WORDS_MAX}
              placeholder="e.g. family-run, fresh, genuine"
              autoComplete="off"
              className={inputClass}
            />
          </label>
        </div>
        <p className="text-xs text-brand-muted">
          The AI uses at most one of these words, only in a 4–5★ reply and only where it fits.
        </p>
        <SubmitButton
          pendingLabel="Saving…"
          className="inline-flex h-11 w-full items-center justify-center rounded-full border border-line bg-card px-7 text-sm font-semibold text-ink transition active:scale-[0.98] disabled:opacity-60"
        >
          Save my voice
        </SubmitButton>
      </form>

      <form action={saveReviewReplyRulesAction} className="mt-4 flex flex-col gap-3">
        {[...STARS].reverse().map((star) => {
          const rule = rules.stars[star];
          return (
            <fieldset
              key={star}
              className="rounded-2xl border border-line px-4 py-3"
            >
              <legend className="px-1 text-sm font-semibold text-ink">
                {star}★{" "}
                <span className="text-xs font-normal text-brand-muted">
                  {star >= AUTO_MIN_STARS ? "can send on its own" : "always waits for you"}
                </span>
              </legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-brand-muted">What to do</span>
                  <select
                    name={`mode_${star}`}
                    defaultValue={rule.mode}
                    className={selectClass}
                  >
                    {modesFor(star).map((mode) => (
                      <option key={mode} value={mode}>
                        {modeLabel(mode, star)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-brand-muted">
                    Template (for “my template”)
                  </span>
                  <select
                    name={`template_${star}`}
                    defaultValue={rule.templateId ?? ""}
                    className={selectClass}
                  >
                    <option value="">None</option>
                    {templates.map((template) => (
                      <option key={template.id} value={template.id}>
                        {template.title}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="mt-3 flex flex-col gap-1">
                <span className="text-xs font-semibold text-brand-muted">
                  Tone note for the AI (optional)
                </span>
                <input
                  type="text"
                  name={`tone_${star}`}
                  defaultValue={rule.tone ?? ""}
                  maxLength={TONE_MAX}
                  placeholder="e.g. warm and short, sign off with Team Sharma"
                  autoComplete="off"
                  className={inputClass}
                />
              </label>
            </fieldset>
          );
        })}

        {templates.length === 0 ? (
          <p className="text-xs text-brand-muted">
            To use “my template”, first{" "}
            <Link href="/tools/templates" className="font-semibold text-ink underline">
              add a reply template
            </Link>
            .
          </p>
        ) : null}

        <SubmitButton
          pendingLabel="Saving…"
          className="inline-flex h-12 w-full items-center justify-center rounded-full bg-brand px-7 text-sm font-semibold text-lime transition active:scale-[0.98] disabled:opacity-60"
        >
          Save reply rules
        </SubmitButton>
      </form>
    </section>
  );
}
