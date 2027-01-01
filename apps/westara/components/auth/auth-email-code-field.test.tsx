/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AuthEmailCodeField } from "@/components/auth/auth-email-code-field";
import en from "@/messages/en.json";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const copy = en.auth.stage.inbox;
const fetchMock = vi.fn();
const assign = vi.fn();
let root: Root;
let host: HTMLDivElement;

const answer = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

function input(): HTMLInputElement {
  const field = host.querySelector<HTMLInputElement>("#auth-email-code");
  if (!field) throw new Error("no code field");
  return field;
}

async function type(text: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(input(), text);
    input().dispatchEvent(new Event("input", { bubbles: true }));
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(window.location, "assign").mockImplementation(assign);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <NextIntlClientProvider
        locale="en"
        timeZone="Europe/Berlin"
        messages={en}
      >
        <AuthEmailCodeField
          email="mia@example.com"
          callbackUrl="/invite?token=abc"
          signup="invitation=ABC"
        />
      </NextIntlClientProvider>,
    ),
  );
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("AuthEmailCodeField", () => {
  it("can be filled in by the phone and has a name", () => {
    expect(input().autocomplete).toBe("one-time-code");
    expect(input().inputMode).toBe("numeric");
    expect(host.querySelector("label")?.htmlFor).toBe(input().id);
    expect(host.querySelector("label")?.textContent).toBe(copy.codeLabel);
  });

  it("sends a pasted code by itself and follows the answer", async () => {
    fetchMock.mockResolvedValue(answer(200, { url: "/api/auth/callback/x" }));
    await type("482 913");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1].body)).toEqual({
      email: "mia@example.com",
      code: "482913",
      callbackUrl: "/invite?token=abc",
      signup: "invitation=ABC",
    });
    expect(assign).toHaveBeenCalledWith("/api/auth/callback/x");
  });

  it("waits for the sixth digit", async () => {
    await type("48291");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [400, copy.codeInvalid],
    [429, copy.codeBlocked],
    [500, copy.codeFailed],
  ])(
    "says what to do after a %i and takes the next try",
    async (status, text) => {
      fetchMock.mockResolvedValueOnce(answer(status, { error: "x" }));
      await type("482913");
      expect(host.querySelector('[role="alert"]')?.textContent).toBe(text);
      expect(input().getAttribute("aria-invalid")).toBe("true");
      expect(input().getAttribute("aria-describedby")).toBe(
        host.querySelector('[role="alert"]')?.id,
      );
      expect(assign).not.toHaveBeenCalled();

      fetchMock.mockResolvedValueOnce(answer(200, { url: "/next" }));
      await type("482914");
      expect(assign).toHaveBeenCalledWith("/next");
    },
  );
});
