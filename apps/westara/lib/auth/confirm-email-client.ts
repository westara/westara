"use client";

export type ConfirmEmailResult =
  | "ok"
  | "wrong_password"
  | "taken"
  | "wait"
  | "link"
  | "failed";

const BY_CODE: Record<string, ConfirmEmailResult> = {
  WRONG_PASSWORD: "wrong_password",
  PASSWORD_REQUIRED: "wrong_password",
  EMAIL_EXISTS: "taken",
  RATE_LIMIT: "wait",
};

/** One answer for both confirmation links. Never throws. */
export async function postConfirmEmail(
  url: "/api/auth/verify-email" | "/api/auth/confirm-email",
  body: Record<string, unknown>,
): Promise<ConfirmEmailResult> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) return "ok";
    if (res.status >= 500) return "failed";
    const json = (await res.json().catch(() => null)) as {
      code?: string;
    } | null;
    return BY_CODE[json?.code ?? ""] ?? "link";
  } catch {
    return "failed";
  }
}
