/**
 * Brand-lab SVG marks (Athena owl family).
 * Production UI/favicons use the Westara crane PNG tiles — see
 * `WESTARA_BRAND_ASSETS` and `CaptainMark` / `CaptainMarkArt`.
 */

import type {
  CaptainMarkSvgPalette,
  CaptainMarkVariant,
} from "@/lib/captain/brand/captain-mark-tokens";

type CaptainMarkSvgProps = {
  palette: CaptainMarkSvgPalette;
  /** Render box in px (viewBox stays 100×100). */
  size?: number;
  variant?: CaptainMarkVariant;
};

type GlyphProps = {
  gold: string;
  face: string;
  pupil: string;
};

function OwlCore({
  gold,
  face,
  pupil,
  compact,
}: GlyphProps & { compact?: boolean }) {
  const faceR = compact ? 25 : 24;
  const faceCy = compact ? 51 : 52;
  const eyeRx = compact ? 9 : 8.5;
  const eyeRy = compact ? 10 : 9.5;
  const pupilR = compact ? 4.5 : 4.2;
  const browStroke = compact ? 2.5 : 2.2;

  return (
    <>
      <circle
        cx="50"
        cy={faceCy}
        r={faceR}
        fill={face}
        stroke={gold}
        strokeWidth="1.5"
      />
      <path
        d="M34 44 Q50 36 66 44"
        fill="none"
        stroke={gold}
        strokeWidth={browStroke}
        strokeLinecap="round"
      />
      <ellipse cx="39" cy="49" rx={eyeRx} ry={eyeRy} fill={gold} />
      <circle cx="39" cy="49" r={pupilR} fill={pupil} />
      <ellipse cx="61" cy="49" rx={eyeRx} ry={eyeRy} fill={gold} />
      <circle cx="61" cy="49" r={pupilR} fill={pupil} />
      <path d="M50 55 L46.5 61.5 L53.5 61.5 Z" fill={gold} />
    </>
  );
}

function PolarisStar({ gold, compact }: { gold: string; compact?: boolean }) {
  if (compact) {
    return (
      <path
        d="M50 19l1.4 2.9 3.2.4-2.3 2.2.5 3.2-2.8-1.5-2.8 1.5.5-3.2-2.3-2.2 3.2-.4L50 19z"
        fill={gold}
        opacity={0.9}
      />
    );
  }

  return (
    <path
      d="M50 18l1.6 3.4 3.7.5-2.7 2.6.6 3.7-3.2-1.7-3.2 1.7.6-3.7-2.7-2.6 3.7-.5L50 18z"
      fill={gold}
      opacity={0.85}
    />
  );
}

/** Shipped mark — polished owl + laurel tuned for 32px. */
function ProductionMark({ gold, face, pupil }: GlyphProps) {
  return (
    <>
      <g fill={gold} opacity={0.45}>
        <path d="M15 15h7v3h-3v3h-4V15zm63 0h7v7h-3v-3h-4V15zm-7 63h7v7h-7v-3h3v-4zm-70 0h7v7H8v-3h3v-4z" />
      </g>
      <path
        d="M26 47c3-12 11-19 24-21"
        fill="none"
        stroke={gold}
        strokeWidth="2.4"
        strokeLinecap="round"
        opacity={0.8}
      />
      <path
        d="M74 47c-3-12-11-19-24-21"
        fill="none"
        stroke={gold}
        strokeWidth="2.4"
        strokeLinecap="round"
        opacity={0.8}
      />
      <circle
        cx="50"
        cy="50"
        r="38"
        fill="none"
        stroke={gold}
        strokeWidth="2"
        opacity={0.88}
      />
      <OwlCore gold={gold} face={face} pupil={pupil} compact />
      <PolarisStar gold={gold} compact />
    </>
  );
}

/** Pre-polish mark — kept for brand-lab comparison only. */
function LegacyMark({ gold, face, pupil }: GlyphProps) {
  return (
    <>
      <g fill={gold} opacity={0.55}>
        <path d="M14 14h8v4h-4v4h-4V14zm64 0h8v8h-4v-4h-4V14zm-8 64h8v8h-8v-4h4v-4zm-72 0h8v8H8v-4h4v-4z" />
      </g>
      <path
        d="M24 46c2-14 12-22 26-24"
        fill="none"
        stroke={gold}
        strokeWidth="2.2"
        strokeLinecap="round"
        opacity={0.75}
      />
      <path
        d="M76 46c-2-14-12-22-26-24"
        fill="none"
        stroke={gold}
        strokeWidth="2.2"
        strokeLinecap="round"
        opacity={0.75}
      />
      <path
        d="M30 38c-6 2-10 8-10 14"
        fill="none"
        stroke={gold}
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity={0.5}
      />
      <path
        d="M70 38c6 2 10 8 10 14"
        fill="none"
        stroke={gold}
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity={0.5}
      />
      <circle
        cx="50"
        cy="50"
        r="40"
        fill="none"
        stroke={gold}
        strokeWidth="2"
        opacity={0.9}
      />
      <OwlCore gold={gold} face={face} pupil={pupil} />
      <PolarisStar gold={gold} />
    </>
  );
}

function WaveLaurelMark({ gold, face, pupil }: GlyphProps) {
  return (
    <>
      <g fill={gold} opacity={0.4}>
        <path d="M15 15h7v3h-3v3h-4V15zm63 0h7v7h-3v-3h-4V15zm-7 63h7v7h-7v-3h3v-4zm-70 0h7v7H8v-3h3v-4z" />
      </g>
      <circle
        cx="50"
        cy="50"
        r="38"
        fill="none"
        stroke={gold}
        strokeWidth="2"
        opacity={0.88}
      />
      <OwlCore gold={gold} face={face} pupil={pupil} compact />
      <PolarisStar gold={gold} compact />
      <path
        d="M22 70 Q34 64 50 66 T78 70"
        fill="none"
        stroke={gold}
        strokeWidth="2.2"
        strokeLinecap="round"
        opacity={0.7}
      />
      <path
        d="M18 76 Q36 70 50 72 T82 76"
        fill="none"
        stroke={gold}
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity={0.45}
      />
      <path
        d="M28 74 Q40 71 50 72 T72 74"
        fill="none"
        stroke={gold}
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity={0.35}
      />
    </>
  );
}

export function CaptainMarkSvg({
  palette,
  size = 100,
  variant = "production",
}: CaptainMarkSvgProps) {
  const { gold, face, pupil } = palette;
  const glyph = { gold, face, pupil };

  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      role="img"
      aria-label="Westara mark (lab)"
      xmlns="http://www.w3.org/2000/svg"
    >
      {variant === "legacy" ? (
        <LegacyMark {...glyph} />
      ) : variant === "wave-laurel" ? (
        <WaveLaurelMark {...glyph} />
      ) : (
        <ProductionMark {...glyph} />
      )}
    </svg>
  );
}
