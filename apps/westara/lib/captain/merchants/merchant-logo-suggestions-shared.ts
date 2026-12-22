import type { MerchantLogoQueueRow } from "@/lib/captain/merchants/merchant-logo-queue-shared";
import { normalizeMerchantLabel } from "@/lib/captain/merchants/merchant-logo-shared";

const SUGGESTION_LIMIT = 5;
const BUSY_HITS = 3;
const TOKEN_MIN = 4;

export type MerchantLogoSuggestion =
  | {
      kind: "covered";
      id: string;
      label: string;
      labelHash: string;
      pinPhrase: string;
      domain: string;
      hits: number;
    }
  | {
      kind: "near";
      id: string;
      label: string;
      labelHash: string;
      pinPhrase: string;
      domain: string;
      hits: number;
    }
  | {
      kind: "busy";
      id: string;
      token: string;
      hits: number;
      examples: string[];
    };

type Pin = { phrase: string; domain: string };

/**
 * Names a developer might pin, from asked rows only.
 * Covered means a pin already matches. Near means a small spelling gap.
 * Busy means one unknown word was asked often. Nothing is saved.
 */
export function suggestMerchantLogoLocks(
  rows: readonly MerchantLogoQueueRow[],
): MerchantLogoSuggestion[] {
  const pins = pinsFrom(rows);
  const open = rows.filter((row) => row.verdict === "open" && row.label);
  const covered: MerchantLogoSuggestion[] = [];
  const near: MerchantLogoSuggestion[] = [];
  const used = new Set<string>();

  for (const row of open) {
    const hit = coveringPin(row.label, pins);
    if (!hit) continue;
    used.add(row.labelHash);
    covered.push({
      kind: "covered",
      id: `covered:${row.labelHash}`,
      label: row.label,
      labelHash: row.labelHash,
      pinPhrase: hit.phrase,
      domain: hit.domain,
      hits: row.hitCount,
    });
  }

  for (const row of open) {
    if (used.has(row.labelHash)) continue;
    const hit = nearestPin(row.label, pins);
    if (!hit) continue;
    used.add(row.labelHash);
    near.push({
      kind: "near",
      id: `near:${row.labelHash}`,
      label: row.label,
      labelHash: row.labelHash,
      pinPhrase: hit.phrase,
      domain: hit.domain,
      hits: row.hitCount,
    });
  }

  const busy = busyTokens(
    open.filter((row) => !used.has(row.labelHash)),
    pins,
  );
  return [...trim(near), ...trim(busy), ...trim(covered)];
}

function pinsFrom(rows: readonly MerchantLogoQueueRow[]): Pin[] {
  const pins: Pin[] = [];
  for (const row of rows) {
    if (row.verdict !== "pinned" || !row.domain || !row.label) continue;
    pins.push({ phrase: row.label, domain: row.domain });
  }
  return pins;
}

function coveringPin(label: string, pins: readonly Pin[]): Pin | null {
  const text = normalizeMerchantLabel(label);
  if (!text) return null;
  const padded = ` ${text} `;
  let best: { pin: Pin; length: number } | null = null;
  for (const pin of pins) {
    const phrase = normalizeMerchantLabel(pin.phrase);
    if (!phrase || phrase === text) continue;
    if (!padded.includes(` ${phrase} `)) continue;
    if (!best || phrase.length > best.length)
      best = { pin, length: phrase.length };
  }
  return best?.pin ?? null;
}

function nearestPin(label: string, pins: readonly Pin[]): Pin | null {
  const text = normalizeMerchantLabel(label);
  const token = text.split(" ")[0] ?? "";
  if (!text || token.length < TOKEN_MIN) return null;
  let best: { pin: Pin; score: number } | null = null;
  for (const pin of pins) {
    const phrase = normalizeMerchantLabel(pin.phrase);
    if (!phrase || phrase === text) continue;
    const score = nearScore(token, phrase);
    if (score == null) continue;
    if (!best || score < best.score) best = { pin, score };
  }
  return best?.pin ?? null;
}

function nearScore(token: string, phrase: string): number | null {
  const gap = Math.abs(token.length - phrase.length);
  if (gap > 2 || token.length < TOKEN_MIN || phrase.length < TOKEN_MIN) {
    return null;
  }
  const distance = levenshtein(token, phrase);
  if (distance === 1) return distance;
  const [shorter, longer] =
    token.length <= phrase.length ? [token, phrase] : [phrase, token];
  if (
    distance <= 2 &&
    shorter.length >= TOKEN_MIN &&
    isSubsequence(shorter, longer)
  ) {
    return distance;
  }
  return null;
}

function busyTokens(
  rows: readonly MerchantLogoQueueRow[],
  pins: readonly Pin[],
): MerchantLogoSuggestion[] {
  const pinnedTokens = new Set(
    pins.map((pin) => normalizeMerchantLabel(pin.phrase).split(" ")[0] ?? ""),
  );
  const groups = new Map<string, { hits: number; examples: string[] }>();
  for (const row of rows) {
    const token = normalizeMerchantLabel(row.label).split(" ")[0] ?? "";
    if (token.length < TOKEN_MIN || pinnedTokens.has(token)) continue;
    const group = groups.get(token) ?? { hits: 0, examples: [] };
    group.hits += row.hitCount;
    if (group.examples.length < 3) group.examples.push(row.label);
    groups.set(token, group);
  }
  return [...groups.entries()]
    .filter(([, group]) => group.hits >= BUSY_HITS)
    .sort((a, b) => b[1].hits - a[1].hits || a[0].localeCompare(b[0]))
    .map(([token, group]) => ({
      kind: "busy" as const,
      id: `busy:${token}`,
      token,
      hits: group.hits,
      examples: group.examples,
    }));
}

function trim(items: MerchantLogoSuggestion[]): MerchantLogoSuggestion[] {
  return items.slice(0, SUGGESTION_LIMIT);
}

function isSubsequence(shorter: string, longer: string): boolean {
  let index = 0;
  for (const char of longer) {
    if (char === shorter[index]) index += 1;
    if (index === shorter.length) return true;
  }
  return false;
}

function levenshtein(left: string, right: string): number {
  const prev = Array.from({ length: right.length + 1 }, (_, index) => index);
  const next = Array.from({ length: right.length + 1 }, () => 0);
  for (let i = 1; i <= left.length; i += 1) {
    next[0] = i;
    for (let j = 1; j <= right.length; j += 1) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      next[j] = Math.min(next[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= right.length; j += 1) prev[j] = next[j] ?? 0;
  }
  return prev[right.length] ?? 0;
}
