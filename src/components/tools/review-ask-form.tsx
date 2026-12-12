"use client";

import { MessageCircleIcon, SmartphoneIcon } from "lucide-react";
import { useState } from "react";
import { inputClass } from "@/components/forms/field";
import {
  ASK_LANGUAGES,
  ASK_LANGUAGE_LABEL,
  buildAskMessage,
  normalizePhoneForLink,
  smsLink,
  whatsappLink,
  type AskLanguage,
} from "@/server/reputation/ask-message";
import { logReviewAskAction } from "@/server/reputation/review-ask-actions";

/**
 * "Ask a customer for a review in two taps": a customer's name and number (both optional, neither
 * is stored), a language, and one tap opens WhatsApp or the SMS app with the message ready to send.
 * Without a number the owner picks the contact inside WhatsApp. Each tap is counted (a number
 * only). The message asks everyone the same way and offers nothing in return (Google's rules).
 */
export function ReviewAskForm({ businessName, link }: { businessName: string; link: string }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [language, setLanguage] = useState<AskLanguage>("en");

  const number = phone.trim() ? normalizePhoneForLink(phone) : null;
  const badNumber = phone.trim().length > 0 && number === null;
  const message = buildAskMessage({ businessName, customerName: name, link, language });

  const linkClass =
    "inline-flex h-14 w-full items-center justify-center gap-2 rounded-full px-5 text-base font-semibold transition active:scale-[0.98]";

  return (
    <div className="w-full space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-brand-muted">Customer name (optional)</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="off" className={inputClass} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-brand-muted">Mobile number (optional)</span>
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            inputMode="tel"
            autoComplete="off"
            placeholder="98765 43210"
            maxLength={20}
            className={inputClass}
            aria-invalid={badNumber}
          />
        </label>
      </div>
      {badNumber ? <p className="text-xs text-red-700 dark:text-red-300">That number doesn&apos;t look right. Add the country code if it isn&apos;t Indian.</p> : null}

      <label className="flex flex-col gap-1">
        <span className="text-xs font-semibold text-brand-muted">Language</span>
        <select value={language} onChange={(e) => setLanguage(e.target.value as AskLanguage)} className={inputClass}>
          {ASK_LANGUAGES.map((value) => (
            <option key={value} value={value}>
              {ASK_LANGUAGE_LABEL[value]}
            </option>
          ))}
        </select>
      </label>

      <p className="rounded-2xl bg-paper-deep px-4 py-3 text-sm text-ink">{message}</p>

      <a
        href={badNumber ? undefined : whatsappLink(number, message)}
        target="_blank"
        rel="noopener noreferrer"
        aria-disabled={badNumber}
        onClick={() => {
          if (!badNumber) void logReviewAskAction();
        }}
        className={`${linkClass} bg-brand text-lime ${badNumber ? "pointer-events-none opacity-60" : ""}`}
      >
        <MessageCircleIcon className="size-4" aria-hidden />
        {number ? "Send on WhatsApp" : "Choose a contact on WhatsApp"}
      </a>
      {number ? (
        <a
          href={smsLink(number, message)}
          onClick={() => void logReviewAskAction()}
          className={`${linkClass} border border-line bg-card text-ink`}
        >
          <SmartphoneIcon className="size-4" aria-hidden />
          Send as SMS
        </a>
      ) : null}
    </div>
  );
}
