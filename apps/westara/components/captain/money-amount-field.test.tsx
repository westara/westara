/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BudgetMoneyAmountField } from "@/components/captain/budget/budget-money-amount-field";
import {
  MoneyAmountField,
  type MoneyAmountFieldProps,
} from "@/components/captain/money-amount-field";
import { parseBudgetMoneyInput } from "@/lib/captain/budget/budget-money-input-shared";
import { parseGermanPriceInput } from "@/lib/captain/core/number-input-shared";

let root: Root;
let host: HTMLDivElement;
let current = "";

type FieldProps = Partial<MoneyAmountFieldProps>;

function Form({
  Field,
  start,
  props,
}: {
  Field: typeof MoneyAmountField | typeof BudgetMoneyAmountField;
  start: string;
  props: FieldProps;
}) {
  const [value, setValue] = useState(start);
  return (
    <Field
      id="amount"
      label="Amount"
      {...props}
      value={value}
      onChange={(next) => {
        current = next;
        setValue(next);
      }}
    />
  );
}

function show(
  Field: typeof MoneyAmountField | typeof BudgetMoneyAmountField,
  { start = "", ...props }: FieldProps & { start?: string } = {},
) {
  current = start;
  act(() =>
    root.render(
      <NextIntlClientProvider locale="de" messages={{}}>
        <Form Field={Field} start={start} props={props} />
      </NextIntlClientProvider>,
    ),
  );
}

function field(): HTMLInputElement {
  const input = host.querySelector("input");
  if (!input) throw new Error("no field");
  return input;
}

function typeAndLeave(text: string) {
  act(() => field().focus());
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(field(), text);
    field().dispatchEvent(new Event("input", { bubbles: true }));
  });
  act(() => field().blur());
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  current = "";
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe.each([
  ["MoneyAmountField", MoneyAmountField],
  ["BudgetMoneyAmountField", BudgetMoneyAmountField],
])("%s", (_name, Field) => {
  it.each([
    ["3.214", "3214,00", 3214],
    ["1.250.000", "1250000,00", 1_250_000],
    ["3214", "3214,00", 3214],
    ["3214,80", "3214,80", 3214.8],
    ["3.214,80", "3214,80", 3214.8],
    ["12,5", "12,50", 12.5],
    ["12.5", "12,50", 12.5],
    ["0", "0,00", 0],
  ])("reads %s as money when you leave it", (typed, shown, amount) => {
    show(Field);
    typeAndLeave(typed);
    expect(field().value).toBe(shown);
    expect(parseBudgetMoneyInput(current)).toBe(amount);
  });

  it("reads thousands with a minus where minus is allowed", () => {
    show(Field, { allowNegative: true });
    typeAndLeave("-3.214");
    expect(field().value).toBe("-3214,00");
  });

  // Stored amounts reach the field as `String(number)` or already formatted.
  it.each([
    ["3214", "3214,00"],
    ["3214.8", "3214,80"],
    ["950.12", "950,12"],
    ["4212,88", "4212,88"],
  ])("shows the stored %s and leaves it alone", (start, shown) => {
    show(Field, { start });
    expect(field().value).toBe(shown);
    act(() => field().focus());
    act(() => field().blur());
    expect(current).toBe(start);
  });
});

describe("a unit price in MoneyAmountField", () => {
  it("keeps three decimals with the price parser", () => {
    show(MoneyAmountField, {
      parseValue: parseGermanPriceInput,
      maxFractionDigits: 6,
      minFractionDigits: 0,
      trimTrailingZeros: true,
    });
    typeAndLeave("1.095");
    expect(field().value).toBe("1,095");
  });
});
