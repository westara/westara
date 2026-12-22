/** Mid-dot used in H1 as-of / Holen chrome (`Prices – · FX · Revolut`). */
export const PAGE_CHROME_WHISPER_SEP = " · ";

/**
 * Split a joined chrome whisper so wrap units are the ` · ` segments.
 * Holder names stay one token (`Max Beispiel`), never break on the space.
 */
export function splitPageChromeWhisperSegments(text: string): string[] {
  return text
    .split(/\s+·\s+/u)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

/**
 * Holder names (`Max Beispiel`) stay one nowrap token.
 * Bank legal names (`Musterbank Musterstadt eG`) may wrap at spaces
 * so the H1 Holen line cannot overflow a phone.
 */
export function pageChromeWhisperSegWrapsInside(part: string): boolean {
  return part.trim().split(/\s+/u).filter(Boolean).length > 2;
}
