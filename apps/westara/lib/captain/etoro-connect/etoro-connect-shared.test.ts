import { describe, expect, it } from "vitest";

import {
  ETORO_CONNECT_PICKER_ID,
  ETORO_CONNECT_PICKER_LOGO_HREF,
  ETORO_CONNECT_PICKER_NAME,
  etoroConnectPickerInstitution,
  isEtoroConnectPickerId,
  withEtoroConnectPicker,
} from "@/lib/captain/etoro-connect/etoro-connect-shared";

describe("eToro connect-bank picker row", () => {
  it("uses a local mark and a non-finAPI sentinel id", () => {
    const row = etoroConnectPickerInstitution();
    expect(row.id).toBe(ETORO_CONNECT_PICKER_ID);
    expect(row.id.startsWith("etoro:")).toBe(true);
    expect(row.name).toBe(ETORO_CONNECT_PICKER_NAME);
    expect(row.logo).toBe(ETORO_CONNECT_PICKER_LOGO_HREF);
    expect(row.logo.startsWith("/institutions/")).toBe(true);
    expect(row.countries).toEqual([]);
    expect(isEtoroConnectPickerId(row.id)).toBe(true);
    expect(isEtoroConnectPickerId("SANDBOXFINANCE_SFIN0000")).toBe(false);
  });

  it("prepends eToro once when the depot scope offers it", () => {
    const banks = [{ id: "sparkasse" }, { id: "commerzbank" }];
    const row = { id: ETORO_CONNECT_PICKER_ID };
    expect(withEtoroConnectPicker(banks, false, row)).toEqual(banks);
    expect(
      withEtoroConnectPicker(banks, true, row).map((item) => item.id),
    ).toEqual([ETORO_CONNECT_PICKER_ID, "sparkasse", "commerzbank"]);
    expect(
      withEtoroConnectPicker([row, ...banks], true, row).map((item) => item.id),
    ).toEqual([ETORO_CONNECT_PICKER_ID, "sparkasse", "commerzbank"]);
  });
});
