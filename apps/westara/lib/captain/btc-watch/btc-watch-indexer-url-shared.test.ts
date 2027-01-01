import { describe, expect, it } from "vitest";

import {
  isIpLiteralHost,
  isMetadataIpAddress,
  isNonPublicIpAddress,
  parseBtcEsploraBaseUrl,
  platformIndexerDisplayHost,
} from "@/lib/captain/btc-watch/btc-watch-indexer-url-shared";

describe("parseBtcEsploraBaseUrl", () => {
  it("accepts https Esplora base", () => {
    const r = parseBtcEsploraBaseUrl("https://mempool.space/api/");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.baseUrl).toBe("https://mempool.space/api");
    expect(r.displayHost).toBe("mempool.space");
  });

  it("rejects http by default", () => {
    const r = parseBtcEsploraBaseUrl("http://node.example/api");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("HTTP_NOT_ALLOWED");
  });

  it("blocks metadata and loopback hosts", () => {
    expect(parseBtcEsploraBaseUrl("https://169.254.169.254/latest").ok).toBe(
      false,
    );
    expect(parseBtcEsploraBaseUrl("https://127.0.0.1/api").ok).toBe(false);
    expect(parseBtcEsploraBaseUrl("https://localhost/api").ok).toBe(false);
    expect(parseBtcEsploraBaseUrl("https://[::1]/api").ok).toBe(false);
    expect(parseBtcEsploraBaseUrl("https://192.168.1.1/api").ok).toBe(false);
  });

  it("blocks URL credentials", () => {
    const r = parseBtcEsploraBaseUrl("https://user:pass@mempool.space/api");
    expect(r.ok).toBe(false);
  });

  it("blocks normalized IPv4 shorthands and mapped IPv6 literals", () => {
    expect(parseBtcEsploraBaseUrl("https://2130706433/api").ok).toBe(false);
    expect(parseBtcEsploraBaseUrl("https://0x7f.1/api").ok).toBe(false);
    expect(parseBtcEsploraBaseUrl("https://[::ffff:127.0.0.1]/api").ok).toBe(
      false,
    );
    expect(parseBtcEsploraBaseUrl("https://[fd00::1]/api").ok).toBe(false);
    expect(parseBtcEsploraBaseUrl("https://8.8.8.8/api").ok).toBe(true);
  });

  it("platform display host", () => {
    expect(platformIndexerDisplayHost("https://mempool.space/api")).toBe(
      "mempool.space",
    );
  });
});

describe("isNonPublicIpAddress", () => {
  it.each([
    "0.0.0.0",
    "10.1.2.3",
    "100.64.0.1",
    "100.127.255.255",
    "127.0.0.1",
    "169.254.169.254",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.0.1",
    "198.18.0.1",
    "224.0.0.1",
    "255.255.255.255",
    "::",
    "::1",
    "[::1]",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "::ffff:a9fe:a9fe",
    "0:0:0:0:0:ffff:10.0.0.1",
    "64:ff9b::a00:1",
    "fc00::1",
    "fd12:3456::1",
    "fe80::1",
    "fe80::1%eth0",
    "febf::1",
    "ff02::1",
    "2001:db8::1",
    "2002:c0a8:0101::1",
  ])("blocks %s", (ip) => {
    expect(isNonPublicIpAddress(ip)).toBe(true);
  });

  it.each([
    "8.8.8.8",
    "1.1.1.1",
    "100.63.255.255",
    "100.128.0.1",
    "172.32.0.1",
    "2606:4700:4700::1111",
    "::ffff:8.8.8.8",
    "2a00:1450:4001::200e",
  ])("allows %s", (ip) => {
    expect(isNonPublicIpAddress(ip)).toBe(false);
  });

  it("ignores hostnames", () => {
    expect(isNonPublicIpAddress("mempool.space")).toBe(false);
    expect(isIpLiteralHost("mempool.space")).toBe(false);
    expect(isIpLiteralHost("[2606:4700::1]")).toBe(true);
    expect(isIpLiteralHost("8.8.8.8")).toBe(true);
  });
});

describe("parseBtcEsploraBaseUrl with allowPrivateHosts (self-hosted explorer)", () => {
  const selfHosted = { allowHttp: true, allowPrivateHosts: true };

  it.each([
    "http://192.168.1.50:3006/api",
    "http://10.0.0.5/api",
    "https://mempool.local/api",
    "http://mempool-start9.internal:8080/api",
    "http://[fd12:3456::7]/api",
  ])("allows %s for the configured explorer", (url) => {
    const r = parseBtcEsploraBaseUrl(url, selfHosted);
    expect(r.ok).toBe(true);
  });

  it.each([
    "http://192.168.1.50:3006/api",
    "https://10.0.0.5/api",
    "https://mempool.local/api",
    "https://[fd12:3456::7]/api",
  ])("rejects %s without allowPrivateHosts (SaaS)", (url) => {
    const r = parseBtcEsploraBaseUrl(url, { allowHttp: true });
    expect(r).toMatchObject({ ok: false, code: "SSRF_BLOCKED" });
  });

  it.each([
    "http://169.254.169.254/latest/meta-data",
    "http://metadata.google.internal/computeMetadata/v1",
    "http://metadata/",
    "http://[::ffff:169.254.169.254]/",
    "http://[fe80::1]/api",
    "http://[fd00:ec2::254]/",
    "http://2852039166/",
    "http://999.1.1.1/api",
  ])("still blocks metadata or malformed host %s", (url) => {
    const r = parseBtcEsploraBaseUrl(url, selfHosted);
    expect(r.ok).toBe(false);
  });

  it("still blocks credentials and non-http schemes", () => {
    expect(
      parseBtcEsploraBaseUrl("http://user:pw@192.168.1.50/api", selfHosted),
    ).toMatchObject({ ok: false, code: "INVALID_URL" });
    expect(
      parseBtcEsploraBaseUrl("ftp://192.168.1.50/api", selfHosted),
    ).toMatchObject({ ok: false, code: "UNSUPPORTED_SCHEME" });
    expect(
      parseBtcEsploraBaseUrl("file:///etc/passwd", selfHosted),
    ).toMatchObject({ ok: false, code: "UNSUPPORTED_SCHEME" });
  });
});

describe("isMetadataIpAddress", () => {
  it.each([
    "169.254.169.254",
    "169.254.0.1",
    "::ffff:169.254.169.254",
    "[::ffff:a9fe:a9fe]",
    "fe80::1",
    "fd00:ec2::254",
  ])("flags %s", (ip) => {
    expect(isMetadataIpAddress(ip)).toBe(true);
  });

  it.each(["192.168.1.50", "10.0.0.5", "127.0.0.1", "fd12::1", "8.8.8.8"])(
    "does not flag %s",
    (ip) => {
      expect(isMetadataIpAddress(ip)).toBe(false);
    },
  );
});
