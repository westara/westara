"use client";

import { WESTARA_EMAIL_LAYOUT } from "@captain/brand-shared";
import {
  buildLegalEmailFooterHtml,
  legalEmailFooterLabels,
  type MarketingLegalHrefs,
  type MarketingLegalOperator,
} from "@captain/marketing-shared";
import { useQuery } from "@tanstack/react-query";
import { useState, useSyncExternalStore } from "react";

import { EmailPreviewIphoneFrame } from "@/components/email/email-preview-iphone-frame";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  EMAIL_PREVIEW_FAMILIES,
  EMAIL_PREVIEW_FEEDBACK_VARIANTS,
  EMAIL_PREVIEW_INBOX_CHROME,
  EMAIL_PREVIEW_INBOX_IFRAME_PX,
  EMAIL_PREVIEW_TEMPLATES,
  EMAIL_PREVIEW_WIDTH_PX,
  type EmailPreviewFamilyId,
  type EmailPreviewTemplateId,
  type EmailPreviewWidth,
  emailPreviewTemplatesForFamily,
  renderEmailPreview,
  resolveEmailPreviewTemplateId,
  wrapEmailPreviewDocument,
} from "@/lib/email/email-preview-catalog-shared";
import { APP_REQUEST_LOCALE_OPTIONS } from "@/lib/i18n/app-request-locale-shared";
import type { FeedbackReplyTemplateId } from "@/lib/ops/feedback-ops-care-shared";
import { cn } from "@/lib/utils";

export type EmailPreviewGalleryCopy = {
  familiesAria: string;
  allFamilies: string;
  localeAria: string;
  variantAria: string;
  widthAria: string;
  widthInbox: string;
  widthPhone: string;
  subject: string;
  lockup: string;
  noLockup: string;
  noLockupHint: string;
  previewAria: string;
  noMarketing: string;
  templatesAria: string;
};

const FALLBACK_EMAIL_ASSET_ORIGIN = "https://app.westara.io";

function subscribePreviewOrigin() {
  return () => undefined;
}

function getPreviewOriginSnapshot(): string {
  return window.location.origin;
}

function getPreviewOriginServerSnapshot(): string {
  return FALLBACK_EMAIL_ASSET_ORIGIN;
}

/** Product origin for `/brand/*` lockup assets in previews. */
export function useEmailPreviewAssetOrigin(): string {
  return useSyncExternalStore(
    subscribePreviewOrigin,
    getPreviewOriginSnapshot,
    getPreviewOriginServerSnapshot,
  );
}

export const EMAIL_PREVIEW_GALLERY_COPY_EN: EmailPreviewGalleryCopy = {
  familiesAria: "Email families",
  allFamilies: "All",
  localeAria: "Email locale",
  variantAria: "Reply template",
  widthAria: "Preview width",
  widthInbox: "Inbox",
  widthPhone: "iPhone",
  subject: "Subject",
  lockup: "Lockup",
  noLockup: "Not on lockup",
  noLockupHint:
    "Send path is plaintext or ad-hoc HTML — brand shell not applied",
  previewAria: "Email preview",
  noMarketing: "No marketing or newsletter mail yet — transactional only",
  templatesAria: "Email templates",
};

type EmailPreviewGalleryTone = "captain" | "ops";

type EmailPreviewGalleryProps = {
  assetOrigin: string;
  tone?: EmailPreviewGalleryTone;
  copy?: EmailPreviewGalleryCopy;
  defaultLocale?: string;
  className?: string;
};

export function EmailPreviewGallery({
  assetOrigin,
  tone = "captain",
  copy = EMAIL_PREVIEW_GALLERY_COPY_EN,
  defaultLocale = "en",
  className,
}: EmailPreviewGalleryProps) {
  const [family, setFamily] = useState<EmailPreviewFamilyId | "all">("all");
  const [templateId, setTemplateId] = useState<EmailPreviewTemplateId>(
    EMAIL_PREVIEW_TEMPLATES[0].id,
  );
  const [locale, setLocale] = useState(defaultLocale);
  const [variant, setVariant] = useState<FeedbackReplyTemplateId>(
    EMAIL_PREVIEW_FEEDBACK_VARIANTS[0].id,
  );
  const [width, setWidth] = useState<EmailPreviewWidth>("inbox");

  const { data: legalFooterHtml } = useQuery({
    queryKey: ["legal-operator-footer", locale],
    queryFn: async () => {
      // Ops staff read the fresh Ops route (shows a save at once); others
      // (Brand Lab) fall back to the public route, skipping the browser cache.
      let res = await fetch("/api/ops/legal-operator", { cache: "no-store" });
      if (!res.ok) {
        res = await fetch("/api/legal/operator", { cache: "no-store" });
      }
      if (!res.ok) return "";
      const body = (await res.json()) as {
        operator?: MarketingLegalOperator;
        hrefs?: MarketingLegalHrefs;
      };
      if (!body.operator || !body.hrefs) return "";
      return buildLegalEmailFooterHtml(
        body.operator,
        body.hrefs,
        legalEmailFooterLabels(locale),
        WESTARA_EMAIL_LAYOUT.muted,
      );
    },
    staleTime: 30_000,
  });

  const templates = emailPreviewTemplatesForFamily(family);
  const activeId = templates.some((item) => item.id === templateId)
    ? templateId
    : resolveEmailPreviewTemplateId(templates[0]?.id);
  const template =
    templates.find((item) => item.id === activeId) ?? templates[0];

  const rendered = template
    ? renderEmailPreview({
        templateId: template.id,
        locale,
        variant,
        assetOrigin,
        legalFooterHtml,
      })
    : null;

  const srcDoc = rendered
    ? wrapEmailPreviewDocument(rendered.html, { width })
    : "";
  const isPhone = width === "phone";
  const frameWidth = EMAIL_PREVIEW_WIDTH_PX[width];
  const isOps = tone === "ops";

  const familyOptions = [
    { value: "all" as const, label: copy.allFamilies },
    ...EMAIL_PREVIEW_FAMILIES.map((item) => ({
      value: item.id,
      label: item.title,
    })),
  ];

  const previewFrame = (
    <iframe
      title={copy.previewAria}
      data-testid="email-preview-frame"
      sandbox=""
      srcDoc={srcDoc}
      className={cn(
        "block max-w-full border-0",
        isPhone ? "rounded-none" : "mx-auto rounded-md",
      )}
      style={{
        // min() so a 600px inbox frame cannot set the column's min-content.
        width: isPhone ? "100%" : `min(100%, ${frameWidth}px)`,
        maxWidth: "100%",
        height: isPhone ? undefined : EMAIL_PREVIEW_INBOX_IFRAME_PX,
        background: EMAIL_PREVIEW_INBOX_CHROME,
      }}
    />
  );

  return (
    <div
      data-testid="email-preview-gallery"
      className={cn(
        "email-preview-gallery w-full min-w-0 max-w-full space-y-4",
        isOps ? "space-y-3" : "space-y-4",
        className,
      )}
    >
      <p
        className={cn(
          "captain-type-meta",
          isOps ? "text-[var(--ops-muted)]" : "text-muted-foreground",
        )}
      >
        {copy.noMarketing}
      </p>

      <SegmentedControl
        aria-label={copy.familiesAria}
        options={familyOptions}
        value={family}
        onChange={(next) => {
          setFamily(next);
          const nextList = emailPreviewTemplatesForFamily(next);
          if (!nextList.some((item) => item.id === templateId)) {
            setTemplateId(resolveEmailPreviewTemplateId(nextList[0]?.id));
          }
        }}
        className="w-full min-w-0 max-w-full"
      />

      <div className="grid w-full min-w-0 max-w-full grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] lg:items-start">
        <ul
          aria-label={copy.templatesAria}
          className={cn(
            "min-w-0 divide-y rounded-xl border",
            isOps
              ? "divide-[var(--ops-border)] border-[var(--ops-border)] bg-[var(--ops-panel)]"
              : "divide-border/60 border-border/70 bg-card/30",
          )}
        >
          {templates.map((item) => {
            const active = item.id === activeId;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  data-testid={`email-preview-template-${item.id}`}
                  aria-pressed={active}
                  onClick={() => setTemplateId(item.id)}
                  className={cn(
                    "captain-focus-ring flex w-full flex-col items-start gap-0.5 px-3 py-2.5 text-left transition-colors",
                    active
                      ? isOps
                        ? "bg-[var(--ops-hover)]"
                        : "bg-card"
                      : isOps
                        ? "hover:bg-[var(--ops-hover)]"
                        : "hover:bg-card/60",
                  )}
                >
                  <span
                    className={cn(
                      "text-sm font-medium",
                      isOps ? "text-[var(--ops-fg)]" : "text-foreground",
                    )}
                  >
                    {item.title}
                  </span>
                  <span
                    className={cn(
                      "captain-type-meta",
                      isOps
                        ? "text-[var(--ops-muted)]"
                        : "text-muted-foreground",
                    )}
                  >
                    {item.description}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        {rendered && template ? (
          <div className="min-w-0 max-w-full space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  "rounded-md border px-2 py-0.5 text-xs font-medium",
                  rendered.lockup
                    ? isOps
                      ? "border-[var(--ops-border)] text-[var(--ops-fg)]"
                      : "border-border/70 text-foreground"
                    : "border-amber-500/35 text-amber-800 dark:text-amber-200",
                )}
                title={rendered.lockup ? undefined : copy.noLockupHint}
              >
                {rendered.lockup ? copy.lockup : copy.noLockup}
              </span>
              <p
                className={cn(
                  "min-w-0 break-words text-sm",
                  isOps ? "text-[var(--ops-fg)]" : "text-foreground",
                )}
              >
                <span
                  className={cn(
                    "captain-type-meta mr-1.5",
                    isOps ? "text-[var(--ops-muted)]" : "text-muted-foreground",
                  )}
                >
                  {copy.subject}
                </span>
                {rendered.subject}
              </p>
            </div>

            <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
              <SegmentedControl
                aria-label={copy.widthAria}
                options={[
                  { value: "inbox", label: copy.widthInbox },
                  { value: "phone", label: copy.widthPhone },
                ]}
                value={width}
                onChange={setWidth}
              />
              {"locales" in template && template.locales ? (
                <label className="sr-only" htmlFor="email-preview-locale">
                  {copy.localeAria}
                </label>
              ) : null}
              {"locales" in template && template.locales ? (
                <select
                  id="email-preview-locale"
                  className={cn(
                    "captain-input captain-focus-ring h-10 w-full min-w-0 max-w-[11rem] text-sm",
                    isOps &&
                      "border-[var(--ops-border)] bg-[var(--ops-panel)] text-[var(--ops-fg)]",
                  )}
                  value={
                    (template.locales as readonly string[]).includes(locale)
                      ? locale
                      : template.locales[0]
                  }
                  onChange={(event) => setLocale(event.target.value)}
                  aria-label={copy.localeAria}
                >
                  {APP_REQUEST_LOCALE_OPTIONS.filter((option) =>
                    (template.locales as readonly string[]).includes(
                      option.code,
                    ),
                  ).map((option) => (
                    <option key={option.code} value={option.code}>
                      {option.shortCode} · {option.nativeLabel}
                    </option>
                  ))}
                </select>
              ) : null}
              {"variants" in template && template.variants ? (
                <SegmentedControl
                  aria-label={copy.variantAria}
                  options={EMAIL_PREVIEW_FEEDBACK_VARIANTS.map((item) => ({
                    value: item.id,
                    label: item.title,
                  }))}
                  value={variant}
                  onChange={setVariant}
                />
              ) : null}
            </div>

            <div
              className={cn(
                "min-w-0 max-w-full overflow-x-auto rounded-xl border",
                isPhone ? "p-1 sm:p-2" : "p-3",
                isOps
                  ? "border-[var(--ops-border)] bg-[var(--ops-hover)]"
                  : "border-border/70 bg-[#d8d2c4]/80",
              )}
            >
              {isPhone ? (
                <EmailPreviewIphoneFrame chrome={EMAIL_PREVIEW_INBOX_CHROME}>
                  {previewFrame}
                </EmailPreviewIphoneFrame>
              ) : (
                previewFrame
              )}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
