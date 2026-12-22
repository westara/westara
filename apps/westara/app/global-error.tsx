"use client";

import { useEffect } from "react";

import { StandaloneLegalLinks } from "@/components/captain/standalone-legal-links";

import { reportException } from "@/lib/observability/report-exception";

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
  useEffect(() => {
    reportException(error, {
      route: "global-error",
      tags: error.digest ? { digest: error.digest } : undefined,
      extras: error.digest ? { digest: error.digest } : undefined,
    });
  }, [error]);

  return (
    <html lang="en">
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
          <StandaloneLegalLinks className="standalone-legal-links--below" />
        </div>
      </body>
    </html>
  );
}
