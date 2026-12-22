import { beforeEach, describe, expect, it, vi } from "vitest";

const withdrawNotesByToken = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("@/lib/captain/comms/email-notes-consent", () => ({
  withdrawNotesByToken: (...args: unknown[]) => withdrawNotesByToken(...args),
}));
vi.mock("@/lib/request-ip", () => ({
  getClientIp: () => "127.0.0.1",
}));

import { GET, POST } from "@/app/api/comms/notes/unsubscribe/route";

const TOKEN = "a".repeat(64);

function formPost(token: string) {
  const body = new URLSearchParams({ token });
  return POST(
    new Request("http://localhost/api/comms/notes/unsubscribe", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
    }),
  );
}

beforeEach(() => {
  withdrawNotesByToken.mockReset();
  withdrawNotesByToken.mockResolvedValue("withdrawn");
});

describe("POST /api/comms/notes/unsubscribe", () => {
  it("does not withdraw a garbage form token and says the result is invalid", async () => {
    const response = await formPost("not-a-token");
    expect(withdrawNotesByToken).not.toHaveBeenCalled();
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toContain("result=invalid");
  });

  it("redirects to the real outcome for a safe token", async () => {
    withdrawNotesByToken.mockResolvedValueOnce("invalid");
    const invalid = await formPost(TOKEN);
    expect(withdrawNotesByToken).toHaveBeenCalledWith(
      TOKEN,
      expect.objectContaining({ ip: "127.0.0.1" }),
    );
    expect(invalid.headers.get("location")).toContain("result=invalid");

    withdrawNotesByToken.mockResolvedValueOnce("withdrawn");
    const withdrawn = await formPost(TOKEN);
    expect(withdrawn.headers.get("location")).toContain("result=withdrawn");

    withdrawNotesByToken.mockResolvedValueOnce("already");
    const already = await formPost(TOKEN);
    expect(already.headers.get("location")).toContain("result=already");
  });

  it("answers a one-click query post with 200 and withdraws only a safe token", async () => {
    const ok = await POST(
      new Request(
        `http://localhost/api/comms/notes/unsubscribe?token=${TOKEN}`,
        { method: "POST" },
      ),
    );
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe("");
    expect(withdrawNotesByToken).toHaveBeenCalledOnce();

    withdrawNotesByToken.mockClear();
    const rejected = await POST(
      new Request("http://localhost/api/comms/notes/unsubscribe?token=nope", {
        method: "POST",
      }),
    );
    expect(rejected.status).toBe(200);
    expect(withdrawNotesByToken).not.toHaveBeenCalled();
  });
});

describe("GET /api/comms/notes/unsubscribe", () => {
  it("redirects with the token and does not withdraw", async () => {
    const response = await GET(
      new Request(
        `http://localhost/api/comms/notes/unsubscribe?token=${TOKEN}`,
      ),
    );
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toContain(`token=${TOKEN}`);
    expect(withdrawNotesByToken).not.toHaveBeenCalled();
  });
});
