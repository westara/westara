import { captainHapticSuccess } from "@/lib/captain/core/haptic-shared";

/** Fired after a successful log or reconcile — optional UI pulse hooks. */
export const CAPTAIN_SAVE_SUCCESS_EVENT = "captain:save-success";

export type CaptainSaveSuccessDetail = {
  /** When set, only elements matching this source should pulse. */
  pulseTarget?: string;
};

export type CaptainCelebrateSaveOptions = {
  haptic?: boolean;
  pulse?: boolean;
  pulseTarget?: string;
};

/** Gentle mobile success feedback — haptic + optional UI pulse hook. */
export function captainCelebrateSave(
  options: CaptainCelebrateSaveOptions = {},
): void {
  const { haptic = true, pulse = true, pulseTarget } = options;
  if (haptic) captainHapticSuccess();
  if (pulse && typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<CaptainSaveSuccessDetail>(CAPTAIN_SAVE_SUCCESS_EVENT, {
        detail: pulseTarget ? { pulseTarget } : undefined,
      }),
    );
  }
}
