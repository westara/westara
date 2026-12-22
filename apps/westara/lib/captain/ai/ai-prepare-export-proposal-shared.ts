/** Deterministic prepare_export proposal. Phase C — no ledger writes. */

import {
  isConfirmablePrepareExportProposal,
  PREPARE_EXPORT_APPLY_PATH,
  parseActionProposal,
} from "@/lib/captain/ai/ai-action-proposal-shared";
import type { ActionProposalView } from "@/lib/captain/ai/ai-recategorize-proposal-shared";

export type PrepareExportKind = "json" | "pdf";

/**
 * High-intent export ask only. Silence on books questions, recategorize,
 * or a bare "pdf" with no export verb.
 */
export function prepareExportKindFromIntent(
  text: string,
): PrepareExportKind | null {
  const raw = text.trim().toLowerCase();
  if (!raw) return null;

  const wantsExport =
    /\bexport(iere|ieren)?\b/.test(raw) ||
    /\bdatenexport\b/.test(raw) ||
    (/\bdownload\b/.test(raw) && /\b(data|json|books|export)\b/.test(raw)) ||
    (/\bherunterladen\b/.test(raw) &&
      /\b(daten|json|bücher|buecher|export)\b/.test(raw)) ||
    /\btax package\b/.test(raw) ||
    /\bsteuerberater\b/.test(raw) ||
    /\bjahresabschluss\b/.test(raw) ||
    /\byear-?end (summary|report|export|package)\b/.test(raw);

  if (!wantsExport) return null;
  return "json";
}

export function buildPrepareExportProposal(input: {
  kind: PrepareExportKind;
}): ActionProposalView | null {
  const format = input.kind === "pdf" ? "PDF" : "JSON";
  const proposal = parseActionProposal({
    id: `pe:${input.kind}`,
    kind: "prepare_export",
    title: `Prepare ${format} export`,
    preview: {
      count: 1,
      from: format,
      sampleIds: [],
    },
    applyPath: PREPARE_EXPORT_APPLY_PATH,
    payload: { kind: input.kind },
  });
  if (!isConfirmablePrepareExportProposal(proposal)) return null;
  return { proposal, samples: [] };
}

export function buildPrepareExportProposalFromIntent(
  text: string,
): ActionProposalView | null {
  const kind = prepareExportKindFromIntent(text);
  if (!kind) return null;
  return buildPrepareExportProposal({ kind });
}
