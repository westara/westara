import { afterEach, describe, expect, it } from "vitest";

import { bindActivationStorageUserIdSilent } from "@/lib/captain/bridge/bridge-activation-client-shared";
import {
  readFirstNetWorthRecord,
  readFirstNetWorthSnapshot,
  writeFirstNetWorthRecord,
} from "@/lib/captain/bridge/first-net-worth-client-shared";

function installStorage() {
  const store = new Map<string, string>();
  viWindow({
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    },
    dispatchEvent: () => true,
  });
  return store;
}

function viWindow(value: unknown) {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    writable: true,
    value,
  });
}

afterEach(() => {
  bindActivationStorageUserIdSilent(null);
  Reflect.deleteProperty(globalThis, "window");
});

describe("first net-worth record", () => {
  it("stays none until a captain id is bound", () => {
    installStorage();
    expect(readFirstNetWorthRecord()).toBe("none");
    expect(readFirstNetWorthSnapshot()).toBe("unscoped:none");
    writeFirstNetWorthRecord("active");
    expect(readFirstNetWorthRecord()).toBe("none");
  });

  it("keeps dismiss and the celebration across a reload", () => {
    installStorage();
    bindActivationStorageUserIdSilent("captain-a");
    expect(readFirstNetWorthSnapshot()).toBe("scoped:none");

    writeFirstNetWorthRecord("active");
    expect(readFirstNetWorthRecord()).toBe("active");
    expect(readFirstNetWorthSnapshot()).toBe("scoped:active");

    writeFirstNetWorthRecord("dismissed");
    expect(readFirstNetWorthRecord()).toBe("dismissed");

    writeFirstNetWorthRecord("celebrated");
    expect(readFirstNetWorthRecord()).toBe("celebrated");
    expect(readFirstNetWorthSnapshot()).toBe("scoped:celebrated");
  });

  it("does not share the record with another captain", () => {
    installStorage();
    bindActivationStorageUserIdSilent("captain-a");
    writeFirstNetWorthRecord("dismissed");

    bindActivationStorageUserIdSilent("captain-b");
    expect(readFirstNetWorthRecord()).toBe("none");

    bindActivationStorageUserIdSilent("captain-a");
    expect(readFirstNetWorthRecord()).toBe("dismissed");
  });
});
