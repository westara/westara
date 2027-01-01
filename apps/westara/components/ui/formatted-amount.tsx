import {
  clampPercentFigure,
  classifyAmountChrome,
  isBareNumericFigure,
  isFormattedNumericZero,
  opticalSignDirection,
  opticalSignGlyph,
  splitFigureGlyphs,
  splitFormattedAmount,
  splitNumericDate,
  splitNumericText,
} from "@/lib/captain/core/formatted-amount-shared";
import { cn } from "@/lib/utils";

export type FormattedAmountSurface = "default" | "hero";

/** Visual +/−. Dreieck is **% only** — never currency. Default: % triangle, money ascii. */
export type FormattedAmountSignMark = "ascii" | "triangle";

type FormattedAmountProps = {
  /** Already locale-formatted money (formatEur / formatMoney). */
  text: string;
  className?: string;
  /**
   * `hero` — gold Vermögen (full-size €, proportional lining).
   * `default` — rows, lists, muted household amounts (tabular, quieter €).
   */
  surface?: FormattedAmountSurface;
  /**
   * `quiet` — numeric zero renders as muted en dash (tables / rows).
   * `figure` — keep 0,00 € / 0% (KPI / hero).
   * Default quiet except `surface="hero"`.
   */
  zero?: "quiet" | "figure";
  /** When false, skip .sr-only (nested visual under an already-announced parent). */
  announce?: boolean;
  /**
   * `triangle` — filled dreieck on signed **%** only (never €).
   * `ascii` — keep + / − even on %.
   * Omit: triangle on % only, ascii on money.
   */
  signMark?: FormattedAmountSignMark;
};

function shouldUseDeltaMark(
  signMark: FormattedAmountSignMark | undefined,
  isPercent: boolean,
): boolean {
  if (!isPercent) return false;
  if (signMark === "ascii") return false;
  return true;
}

function punctClass(text: string) {
  return cn(
    "captain-amount-punct",
    text === "." && "captain-amount-punct--group",
    text === "," && "captain-amount-punct--decimal",
  );
}

function FigureVisual({
  figure,
  deltaMark = false,
}: {
  figure: string;
  /** Signed deltas: filled triangle instead of +/−. Color inherits. */
  deltaMark?: boolean;
}) {
  const glyphs = splitFigureGlyphs(figure);
  return (
    <span className="captain-amount-figure">
      {glyphs.map((glyph, index) => {
        if (glyph.kind === "sign" && deltaMark) {
          const direction = opticalSignDirection(glyph.text);
          if (direction) {
            return (
              <span
                key={`${glyph.kind}-${index}`}
                className={cn(
                  "captain-amount-sign captain-amount-sign--delta",
                  direction === "down" && "captain-amount-sign--delta-down",
                )}
              />
            );
          }
        }
        return (
          <span
            key={`${glyph.kind}-${index}`}
            className={
              glyph.kind === "punct"
                ? punctClass(glyph.text)
                : glyph.kind === "sign"
                  ? "captain-amount-sign"
                  : "captain-amount-digits"
            }
          >
            {glyph.kind === "sign" ? opticalSignGlyph(glyph.text) : glyph.text}
          </span>
        );
      })}
    </span>
  );
}

/**
 * Optical money renderer: tight tracking on the figure, glued raised
 * currency glyph. Screen readers hear the original formatted string.
 */
function AmountChromeMark({
  glyph,
  empty,
}: {
  glyph: string;
  empty?: boolean;
}) {
  return (
    <span
      className={cn(
        "captain-amount-chrome",
        empty && "captain-amount-chrome--empty",
      )}
    >
      {glyph}
    </span>
  );
}

export function FormattedAmount({
  text,
  className,
  surface = "default",
  zero,
  announce = true,
  signMark,
}: FormattedAmountProps) {
  const quietZero =
    (zero ?? (surface === "hero" ? "figure" : "quiet")) === "quiet";
  const chrome = classifyAmountChrome(text);
  if (quietZero && isFormattedNumericZero(text)) {
    return (
      <span className={cn("captain-amount", className)} translate="no">
        {announce ? <span className="sr-only">{text}</span> : null}
        <span aria-hidden={announce ? true : undefined}>
          <AmountChromeMark glyph="–" empty />
        </span>
      </span>
    );
  }
  if (chrome.kind === "empty") {
    return (
      <span className={cn("captain-amount", className)} translate="no">
        {announce ? <span className="sr-only">{text}</span> : null}
        <span aria-hidden={announce ? true : undefined}>
          <AmountChromeMark glyph={chrome.glyph} empty />
        </span>
      </span>
    );
  }
  if (chrome.kind === "average") {
    return (
      <span className={cn("captain-amount", className)} translate="no">
        {announce ? <span className="sr-only">{text}</span> : null}
        <span aria-hidden={announce ? true : undefined}>
          <AmountChromeMark glyph="Ø" />
          {"\u00a0"}
          <FormattedAmount
            text={chrome.rest}
            surface={surface}
            zero={zero}
            announce={false}
            signMark={signMark}
          />
        </span>
      </span>
    );
  }

  const parts = splitFormattedAmount(text);
  const rootClass = cn(
    "captain-amount",
    surface === "hero" && "captain-amount--hero",
    parts.currency === "%" && "captain-amount--percent",
    className,
  );

  if (!parts.currency) {
    const figure = isBareNumericFigure(parts.figure)
      ? parts.figure
      : isBareNumericFigure(text)
        ? text
        : null;
    if (figure) {
      return (
        <span className={rootClass} translate="no">
          {announce ? <span className="sr-only">{text}</span> : null}
          <span aria-hidden={announce ? true : undefined}>
            <FigureVisual
              figure={figure}
              deltaMark={shouldUseDeltaMark(signMark, false)}
            />
          </span>
        </span>
      );
    }
    const mixed = splitNumericText(text);
    const isMixed =
      mixed.length > 1 || (mixed[0] != null && mixed[0].kind !== "text");
    if (isMixed) {
      return (
        <span className={rootClass} translate="no">
          {announce ? <span className="sr-only">{text}</span> : null}
          <span aria-hidden={announce ? true : undefined}>
            <NumericPartsVisual
              parts={mixed}
              surface={surface}
              zero={zero}
              signMark={signMark}
            />
          </span>
        </span>
      );
    }
    return (
      <span className={cn("captain-amount-copy", className)} translate="no">
        {text}
      </span>
    );
  }

  const currencyClass = cn(
    "captain-amount-currency",
    parts.currencyPlacement === "prefix" && "captain-amount-currency--prefix",
    !parts.currencyIsSymbol && "captain-amount-currency--code",
  );

  return (
    <span className={rootClass} translate="no">
      {announce ? <span className="sr-only">{parts.raw}</span> : null}
      <span aria-hidden={announce ? true : undefined}>
        {parts.currencyPlacement === "prefix" ? (
          <span className={currencyClass}>{parts.currency}</span>
        ) : null}
        {parts.currencyPlacement === "prefix" && parts.currencyGap ? (
          <span className="captain-amount-gap">{"\u00a0"}</span>
        ) : null}
        <FigureVisual
          figure={
            parts.currency === "%"
              ? clampPercentFigure(parts.figure, 1)
              : parts.figure
          }
          deltaMark={shouldUseDeltaMark(signMark, parts.currency === "%")}
        />
        {parts.currencyPlacement === "suffix" && parts.currencyGap ? (
          <span className="captain-amount-gap">{"\u00a0"}</span>
        ) : null}
        {parts.currencyPlacement === "suffix" ? (
          <span className={currencyClass}>{parts.currency}</span>
        ) : null}
      </span>
    </span>
  );
}

/**
 * Optical numeric date (`13.08.2026`). Same Geist Mono / tabular figure as
 * money; date dots use a milder squeeze than thousands grouping.
 */
export function FormattedDate({
  text,
  className,
  announce = true,
}: Omit<FormattedAmountProps, "surface" | "zero">) {
  const chrome = classifyAmountChrome(text);
  if (chrome.kind === "empty") {
    return (
      <span className={cn("captain-amount", className)} translate="no">
        {announce ? <span className="sr-only">{text}</span> : null}
        <span aria-hidden={announce ? true : undefined}>
          <AmountChromeMark glyph={chrome.glyph} empty />
        </span>
      </span>
    );
  }
  const glyphs = splitNumericDate(text);
  if (!glyphs) {
    return (
      <span className={cn("captain-amount", className)} translate="no">
        {text}
      </span>
    );
  }
  return (
    <span className={cn("captain-amount", className)} translate="no">
      {announce ? <span className="sr-only">{text}</span> : null}
      <span
        className="captain-amount-figure"
        aria-hidden={announce ? true : undefined}
      >
        {glyphs.map((glyph, index) => (
          <span
            key={`${glyph.kind}-${index}`}
            className={
              glyph.kind === "punct"
                ? "captain-amount-punct captain-amount-punct--date"
                : "captain-amount-digits"
            }
          >
            {glyph.text}
          </span>
        ))}
      </span>
    </span>
  );
}

/** "−€" before the digits (English): the sign stands apart from the unit. */
const SIGN_THEN_SYMBOL_RE = /^([+\-\u2212])\u2060?(\p{Sc})$/u;

function NumericPartsVisual({
  parts,
  surface,
  zero,
  signMark,
}: {
  parts: ReturnType<typeof splitNumericText>;
  surface?: FormattedAmountSurface;
  zero?: FormattedAmountProps["zero"];
  signMark?: FormattedAmountSignMark;
}) {
  return (
    <>
      {parts.map((part, index) => {
        if (part.kind === "amount") {
          return (
            <FormattedAmount
              key={`amt-${index}`}
              text={part.text}
              surface={surface}
              zero={zero}
              announce={false}
              signMark={signMark}
            />
          );
        }
        if (part.kind === "date") {
          return (
            <FormattedDate
              key={`date-${index}`}
              text={part.text}
              announce={false}
            />
          );
        }
        if (part.kind === "chrome") {
          const spacer = parts[index + 1]?.kind === "amount" ? "\u00a0" : "";
          return (
            <span key={`chr-${index}`}>
              <AmountChromeMark glyph={part.text} empty={parts.length === 1} />
              {spacer}
            </span>
          );
        }
        const signed =
          parts[index + 1]?.kind === "amount"
            ? SIGN_THEN_SYMBOL_RE.exec(part.text)
            : null;
        if (signed) {
          return (
            <span key={`sgn-${index}`}>
              <span className="captain-amount-sign">
                {opticalSignGlyph(signed[1] ?? "")}
              </span>
              <span className="captain-amount-copy">{signed[2]}</span>
            </span>
          );
        }
        return (
          <span key={`txt-${index}`} className="captain-amount-copy">
            {part.text}
          </span>
        );
      })}
    </>
  );
}

/** Wrap money / % / qty tokens inside mixed KPI copy; leave the rest as text. */
export function FormattedNumericText({
  text,
  className,
  surface = "default",
  zero,
  announce = true,
  signMark,
}: FormattedAmountProps) {
  const parts = splitNumericText(text);
  if (parts.length === 1 && parts[0]?.kind === "amount") {
    return (
      <FormattedAmount
        text={text}
        className={className}
        surface={surface}
        zero={zero}
        announce={announce}
        signMark={signMark}
      />
    );
  }
  if (parts.length === 1 && parts[0]?.kind === "chrome") {
    return (
      <FormattedAmount
        text={text}
        className={className}
        surface={surface}
        zero={zero}
        announce={announce}
        signMark={signMark}
      />
    );
  }
  if (parts.length === 1 && parts[0]?.kind === "date") {
    return (
      <FormattedDate text={text} className={className} announce={announce} />
    );
  }
  return (
    <span className={className} translate="no">
      {announce ? <span className="sr-only">{text}</span> : null}
      <span aria-hidden={announce ? true : undefined}>
        <NumericPartsVisual
          parts={parts}
          surface={surface}
          zero={zero}
          signMark={signMark}
        />
      </span>
    </span>
  );
}
