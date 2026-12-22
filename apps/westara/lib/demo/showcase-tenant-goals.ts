/**
 * Sparziele for the Familie Sommer book.
 * Progress is the linked Sparkonto balance / target.
 * Targets sit so clock endings land between 20% and 90%.
 */

import { cents, sid } from "./showcase-tenant-plan-math";
import type { ShowcaseGoal } from "./showcase-tenant-types";

export function showcaseSavingsGoals(): ShowcaseGoal[] {
  return [
    {
      id: sid("goal:notgroschen"),
      owner: "jan",
      accountKey: "notgroschen",
      name: "Notgroschen",
      /** ~6.845 € ending → ~80%. */
      targetCents: cents(8_500),
    },
    {
      id: sid("goal:urlaub"),
      owner: "lena",
      accountKey: "urlaub",
      name: "Urlaub & Auto",
      /** One goal per Sparkonto, so Sparziele and Übersicht read one %. ~1.990 € → ~25%. */
      targetCents: cents(8_000),
    },
    {
      id: sid("goal:eigenkapital"),
      owner: "jan",
      accountKey: "bauspar",
      name: "Eigenkapital Wohnung",
      /** ~4.429 € ending → ~40%. */
      targetCents: cents(11_000),
    },
    {
      id: sid("goal:paul"),
      /** Paul is a viewer. 0195 lets only owner/member write goals, so Jan keeps it. */
      owner: "jan",
      accountKey: "paulSpar",
      name: "Sparbuch Paul",
      /** 780 € ending → 52%. */
      targetCents: cents(1_500),
    },
  ];
}
