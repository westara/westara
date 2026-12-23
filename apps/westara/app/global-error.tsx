"use client";

import { useEffect, useSyncExternalStore } from "react";

import { StandaloneLegalLinks } from "@/components/captain/standalone-legal-links";

import { reportException } from "@/lib/observability/report-exception";

/**
 * No providers here. The first render runs while the failed page is still in
 * the document, so its <html> tells whether the install is self-hosted
 * (app/layout.tsx). The <html> below repeats the marker to keep that answer.
 */
function isSelfHostedPage(): boolean {
  return document.documentElement.dataset.captainDeployment === "sovereign";
}

/** The server can't tell, so it keeps the links the hosted app must show. */
function isSelfHostedOnServer(): boolean {
  return false;
}

/** The marker never changes while a page is open. */
function subscribeToNothing(): () => void {
  return () => undefined;
}

/**
 * Root App Router error boundary — required for Sentry to see fatal client render errors.
 * Keep UI minimal; captain segment has a richer error.tsx.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const selfHosted = useSyncExternalStore(
    subscribeToNothing,
    isSelfHostedPage,
    isSelfHostedOnServer,
  );

  useEffect(() => {
    reportException(error, {
      route: "global-error",
      tags: error.digest ? { digest: error.digest } : undefined,
      extras: error.digest ? { digest: error.digest } : undefined,
    });
  }, [error]);

  return (
    <html
      lang="en"
      data-captain-deployment={selfHosted ? "sovereign" : undefined}
    >
      <body
        style={{
          fontFamily: "system-ui, sans-serif",
          margin: 0,
          padding: "2rem",
          display: "flex",
          minHeight: "100vh",
          alignItems: "center",
          justifyContent: "center",
          background: "#0c0c0e",
          color: "#f4f4f5",
        }}
      >
        <div
          style={{
            maxWidth: 28 * 16,
            textAlign: "center",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
          }}
        >
          <h1 style={{ fontSize: "1.125rem", fontWeight: 600 }}>
            Something went wrong
          </h1>
          <p
            style={{
              marginTop: "0.75rem",
              fontSize: "0.875rem",
              opacity: 0.75,
            }}
          >
            {error.message || "An unexpected error occurred."}
          </p>
          {error.digest ? (
            <p
              style={{
                marginTop: "0.5rem",
                fontFamily: "ui-monospace, monospace",
                fontSize: "0.625rem",
                opacity: 0.55,
              }}
            >
              Reference {error.digest}
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => reset()}
            style={{
              marginTop: "1.25rem",
              padding: "0.5rem 1rem",
              borderRadius: 6,
              border: "1px solid #3f3f46",
              background: "#18181b",
              color: "#fafafa",
              cursor: "pointer",
            }}
          >
            Try again
          </button>
          {selfHosted ? null : (
            <StandaloneLegalLinks className="standalone-legal-links--below" />
          )}
        </div>
      </body>
    </html>
  );
}
