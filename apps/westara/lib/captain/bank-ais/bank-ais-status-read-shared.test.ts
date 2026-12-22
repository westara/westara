import { afterEach, describe, expect, it, vi } from "vitest";

import { runBankAisActualsSync } from "@/lib/captain/bank-ais/bank-ais-actuals-sync-store-shared";
import type { BankAisPlatformStatus } from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  BANK_AIS_STATUS_SHARE_MS,
  forgetBankAisStatusShared,
  readBankAisStatusFresh,
  readBankAisStatusShared,
} from "@/lib/captain/bank-ais/bank-ais-status-read-shared";

const URL = "/api/bank-ais/status";
const status = (connections: number) =>
  ({
    configured: true,
    entitled: true,
    connections: Array.from({ length: connections }, (_, i) => ({
      id: `c${i}`,
    })),
  }) as unknown as BankAisPlatformStatus;

describe("readBankAisStatusShared", () => {
  afterEach(() => {
    forgetBankAisStatusShared();
  });

  it("shares one request among the views of one page load", async () => {
    const fetchStatus = vi.fn(async () => status(1));
    let t = 1_000;
    const now = () => t;
    const reads = [
      readBankAisStatusShared(URL, fetchStatus, now),
      readBankAisStatusShared(URL, fetchStatus, now),
    ];
    t += BANK_AIS_STATUS_SHARE_MS - 1;
    reads.push(readBankAisStatusShared(URL, fetchStatus, now));
    await Promise.all(reads);
    expect(fetchStatus).toHaveBeenCalledTimes(1);
  });

  it("reads again after the share window", async () => {
    const fetchStatus = vi.fn(async () => status(1));
    let t = 1_000;
    const now = () => t;
    await readBankAisStatusShared(URL, fetchStatus, now);
    t += BANK_AIS_STATUS_SHARE_MS;
    await readBankAisStatusShared(URL, fetchStatus, now);
    expect(fetchStatus).toHaveBeenCalledTimes(2);
  });

  it("keeps person scopes apart", async () => {
    const fetchStatus = vi.fn(async () => status(1));
    await readBankAisStatusShared(URL, fetchStatus);
    await readBankAisStatusShared(`${URL}?person=me`, fetchStatus);
    expect(fetchStatus).toHaveBeenCalledTimes(2);
  });

  it("does not share a failed read", async () => {
    const fetchStatus = vi
      .fn<(url: string) => Promise<BankAisPlatformStatus>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(status(2));
    await expect(readBankAisStatusShared(URL, fetchStatus)).rejects.toThrow();
    await expect(readBankAisStatusShared(URL, fetchStatus)).resolves.toEqual(
      status(2),
    );
    expect(fetchStatus).toHaveBeenCalledTimes(2);
  });

  it("reads fresh after a bank sync, so views see the new connections", async () => {
    const fetchStatus = vi
      .fn<(url: string) => Promise<BankAisPlatformStatus>>()
      .mockResolvedValueOnce(status(1))
      .mockResolvedValueOnce(status(2));
    await readBankAisStatusShared(URL, fetchStatus);
    await runBankAisActualsSync(async () => {});
    await expect(readBankAisStatusShared(URL, fetchStatus)).resolves.toEqual(
      status(2),
    );
  });

  it("reads fresh after an account change, then shares that read", async () => {
    const fetchStatus = vi
      .fn<(url: string) => Promise<BankAisPlatformStatus>>()
      .mockResolvedValueOnce(status(1))
      .mockResolvedValueOnce(status(0));
    const now = () => 1_000;
    // Page open: the status before the captain deletes the linked account.
    await readBankAisStatusShared(URL, fetchStatus, now);
    await readBankAisStatusShared(`${URL}?person=me`, fetchStatus, now);
    fetchStatus.mockClear();
    fetchStatus.mockResolvedValueOnce(status(0));

    await expect(
      readBankAisStatusFresh(URL, fetchStatus, now),
    ).resolves.toEqual(status(0));
    expect(fetchStatus).toHaveBeenCalledTimes(1);
    // Views that refresh next share the fresh read, not the old one.
    await expect(
      readBankAisStatusShared(URL, fetchStatus, now),
    ).resolves.toEqual(status(0));
    expect(fetchStatus).toHaveBeenCalledTimes(1);
    // The other person scope dropped its old read too.
    fetchStatus.mockResolvedValueOnce(status(0));
    await readBankAisStatusShared(`${URL}?person=me`, fetchStatus, now);
    expect(fetchStatus).toHaveBeenCalledTimes(2);
  });
});
