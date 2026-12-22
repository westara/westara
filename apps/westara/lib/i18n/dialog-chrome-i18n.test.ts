import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { CAPTAIN_LOCALES } from "@/lib/i18n/config";

const APP_ROOT = fileURLToPath(new URL("../..", import.meta.url));

/** Issue #230 — picker label, delete cancels, and dialog close/confirm. */
const EXPECTED = {
  en: {
    account: "Account",
    cancel: "Cancel",
    close: "Close",
    confirm: "Confirm",
  },
  de: {
    account: "Konto",
    cancel: "Abbrechen",
    close: "Schließen",
    confirm: "Bestätigen",
  },
  es: {
    account: "Cuenta",
    cancel: "Cancelar",
    close: "Cerrar",
    confirm: "Confirmar",
  },
  fr: {
    account: "Compte",
    cancel: "Annuler",
    close: "Fermer",
    confirm: "Confirmer",
  },
  it: {
    account: "Conto",
    cancel: "Annulla",
    close: "Chiudi",
    confirm: "Conferma",
  },
  pt: {
    account: "Conta",
    cancel: "Cancelar",
    close: "Fechar",
    confirm: "Confirmar",
  },
  nl: {
    account: "Rekening",
    cancel: "Annuleren",
    close: "Sluiten",
    confirm: "Bevestigen",
  },
  da: {
    account: "Konto",
    cancel: "Annuller",
    close: "Luk",
    confirm: "Bekræft",
  },
  pl: {
    account: "Konto",
    cancel: "Anuluj",
    close: "Zamknij",
    confirm: "Potwierdź",
  },
  el: {
    account: "Λογαριασμός",
    cancel: "Ακύρωση",
    close: "Κλείσιμο",
    confirm: "Επιβεβαίωση",
  },
  ru: {
    account: "Счёт",
    cancel: "Отмена",
    close: "Закрыть",
    confirm: "Подтвердить",
  },
} as const;

type ChromeMessages = {
  common: { dialog: { cancel: string; close: string; confirm: string } };
  accounts: {
    picker: { label: string };
    form: { delete: { cancel: string } };
  };
  logbook: {
    form: {
      delete: { cancel: string };
      deleteBooking: { cancel: string };
    };
  };
};

function messages(locale: string): ChromeMessages {
  return JSON.parse(
    readFileSync(resolve(APP_ROOT, "messages", `${locale}.json`), "utf8"),
  ) as ChromeMessages;
}

describe("dialog chrome i18n (#230)", () => {
  it("has the picker, delete-cancel, and dialog keys in every locale", () => {
    expect(CAPTAIN_LOCALES).toEqual(Object.keys(EXPECTED));
    for (const locale of CAPTAIN_LOCALES) {
      const copy = EXPECTED[locale];
      const catalog = messages(locale);
      expect(catalog.accounts.picker.label, locale).toBe(copy.account);
      expect(catalog.accounts.form.delete.cancel, locale).toBe(copy.cancel);
      expect(catalog.logbook.form.delete.cancel, locale).toBe(copy.cancel);
      expect(catalog.logbook.form.deleteBooking.cancel, locale).toBe(
        copy.cancel,
      );
      expect(catalog.common.dialog.cancel, locale).toBe(copy.cancel);
      expect(catalog.common.dialog.close, locale).toBe(copy.close);
      expect(catalog.common.dialog.confirm, locale).toBe(copy.confirm);
    }
  });

  it("wires those keys instead of hardcoded English", () => {
    const read = (relativePath: string) =>
      readFileSync(resolve(APP_ROOT, relativePath), "utf8");
    const picker = read("components/captain/accounts/account-picker.tsx");
    const confirm = read("components/captain/captain-confirm-dialog.tsx");
    const sheet = read("components/ui/sheet.tsx");
    const deleteAccount = read(
      "components/captain/accounts/account-delete-dialog.tsx",
    );
    const deleteTransaction = read(
      "components/captain/logbook/logbook-transaction-form-sheet.tsx",
    );

    expect(picker).not.toContain('label = "Account"');
    expect(picker).toContain("pickerLabel");
    const chrome = read("components/ui/dialog-chrome-text.tsx");
    expect(confirm).not.toContain('cancelLabel = "Cancel"');
    expect(confirm).not.toContain('confirmLabel = "Confirm"');
    expect(confirm).toContain('messageKey="dialog.cancel"');
    expect(confirm).toContain('messageKey="dialog.confirm"');
    expect(sheet).not.toContain('closeLabel = "Close"');
    expect(sheet).toContain('messageKey="dialog.close"');
    expect(chrome).toContain('t("dialog.cancel")');
    expect(chrome).toContain('t("dialog.confirm")');
    expect(chrome).toContain('t("dialog.close")');
    expect(deleteAccount).toContain("copy.form.delete.cancel");
    expect(deleteTransaction).toContain("logbookCopy.form.delete.cancel");
    expect(deleteTransaction).toContain(
      "logbookCopy.form.deleteBooking.cancel",
    );
  });
});
