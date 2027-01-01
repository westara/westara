import { describe, expect, it } from "vitest";

import {
  MCP_ENDPOINT_PATH,
  mcpResourceMetadataPath,
} from "@/lib/captain/mcp/mcp-shared";
import { resolveMcpConnectorEnabled } from "@/lib/ops/platform-runtime-settings-shared";

describe("mcp connector effective state", () => {
  it("is off by default", () => {
    expect(
      resolveMcpConnectorEnabled({ envRaw: undefined, dbValue: null }),
    ).toBe(false);
  });

  it("the env flag turns it on", () => {
    expect(resolveMcpConnectorEnabled({ envRaw: "true", dbValue: null })).toBe(
      true,
    );
  });

  it("the Ops flag cannot turn it on without the env", () => {
    for (const envRaw of [undefined, null, ""]) {
      expect(resolveMcpConnectorEnabled({ envRaw, dbValue: true })).toBe(false);
    }
  });

  it("the env hard-off beats the Ops flag", () => {
    expect(resolveMcpConnectorEnabled({ envRaw: "false", dbValue: true })).toBe(
      false,
    );
  });

  it("the Ops flag can pause it while the env is on", () => {
    expect(resolveMcpConnectorEnabled({ envRaw: "true", dbValue: false })).toBe(
      false,
    );
  });

  it("the Ops flag can turn it on while the env is on", () => {
    expect(resolveMcpConnectorEnabled({ envRaw: "true", dbValue: true })).toBe(
      true,
    );
  });
});

describe("mcp resource metadata path", () => {
  it("derives the path-specific metadata from the endpoint path", () => {
    expect(mcpResourceMetadataPath(MCP_ENDPOINT_PATH)).toBe(
      "/.well-known/oauth-protected-resource/api/mcp",
    );
  });

  it("keeps the metadata under .well-known", () => {
    expect(
      mcpResourceMetadataPath("/api/mcp").startsWith("/.well-known/"),
    ).toBe(true);
  });
});
