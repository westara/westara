"use client";

import { ExternalLink } from "lucide-react";

import {
  IntroScene,
  useIntroSceneCopy,
} from "@/components/captain/intro-scene/intro-scene";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useConnectionsCopy } from "@/hooks/use-connections-copy";
import type {
  ConnectionAuthMethod,
  ConnectionLoginHandoff,
  ConnectionProviderId,
} from "@/lib/captain/connections/connection-provider-registry-shared";
import type { ConnectionPreviewStep } from "@/lib/captain/connections/connection-status-shared";
import {
  LOGBOOK_FORM_BTN_GOLD,
  LOGBOOK_FORM_BTN_OUTLINE,
} from "@/lib/captain/reports/logbook-form-ui-shared";
import { cn } from "@/lib/utils";

const GOLD = `${LOGBOOK_FORM_BTN_GOLD} h-11 min-h-11 w-full px-4`;
const OUTLINE = `${LOGBOOK_FORM_BTN_OUTLINE} h-11 min-h-11 w-full px-4`;

/** Phone: bottom sheet. md+: centered dialog, without restyling the shared Sheet. */
const DIALOG_AT_MD =
  "max-h-[min(85dvh,40rem)] overflow-y-auto md:!inset-x-auto md:!bottom-auto md:!top-1/2 md:!left-1/2 md:!h-auto md:!w-[min(28rem,calc(100vw-2rem))] md:!max-w-md md:!-translate-x-1/2 md:!-translate-y-1/2 md:!rounded-xl md:!border md:!border-border md:!shadow-lg";

type ConnectionFlowSheetProps = {
  open: boolean;
  providerId: ConnectionProviderId;
  providerName: string;
  step: ConnectionPreviewStep;
  authMethod: ConnectionAuthMethod;
  handoff: ConnectionLoginHandoff;
  showReadOnly: boolean;
  showRevocable: boolean;
  showBooks: boolean;
  statusText: string | null;
  sandbox: boolean;
  scopeKeys: readonly string[];
  accountCount: number;
  busy: boolean;
  /** Flex token, not an eToro read key. */
  continueFlex?: boolean;
  onOpenChange: (open: boolean) => void;
  onStep: (step: ConnectionPreviewStep) => void;
  onContinue: () => void;
  onRetry: () => void;
  onRenew: () => void;
  onAddMore: () => void;
};

function stepIndex(step: ConnectionPreviewStep): number {
  if (step === "about") return 1;
  if (step === "consent") return 2;
  return 3;
}

export function ConnectionFlowSheet({
  open,
  providerId,
  providerName,
  step,
  authMethod,
  handoff,
  showReadOnly,
  showRevocable,
  showBooks,
  statusText,
  sandbox,
  scopeKeys,
  accountCount,
  busy,
  continueFlex = false,
  onOpenChange,
  onStep,
  onContinue,
  onRetry,
  onRenew,
  onAddMore,
}: ConnectionFlowSheetProps) {
  const copy = useConnectionsCopy();
  const scene = useIntroSceneCopy();
  const password =
    authMethod === "web_form"
      ? copy.passwordBank
      : authMethod === "read_key"
        ? copy.passwordBroker
        : authMethod === "flex_token"
          ? copy.passwordFlex
          : copy.passwordNone;
  const consentTitle = continueFlex
    ? copy.consentTitleFlex(providerName)
    : handoff === "none"
      ? copy.consentTitleClosed(providerName)
      : handoff === "in_app"
        ? copy.consentTitleKey(providerName)
        : copy.consentTitle(providerName);
  const showContinue = handoff !== "none";
  const continueLabel = continueFlex
    ? copy.consentContinueFlex
    : handoff === "in_app"
      ? copy.consentContinueKey
      : copy.consentContinue;
  const canContinue = showContinue && !busy;
  const canMutate = handoff !== "none" && !busy;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        dismiss="drag"
        data-testid="connection-flow"
        className={DIALOG_AT_MD}
      >
        <SheetHeader className="pr-14">
          <p className="captain-type-meta text-muted-foreground">
            {copy.stepLabel(stepIndex(step), 3)}
          </p>
          <SheetTitle>
            {step === "about"
              ? copy.aboutTitle(providerName)
              : step === "consent"
                ? consentTitle
                : step === "error"
                  ? copy.errorTitle
                  : step === "reconsent"
                    ? copy.reconsentTitle
                    : accountCount > 0
                      ? copy.successTitle(accountCount)
                      : copy.successEmpty}
          </SheetTitle>
          {step === "about" ||
          step === "consent" ||
          step === "error" ||
          step === "reconsent" ? (
            <SheetDescription className="text-[15px] text-pretty text-foreground">
              {step === "about"
                ? copy.aboutBody(providerId)
                : step === "consent"
                  ? copy.consentHint(providerId)
                  : step === "error"
                    ? copy.errorBody
                    : copy.reconsentBody}
            </SheetDescription>
          ) : null}
        </SheetHeader>

        <div
          data-testid="connection-flow-step"
          data-step={step}
          className="space-y-3 px-4"
        >
          {statusText ? (
            <p className="captain-type-meta text-pretty text-muted-foreground">
              {statusText}
            </p>
          ) : null}
          {sandbox ? (
            <p className="captain-type-meta text-muted-foreground">
              {copy.sandboxMeta}
            </p>
          ) : null}
          {step === "about" ? (
            <ul className="space-y-2 text-[15px] text-pretty text-foreground/90">
              {showReadOnly ? <li>{copy.readOnly}</li> : null}
              <li>{password}</li>
              {showRevocable ? <li>{copy.revocable}</li> : null}
              {showBooks ? <li>{copy.trustBooks}</li> : null}
            </ul>
          ) : null}
          {step === "consent" ? (
            <div className="space-y-3">
              <IntroScene id="s7" />
              <p className="text-base font-semibold text-foreground">
                {scene.titles.s7}
              </p>
              <p className="captain-type-meta text-pretty text-muted-foreground">
                {scene.bodies.s7}
              </p>
              <p className="captain-type-meta text-muted-foreground">
                {copy.dataIntro}
              </p>
              <ul className="space-y-2 text-[15px] text-pretty text-foreground/90">
                {scopeKeys.map((key) => (
                  <li key={key}>{copy.scopeLine(providerId, key)}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <SheetFooter className="captain-decision-row">
          <div className="captain-decision-row__pair">
            {step === "about" ? (
              <button
                type="button"
                className={GOLD}
                onClick={() => onStep("consent")}
              >
                {copy.nextLabel}
              </button>
            ) : null}
            {step === "consent" ? (
              <>
                <button
                  type="button"
                  className={OUTLINE}
                  onClick={() => onStep("about")}
                >
                  {copy.backLabel}
                </button>
                {showContinue ? (
                  <button
                    type="button"
                    className={cn(
                      GOLD,
                      "inline-flex items-center justify-center gap-2",
                    )}
                    disabled={!canContinue}
                    onClick={onContinue}
                  >
                    {continueLabel}
                    {handoff === "external" ? (
                      <ExternalLink className="size-4" aria-hidden />
                    ) : null}
                  </button>
                ) : null}
              </>
            ) : null}
            {step === "success" ? (
              <>
                <button
                  type="button"
                  className={OUTLINE}
                  onClick={() => onOpenChange(false)}
                >
                  {copy.closeLabel}
                </button>
                {handoff !== "none" ? (
                  <button
                    type="button"
                    className={GOLD}
                    disabled={busy}
                    onClick={onAddMore}
                  >
                    {copy.addMore}
                  </button>
                ) : null}
              </>
            ) : null}
            {step === "error" ? (
              <>
                <button
                  type="button"
                  className={OUTLINE}
                  onClick={() => onOpenChange(false)}
                >
                  {copy.closeLabel}
                </button>
                {canMutate ? (
                  <button type="button" className={GOLD} onClick={onRetry}>
                    {copy.tryAgain}
                  </button>
                ) : null}
              </>
            ) : null}
            {step === "reconsent" ? (
              <>
                <button
                  type="button"
                  className={OUTLINE}
                  onClick={() => onOpenChange(false)}
                >
                  {copy.closeLabel}
                </button>
                {canMutate ? (
                  <button type="button" className={GOLD} onClick={onRenew}>
                    {copy.renew}
                  </button>
                ) : null}
              </>
            ) : null}
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
