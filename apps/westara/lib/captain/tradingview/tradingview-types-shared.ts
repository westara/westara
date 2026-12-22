/** Client-safe shapes for the TradingView settings and holding surfaces. */

export type TradingViewWebhookStatus = {
  active: boolean;
  hint: string | null;
  createdAt: string | null;
  lastUsedAt: string | null;
};

export type TradingViewWebhookIssued = {
  active: true;
  url: string;
  hint: string;
  createdAt: string;
};

export type TradingViewSignalListItem = {
  id: string;
  receivedAt: string;
  symbol: string | null;
  action: string | null;
  price: string | null;
  message: string | null;
  parseError: boolean;
  holdingId: string | null;
  accountId: string | null;
  eventAt: string | null;
};

export type TradingViewSignalDetail = TradingViewSignalListItem & {
  rawPayload: string;
  contentKind: "json" | "text";
};
