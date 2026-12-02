import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  normalizeInitialDocumentContent,
  sanitizeDocumentHtml,
} from "./WaesyDocumentEditor";

describe("WaesyDocumentEditor & WaesyStudioShell — XSS, Markdown legado e Full-Page Canvas", () => {
  it("neutraliza payloads XSS (<script>, <iframe>, onerror=, javascript:) preservando HTML editorial seguro", () => {
    const dirty =
      '<h1>Contrato</h1><script>alert(1)</script><p onclick="steal()">Cliente {{cliente_nome}}</p><iframe src="https://evil.test"></iframe><a href="javascript:alert(2)">Link</a><img src="https://cdn.waesy.com.br/ok.png" onerror="boom()" />';
    const clean = sanitizeDocumentHtml(dirty);

    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("<iframe");
    expect(clean).not.toContain("onclick=");
    expect(clean).not.toContain("onerror=");
    expect(clean).not.toContain("javascript:");
    expect(clean).toContain("<h1>Contrato</h1>");
    expect(clean).toContain("{{cliente_nome}}");
    expect(clean).toContain("https://cdn.waesy.com.br/ok.png");
  });

  it("converte Markdown legado com tabela GFM, checklist e formatação inline para HTML TipTap seguro", () => {
    const legacyMd = [
      "# Proposta Comercial",
      "",
      "| Item | Valor |",
      "| --- | --- |",
      "| Pacote Cancún | **R$ 8.900,00** |",
      "",
      "- [x] Aéreo incluso",
      "- [ ] Seguro viagem",
    ].join("\n");

    const html = normalizeInitialDocumentContent(legacyMd);
    expect(html).toContain("<h1>Proposta Comercial</h1>");
    expect(html).toContain("<table><thead><tr><th>Item</th><th>Valor</th></tr></thead>");
    expect(html).toContain("<strong>R$ 8.900,00</strong>");
    expect(html).toContain('data-type="taskList"');
    expect(html).toContain('data-checked="true"');
    expect(html).toContain('data-checked="false"');
  });

  it("sanitiza automaticamente HTML sujo passado em normalizeInitialDocumentContent", () => {
    const html = normalizeInitialDocumentContent('<p>Olá</p><script>window.pwn=1</script>');
    expect(html).toBe("<p>Olá</p>");
  });

  it("garante que WaesyStudioShell expõe controles Full-Page (A4/16:9/Web e Zoom) e zero Steel header incorreto no codebase", () => {
    const shellSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/studio/WaesyStudioShell.tsx"),
      "utf8",
    );
    expect(shellSrc).toContain("STUDIO_FORMAT_CONTAINER_CLASS");
    expect(shellSrc).toContain("slides_16_9");
    expect(shellSrc).toContain("STUDIO_ZOOM_STEPS");
    expect(shellSrc).toContain("SegmentedControl");

    const firecrawlSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/lib/mining/firecrawl-client.ts"),
      "utf8",
    );
    const radarSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/market-radar.functions.ts"),
      "utf8",
    );
    const vaultSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/secret-vault.functions.ts"),
      "utf8",
    );
    expect(firecrawlSrc).not.toContain("x-steel-api-key");
    expect(radarSrc).not.toContain("x-steel-api-key");
    expect(vaultSrc).not.toContain("x-steel-api-key");
  });
});
