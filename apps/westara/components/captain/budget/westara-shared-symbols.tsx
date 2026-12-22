/**
 * Category drawings used from the budget symbol map.
 * Stroke frame lives in westara-glyph.tsx.
 */

import {
  WestaraGlyph,
  type WestaraSymbolProps,
} from "@/components/captain/budget/westara-glyph";

/**
 * Side-view car — transport, and the Fahrzeug account mark.
 * Cabin, hood, and wheels follow Lucide `car` (ISC), on the Westara stroke.
 */
export function CarSymbol({ className, ...rest }: WestaraSymbolProps) {
  return (
    <WestaraGlyph className={className} {...rest}>
      <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" />
      <circle cx="7" cy="17" r="2" />
      <path d="M9 17h6" />
      <circle cx="17" cy="17" r="2" />
    </WestaraGlyph>
  );
}

/** Pediment and three columns — bank mark on the rules intro. */
export function BankSymbol({ className, ...rest }: WestaraSymbolProps) {
  return (
    <WestaraGlyph className={className} {...rest}>
      <path d="M4.5 10.5 12 5l7.5 5.5" />
      <path d="M4.5 10.5h15" />
      <path d="M7.5 10.5V17" />
      <path d="M12 10.5V17" />
      <path d="M16.5 10.5V17" />
      <path d="M4.5 17h15" />
    </WestaraGlyph>
  );
}

/** Three bars on a baseline — capital returns. */
export function ChartBarsSymbol({ className, ...rest }: WestaraSymbolProps) {
  return (
    <WestaraGlyph className={className} {...rest}>
      <path d="M5 18.5h14" />
      <path d="M7.5 18.5V11" />
      <path d="M12 18.5V7" />
      <path d="M16.5 18.5V13" />
    </WestaraGlyph>
  );
}
