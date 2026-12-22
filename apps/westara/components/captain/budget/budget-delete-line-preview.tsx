type BudgetDeleteLinePreviewProps = {
  payee: string;
  fallbackName: string;
  amount: string;
};

/** Delete confirm body — full Beschreibung wraps; amount sits below. */
export function BudgetDeleteLinePreview({
  payee,
  fallbackName,
  amount,
}: BudgetDeleteLinePreviewProps) {
  const text = payee.trim() || fallbackName;

  return (
    <div className="space-y-2.5 text-left">
      <p className="max-h-32 overflow-y-auto whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
        {text}
      </p>
      <p className="font-mono text-sm tabular-nums text-foreground">{amount}</p>
    </div>
  );
}
