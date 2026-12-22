/** Questions Ask can answer from the books without a model tool loop. */

const NET_WORTH_MOVE_QUESTIONS = [
  "What moved net worth in the last 30 days?",
  "What moved net worth?",
  "Was hat das Vermögen in den letzten 30 Tagen bewegt?",
  "¿Qué movió el patrimonio en los últimos 30 días?",
  "Qu'est-ce qui a fait bouger le patrimoine ces 30 derniers jours ?",
  "Cosa ha mosso il patrimonio negli ultimi 30 giorni?",
  "Wat bewoog het vermogen in de afgelopen 30 dagen?",
  "O que moveu o património nos últimos 30 dias?",
  "Co zmieniło majątek w ostatnich 30 dniach?",
  "Hvad flyttede formuen de seneste 30 dage?",
  "Τι κίνησε την περιουσία τις τελευταίες 30 ημέρες;",
  "Что изменило капитал за последние 30 дней?",
] as const;

function normalizeAskQuestion(text: string): string {
  return text
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/\s+/gu, " ")
    .replace(/^[¿¡]+/u, "")
    .replace(/[?!.…;；]+$/u, "")
    .trim();
}

const NET_WORTH_MOVE_NORMALIZED = new Set(
  NET_WORTH_MOVE_QUESTIONS.map(normalizeAskQuestion),
);

/** Starter and follow-up that mean month-wealth on the current filter. */
export function isAskNetWorthMoveQuestion(text: string): boolean {
  const normalized = normalizeAskQuestion(text);
  if (!normalized) return false;
  return NET_WORTH_MOVE_NORMALIZED.has(normalized);
}
