import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  readCaptainStripExpanded,
  writeCaptainStripExpanded,
} from "./captain-strip-expanded-shared";

const KEY = "test-strip-expanded";

function installSessionStorageMock() {
  const store = new Map<string, string>();
  const sessionStorageMock = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
  vi.stubGlobal("sessionStorage", sessionStorageMock);
  return store;
}

beforeEach(() => {
  installSessionStorageMock();
});

afterEach(() => {
  sessionStorage.removeItem(KEY);
  vi.unstubAllGlobals();
});

describe("captain strip expanded preference", () => {
  it("defaults to false when unset", () => {
    expect(readCaptainStripExpanded(KEY)).toBe(false);
    expect(readCaptainStripExpanded(KEY, true)).toBe(true);
  });

  it("persists expanded state in session storage", () => {
    writeCaptainStripExpanded(KEY, true);
    expect(readCaptainStripExpanded(KEY)).toBe(true);
    writeCaptainStripExpanded(KEY, false);
    expect(readCaptainStripExpanded(KEY)).toBe(false);
  });
});
