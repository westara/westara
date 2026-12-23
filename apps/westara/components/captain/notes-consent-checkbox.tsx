"use client";

import { useLocale, useTranslations } from "next-intl";
import { useMemo } from "react";

import { useCaptainTheme } from "@/hooks/use-captain-theme";
import { useShowsWestaraLegal } from "@/hooks/use-deployment";
import {
  notesCheckboxCopy,
  splitNotesCheckboxText,
} from "@/lib/captain/comms/email-notes-checkbox-shared";
import { appLegalPageHrefs } from "@/lib/captain/legal/app-legal-hrefs";
import { getClientMarketingOrigin } from "@/lib/deployment/legal-hrefs-client";

type NotesConsentCheckboxProps = {
  id: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  /** Overrides the request locale. Production callers omit this. */
  locale?: string;
  /** Overrides the locale privacy URL. Production callers omit this. */
  privacyHref?: string;
};

/**
 * Same optional notes sentence on signup, onboarding, and profile.
 * The privacy link sits outside the labels so it does not toggle the box.
 * Default is unchecked — the parent owns the state.
 */
export function NotesConsentCheckbox({
  id,
  checked,
  onCheckedChange,
  disabled,
  locale: localeOverride,
  privacyHref,
}: NotesConsentCheckboxProps) {
  const intlLocale = useLocale();
  const locale = localeOverride ?? intlLocale;
  const { preference } = useCaptainTheme();
  const tLegal = useTranslations("nav.legalFooter");
  const legal = useMemo(
    () => appLegalPageHrefs(locale, getClientMarketingOrigin(), preference),
    [locale, preference],
  );
  const copy = notesCheckboxCopy(locale);
  const parts = splitNotesCheckboxText(copy.text, copy.linkLabel);
  const href = privacyHref ?? legal.privacyHref;
  const showsLegal = useShowsWestaraLegal();

  return (
    <div className="flex min-h-11 items-start gap-3 pt-1">
      <input
        id={id}
        type="checkbox"
        className="mt-1 size-4 shrink-0 rounded border-border accent-[var(--captain-gold)]"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onCheckedChange(event.target.checked)}
      />
      <p className="captain-type-meta min-w-0 leading-relaxed text-foreground/90">
        <label htmlFor={id} className="cursor-pointer">
          {parts.before}
        </label>
        {showsLegal ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="captain-focus-ring rounded-sm underline underline-offset-2 hover:text-[var(--captain-gold)]"
            onClick={(event) => event.stopPropagation()}
          >
            {parts.linkLabel}
            <span className="sr-only"> ({tLegal("opensInNewTab")})</span>
          </a>
        ) : (
          parts.linkLabel
        )}
        <label htmlFor={id} className="cursor-pointer">
          {parts.after}
        </label>
      </p>
    </div>
  );
}
