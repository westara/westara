"use client";

import type { CSSProperties, ReactNode } from "react";

import { EMAIL_PREVIEW_INBOX_CHROME } from "@/lib/email/email-preview-catalog-shared";

type EmailPreviewIphoneFrameProps = {
  children: ReactNode;
  /** Screen canvas — same cream as the iframe document. */
  chrome?: string;
};

function CellularIcon() {
  return (
    <svg
      viewBox="0 0 17 12"
      width="17"
      height="12"
      fill="currentColor"
      role="presentation"
      focusable="false"
      aria-hidden
    >
      <rect x="0" y="8" width="3" height="4" rx="0.7" />
      <rect x="4.5" y="5.5" width="3" height="6.5" rx="0.7" />
      <rect x="9" y="3" width="3" height="9" rx="0.7" />
      <rect x="13.5" y="0" width="3" height="12" rx="0.7" />
    </svg>
  );
}

function WifiIcon() {
  return (
    <svg
      viewBox="0 0 16 12"
      width="16"
      height="12"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      role="presentation"
      focusable="false"
      aria-hidden
    >
      <path d="M1.6 4.2a8.4 8.4 0 0 1 12.8 0" strokeWidth="1.5" />
      <path d="M4.1 6.8a4.8 4.8 0 0 1 7.8 0" strokeWidth="1.5" />
      <circle cx="8" cy="10.1" r="1.15" fill="currentColor" stroke="none" />
    </svg>
  );
}

function BatteryIcon() {
  return (
    <svg
      viewBox="0 0 27 13"
      width="25"
      height="12"
      fill="none"
      role="presentation"
      focusable="false"
      aria-hidden
    >
      <rect
        x="0.6"
        y="0.6"
        width="22.2"
        height="11.8"
        rx="2.6"
        stroke="currentColor"
        strokeWidth="1.2"
        opacity="0.45"
      />
      <rect
        x="2.3"
        y="2.3"
        width="18.4"
        height="8.4"
        rx="1.4"
        fill="currentColor"
      />
      <path
        d="M24.4 4.2c.9.4 1.4 1.1 1.4 2.3s-.5 1.9-1.4 2.3"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.45"
      />
    </svg>
  );
}

/**
 * Graphite iPhone chassis for Brand Lab / Ops phone-width email previews.
 * Chrome is decorative; the iframe remains the accessible preview.
 */
export function EmailPreviewIphoneFrame({
  children,
  chrome = EMAIL_PREVIEW_INBOX_CHROME,
}: EmailPreviewIphoneFrameProps) {
  return (
    <div className="email-preview-iphone-stage">
      <div
        className="email-preview-iphone"
        data-testid="email-preview-iphone"
        style={{ "--email-preview-chrome": chrome } as CSSProperties}
      >
        <span
          className="email-preview-iphone__btn email-preview-iphone__btn--action"
          aria-hidden
        />
        <span
          className="email-preview-iphone__btn email-preview-iphone__btn--vol-up"
          aria-hidden
        />
        <span
          className="email-preview-iphone__btn email-preview-iphone__btn--vol-down"
          aria-hidden
        />
        <span
          className="email-preview-iphone__btn email-preview-iphone__btn--power"
          aria-hidden
        />
        <div className="email-preview-iphone__glass">
          <div className="email-preview-iphone__screen">{children}</div>
          <div className="email-preview-iphone__status" aria-hidden>
            <span className="email-preview-iphone__time">9:41</span>
            <span className="email-preview-iphone__island">
              <span className="email-preview-iphone__speaker" />
              <span className="email-preview-iphone__lens" />
            </span>
            <span className="email-preview-iphone__sys">
              <CellularIcon />
              <WifiIcon />
              <BatteryIcon />
            </span>
          </div>
          <div className="email-preview-iphone__home" aria-hidden>
            <span className="email-preview-iphone__indicator" />
          </div>
        </div>
      </div>
    </div>
  );
}
