import { BridgePrivacyDots } from "@/components/captain/bridge/bridge-privacy-figure";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { cn } from "@/lib/utils";

type BridgeCashWalletMiniProps = {
  variant?: "balance" | "empty" | "skeleton";
  label?: string;
  /** App-formatted money (formatMoney: "240,00 €", "−35,00 €"). */
  amount?: string;
  /** Übersicht eye: dots on the leather, the figure stays for the screen reader. */
  amountsHidden?: boolean;
  negative?: boolean;
  className?: string;
  /** Visible caption under the amount. With onAction, this face is the button. */
  actionLabel?: string;
  onAction?: () => void;
  /** Wide card: the action sits beside the wallet, not inside the stitch. */
  actionOutside?: boolean;
};

/**
 * Übersicht Portemonnaie face: small navy wallet with a dashed gold stitch.
 * One wallet has no label — the card heading already names it.
 * Several wallets pass an owner line. Above zero, the spend target's face
 * is the Ausgabe button. At zero or below the face stays decorative.
 */
export function BridgeCashWalletMini({
  variant = "balance",
  label,
  amount,
  amountsHidden = false,
  negative = false,
  className,
  actionLabel,
  onAction,
  actionOutside = false,
}: BridgeCashWalletMiniProps) {
  const interactive = actionLabel != null && onAction != null;
  const outside = interactive && actionOutside;
  const faceClass = cn(
    "bridge-cash-wallet",
    interactive && !outside && "bridge-cash-wallet--action captain-focus-ring",
    variant === "empty" && "bridge-cash-wallet--empty",
    variant === "skeleton" && "bridge-cash-wallet--skel",
    negative && "bridge-cash-wallet--negative",
    amountsHidden && "bridge-cash-wallet--masked",
    className,
  );
  const body =
    variant === "skeleton" ? null : (
      <>
        <span className="bridge-cash-wallet__stitch" />
        {variant === "balance" ? (
          <span className="bridge-cash-wallet__snap" aria-hidden>
            <span />
          </span>
        ) : null}
        {label ? (
          <span className="bridge-cash-wallet__label">{label}</span>
        ) : null}
        {variant === "balance" && amount ? (
          <span className="bridge-cash-wallet__amt font-semibold tabular-nums">
            {amountsHidden ? (
              <BridgePrivacyDots text={amount} />
            ) : (
              <FormattedAmount text={amount} zero="figure" announce={false} />
            )}
          </span>
        ) : null}
        {interactive && !outside ? (
          <span className="bridge-cash-wallet__action">{actionLabel}</span>
        ) : null}
      </>
    );

  if (outside) {
    return (
      <div className="bridge-cash-wallet-pair">
        <div className={faceClass} data-bridge-cash-face={variant}>
          {body}
        </div>
        <button
          type="button"
          className="bridge-cash-wallet-spend captain-focus-ring"
          data-bridge-cash-spend
          onClick={onAction}
        >
          {actionLabel}
        </button>
      </div>
    );
  }

  if (interactive) {
    return (
      <button
        type="button"
        className={faceClass}
        data-bridge-cash-face={variant}
        data-bridge-cash-spend
        onClick={onAction}
      >
        {body}
      </button>
    );
  }

  return (
    <div aria-hidden className={faceClass} data-bridge-cash-face={variant}>
      {body}
    </div>
  );
}
