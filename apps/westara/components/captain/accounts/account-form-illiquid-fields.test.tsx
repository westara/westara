/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AccountFormIlliquidFields } from "@/components/captain/accounts/account-form-illiquid-fields";
import {
  emptyAccountForm,
  illiquidMetaFromForm,
} from "@/components/captain/accounts/account-form-values-shared";
import type { AccountFormValues } from "@/lib/captain/accounts/accounts-settings-shared";
import de from "@/messages/de.json";

let root: Root;
let host: HTMLDivElement;
let current: AccountFormValues;

function Form() {
  const [values, setValues] = useState(() =>
    emptyAccountForm("EUR", "valuable"),
  );
  return (
    <AccountFormIlliquidFields
      formId="asset"
      values={values}
      eligibleLoans={[]}
      saving={false}
      section="more"
      currency={null}
      onChange={(patch) => {
        current = { ...values, ...patch };
        setValues(current);
      }}
    />
  );
}

/** Types into a field and leaves it, which rewrites the text. */
function typeAndLeave(id: string, text: string): string {
  const input = host.querySelector<HTMLInputElement>(`#${id}`);
  if (!input) throw new Error(`no field ${id}`);
  const setValue = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )?.set;
  act(() => input.focus());
  act(() => {
    setValue?.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  act(() => input.blur());
  return input.value;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <NextIntlClientProvider locale="de" messages={de}>
        <Form />
      </NextIntlClientProvider>,
    ),
  );
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("metal weight and fineness fields", () => {
  it.each([
    ["31,103", "31,103", 31.103],
    ["0,125", "0,125", 0.125],
    ["1.000", "1000", 1000],
  ])("weight %s shows %s and saves %s g", (typed, shown, grams) => {
    expect(typeAndLeave("asset-weight", typed)).toBe(shown);
    expect(illiquidMetaFromForm(current)?.weightGrams).toBe(grams);
  });

  it.each(["0,999", "999"])("fineness %s shows and saves 999", (typed) => {
    expect(typeAndLeave("asset-fineness", typed)).toBe("999");
    expect(illiquidMetaFromForm(current)?.fineness).toBe(999);
  });
});
