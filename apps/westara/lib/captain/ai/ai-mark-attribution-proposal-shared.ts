/** Deterministic mark_attribution proposals. Label only — never user_id. */

import {
  isConfirmableMarkAttributionProposal,
  markAttributionPathForId,
  parseActionProposal,
} from "@/lib/captain/ai/ai-action-proposal-shared";
import type { ActionProposalView } from "@/lib/captain/ai/ai-recategorize-proposal-shared";
import { redactIbanLikeTokens } from "@/lib/captain/ai/ai-tools-redact-shared";
import type { AccountAttribution } from "@/lib/household/attribution-shared";

export const MARK_ATTRIBUTION_LABELS = ["mine", "joint", "partner"] as const;

export type MarkAttributionLabel = (typeof MARK_ATTRIBUTION_LABELS)[number];

export type MarkAttributionCandidate = {
  id: string;
  name: string;
  attribution: AccountAttribution;
};

const MARK_VERB =
  /\b(mark|label|tag|kennzeichn\w*|markier\w*|zuordn\w*)\b|\bset (this |the |it )?(account )?as\b|\bals (gemeinsam|partner|meins?|meine?)\b/;

/**
 * High-intent attribution ask only. Silence on spend questions or mixed labels.
 */
export function markAttributionFromIntent(
  text: string,
): MarkAttributionLabel | null {
  const raw = text.trim().toLowerCase();
  if (!raw) return null;
  if (!MARK_VERB.test(raw)) return null;

  const wantsJoint = /\bas joint\b|\bjoint\b|\bgemeinsam(es|er|en|e)?\b/.test(
    raw,
  );
  const wantsPartner = /\bas partner\b|\bpartner\b/.test(raw);
  const wantsMine =
    /\bas mine\b|\bmine\b|\bals mein(e|s|em|en)?\b|\bmeins\b/.test(raw);

  const hits: MarkAttributionLabel[] = [];
  if (wantsJoint) hits.push("joint");
  if (wantsPartner) hits.push("partner");
  if (wantsMine) hits.push("mine");
  if (hits.length !== 1) return null;
  return hits[0] ?? null;
}

function mentionedAccounts(
  text: string,
  accounts: readonly MarkAttributionCandidate[],
): MarkAttributionCandidate[] {
  const raw = text.trim().toLowerCase();
  const hits: MarkAttributionCandidate[] = [];
  for (const account of accounts) {
    const name = account.name.trim().toLowerCase();
    if (name.length < 3) continue;
    if (!raw.includes(name)) continue;
    hits.push(account);
  }
  if (hits.length <= 1) return hits;
  let longest = 0;
  for (const hit of hits) {
    longest = Math.max(longest, hit.name.trim().length);
  }
  return hits.filter((hit) => hit.name.trim().length === longest);
}

function pickMarkAttributionAccount(
  text: string,
  accounts: readonly MarkAttributionCandidate[],
  target: MarkAttributionLabel,
): MarkAttributionCandidate | null {
  const named = mentionedAccounts(text, accounts);
  if (named.length > 1) return null;
  if (named.length === 1) {
    const account = named[0];
    if (!account || account.attribution === target) return null;
    return account;
  }

  const unlabeled = accounts.filter(
    (account) => account.attribution === "unassigned",
  );
  const thisAccount =
    /\b(this|the) accounts?\b|\bdieses konto\b|\bdas konto\b|\bdem konto\b/.test(
      text.trim().toLowerCase(),
    );
  if (accounts.length === 1) {
    const only = accounts[0];
    if (!only || only.attribution === target) return null;
    return only;
  }
  if (unlabeled.length === 1 && thisAccount) {
    const only = unlabeled[0];
    if (!only || only.attribution === target) return null;
    return only;
  }
  return null;
}

export function buildMarkAttributionProposalFromIntent(input: {
  text: string;
  accounts: readonly MarkAttributionCandidate[];
  canEmit?: boolean;
}): ActionProposalView | null {
  if (input.canEmit === false) return null;
  const target = markAttributionFromIntent(input.text);
  if (!target) return null;
  const account = pickMarkAttributionAccount(
    input.text,
    input.accounts,
    target,
  );
  if (!account) return null;

  const name = redactIbanLikeTokens(account.name.trim()) || account.id;
  const proposal = parseActionProposal({
    id: `ma:${account.id}:${target}`,
    kind: "mark_attribution",
    title: `Mark “${name}” as ${target}`,
    preview: {
      count: 1,
      from: account.attribution,
      to: target,
      sampleIds: [account.id],
    },
    applyPath: markAttributionPathForId(account.id),
    payload: { accountId: account.id, attribution: target },
  });
  if (!isConfirmableMarkAttributionProposal(proposal)) return null;
  return {
    proposal,
    samples: [
      {
        id: account.id,
        date: "",
        payee: name,
        amount: 0,
      },
    ],
  };
}
