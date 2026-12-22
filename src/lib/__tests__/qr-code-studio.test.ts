import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  QR_STYLE_PRESETS,
  generateStyledQrCodeDataUri,
  generateStyledQrCodeSvg,
  isSafeQrLogoUrl,
} from "@/lib/qr-code";
import { getNicheSemantics } from "@/lib/niches/niche-semantics";

describe("QR Code Studio — 100% offline, estilizado e alinhado por nicho", () => {
  it("gera SVG válido para todos os estilos de pontos e cantos", () => {
    for (const dotStyle of ["square", "rounded", "dots", "diamond"] as const) {
      for (const eyeStyle of ["square", "rounded", "circle"] as const) {
        const svg = generateStyledQrCodeSvg("https://turis.waesy.com.br/app/rafaella-beauty-studio", {
          dotStyle,
          eyeStyle,
          fgColor: "#2563eb",
          fgColorEnd: "#1d4ed8",
          size: 512,
        });
        expect(svg.startsWith("<svg")).toBe(true);
        expect(svg).toContain("<linearGradient");
        expect(svg).toContain("viewBox=");
      }
    }
    expect(QR_STYLE_PRESETS.length).toBeGreaterThanOrEqual(5);
  });

  it("insere logo seguro com clipPath e rejeita esquema javascript:", () => {
    expect(isSafeQrLogoUrl("https://cdn.waesy.com.br/logo.png")).toBe(true);
    expect(isSafeQrLogoUrl("data:image/png;base64,abc")).toBe(true);
    expect(isSafeQrLogoUrl("javascript:alert(1)")).toBe(false);

    const withLogo = generateStyledQrCodeSvg("https://turis.waesy.com.br/app/loja", {
      showCenterLogo: true,
      logoUrl: "https://cdn.waesy.com.br/logo.png",
    });
    expect(withLogo).toContain("<clipPath");
    expect(withLogo).toContain("<image href=\"https://cdn.waesy.com.br/logo.png\"");

    const withBadLogo = generateStyledQrCodeSvg("https://turis.waesy.com.br/app/loja", {
      showCenterLogo: true,
      logoUrl: "javascript:alert(1)",
      logoLabel: "RB",
    });
    expect(withBadLogo).not.toContain("javascript:");
    expect(withBadLogo).toContain(">RB</text>");

    expect(
      generateStyledQrCodeDataUri("https://turis.waesy.com.br/app/loja", {
        dotStyle: "dots",
        eyeStyle: "circle",
      }).startsWith("data:image/svg+xml;utf8,"),
    ).toBe(true);
  });

  it("remove api.qrserver.com e mantém UI acessível e sem text-2xs", () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/workspace/store-share-qr-modal.tsx"),
      "utf8",
    );
    expect(src).not.toContain("api.qrserver.com");
    expect(src).not.toContain("text-2xs");
    expect(src).not.toContain("bg-emerald-600 text-foreground");
    expect(src).toContain("generateStyledQrCodeSvg");
    expect(src).toContain("downloadQrCodeAsPng");
    expect(src).toContain("downloadQrCodeAsSvg");
  });

  it("retorna copy nativa de salão/clínica/saúde em vez de 'produtos e novidades'", () => {
    const salon = getNicheSemantics({ primary_niche_id: "beauty_salon", settings: { niche: "beauty_salon" } });
    expect(salon.qrCardCallout).toBe("Escaneie para agendar seu horário");
    expect(salon.directLinkLabel).toBe("Link de Agendamento");
    expect(salon.qrDownloadFilename).toBe("agenda-salao");
    expect(salon.shareMessageTemplate?.("Rafaella Beauty Studio", "https://exemplo.com")).toContain(
      "agende seu horário",
    );

    const clinic = getNicheSemantics({ primary_niche_id: "healthcare", settings: { niche: "healthcare" } });
    expect(clinic.qrCardCallout).toBe("Escaneie para agendar sua consulta");
    expect(clinic.directLinkLabel).toBe("Link de Consultas");
  });
});
