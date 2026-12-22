import { describe, expect, it } from "vitest";
import {
  IBKR_CONNECT_PICKER_ID,
  IBKR_CONNECT_PICKER_LOGO_HREF,
  IBKR_CONNECT_PICKER_NAME,
  ibkrConnectPickerInstitution,
  isIbkrConnectPickerId,
  withIbkrConnectPicker,
} from "@/lib/captain/ibkr-connect/ibkr-connect-shared";

describe("IBKR connect-bank picker row", () => {
  it("uses a local mark and a non-AIS sentinel id", () => {
    const row = ibkrConnectPickerInstitution();
    expect(row.id).toBe(IBKR_CONNECT_PICKER_ID);
    expect(row.id.startsWith("ibkr:")).toBe(true);
    expect(row.name).toBe(IBKR_CONNECT_PICKER_NAME);
    expect(row.logo).toBe(IBKR_CONNECT_PICKER_LOGO_HREF);
    expect(isIbkrConnectPickerId(row.id)).toBe(true);
    expect(isIbkrConnectPickerId("etoro:connect")).toBe(false);
  });

  it("prepends IBKR once when the depot scope offers it", () => {
    const banks = [{ id: "sparkasse" }, { id: "commerzbank" }];
    const row = { id: IBKR_CONNECT_PICKER_ID };
    expect(withIbkrConnectPicker(banks, false, row)).toEqual(banks);
    expect(
      withIbkrConnectPicker(banks, true, row).map((item) => item.id),
    ).toEqual([IBKR_CONNECT_PICKER_ID, "sparkasse", "commerzbank"]);
  });
});
