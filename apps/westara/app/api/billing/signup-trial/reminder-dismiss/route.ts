import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonOk, unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { dismissSignupTrialReminder } from "@/lib/billing/signup-trial-reminder";

export const dynamic = "force-dynamic";

/** Close the note about the end of the Solo trial. Changes no billing state. */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    await dismissSignupTrialReminder(userId);
    return jsonOk({ ok: true }, requestId);
  } catch (error) {
    return mapApiError(error, {
      route: "billing.signup_trial.reminder_dismiss",
      userId,
      requestId,
      fallbackMessage: "Could not close the note",
    });
  }
}
