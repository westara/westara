import { describe, expect, it } from "vitest";

import { isAskNetWorthMoveQuestion } from "@/lib/captain/ai/ai-ask-fast-path-shared";

describe("isAskNetWorthMoveQuestion", () => {
  it("matches the net-worth starters in every locale", () => {
    const questions = [
      "What moved net worth in the last 30 days?",
      "  What moved net worth? ",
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
    ];
    for (const question of questions) {
      expect(isAskNetWorthMoveQuestion(question), question).toBe(true);
    }
  });

  it("leaves other questions on the tool path", () => {
    expect(isAskNetWorthMoveQuestion("test")).toBe(false);
    expect(
      isAskNetWorthMoveQuestion("Which holding has the largest weight?"),
    ).toBe(false);
    expect(isAskNetWorthMoveQuestion("")).toBe(false);
  });
});
