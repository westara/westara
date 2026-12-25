import { describe, expect, it } from "vitest";

import {
  decideDisableAccount,
  formatDisableAccountError,
  formatDisableAccountSuccess,
  parseDisableAccountArgs,
} from "../../../scripts/disable-account-shared";

const EMAIL = "sam@example.com";

describe("disable-account parser", () => {
  it("reads --email, --enable and --json", () => {
    expect(parseDisableAccountArgs(["--email", " Sam@Example.com "])).toEqual({
      kind: "run",
      email: EMAIL,
      enable: false,
      json: false,
    });
    expect(
      parseDisableAccountArgs(["--email", EMAIL, "--enable", "--json"]),
    ).toEqual({ kind: "run", email: EMAIL, enable: true, json: true });
  });

  it.each([
    [[], /Usage/],
    [["--email"], /Usage/],
    [["--email", "nope"], /valid email/],
    [["--email", EMAIL, "--delete"], /Unknown option --delete/],
  ])("rejects %j", (args, message) => {
    const command = parseDisableAccountArgs(args);
    expect(command.kind).toBe("error");
    if (command.kind === "error") expect(command.message).toMatch(message);
  });

  it("answers --help", () => {
    expect(parseDisableAccountArgs(["--help", "--json"])).toEqual({
      kind: "help",
      json: true,
    });
  });
});

describe("disable-account decisions", () => {
  const base = {
    email: EMAIL,
    canAdminister: false,
    otherEnabledAdministrators: 0,
  };

  it("disables an enabled member and enables a disabled one", () => {
    expect(
      decideDisableAccount({
        ...base,
        enable: false,
        currentlyDisabled: false,
      }),
    ).toEqual({ kind: "disable" });
    expect(
      decideDisableAccount({ ...base, enable: true, currentlyDisabled: true }),
    ).toEqual({ kind: "enable" });
  });

  it("is idempotent in both directions", () => {
    expect(
      decideDisableAccount({ ...base, enable: false, currentlyDisabled: true }),
    ).toEqual({ kind: "unchanged", disabled: true });
    expect(
      decideDisableAccount({ ...base, enable: true, currentlyDisabled: false }),
    ).toEqual({ kind: "unchanged", disabled: false });
  });

  it("refuses to disable the last enabled owner or admin", () => {
    expect(
      decideDisableAccount({
        ...base,
        enable: false,
        currentlyDisabled: false,
        canAdminister: true,
        otherEnabledAdministrators: 0,
      }).kind,
    ).toBe("error");
    expect(
      decideDisableAccount({
        ...base,
        enable: false,
        currentlyDisabled: false,
        canAdminister: true,
        otherEnabledAdministrators: 1,
      }),
    ).toEqual({ kind: "disable" });
  });

  it("formats results without secrets", () => {
    expect(
      JSON.parse(
        formatDisableAccountSuccess(
          { email: EMAIL, disabled: true, changed: true },
          true,
        ),
      ),
    ).toEqual({ ok: true, email: EMAIL, disabled: true, changed: true });
    expect(
      formatDisableAccountSuccess(
        { email: EMAIL, disabled: false, changed: false },
        false,
      ),
    ).toMatch(/already enabled/);
    expect(JSON.parse(formatDisableAccountError("No account", true))).toEqual({
      ok: false,
      error: "No account",
    });
  });
});
