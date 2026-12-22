import { openAiAppsChallengeToken } from "@/lib/captain/mcp/mcp-shared";

export const dynamic = "force-dynamic";

/**
 * OpenAI plugin portal domain verification.
 *
 * The portal shows a token and checks that
 * `https://app.westara.io/.well-known/openai-apps-challenge` returns exactly
 * that token as plain text (no JSON). The token is public; it lives in the
 * `OPENAI_APPS_CHALLENGE_TOKEN` env var so it can be set without a code
 * change. Unset or malformed → 404. Public in proxy-routes.ts.
 */
export function GET(): Response {
  const token = openAiAppsChallengeToken(
    process.env.OPENAI_APPS_CHALLENGE_TOKEN,
  );
  if (!token) {
    return new Response("Not found.", {
      status: 404,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store",
      },
    });
  }
  return new Response(token, {
    status: 200,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
