import {
  ArrowDownLeft,
  ArrowUpRight,
  CreditCard,
  House,
  Landmark,
  type LucideIcon,
  PiggyBank,
  ShoppingBasket,
  Wallet,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import type { BridgePreviewCardId } from "@/lib/captain/bridge/bridge-preview-cards-shared";

/**
 * Line drawings for the preview cards: the shape of the card to come, in
 * faint ink. No figures and no gold, so nothing reads as data. Rows carry
 * drawn symbols and nothing shimmers, so nothing reads as loading.
 */

/** The cards to come, and the daily chart of a month without bookings. */
export type BridgePreviewDrawing = BridgePreviewCardId | "spending";

const RING = 2 * Math.PI * 15.5;

function Ring({
  share,
  start = 0,
  tone,
}: {
  share: number;
  start?: number;
  tone: 1 | 2 | 3;
}) {
  return (
    <circle
      cx="20"
      cy="20"
      r="15.5"
      className="bridge-preview__ring"
      data-tone={tone}
      strokeDasharray={`${share * RING} ${RING}`}
      strokeDashoffset={-start * RING}
      transform="rotate(-90 20 20)"
    />
  );
}

const ACCOUNTS = [
  Landmark,
  PiggyBank,
  Wallet,
  CreditCard,
  Landmark,
  PiggyBank,
  Wallet,
  CreditCard,
];
const TRADES = [ArrowDownLeft, ArrowUpRight, ArrowDownLeft];
const BOOKINGS = [ShoppingBasket, House, ArrowDownLeft];

function Rows({
  mark,
  symbols,
}: {
  mark: "round" | "square";
  symbols: readonly LucideIcon[];
}) {
  const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];
  return (
    <div className="bridge-preview__rows">
      {symbols.map((Icon, index) => (
        <div key={ids[index]} className="bridge-preview__row">
          <span className="bridge-preview__mark" data-mark={mark}>
            <Icon strokeWidth={1.75} aria-hidden />
          </span>
          <span className="bridge-preview__line" />
          <span className="bridge-preview__line bridge-preview__line--end" />
        </div>
      ))}
    </div>
  );
}

function Bars({ count }: { count: number }) {
  return (
    <div className="bridge-preview__bars">
      {["a", "b", "c", "d"].slice(0, count).map((id) => (
        <span key={id} className="bridge-preview__bar" />
      ))}
    </div>
  );
}

const DAYS = [30, 54, 22, 70, 40, 88, 34, 60, 26, 76, 46, 64, 36, 52];

const FIGURES: Record<BridgePreviewDrawing, ReactNode> = {
  wealth: (
    <svg
      className="bridge-preview__curve"
      viewBox="0 0 600 140"
      preserveAspectRatio="none"
      aria-hidden
    >
      <defs>
        <linearGradient id="bridge-preview-wash" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity="0.09" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path
        d="M0 112C60 108 92 98 150 100S246 82 300 78 388 62 440 52 540 34 600 22V140H0Z"
        fill="url(#bridge-preview-wash)"
      />
      <path
        className="bridge-preview__stroke"
        d="M0 112C60 108 92 98 150 100S246 82 300 78 388 62 440 52 540 34 600 22"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  ),
  // Beside Einrichten the card is tall and shows them all; else the first four.
  accounts: <Rows mark="square" symbols={ACCOUNTS} />,
  allocation: (
    <div className="bridge-preview__split">
      <svg className="bridge-preview__donut" viewBox="0 0 40 40" aria-hidden>
        <Ring share={0.44} tone={1} />
        <Ring share={0.27} start={0.46} tone={2} />
        <Ring share={0.21} start={0.75} tone={3} />
      </svg>
      <Bars count={3} />
    </div>
  ),
  trades: <Rows mark="round" symbols={TRADES} />,
  cashflow: (
    <svg className="bridge-preview__gauge" viewBox="0 0 200 104" aria-hidden>
      <path className="bridge-preview__arc" d="M12 100A88 88 0 0 1 188 100" />
      <path
        className="bridge-preview__arc bridge-preview__arc--on"
        d="M12 100A88 88 0 0 1 127 16.2"
      />
    </svg>
  ),
  categories: <Bars count={4} />,
  spending: (
    <div className="bridge-preview__days">
      {DAYS.map((height) => (
        <span key={height} style={{ height: `${height}%` }} />
      ))}
    </div>
  ),
  goals: (
    <div className="bridge-preview__goals">
      {[0.68, 0.34].map((share) => (
        <div key={share} className="bridge-preview__goal">
          <svg viewBox="0 0 40 40" aria-hidden>
            <Ring share={1} tone={3} />
            <Ring share={share} tone={1} />
          </svg>
          <span className="bridge-preview__line" />
        </div>
      ))}
    </div>
  ),
  bookings: <Rows mark="round" symbols={BOOKINGS} />,
  cash: (
    <svg className="bridge-preview__wallet" viewBox="0 0 120 72" aria-hidden>
      <rect x="1" y="1" width="118" height="70" rx="12" />
      <path d="M1 24H119" />
      <rect x="82" y="38" width="37" height="18" rx="9" />
    </svg>
  ),
};

export function BridgePreviewFigure({ id }: { id: BridgePreviewDrawing }) {
  const t = useTranslations("bridge.preview");
  return (
    <div className="bridge-preview__figure" data-figure={id} aria-hidden>
      {FIGURES[id]}
      <span className="bridge-preview__example">{t("example")}</span>
    </div>
  );
}
