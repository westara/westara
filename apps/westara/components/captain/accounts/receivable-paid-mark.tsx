"use client";

/** Paid share. Gold arc on a gray track. Overdue stays on the dot, not the ring. */
export function ReceivablePaidMark({
  share,
  size,
}: {
  share: number;
  size: 44 | 96 | "bar";
}) {
  const clamped = Math.min(1, Math.max(0, share));
  if (size === "bar") {
    return (
      <span className="receivable-paid-bar block w-16" aria-hidden>
        <span style={{ width: `${clamped * 100}%` }} />
      </span>
    );
  }
  const stroke = 3;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      aria-hidden="true"
      className="shrink-0"
    >
      <circle
        className="receivable-ring__track"
        cx={center}
        cy={center}
        r={radius}
        fill="none"
        strokeWidth={stroke}
      />
      <circle
        className="receivable-ring__arc"
        cx={center}
        cy={center}
        r={radius}
        fill="none"
        strokeWidth={stroke}
        strokeDasharray={`${circumference * clamped} ${circumference}`}
        strokeLinecap="butt"
        transform={`rotate(-90 ${center} ${center})`}
      />
    </svg>
  );
}
