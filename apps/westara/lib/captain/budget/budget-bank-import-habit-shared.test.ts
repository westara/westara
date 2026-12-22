import { describe, expect, it } from "vitest";

import {
  BANK_IMPORT_HABIT_SERVER_SNAPSHOT,
  BANK_IMPORT_REMINDER_SNOOZE_DAYS,
  BANK_IMPORT_REMINDER_STALE_DAYS,
  bankImportReminderHref,
  daysSinceBankImport,
  getBankImportHabitClientSnapshot,
  getBankImportHabitServerSnapshot,
  shouldShowBankImportReminder,
} from "@/lib/captain/budget/budget-bank-import-habit-shared";

describe("shouldShowBankImportReminder", () => {
  const now = new Date("2026-07-15T12:00:00.000Z");

  it("hides when no actuals activity", () => {
    expect(
      shouldShowBankImportReminder({
        lastImportAt: null,
        dismissedAt: null,
        hasActualsActivity: false,
        now,
      }),
    ).toBe(false);
  });

  it("shows when actuals exist but never imported bank", () => {
    expect(
      shouldShowBankImportReminder({
        lastImportAt: null,
        dismissedAt: null,
        hasActualsActivity: true,
        now,
      }),
    ).toBe(true);
  });

  it("hides when last import is fresh", () => {
    expect(
      shouldShowBankImportReminder({
        lastImportAt: "2026-07-10T12:00:00.000Z",
        dismissedAt: null,
        hasActualsActivity: true,
        now,
      }),
    ).toBe(false);
  });

  it("shows when last import is stale", () => {
    const stale = new Date(now);
    stale.setUTCDate(stale.getUTCDate() - BANK_IMPORT_REMINDER_STALE_DAYS);
    expect(
      shouldShowBankImportReminder({
        lastImportAt: stale.toISOString(),
        dismissedAt: null,
        hasActualsActivity: true,
        now,
      }),
    ).toBe(true);
  });

  it("respects snooze after dismiss", () => {
    const dismissed = new Date(now);
    dismissed.setUTCDate(
      dismissed.getUTCDate() - (BANK_IMPORT_REMINDER_SNOOZE_DAYS - 1),
    );
    expect(
      shouldShowBankImportReminder({
        lastImportAt: null,
        dismissedAt: dismissed.toISOString(),
        hasActualsActivity: true,
        now,
      }),
    ).toBe(false);
  });

  it("returns after snooze expires", () => {
    const dismissed = new Date(now);
    dismissed.setUTCDate(
      dismissed.getUTCDate() - (BANK_IMPORT_REMINDER_SNOOZE_DAYS + 1),
    );
    expect(
      shouldShowBankImportReminder({
        lastImportAt: null,
        dismissedAt: dismissed.toISOString(),
        hasActualsActivity: true,
        now,
      }),
    ).toBe(true);
  });
});

describe("daysSinceBankImport", () => {
  it("counts whole days", () => {
    expect(
      daysSinceBankImport(
        "2026-07-01T00:00:00.000Z",
        new Date("2026-07-15T00:00:00.000Z"),
      ),
    ).toBe(14);
  });

  it("returns null when missing", () => {
    expect(daysSinceBankImport(null)).toBeNull();
  });
});

describe("bankImportReminderHref", () => {
  it("deep-links to Actuals import", () => {
    expect(bankImportReminderHref({ year: 2026, month: 7 })).toContain(
      "import=1",
    );
  });
});

describe("getBankImportHabitClientSnapshot", () => {
  it("returns a stable reference when habit data is unchanged", () => {
    const a = getBankImportHabitClientSnapshot();
    const b = getBankImportHabitClientSnapshot();
    expect(a).toBe(b);
  });

  it("server snapshot is stable and empty", () => {
    expect(getBankImportHabitServerSnapshot()).toBe(
      BANK_IMPORT_HABIT_SERVER_SNAPSHOT,
    );
    expect(getBankImportHabitServerSnapshot()).toBe(
      getBankImportHabitServerSnapshot(),
    );
  });
});
