import {
  Bitcoin,
  Briefcase,
  CreditCard,
  House,
  Landmark,
  type LucideIcon,
  PiggyBank,
  ShoppingBasket,
  TrendingUp,
} from "lucide-react";
import Image from "next/image";
import type { CSSProperties } from "react";

import { WESTARA_BRAND_ASSETS } from "@/lib/captain/brand/captain-mark-tokens";
import { CHART_BITCOIN } from "@/lib/captain/core/chart-colors-shared";
import type { CalmDataPath } from "@/lib/onboarding/calm-onboarding-shared";

type Source = {
  id: string;
  icon: LucideIcon;
  color: string;
  /** Its part of the ring, in percent. */
  share: number;
  /** Where it rests on screen, from the crane, in units of the picture. */
  at: readonly [x: number, y: number];
  /** The answers that bring it forward. */
  answers?: readonly CalmDataPath[];
};

/**
 * Clockwise from the top right, so each tile rests beside its own part of the
 * ring, and mirrored, so the crane stays on the centre line. The brand's six
 * category colours, gold for income and the coin's own orange.
 */
const SOURCES: readonly Source[] = [
  {
    id: "shares",
    icon: TrendingUp,
    color: "var(--captain-tile-daily)",
    share: 16,
    at: [104, -46],
  },
  {
    id: "salary",
    icon: Briefcase,
    color: "var(--site-gold)",
    share: 10,
    at: [178, -30],
    answers: ["import"],
  },
  {
    id: "bitcoin",
    icon: Bitcoin,
    color: CHART_BITCOIN.theme.light,
    share: 9,
    at: [212, 22],
  },
  {
    id: "home",
    icon: House,
    color: "var(--captain-tile-food)",
    share: 15,
    at: [126, 44],
  },
  {
    id: "savings",
    icon: PiggyBank,
    color: "var(--captain-tile-services)",
    share: 12,
    at: [-126, 44],
  },
  {
    id: "bank",
    icon: Landmark,
    color: "var(--captain-tile-leisure)",
    share: 15,
    at: [-212, 22],
    answers: ["import", "account"],
  },
  {
    id: "groceries",
    icon: ShoppingBasket,
    color: "var(--captain-tile-rose)",
    share: 11,
    at: [-178, -30],
    answers: ["import"],
  },
  {
    id: "card",
    icon: CreditCard,
    color: "var(--captain-tile-groceries)",
    share: 12,
    at: [-104, -46],
    answers: ["import"],
  },
];

/** Space between two parts of the ring, in percent of its length. */
const GAP = 1.4;

/** Where each part of the ring starts, in percent. */
const RING_STARTS = SOURCES.map((_, index) =>
  SOURCES.slice(0, index).reduce((sum, { share }) => sum + share, 0),
);

/** Same numbers as `--tilt` and `perspective` in calm-onboarding.css. */
const TILT = (72 * Math.PI) / 180;
const DISTANCE = 900;

/** The spot on the tilted wheel that is seen at `x`, `y` on screen. */
function onWheel([x, y]: Source["at"]) {
  const depth =
    (y * DISTANCE) / (DISTANCE * Math.cos(TILT) + y * Math.sin(TILT));
  return {
    x: Math.round((x * (DISTANCE - depth * Math.sin(TILT))) / DISTANCE),
    y: Math.round(depth),
  };
}

/** The logo in two parts, because the wing beats. */
function Crane() {
  return (
    <span className="calm-sources__crane">
      {["body", "wing"].map((part) => (
        <Image
          key={part}
          src={WESTARA_BRAND_ASSETS.mark256}
          alt=""
          width={96}
          height={96}
          draggable={false}
          className={`calm-sources__${part}`}
        />
      ))}
    </span>
  );
}

/**
 * What the last question is about, without a word: the crane arrives, money
 * from many places circles it, and every part finds its place in one ring.
 * Plays once, in under five seconds, and then only answers the cards below.
 * No figures and no company logos, so nothing here can be taken for data or
 * for a live connection.
 */
export function CalmSourcesPicture() {
  return (
    <div className="calm-sources" aria-hidden data-testid="calm-sources">
      <div className="calm-sources__scene">
        <span className="calm-sources__glow" />
        <svg viewBox="0 0 120 120" className="calm-sources__ring" aria-hidden>
          {SOURCES.map(({ id, color, share }, index) => (
            <circle
              key={id}
              cx="60"
              cy="60"
              r="54"
              pathLength={100}
              stroke={color}
              strokeDasharray={`${share - GAP} 100`}
              transform={`rotate(${RING_STARTS[index] * 3.6 - 90} 60 60)`}
              style={{ "--order": index } as CSSProperties}
            />
          ))}
        </svg>
        <Crane />
        {SOURCES.map(({ id, icon: Icon, color, at, answers }, index) => {
          const spot = onWheel(at);
          return (
            <span
              key={id}
              className="calm-sources__orbit"
              data-source={id}
              style={
                {
                  "--order": index,
                  "--x": spot.x,
                  "--y": spot.y,
                } as CSSProperties
              }
            >
              <span className="calm-sources__tile">
                <span
                  className="calm-sources__face"
                  data-answers={answers?.join(" ")}
                  style={{ background: color }}
                >
                  <Icon strokeWidth={1.75} />
                </span>
              </span>
            </span>
          );
        })}
      </div>
    </div>
  );
}
