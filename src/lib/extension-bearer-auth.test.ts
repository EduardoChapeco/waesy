import { describe, expect, it } from "vitest";
import {
  buildExtensionCorsHeaders,
  extractBearerExtensionToken,
  isAllowedExtensionOrigin,
  verifyExtensionBearerRequest,
} from "./extension-bearer-auth.server";

const VALID_TOKEN = `wext_${"a".repeat(64)}`;

describe("extension-bearer-auth.server", () => {
  it("extracts only valid wext_<64-hex> bearer tokens", () => {
    expect(
      extractBearerExtensionToken(
        new Request("https://usewaesy.pages.dev/api/v1/extension/checkin-queue", {
          headers: { authorization: `Bearer ${VALID_TOKEN}` },
        }),
      ),
    ).toBe(VALID_TOKEN);

    expect(
      extractBearerExtensionToken(
        new Request("https://usewaesy.pages.dev/api/v1/extension/checkin-queue", {
          headers: { authorization: "Bearer invalid_token" },
        }),
      ),
    ).toBeNull();
  });

  it("rejects revoked, expired, and missing-scope tokens fail-closed", async () => {
    const req = new Request("https://usewaesy.pages.dev/api/v1/extension/match-contact", {
      headers: { authorization: `Bearer ${VALID_TOKEN}` },
    });

    const revoked = await verifyExtensionBearerRequest(req, "match_contact", {
      lookupToken: async () => ({
        id: "t1",
        store_id: "s1",
        profile_id: "p1",
        scopes: ["match_contact"],
        expires_at: new Date(Date.now() + 60_000).toISOString(),
        revoked_at: new Date().toISOString(),
      }),
    });
    expect(revoked.ok).toBe(false);
    if (!revoked.ok) expect(revoked.status).toBe(401);

    const expired = await verifyExtensionBearerRequest(req, "match_contact", {
      lookupToken: async () => ({
        id: "t2",
        store_id: "s1",
        profile_id: "p1",
        scopes: ["match_contact"],
        expires_at: new Date(Date.now() - 60_000).toISOString(),
        revoked_at: null,
      }),
    });
    expect(expired.ok).toBe(false);
    if (!expired.ok) expect(expired.status).toBe(401);

    const forbidden = await verifyExtensionBearerRequest(req, "flight_scorer", {
      lookupToken: async () => ({
        id: "t3",
        store_id: "s1",
        profile_id: "p1",
        scopes: ["match_contact"],
        expires_at: new Date(Date.now() + 60_000).toISOString(),
        revoked_at: null,
      }),
    });
    expect(forbidden.ok).toBe(false);
    if (!forbidden.ok) expect(forbidden.status).toBe(403);
  });

  it("authorizes valid scoped tokens and allows only trusted/extension origins in CORS", async () => {
    const req = new Request("https://usewaesy.pages.dev/api/v1/extension/match-contact", {
      headers: {
        authorization: `Bearer ${VALID_TOKEN}`,
        origin: "chrome-extension://abcdefghijklmnop",
      },
    });

    let touched = false;
    const okRes = await verifyExtensionBearerRequest(req, "match_contact", {
      lookupToken: async () => ({
        id: "t4",
        store_id: "store-abc",
        profile_id: "prof-1",
        scopes: ["match_contact", "checkin_queue"],
        expires_at: new Date(Date.now() + 3600_000).toISOString(),
        revoked_at: null,
      }),
      verifyMembership: async () => true,
      touchLastUsed: async () => {
        touched = true;
      },
    });

    expect(okRes.ok).toBe(true);
    expect(touched).toBe(true);

    const terminatedRes = await verifyExtensionBearerRequest(req, "match_contact", {
      lookupToken: async () => ({
        id: "t5",
        store_id: "store-abc",
        profile_id: "prof-terminated",
        scopes: ["match_contact"],
        expires_at: new Date(Date.now() + 3600_000).toISOString(),
        revoked_at: null,
      }),
      verifyMembership: async () => false,
    });
    expect(terminatedRes.ok).toBe(false);
    if (!terminatedRes.ok) expect(terminatedRes.status).toBe(403);

    expect(isAllowedExtensionOrigin("chrome-extension://abc")).toBe(true);
    expect(isAllowedExtensionOrigin("https://evil.example")).toBe(false);
    expect(buildExtensionCorsHeaders(req)["access-control-allow-origin"]).toBe(
      "chrome-extension://abcdefghijklmnop",
    );
  });
});
