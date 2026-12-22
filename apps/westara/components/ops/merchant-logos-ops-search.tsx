"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { QueueMark } from "@/components/ops/merchant-logos-ops-queue-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  merchantLogoLabelText,
  merchantLogoPhraseFromDomain,
  merchantLogoPinDomain,
  merchantLogoSearchPinPhrase,
} from "@/lib/captain/merchants/merchant-logo-queue-shared";
import type {
  MerchantLogoSearchMethod,
  MerchantLogoSearchResponse,
} from "@/lib/captain/merchants/merchant-logo-search-shared";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";

const SEARCH_PAUSE_MS = 450;

export function MerchantLogoBrandSearch({
  seek,
  pending,
  onPin,
}: {
  seek: { label: string; nonce: number } | null;
  pending: boolean;
  onPin: (input: { domain: string; phrase: string | null }) => Promise<void>;
}) {
  const [draft, setDraft] = useState("");
  const [method, setMethod] = useState<MerchantLogoSearchMethod>("typeahead");
  const [armed, setArmed] = useState(false);
  const [seenNonce, setSeenNonce] = useState(0);
  const [pinningDomain, setPinningDomain] = useState<string | null>(null);
  const clean = merchantLogoLabelText(draft);
  const host = merchantLogoPinDomain(draft);

  if (seek && seek.nonce !== seenNonce) {
    setSeenNonce(seek.nonce);
    const q = merchantLogoLabelText(seek.label);
    if (q) {
      setDraft(q);
      setMethod("match");
      setArmed(!merchantLogoPinDomain(q));
    }
  }

  useEffect(() => {
    if (host || !clean || method !== "typeahead" || armed) return;
    const timer = window.setTimeout(() => {
      setArmed(true);
    }, SEARCH_PAUSE_MS);
    return () => window.clearTimeout(timer);
  }, [armed, clean, host, method]);

  const search = useQuery({
    queryKey: ["ops-merchant-logo-search", clean, method] as const,
    enabled: clean != null && armed && host == null,
    retry: false,
    staleTime: 10 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    refetchOnWindowFocus: false,
    queryFn: ({ queryKey }) => {
      const q = queryKey[1];
      const asked = queryKey[2];
      if (
        typeof q !== "string" ||
        (asked !== "match" && asked !== "typeahead")
      ) {
        throw new Error("Missing brand query");
      }
      const params = new URLSearchParams({ q, method: asked });
      return fetchOpsJson<MerchantLogoSearchResponse>(
        `/api/ops/merchant-logos/search?${params.toString()}`,
      );
    },
  });

  const rejected = draft.trim().length >= 2 && clean == null && host == null;
  const outcome = host ? null : search.data?.outcome;
  const candidates = host ? [] : (search.data?.candidates ?? []);
  const busy = pending || pinningDomain != null;
  const hostName = host ? merchantLogoPhraseFromDomain(host) : null;
  const severalWords = clean?.includes(" ");

  async function pin(domain: string, phrase: string | null) {
    setPinningDomain(domain);
    try {
      await onPin({ domain, phrase });
      setDraft("");
      setArmed(false);
      setMethod("typeahead");
    } finally {
      setPinningDomain(null);
    }
  }

  function searchNow() {
    if (!clean || host) return;
    setMethod("match");
    setArmed(true);
  }

  let status: string | null = null;
  if (pinningDomain) status = "Pinning…";
  else if (rejected) status = "Use a company name, not a booking line.";
  else if (search.isFetching && !host) status = "Searching…";
  else if (search.error && !host) status = "Could not search Logo.dev.";
  else if (clean && armed && !host && outcome === "none") {
    status = "No brand for that name.";
  } else if (clean && armed && !host && outcome === "unavailable") {
    status = "Logo.dev search is unavailable.";
  }

  return (
    <div id="merchant-logo-brand-search" className="mt-3 space-y-2">
      <div className="space-y-1">
        <Label htmlFor="merchant-logo-brand-search-input">Find a logo</Label>
        <p
          id="merchant-logo-brand-search-hint"
          className="m-0 text-sm text-[var(--ops-muted)]"
        >
          A shop name searches. A domain such as dm.de pins that site.
        </p>
      </div>
      <form
        className="flex flex-col gap-2 sm:flex-row sm:items-center"
        onSubmit={(event) => {
          event.preventDefault();
          if (host) {
            void pin(host, null);
            return;
          }
          searchNow();
        }}
      >
        <Input
          id="merchant-logo-brand-search-input"
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            setMethod("typeahead");
            setArmed(false);
          }}
          placeholder="dm or dm.de"
          maxLength={200}
          autoComplete="off"
          spellCheck={false}
          aria-describedby="merchant-logo-brand-search-hint"
          className="captain-input captain-focus-ring h-11 sm:h-10"
        />
        <Button
          type="submit"
          disabled={busy || (host == null && !clean)}
          variant={host ? "default" : "outline"}
          className={
            host
              ? "ops-primary-action h-11 sm:h-10"
              : "h-11 border-[var(--ops-border)] bg-[var(--ops-panel)] sm:h-10"
          }
        >
          {host ? "Pin" : "Search"}
        </Button>
      </form>
      {host && hostName && !status ? (
        <p className="m-0 text-sm text-[var(--ops-muted)]" role="status">
          Pin saves the name {hostName}
        </p>
      ) : null}
      {severalWords && !status ? (
        <p className="m-0 text-sm text-[var(--ops-muted)]" role="status">
          Several words only search. Add the booking name below.
        </p>
      ) : null}
      {status ? (
        <p className="m-0 text-sm text-[var(--ops-fg)]" role="status">
          {status}
        </p>
      ) : null}
      {outcome === "hits" && candidates.length > 0 ? (
        <ul className="m-0 list-none space-y-2 p-0">
          {candidates.map((candidate) => (
            <li key={candidate.domain} className="flex items-center gap-3">
              <QueueMark domain={candidate.domain} />
              <div className="min-w-0 flex-1">
                <p className="m-0 truncate text-sm font-medium text-[var(--ops-fg)]">
                  {candidate.name}
                </p>
                <p className="m-0 truncate font-mono text-sm text-[var(--ops-fg-muted)]">
                  {candidate.domain}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                disabled={busy}
                className="ops-primary-action h-10 shrink-0"
                aria-label={`Pin ${candidate.domain}`}
                onClick={() => {
                  void pin(
                    candidate.domain,
                    merchantLogoSearchPinPhrase(clean),
                  );
                }}
              >
                Pin
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
