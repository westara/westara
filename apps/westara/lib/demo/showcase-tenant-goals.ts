/**
 * Sparziele for the Familie Sommer book.
 * Progress is the linked account balance / target.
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
      /** ~19,700 € ending → ~66%. */
      targetCents: cents(30_000),
    },
    {
      id: sid("goal:urlaub"),
      owner: "lena",
      accountKey: "urlaub",
      name: "Urlaub & Auto",
      /** 2,700 € Santander Tagesgeld → ~68%. */
      targetCents: cents(4_000),
    },
    {
      id: sid("goal:eigenkapital"),
      owner: "jan",
      accountKey: "joint",
      name: "Eigenkapital Wohnung",
      /** ~1,900 € ending → ~48%. */
      targetCents: cents(4_000),
    },
  ];
}
