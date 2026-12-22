"use client";

import { OpsAuthScreen } from "@/components/ops/ops-auth-screen";
import {
  copyOpsText,
  downloadStaffMfaRecoveryCodesFile,
} from "@/components/ops/staff-mfa-copy";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  OPS_AUTH_CARD_CLASS,
  OPS_AUTH_CARD_CONTENT_CLASS,
  OPS_AUTH_CARD_HEADER_CLASS,
  OPS_AUTH_CODE_LIST_CLASS,
  OPS_AUTH_DESCRIPTION_CLASS,
  OPS_AUTH_FIELD_CLASS,
  OPS_AUTH_LABEL_CLASS,
  OPS_AUTH_OTP_INPUT_CLASS,
  OPS_AUTH_OUTLINE_CLASS,
  OPS_AUTH_PRIMARY_CLASS,
  OPS_AUTH_TEXT_LINK_CLASS,
  OPS_AUTH_TITLE_CLASS,
} from "@/lib/ops/ops-auth-ui-shared";
import { normalizeStaffMfaTotpInput } from "@/lib/ops/staff-mfa-ui-shared";

export function StaffMfaRecoveryCodesScreen({
  codes,
  savedAck,
  onSavedAckChange,
  continuing,
  busy,
  mfaGrant,
  codesNeedReverify,
  codesReverifyCode,
  onCodesReverifyCodeChange,
  onContinue,
  onShowReverify,
  onVerifyAndContinue,
  verifying,
}: {
  codes: string[];
  savedAck: boolean;
  onSavedAckChange: (ack: boolean) => void;
  continuing: boolean;
  busy: boolean;
  mfaGrant: string | null;
  codesNeedReverify: boolean;
  codesReverifyCode: string;
  onCodesReverifyCodeChange: (code: string) => void;
  onContinue: () => void;
  onShowReverify: () => void;
  onVerifyAndContinue: () => void;
  verifying: boolean;
}) {
  const codesReverifyReady = codesReverifyCode.length === 6;

  return (
    <OpsAuthScreen>
      <Card className={OPS_AUTH_CARD_CLASS}>
        <CardHeader className={OPS_AUTH_CARD_HEADER_CLASS}>
          <h1 className={OPS_AUTH_TITLE_CLASS}>Save recovery codes</h1>
          <CardDescription className={OPS_AUTH_DESCRIPTION_CLASS}>
            Copy these one-time codes now. They will not be shown again. You
            have 10 minutes to continue.
          </CardDescription>
        </CardHeader>
        <CardContent className={OPS_AUTH_CARD_CONTENT_CLASS}>
          <ul className={OPS_AUTH_CODE_LIST_CLASS} aria-label="Recovery codes">
            {codes.map((item) => (
              <li key={item} className="text-[var(--ops-fg)]">
                {item}
              </li>
            ))}
          </ul>

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              className={OPS_AUTH_OUTLINE_CLASS}
              onClick={() =>
                void copyOpsText(codes.join("\n"), "Recovery codes copied")
              }
            >
              Copy all codes
            </Button>
            <Button
              type="button"
              variant="outline"
              className={OPS_AUTH_OUTLINE_CLASS}
              onClick={() => downloadStaffMfaRecoveryCodesFile(codes)}
            >
              Download .txt
            </Button>
          </div>

          <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg px-0.5 py-1">
            <input
              type="checkbox"
              checked={savedAck}
              onChange={(e) => onSavedAckChange(e.target.checked)}
              className="mt-1 size-4 shrink-0 rounded border-[var(--ops-border)] accent-[var(--ops-accent)]"
            />
            <span className="text-sm leading-snug text-[var(--ops-fg)]">
              I have saved these codes securely
            </span>
          </label>

          <Button
            type="button"
            className={OPS_AUTH_PRIMARY_CLASS}
            disabled={!savedAck || continuing || busy}
            onClick={onContinue}
          >
            {continuing ? "Continuing…" : "Continue to Ops"}
          </Button>

          {codesNeedReverify || !mfaGrant ? (
            <div className="space-y-3 border-t border-[var(--ops-border)] pt-4">
              <p className="captain-type-meta text-[var(--ops-muted)]">
                Session step expired or failed. Enter a fresh authenticator code
                to continue — recovery codes stay on this screen
              </p>
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (codesReverifyReady && !busy && !continuing) {
                    onVerifyAndContinue();
                  }
                }}
              >
                <div className={OPS_AUTH_FIELD_CLASS}>
                  <label
                    className={OPS_AUTH_LABEL_CLASS}
                    htmlFor="mfa-code-reverify"
                  >
                    6-digit code
                  </label>
                  <Input
                    id="mfa-code-reverify"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={codesReverifyCode}
                    onChange={(e) =>
                      onCodesReverifyCodeChange(
                        normalizeStaffMfaTotpInput(e.target.value),
                      )
                    }
                    placeholder="000000"
                    spellCheck={false}
                    className={OPS_AUTH_OTP_INPUT_CLASS}
                  />
                </div>
                <Button
                  type="submit"
                  className={OPS_AUTH_PRIMARY_CLASS}
                  disabled={!codesReverifyReady || busy || continuing}
                >
                  {verifying
                    ? "Verifying…"
                    : continuing
                      ? "Continuing…"
                      : "Verify and continue"}
                </Button>
              </form>
            </div>
          ) : (
            <p className="text-center">
              <button
                type="button"
                className={OPS_AUTH_TEXT_LINK_CLASS}
                disabled={busy || continuing}
                onClick={onShowReverify}
              >
                Session stuck? Verify authenticator again
              </button>
            </p>
          )}
        </CardContent>
      </Card>
    </OpsAuthScreen>
  );
}
