"use client";

import { FileTextIcon } from "lucide-react";

export type ReplyTemplateOption = {
  id: string;
  title: string;
  body: string;
};

type ReplyTemplatePickerProps = {
  templates: readonly ReplyTemplateOption[];
  /** DOM id of the textarea to fill (must exist in the same form). */
  textareaId: string;
};

/**
 * Client leaf: inserts a saved reply into the approve textarea (replace).
 * Templates themselves are never authority — approve still goes through the server.
 */
export function ReplyTemplatePicker({
  templates,
  textareaId,
}: ReplyTemplatePickerProps) {
  if (templates.length === 0) return null;

  function applyTemplate(body: string) {
    const el = document.getElementById(textareaId);
    if (!(el instanceof HTMLTextAreaElement)) return;
    el.value = body;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.focus();
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs font-semibold text-brand-muted">Saved replies</p>
      <ul className="flex snap-x snap-mandatory gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {templates.map((t) => (
          <li key={t.id} className="snap-start">
            <button
              type="button"
              onClick={() => applyTemplate(t.body)}
              className="flex min-h-11 max-w-[11rem] items-center gap-2 rounded-full border border-line bg-card px-3 text-left text-xs font-semibold text-ink active:bg-lime/40"
            >
              <FileTextIcon className="size-3.5 shrink-0 text-brand-muted" />
              <span className="truncate">{t.title}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
