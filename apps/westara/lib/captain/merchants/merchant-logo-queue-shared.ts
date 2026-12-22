/**
 * Ops pin queue for a cleaned company label.
 * The label is the token Logo.dev was asked, never a booking line.
 */

import { canonicalMerchantDomain } from "@/lib/captain/merchants/merchant-logo-query-shared";

export const MERCHANT_LOGO_VERDICTS = ["open", "pinned", "rejected"] as const;

export type MerchantLogoVerdict = (typeof MERCHANT_LOGO_VERDICTS)[number];

export type MerchantLogoQueueRow = {
  labelHash: string;
  label: string;
  domain: string | null;
  status: "ready" | "missing";
  verdict: MerchantLogoVerdict;
  hitCount: number;
  /** Set only after a domain is pinned. Null is not a category. */
  category: string | null;
};

const LABEL_TEXT = /^[a-z0-9][a-z0-9. -]*$/;
const LABEL_HASH = /^[a-f0-9]{64}$/;

/** Company token safe to store and show in ops. Anything else stays a hash. */
export function merchantLogoLabelText(raw: string): string | null {
  const label = raw.trim().toLowerCase().replace(/\s+/g, " ");
  if (label.length < 2 || label.length > 80) return null;
  if (!LABEL_TEXT.test(label) || label.includes("..")) return null;
  // A four-digit run is an account number, not a company token.
  if (/\d{4,}/.test(label)) return null;
  return label;
}

export function isMerchantLogoLabelHash(value: string): boolean {
  return LABEL_HASH.test(value);
}

const LOGO_DEV_SEARCH = "https://www.logo.dev/search";

export type MerchantLogoDevSearch = {
  href: string;
  query: string;
  /** Domain on the row, or the cleaned name when no domain is ready. */
  kind: "domain" | "name";
};

/**
 * Public Logo.dev search for the domain on the row.
 * A typed host wins. Otherwise the cleaned name is the query.
 * A scheme, a path, or a booking line is never sent.
 */
export function merchantLogoDevSearchUrl(input: {
  label: string;
  domain: string | null | undefined;
}): MerchantLogoDevSearch | null {
  const domain = input.domain ? merchantLogoPinDomain(input.domain) : null;
  const query = domain ?? merchantLogoLabelText(input.label);
  if (!query) return null;
  const url = new URL(LOGO_DEV_SEARCH);
  url.searchParams.set("q", query);
  return {
    href: url.toString(),
    query,
    kind: domain ? "domain" : "name",
  };
}

/**
 * Extra booking text for a domain that is already pinned.
 * A hostname is not a search phrase.
 */
export function merchantLogoAliasPhrase(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || merchantLogoPinDomain(trimmed)) return null;
  return merchantLogoLabelText(trimmed);
}

/**
 * Shop name stored for a domain an operator fetches.
 * liferant.de matches bookings that contain liferant.
 */
export function merchantLogoPhraseFromDomain(raw: string): string | null {
  const domain = merchantLogoPinDomain(raw);
  if (!domain) return null;
  const first = domain.split(".")[0] ?? "";
  return merchantLogoLabelText(first);
}

/**
 * A typed shop name to store besides the host label.
 * "norma" on norma.de is already the host label, so it returns null.
 * "amzn" on amazon.de is the extra name.
 */
export function merchantLogoExtraPinPhrase(
  typed: string | null | undefined,
  domain: string,
): string | null {
  const extra = typed ? merchantLogoAliasPhrase(typed) : null;
  const host = merchantLogoPhraseFromDomain(domain);
  if (!extra || extra === host) return null;
  return extra;
}

/**
 * One shop word from a search. A sentence only finds a logo.
 * The booking name is added on its own.
 */
export function merchantLogoSearchPinPhrase(
  typed: string | null | undefined,
): string | null {
  const label = typed ? merchantLogoLabelText(typed) : null;
  if (!label || label.includes(" ") || merchantLogoPinDomain(label)) {
    return null;
  }
  return label;
}

export type MerchantLogoAliasIssue = {
  field: "phrase" | "domain" | "form";
  message: string;
};

/**
 * Why "match a booking" cannot be saved yet.
 * Null means the fields are empty or the add can be sent.
 */
export function merchantLogoAliasAddIssue(
  phraseRaw: string,
  domainRaw: string,
  rows: readonly Pick<MerchantLogoQueueRow, "label" | "domain" | "verdict">[],
  /** False when the loaded queue stopped at its cap and may hide a pin. */
  queueComplete = true,
): MerchantLogoAliasIssue | null {
  const phraseTrim = phraseRaw.trim();
  const domainTrim = domainRaw.trim();
  if (!phraseTrim && !domainTrim) return null;

  if (phraseTrim) {
    if (merchantLogoPinDomain(phraseTrim)) {
      return { field: "phrase", message: "That is a domain. Pin it above." };
    }
    if (!merchantLogoAliasPhrase(phraseTrim)) {
      return {
        field: "phrase",
        message: "Use a shop name, not a booking line.",
      };
    }
  }

  const domain = domainTrim ? merchantLogoPinDomain(domainTrim) : null;
  if (domainTrim && !domain) {
    return {
      field: "domain",
      message: "Enter a domain such as amazon.de.",
    };
  }
  if (!phraseTrim || !domain) return null;

  const phrase = merchantLogoAliasPhrase(phraseTrim);
  if (!phrase) return null;

  const same = rows.find((row) => row.label === phrase);
  if (same?.verdict === "rejected") {
    return { field: "form", message: "That name was rejected." };
  }
  if (same?.verdict === "pinned" && same.domain === domain) {
    return { field: "form", message: "That name is already on this domain." };
  }
  if (same?.verdict === "pinned" && same.domain && same.domain !== domain) {
    return {
      field: "form",
      message: `That name is already pinned to ${same.domain}.`,
    };
  }
  if (phrase === merchantLogoPhraseFromDomain(domain)) {
    return {
      field: "phrase",
      message: "That name is already the site name.",
    };
  }
  const pinned = rows.some(
    (row) => row.verdict === "pinned" && row.domain === domain,
  );
  if (queueComplete && !pinned) {
    return {
      field: "domain",
      message: "Pin that domain first. This does not search.",
    };
  }
  return null;
}

/** Hostname an operator may pin. A scheme or path is dropped first. */
export function merchantLogoPinDomain(raw: string): string | null {
  const host = raw
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, "")
    .split("/")[0]
    ?.split("?")[0]
    ?.replace(/\.$/, "");
  if (!host) return null;
  return canonicalMerchantDomain(host);
}

export function isMerchantLogoVerdict(
  value: string,
): value is MerchantLogoVerdict {
  return (MERCHANT_LOGO_VERDICTS as readonly string[]).includes(value);
}

/**
 * What a cached name row should do on the next ask.
 * Pin and reject stick. An open row is served only while it is fresh.
 */
export function merchantLogoNameAnswer(input: {
  verdict: string;
  domain: string | null;
  status: string;
  fresh: boolean;
}): { serve: string | null; fetch: boolean } {
  if (input.verdict === "rejected") return { serve: null, fetch: false };
  if (input.verdict === "pinned" && input.domain) {
    return { serve: input.domain, fetch: false };
  }
  if (input.fresh) {
    return {
      serve: input.status === "ready" ? input.domain : null,
      fetch: false,
    };
  }
  return { serve: null, fetch: true };
}

/** Most-asked labels first. The label is the tie-break. */
export function sortMerchantLogoQueue(
  rows: readonly MerchantLogoQueueRow[],
): MerchantLogoQueueRow[] {
  return [...rows].sort((a, b) => {
    if (b.hitCount !== a.hitCount) return b.hitCount - a.hitCount;
    return a.label.localeCompare(b.label);
  });
}
