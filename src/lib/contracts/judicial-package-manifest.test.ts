import { describe, expect, it } from "vitest";
import {
  buildJudicialPackageManifest,
  verifyAuditEventChain,
} from "./judicial-package-manifest";

describe("judicial-package-manifest", () => {
  it("validates intact hash chains and detects tampering", () => {
    const valid = verifyAuditEventChain([
      { id: "e1", eventType: "opened", occurredAt: "2026-12-26T10:00:00Z", previousHash: null, eventHash: "aaa" },
      { id: "e2", eventType: "signed", occurredAt: "2026-12-26T10:05:00Z", previousHash: "aaa", eventHash: "bbb" },
    ]);
    expect(valid.chainValid).toBe(true);

    const broken = verifyAuditEventChain([
      { id: "e1", eventType: "opened", occurredAt: "2026-12-26T10:00:00Z", previousHash: null, eventHash: "aaa" },
      { id: "e2", eventType: "signed", occurredAt: "2026-12-26T10:05:00Z", previousHash: "tampered", eventHash: "bbb" },
    ]);
    expect(broken.chainValid).toBe(false);
    expect(broken.chainStatus).toBe("broken");
    expect(broken.brokenAtEventId).toBe("e2");

    const unlinked = verifyAuditEventChain([
      { id: "e1", eventType: "opened", occurredAt: "2026-12-26T10:00:00Z", previousHash: null, eventHash: "aaa" },
      { id: "e2", eventType: "signed", occurredAt: "2026-12-26T10:05:00Z", previousHash: null, eventHash: "bbb" },
    ]);
    expect(unlinked.chainValid).toBe(false);
    expect(unlinked.chainStatus).toBe("unlinked");
  });

  it("builds manifest and verification text with scroll metrics", () => {
    const { manifest, verificationText } = buildJudicialPackageManifest(
      {
        contractId: "c-123",
        contractNumber: "CTR-2026-001",
        title: "Contrato de Pacote Turístico",
        storeName: "Excelência Tour",
        status: "signed",
        sealedAt: "2026-12-26T12:00:00Z",
        contentSha256: "abc123",
        verificationUrl: "https://usewaesy.pages.dev/assinar/tok",
        signers: [{ name: "Ana Silva", signedAt: "2026-12-26T12:00:00Z", govbrValidated: true }],
        auditEvents: [
          {
            id: "ev-1",
            eventType: "scroll_100",
            occurredAt: "2026-12-26T11:59:00Z",
            scrollDepthPct: 100,
            timeOnDocSeconds: 84,
            eventHash: "h1",
          },
        ],
      },
      "2026-12-26T12:01:00Z",
    );

    expect(manifest.integrity.chainValid).toBe(true);
    expect(manifest.integrity.maxScrollDepthPct).toBe(100);
    expect(manifest.integrity.totalReadingSeconds).toBe(84);
    expect(verificationText).toContain("CTR-2026-001");
    expect(verificationText).toContain("VALIDA");
  });
});
