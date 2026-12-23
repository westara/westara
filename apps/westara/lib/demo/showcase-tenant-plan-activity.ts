/**
 * Import history and KI-Chat threads for the Familie Sommer book.
 * Ids stay stable across runs.
 */

import { sid } from "./showcase-tenant-plan-math";
import type {
  ShowcaseAiConversation,
  ShowcaseAiCredit,
  ShowcaseImportJob,
} from "./showcase-tenant-types";

/** Jan's Import history, two KI-Chat threads, and this month's billed credits. */
export function showcaseJanActivity(now: Date = new Date()): {
  importJobs: ShowcaseImportJob[];
  aiConversations: ShowcaseAiConversation[];
  aiCredits: ShowcaseAiCredit[];
  priceMarkedAt: string;
} {
  const importJobs: ShowcaseImportJob[] = [
    {
      id: sid("import:nordmark-2026-10"),
      owner: "jan",
      filename: "Umsatz_2026-10_Sparkasse.csv",
      status: "completed",
      rowsTotal: 214,
      rowsImported: 214,
      startedAt: "2026-11-02T18:10:00.000Z",
      completedAt: "2026-11-02T18:10:12.000Z",
    },
    {
      id: sid("import:nordmark-2026-11"),
      owner: "jan",
      filename: "Umsatz_2026-11_Sparkasse.csv",
      status: "completed",
      rowsTotal: 186,
      rowsImported: 186,
      startedAt: "2026-12-03T18:05:00.000Z",
      completedAt: "2026-12-03T18:05:09.000Z",
    },
    {
      id: sid("import:rheinblick-camt-2026-10"),
      owner: "jan",
      filename: "Umsatz_2026-12_DKB.csv",
      status: "completed",
      rowsTotal: 97,
      rowsImported: 97,
      startedAt: "2026-12-20T19:40:00.000Z",
      completedAt: "2026-12-20T19:40:06.000Z",
    },
  ];
  const aiConversations: ShowcaseAiConversation[] = [
    {
      id: sid("ai:etf-sparplan"),
      owner: "jan",
      title: "Sparplan auf den MSCI World",
      createdAt: "2026-11-18T07:40:00.000Z",
      updatedAt: "2026-11-18T07:40:18.000Z",
      messages: [
        {
          role: "user",
          content:
            "Was würde sich ändern, wenn wir den MSCI-World-Sparplan von 175 Euro auf 225 Euro setzen?",
          createdAt: "2026-11-18T07:40:00.000Z",
          householdScope: false,
        },
        {
          role: "assistant",
          content:
            "Der Sparplan läuft heute mit 175 Euro im Monat. 50 Euro mehr gingen vom Giro aufs Depot, der Notgroschen bliebe unberührt. Ob ihr anhebt, ist eure Entscheidung. Das ist keine Empfehlung.",
          createdAt: "2026-11-18T07:40:18.000Z",
          householdScope: false,
        },
      ],
    },
    {
      id: sid("ai:budget-oktober"),
      owner: "jan",
      title: "Lebensmittel im Oktober",
      createdAt: "2026-12-20T20:05:00.000Z",
      updatedAt: "2026-12-20T20:05:14.000Z",
      messages: [
        {
          role: "user",
          content:
            "Wir haben im Oktober mehr für Lebensmittel ausgegeben. Liegt das noch im Haushaltsplan?",
          createdAt: "2026-12-20T20:05:00.000Z",
          householdScope: false,
        },
        {
          role: "assistant",
          content:
            "Der Oktober liegt bei Lebensmitteln etwas über dem üblichen Monat. Restaurants lagen darunter, deshalb bleibt der Monat insgesamt im Plan. Der Notgroschen ist davon nicht angetastet.",
          createdAt: "2026-12-20T20:05:14.000Z",
          householdScope: false,
        },
      ],
    },
  ];
  const markedAt = now.toISOString();
  const aiCredits: ShowcaseAiCredit[] = [1, 1].map((billedCredits) => ({
    owner: "jan",
    billedCredits,
    createdAt: markedAt,
    householdId: sid("household"),
  }));
  return { importJobs, aiConversations, aiCredits, priceMarkedAt: markedAt };
}
