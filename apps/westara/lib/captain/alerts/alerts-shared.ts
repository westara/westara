export type AlertType =
  | "price_above"
  | "price_below"
  | "score_above"
  | "score_below"
  | "aum_change";

export type AlertRow = {
  id: string;
  symbol: string | null;
  alertType: AlertType;
  threshold: number;
  isActive: boolean;
  lastTriggeredAt: string | null;
  createdAt: string;
};

export const ALERT_TYPE_OPTIONS: { value: AlertType; label: string }[] = [
  { value: "price_above", label: "Price above" },
  { value: "price_below", label: "Price below" },
  { value: "score_above", label: "Score above" },
  { value: "score_below", label: "Score below" },
  { value: "aum_change", label: "AUM change %" },
];

export function alertTypeLabel(type: AlertType): string {
  return ALERT_TYPE_OPTIONS.find((o) => o.value === type)?.label ?? type;
}
