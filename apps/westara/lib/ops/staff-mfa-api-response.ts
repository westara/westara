import {
  type OpsMfaRateLimitError,
  retryAfterMinutes,
} from "@/lib/ops/staff-mfa-throttle";

export function opsMfaRateLimitResponse(error: OpsMfaRateLimitError): Response {
  const minutes = retryAfterMinutes(error);
  return Response.json(
    { error: `Too many attempts. Try again in ${minutes} minute(s).` },
    { status: 429 },
  );
}
