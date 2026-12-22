/** Client-safe ActionProposal — types + Zod. Phase C Apply: recategorize, create_rule, apply_rule, link_transfer, adjust_envelope, prepare_export, mark_attribution. */

import { z } from "zod";

export const ACTION_PROPOSAL_KINDS = [
  "recategorize",
  "create_rule",
  "apply_rule",
  "adjust_envelope",
  "mark_attribution",
  "link_transfer",
  "prepare_export",
] as const;

export type ActionProposalKind = (typeof ACTION_PROPOSAL_KINDS)[number];

export const actionProposalPreviewSchema = z.object({
  count: z.number().int().nonnegative(),
  from: z.string().max(120).optional(),
  to: z.string().max(120).optional(),
  sampleIds: z.array(z.string().min(1)).max(20),
});

const applyPathSchema = z
  .string()
  .min(1)
  .max(256)
  .regex(/^\/api\//, "applyPath must be an existing /api/ route");

const recategorizePayloadSchema = z.object({
  transactionIds: z.array(z.string().min(1)).min(1).max(200),
  category: z.string().min(1).max(80),
});

const createRulePayloadSchema = z.object({
  payeeContains: z.string().min(1).max(120),
  category: z.string().min(1).max(80),
});

const applyRulePayloadSchema = z.object({
  ruleId: z.string().min(1),
});

const adjustEnvelopePayloadSchema = z.object({
  category: z.string().min(1).max(80),
  amount: z.number().finite(),
  year: z.number().int(),
  month: z.number().int().min(1).max(12),
});

const markAttributionPayloadSchema = z.object({
  accountId: z.string().min(1),
  attribution: z.enum(["mine", "joint", "partner"]),
});

const linkTransferPayloadSchema = z.object({
  fromId: z.string().min(1),
  toId: z.string().min(1),
});

const prepareExportPayloadSchema = z.object({
  kind: z.enum(["json", "pdf"]),
});

const proposalBase = {
  id: z.string().min(1).max(64),
  title: z.string().min(1).max(160),
  preview: actionProposalPreviewSchema,
  applyPath: applyPathSchema,
};

export const actionProposalSchema = z.discriminatedUnion("kind", [
  z.object({
    ...proposalBase,
    kind: z.literal("recategorize"),
    payload: recategorizePayloadSchema,
  }),
  z.object({
    ...proposalBase,
    kind: z.literal("create_rule"),
    payload: createRulePayloadSchema,
  }),
  z.object({
    ...proposalBase,
    kind: z.literal("apply_rule"),
    payload: applyRulePayloadSchema,
  }),
  z.object({
    ...proposalBase,
    kind: z.literal("adjust_envelope"),
    payload: adjustEnvelopePayloadSchema,
  }),
  z.object({
    ...proposalBase,
    kind: z.literal("mark_attribution"),
    payload: markAttributionPayloadSchema,
  }),
  z.object({
    ...proposalBase,
    kind: z.literal("link_transfer"),
    payload: linkTransferPayloadSchema,
  }),
  z.object({
    ...proposalBase,
    kind: z.literal("prepare_export"),
    payload: prepareExportPayloadSchema,
  }),
]);

export type ActionProposal = z.infer<typeof actionProposalSchema>;

export type RecategorizeActionProposal = Extract<
  ActionProposal,
  { kind: "recategorize" }
>;

export type CreateRuleActionProposal = Extract<
  ActionProposal,
  { kind: "create_rule" }
>;

export type ApplyRuleActionProposal = Extract<
  ActionProposal,
  { kind: "apply_rule" }
>;

export type LinkTransferActionProposal = Extract<
  ActionProposal,
  { kind: "link_transfer" }
>;

export type AdjustEnvelopeActionProposal = Extract<
  ActionProposal,
  { kind: "adjust_envelope" }
>;

export type PrepareExportActionProposal = Extract<
  ActionProposal,
  { kind: "prepare_export" }
>;

export type MarkAttributionActionProposal = Extract<
  ActionProposal,
  { kind: "mark_attribution" }
>;

export type ConfirmableActionProposal =
  | RecategorizeActionProposal
  | CreateRuleActionProposal
  | ApplyRuleActionProposal
  | LinkTransferActionProposal
  | AdjustEnvelopeActionProposal
  | PrepareExportActionProposal
  | MarkAttributionActionProposal;

/** Existing Actuals PATCH family — recategorize Confirm hits this path only. */
export const RECATEGORIZE_APPLY_PATH = "/api/budget/transactions";

/** Existing payee-rule create — create_rule Confirm hits this path only. */
export const CREATE_RULE_APPLY_PATH = "/api/budget/rules";

/** Existing envelope PATCH family — adjust_envelope Confirm hits this path only. */
export const ADJUST_ENVELOPE_APPLY_PATH = "/api/budget/entries";

/** Existing GDPR JSON export — prepare_export Confirm hits this path only. */
export const PREPARE_EXPORT_APPLY_PATH = "/api/settings/export";

/** Existing account PATCH — mark_attribution Confirm hits this path only. */
export const MARK_ATTRIBUTION_APPLY_PATH = "/api/settings/accounts";

export function parseActionProposal(input: unknown): ActionProposal | null {
  const parsed = actionProposalSchema.safeParse(input);
  return parsed.success ? parsed.data : null;
}

export function isRecategorizeApplyPath(path: string): boolean {
  return (
    path === RECATEGORIZE_APPLY_PATH ||
    path.startsWith(`${RECATEGORIZE_APPLY_PATH}/`)
  );
}

export function isCreateRuleApplyPath(path: string): boolean {
  return path === CREATE_RULE_APPLY_PATH;
}

/** Existing `POST /api/budget/rules/:id/apply` — not apply-bulk. */
export function isApplyRuleApplyPath(path: string): boolean {
  if (!path.startsWith(`${CREATE_RULE_APPLY_PATH}/`)) return false;
  const rest = path.slice(`${CREATE_RULE_APPLY_PATH}/`.length);
  const slash = rest.indexOf("/");
  if (slash <= 0) return false;
  const ruleId = rest.slice(0, slash);
  return ruleId.length > 0 && rest.slice(slash) === "/apply";
}

export function applyRulePathForId(ruleId: string): string {
  return `${CREATE_RULE_APPLY_PATH}/${ruleId}/apply`;
}

export function isConfirmableRecategorizeProposal(
  proposal: ActionProposal | null | undefined,
): proposal is RecategorizeActionProposal {
  return (
    proposal?.kind === "recategorize" &&
    isRecategorizeApplyPath(proposal.applyPath)
  );
}

export function isConfirmableCreateRuleProposal(
  proposal: ActionProposal | null | undefined,
): proposal is CreateRuleActionProposal {
  return (
    proposal?.kind === "create_rule" &&
    isCreateRuleApplyPath(proposal.applyPath)
  );
}

export function isConfirmableApplyRuleProposal(
  proposal: ActionProposal | null | undefined,
): proposal is ApplyRuleActionProposal {
  return (
    proposal?.kind === "apply_rule" && isApplyRuleApplyPath(proposal.applyPath)
  );
}

export function isConfirmableLinkTransferProposal(
  proposal: ActionProposal | null | undefined,
): proposal is LinkTransferActionProposal {
  return (
    proposal?.kind === "link_transfer" &&
    isRecategorizeApplyPath(proposal.applyPath)
  );
}

export function isAdjustEnvelopeApplyPath(path: string): boolean {
  if (path === ADJUST_ENVELOPE_APPLY_PATH) return true;
  if (!path.startsWith(`${ADJUST_ENVELOPE_APPLY_PATH}/`)) return false;
  const rest = path.slice(`${ADJUST_ENVELOPE_APPLY_PATH}/`.length);
  return rest.length > 0 && !rest.includes("/");
}

export function isConfirmableAdjustEnvelopeProposal(
  proposal: ActionProposal | null | undefined,
): proposal is AdjustEnvelopeActionProposal {
  return (
    proposal?.kind === "adjust_envelope" &&
    isAdjustEnvelopeApplyPath(proposal.applyPath)
  );
}

export function isPrepareExportApplyPath(path: string): boolean {
  return path === PREPARE_EXPORT_APPLY_PATH;
}

export function isConfirmablePrepareExportProposal(
  proposal: ActionProposal | null | undefined,
): proposal is PrepareExportActionProposal {
  return (
    proposal?.kind === "prepare_export" &&
    isPrepareExportApplyPath(proposal.applyPath)
  );
}

export function isMarkAttributionApplyPath(path: string): boolean {
  if (!path.startsWith(`${MARK_ATTRIBUTION_APPLY_PATH}/`)) return false;
  const rest = path.slice(`${MARK_ATTRIBUTION_APPLY_PATH}/`.length);
  return rest.length > 0 && !rest.includes("/");
}

export function markAttributionPathForId(accountId: string): string {
  return `${MARK_ATTRIBUTION_APPLY_PATH}/${accountId}`;
}

export function isConfirmableMarkAttributionProposal(
  proposal: ActionProposal | null | undefined,
): proposal is MarkAttributionActionProposal {
  return (
    proposal?.kind === "mark_attribution" &&
    isMarkAttributionApplyPath(proposal.applyPath)
  );
}

/** Phase C Confirm kinds. */
export function isConfirmableActionProposal(
  proposal: ActionProposal | null | undefined,
): proposal is ConfirmableActionProposal {
  return (
    isConfirmableRecategorizeProposal(proposal) ||
    isConfirmableCreateRuleProposal(proposal) ||
    isConfirmableApplyRuleProposal(proposal) ||
    isConfirmableLinkTransferProposal(proposal) ||
    isConfirmableAdjustEnvelopeProposal(proposal) ||
    isConfirmablePrepareExportProposal(proposal) ||
    isConfirmableMarkAttributionProposal(proposal)
  );
}

export function canShowRecategorizeConfirm(
  proposal: ActionProposal | null | undefined,
  isReadOnly: boolean,
): boolean {
  return !isReadOnly && isConfirmableRecategorizeProposal(proposal);
}

export function canShowActionProposalConfirm(
  proposal: ActionProposal | null | undefined,
  isReadOnly: boolean,
): boolean {
  return !isReadOnly && isConfirmableActionProposal(proposal);
}
