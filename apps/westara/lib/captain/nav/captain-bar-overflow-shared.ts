/**
 * Phone header overflow — which actions leave the rail so the centered
 * Kranich stays visible. The bar applies the breakpoint in CSS (no
 * matchMedia) so the row does not shift.
 */

export type CaptainBarOverflowItemId =
  | "askWestara"
  | "refresh"
  | "search"
  | "needsFeed";

export type CaptainBarOverflowInput = {
  search: boolean;
  needsFeed: boolean;
  askWestara: boolean;
  /** Book refresh (prices and connections). Empty fleet omits it. */
  refresh: boolean;
};

/**
 * Right rail at 360px with the centered 40px mark and 0.75rem inset:
 * (360 - 24 - 40) / 2. The phone cluster is more, the setup ring, and the
 * avatar — each a 44px hit with an 8px gap — which fills that rail. A 390px
 * rail is 163px, still short of more + refresh, so sync stays in the menu.
 */
export const CAPTAIN_BAR_PHONE_RAIL_PX = 148;
export const CAPTAIN_BAR_PHONE_REFRESH_PX = 44;
export const CAPTAIN_BAR_PHONE_MORE_PX = 44;
export const CAPTAIN_BAR_PHONE_SETUP_PX = 44;
export const CAPTAIN_BAR_PHONE_AVATAR_PX = 44;
export const CAPTAIN_BAR_PHONE_ASK_PX = 36;
/** Clear space between phone hits. The design floor is 8px. */
export const CAPTAIN_BAR_PHONE_GAP_PX = 8;
/** Hit targets sit side by side. A negative margin would stack them. */
export const CAPTAIN_BAR_PHONE_OVERLAP_PX = 0;

/**
 * Morning order on the phone. Ask is the first row. Refresh follows, and
 * the bar draws the mark age under that row. Search is the third door.
 * Book actions and Hinweise sit after this list.
 */
const OVERFLOW_ORDER: readonly CaptainBarOverflowItemId[] = [
  "askWestara",
  "refresh",
  "search",
  "needsFeed",
];

export function captainBarOverflowItems(
  input: CaptainBarOverflowInput,
): CaptainBarOverflowItemId[] {
  return OVERFLOW_ORDER.filter((id) => input[id]);
}

export function captainBarPhoneClusterWidth(input: {
  refresh?: boolean;
  more?: boolean;
  gettingStarted?: boolean;
  avatar?: boolean;
  askWestara?: boolean;
  gapPx?: number;
  overlapPx?: number;
}): number {
  const widths: number[] = [];
  if (input.refresh) widths.push(CAPTAIN_BAR_PHONE_REFRESH_PX);
  if (input.more) widths.push(CAPTAIN_BAR_PHONE_MORE_PX);
  if (input.gettingStarted) widths.push(CAPTAIN_BAR_PHONE_SETUP_PX);
  if (input.avatar) widths.push(CAPTAIN_BAR_PHONE_AVATAR_PX);
  if (input.askWestara) widths.push(CAPTAIN_BAR_PHONE_ASK_PX);
  const sum = widths.reduce((total, width) => total + width, 0);
  const junctions = Math.max(0, widths.length - 1);
  const gap = input.gapPx ?? CAPTAIN_BAR_PHONE_GAP_PX;
  const overlap = input.overlapPx ?? CAPTAIN_BAR_PHONE_OVERLAP_PX;
  return sum + junctions * (gap - overlap);
}

/**
 * Refresh leaves the phone rail. More, the setup ring, and the avatar are
 * already 44px hits with 8px gaps (148px, the whole rail beside the mark).
 * Adding the 44px sync control covers the Kranich. The icon returns from 640px.
 */
export function refreshGoesInPhoneOverflow(): boolean {
  const withRefresh = captainBarPhoneClusterWidth({
    refresh: true,
    more: true,
    gettingStarted: true,
    avatar: true,
  });
  return withRefresh > CAPTAIN_BAR_PHONE_RAIL_PX;
}

/**
 * Ask Westara stays off the phone rail. The 44px hits and the 8px gaps
 * already fill the rail beside the mark. It returns from 640px.
 */
export function askWestaraGoesInPhoneOverflow(): boolean {
  const withAsk = captainBarPhoneClusterWidth({
    more: true,
    gettingStarted: true,
    avatar: true,
    askWestara: true,
  });
  return withAsk > CAPTAIN_BAR_PHONE_RAIL_PX;
}
