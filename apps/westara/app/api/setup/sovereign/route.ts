import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError } from "@/lib/auth/api-response";

/**
 * Former web first-boot endpoint. Gone in every mode: SaaS never had it, and
 * self-hosted (sovereign) installs create the first account only with
 * scripts/create-sovereign-admin.mjs (StartOS: Actions -> Create Admin Account).
 * Answers 404 before reading the body, rate limits or the database.
 */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  return jsonError("Not found", 404, { requestId });
}
