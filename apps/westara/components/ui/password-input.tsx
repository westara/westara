"use client";

import { Eye, EyeOff } from "lucide-react";
import * as React from "react";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type PasswordInputProps = Omit<React.ComponentProps<"input">, "type"> & {
  /** Localized "Passwort anzeigen" (auth.form.showPassword / form.showPassword). */
  showLabel: string;
  /** Localized "Passwort verbergen" (tooltip while the password is visible). */
  hideLabel: string;
  /** Controlled visibility; omit to let the field manage it. */
  visible?: boolean;
  onVisibleChange?: (visible: boolean) => void;
  /** Extra classes for the wrapper (`relative`). */
  wrapperClassName?: string;
};

/**
 * Browser autofill can leave the value masked after `type` flips to "text":
 * WebKit (Safari, iCloud Keychain / Passwords AutoFill) marks the field
 * "autofilled and obscured", and its UA sheet forces
 * `-webkit-text-security: disc !important` on `input:-webkit-autofill-and-obscured`,
 * which no author CSS can override. WebKit clears that flag on any
 * programmatic value write, so re-assigning the current value unmasks it.
 */
export function clearAutofillObscured(input: HTMLInputElement) {
  const { value } = input;
  // Same-value write on purpose: it clears WebKit's autofilled-and-obscured flag.
  input.value = value;
}

/**
 * Shared password field with a show/hide toggle (sign-up, sign-in, register,
 * sovereign setup, change password). The toggle is a `type="button"` (never
 * submits), flips the input between `password` and `text`, keeps focus and
 * caret in the field, exposes `aria-pressed`, and has a 44px hit area that
 * sits above the input.
 */
export const PasswordInput = React.forwardRef<
  HTMLInputElement,
  PasswordInputProps
>(function PasswordInput(
  {
    showLabel,
    hideLabel,
    visible: visibleProp,
    onVisibleChange,
    wrapperClassName,
    className,
    id,
    ...props
  },
  forwardedRef,
) {
  const [visibleState, setVisibleState] = React.useState(false);
  const visible = visibleProp ?? visibleState;
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const pendingSelection = React.useRef<{
    start: number | null;
    end: number | null;
  } | null>(null);

  const setRefs = React.useCallback(
    (node: HTMLInputElement | null) => {
      inputRef.current = node;
      if (typeof forwardedRef === "function") forwardedRef(node);
      else if (forwardedRef) forwardedRef.current = node;
    },
    [forwardedRef],
  );

  // Restore caret after the type swap (some engines reset selection on it).
  // No deps: runs after every commit, a no-op unless a toggle queued a selection.
  React.useLayoutEffect(() => {
    const sel = pendingSelection.current;
    const input = inputRef.current;
    pendingSelection.current = null;
    if (!sel || !input || document.activeElement !== input) return;
    try {
      input.setSelectionRange(sel.start, sel.end);
    } catch {
      // setSelectionRange is unsupported on some input types; ignore.
    }
  });

  const toggle = () => {
    const input = inputRef.current;
    const next = !visible;
    if (input) {
      if (next) clearAutofillObscured(input);
      if (document.activeElement === input) {
        pendingSelection.current = {
          start: input.selectionStart,
          end: input.selectionEnd,
        };
      }
    }
    if (visibleProp === undefined) setVisibleState(next);
    onVisibleChange?.(next);
  };

  return (
    <div className={cn("relative", wrapperClassName)}>
      <Input
        {...props}
        id={id}
        ref={setRefs}
        type={visible ? "text" : "password"}
        className={cn("pr-12", className)}
        autoCapitalize={visible ? "none" : props.autoCapitalize}
        autoCorrect={visible ? "off" : props.autoCorrect}
        spellCheck={visible ? false : props.spellCheck}
      />
      <button
        type="button"
        // Keep focus (and caret) in the input when clicking the eye.
        onMouseDown={(e) => e.preventDefault()}
        onClick={toggle}
        aria-label={showLabel}
        aria-pressed={visible}
        aria-controls={id}
        title={visible ? hideLabel : showLabel}
        data-slot="password-toggle"
        className="captain-touch absolute right-0.5 top-1/2 z-10 flex size-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        {visible ? (
          <EyeOff className="pointer-events-none size-4" aria-hidden />
        ) : (
          <Eye className="pointer-events-none size-4" aria-hidden />
        )}
      </button>
    </div>
  );
});
