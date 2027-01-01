import { type ReactNode, useId } from "react";

import { cn } from "@/lib/utils";

/** Luminous studio halo and precision compass-orbit illustration behind the scene card. */
export function IntroSceneStage({
  children,
  className,
  ...rest
}: {
  children: ReactNode;
  compact?: boolean;
  /** Picture only. No halo or orbital illustration. */
  plain?: boolean;
  className?: string;
}) {
  // Read from rest (not a defaulted destructure). Safari Fast Refresh has
  // dropped boolean bindings mid-update (JAVASCRIPT-NEXTJS-6W / sibling of plain).
  const plainStage = rest.plain === true;
  const compact = rest.compact === true;
  const id = useId();
  const arcGradId = `${id}-arc`;
  const ringGradId = `${id}-ring`;
  return (
    <div
      className={cn(
        "intro-scene-stage mx-auto w-full max-w-[16rem]",
        compact && "intro-scene-stage--compact",
        plainStage && "intro-scene-stage--plain",
        className,
      )}
      aria-hidden
    >
      {plainStage ? null : (
        <>
          <div className="intro-scene-circle" />
          <svg
            className="intro-scene-art"
            viewBox="0 0 280 240"
            fill="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient
                id={arcGradId}
                x1="36"
                y1="196"
                x2="244"
                y2="44"
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor="currentColor" stopOpacity="0" />
                <stop
                  offset="32%"
                  stopColor="currentColor"
                  stopOpacity="0.42"
                />
                <stop
                  offset="68%"
                  stopColor="currentColor"
                  stopOpacity="0.42"
                />
                <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
              </linearGradient>
              <linearGradient
                id={ringGradId}
                x1="44"
                y1="24"
                x2="236"
                y2="216"
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor="currentColor" stopOpacity="0.32" />
                <stop
                  offset="50%"
                  stopColor="currentColor"
                  stopOpacity="0.08"
                />
                <stop
                  offset="100%"
                  stopColor="currentColor"
                  stopOpacity="0.28"
                />
              </linearGradient>
            </defs>

            {/* Outer dashed compass orbit */}
            <circle
              cx="140"
              cy="120"
              r="104"
              stroke="currentColor"
              strokeOpacity="0.16"
              strokeWidth="0.9"
              strokeDasharray="2 5"
            />
            {/* Inner precision hairline ring */}
            <circle
              cx="140"
              cy="120"
              r="86"
              stroke={`url(#${ringGradId})`}
              strokeWidth="1"
            />

            {/* Cardinal compass micro-ticks */}
            <g
              stroke="currentColor"
              strokeOpacity="0.3"
              strokeWidth="1"
              strokeLinecap="round"
            >
              <line x1="140" y1="10" x2="140" y2="17" />
              <line x1="140" y1="223" x2="140" y2="230" />
              <line x1="30" y1="120" x2="37" y2="120" />
              <line x1="243" y1="120" x2="250" y2="120" />
            </g>

            {/* Sweeping gold horizon curve */}
            <path
              d="M28 176C82 142 130 162 252 64"
              stroke={`url(#${arcGradId})`}
              strokeWidth="1.25"
              strokeLinecap="round"
            />

            {/* Orbital nodes anchored cleanly on the rings */}
            <circle
              cx="216"
              cy="59"
              r="6"
              fill="currentColor"
              fillOpacity="0.14"
            />
            <circle
              cx="216"
              cy="59"
              r="2.4"
              fill="currentColor"
              fillOpacity="0.88"
            />

            <circle
              cx="66"
              cy="182"
              r="5"
              fill="currentColor"
              fillOpacity="0.1"
            />
            <circle
              cx="66"
              cy="182"
              r="1.9"
              fill="currentColor"
              fillOpacity="0.62"
            />
          </svg>
        </>
      )}
      {children}
    </div>
  );
}
