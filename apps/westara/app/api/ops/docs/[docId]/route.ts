import { NextResponse } from "next/server";

import { readOpsDoc } from "@/lib/ops/ops-docs-server";
import { isOpsDocId, isOpsDocMfaExempt } from "@/lib/ops/ops-docs-shared";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

type RouteContext = {
  params: Promise<{ docId: string }>;
};

/**
 * Staff-gated operator reference docs for the in-app /ops sheet.
 * Allowlisted paths only — never accepts arbitrary filesystem paths.
 * MFA-exempt only for the Staff MFA runbook (`ops` + `secrets-hygiene`).
 */
export async function GET(_request: Request, context: RouteContext) {
  const { docId: raw } = await context.params;
  if (!isOpsDocId(raw)) {
    return NextResponse.json({ error: "Unknown document" }, { status: 404 });
  }

  const userId = await requireOpsApiAccess("ops:access", {
    mfaExempt: isOpsDocMfaExempt(raw),
  });
  if (userId instanceof Response) return userId;

  try {
    const doc = await readOpsDoc(raw);
    return NextResponse.json(doc, {
      headers: {
        "Cache-Control": "private, max-age=60",
      },
    });
  } catch (err) {
    console.error("[api/ops/docs]", raw, err);
    return NextResponse.json(
      { error: "Document unavailable" },
      { status: 404 },
    );
  }
}
