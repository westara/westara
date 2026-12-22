/** Isolation key: person + depot + ticker. Never drop `userId`. */
export function positionEventOwnerPositionKey(
  userId: string,
  accountId: string,
  symbol: string,
): string {
  return `${userId}:${accountId}:${symbol.trim().toUpperCase()}`;
}
