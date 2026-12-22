/** Mail workspace tabs (`/ops/mail`). Default = posture. */

export const OPS_MAIL_PAGE_TABS = ["posture", "templates"] as const;

export type OpsMailPageTab = (typeof OPS_MAIL_PAGE_TABS)[number];

export function parseOpsMailPageTab(
  raw: string | null | undefined,
): OpsMailPageTab {
  return raw === "templates" ? "templates" : "posture";
}
