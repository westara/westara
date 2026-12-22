/** Monarch-style account ownership labels — client-safe. */

export const ACCOUNT_ATTRIBUTIONS = [
  "unassigned",
  "mine",
  "joint",
  "partner",
] as const;

export type AccountAttribution = (typeof ACCOUNT_ATTRIBUTIONS)[number];

export const ACCOUNT_ATTRIBUTION_LABELS: Record<AccountAttribution, string> = {
  unassigned: "Unassigned",
  mine: "Mine",
  joint: "Joint",
  partner: "Partner",
};

export const SELECTABLE_ACCOUNT_ATTRIBUTIONS = [
  "mine",
  "joint",
  "partner",
] as const satisfies readonly AccountAttribution[];

export function normalizeAccountAttribution(
  value: string | null | undefined,
): AccountAttribution {
  if (
    value === "mine" ||
    value === "joint" ||
    value === "partner" ||
    value === "unassigned"
  ) {
    return value;
  }
  return "unassigned";
}
