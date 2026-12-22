import "server-only";

import { NextResponse } from "next/server";

import { REQUEST_ID_HEADER } from "@/lib/api/request-id-shared";
import { getHouseholdForDataScope } from "@/lib/entitlements/household";
import { HouseholdAccessError } from "@/lib/household/access";

export class HouseholdWriteAccessError extends Error {
  readonly code = "VIEWER_READ_ONLY" as const;

  constructor(
    message = "Read-only household access — viewers cannot edit data.",
  ) {
    super(message);
    this.name = "HouseholdWriteAccessError";
  }
}

/** Block writes when the captain's primary household role is viewer (Monarch read-only partner). */
export async function assertCanWriteCaptainData(userId: string): Promise<void> {
  const household = await getHouseholdForDataScope(userId);
  if (household?.role === "viewer") {
    throw new HouseholdWriteAccessError();
  }
}

const VIEWER_READ_ONLY_MESSAGE =
  "Your household role is read-only. Ask the owner to upgrade your access if you need to edit.";

export function householdWriteForbiddenJson(requestId?: string): NextResponse {
  const headers = new Headers();
  if (requestId) headers.set(REQUEST_ID_HEADER, requestId);
  return NextResponse.json(
    {
      error: VIEWER_READ_ONLY_MESSAGE,
      code: "VIEWER_READ_ONLY",
      ...(requestId ? { requestId } : {}),
    },
    { status: 403, headers },
  );
}

export function mapHouseholdWriteError(
  error: unknown,
  requestId?: string,
): NextResponse | null {
  if (error instanceof HouseholdWriteAccessError) {
    return householdWriteForbiddenJson(requestId);
  }
  if (error instanceof HouseholdAccessError && error.code === "FORBIDDEN") {
    return householdWriteForbiddenJson(requestId);
  }
  return null;
}
