import React from "react";
import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/services/storage.functions", () => ({
  getSignedUploadUrl: vi.fn(),
}));

import { ContractMarkdownRenderer } from "@/components/contracts/contract-markdown-renderer";
import { ContractVariablePicker } from "@/components/contracts/contract-variable-picker";
import { SignaturePositionerCanvas } from "@/components/contracts/signature-positioner-canvas";
import {
  WaesyDocumentEditor,
  normalizeInitialDocumentContent,
  sanitizeDocumentHtml,
} from "@/components/studio/WaesyDocumentEditor";
import { paginateContractMarkdown } from "@/lib/contracts/document-file-parser";

describe("Contract Word/Docs Header Editor & Safe HTML A4 Rendering (DEC-589)", () => {
  it("renders TipTap HTML as real DOM elements in ContractMarkdownRenderer without raw escaped tags or XSS", () => {
    const html =
      '<h1>Instrumento Particular de Prestação de Serviços</h1><p><strong>CONTRATANTE:</strong> Maria Silva</p><script>window.__xss=1</script><img src="https://cdn.waesy.com.br/logo.png" onerror="alert(1)" /><h3>Cláusula 1ª — Do Objeto</h3>';

    const markup = renderToStaticMarkup(<ContractMarkdownRenderer content={html} />);

    expect(markup).toContain("<h1>Instrumento Particular de Prestação de Serviços</h1>");
    expect(markup).toContain("<strong>CONTRATANTE:</strong>");
    expect(markup).toContain("<h3>Cláusula 1ª — Do Objeto</h3>");
    expect(markup).not.toContain("&lt;h1&gt;");
    expect(markup).not.toContain("&lt;strong&gt;");
    expect(markup).not.toContain("<script");
    expect(markup).not.toContain("onerror=");
  });

  it("paginates TipTap HTML cleanly on explicit page breaks and top-level block boundaries", () => {
    const htmlWithBreak =
      '<h1>Página Um</h1><p>Cláusula inicial.</p><hr data-page-break="true" class="waesy-page-break" /><h2>Página Dois</h2><p>Cláusula final.</p>';

    const explicitPages = paginateContractMarkdown(htmlWithBreak, 1);
    expect(explicitPages).toHaveLength(2);
    expect(explicitPages[0]).toContain("<h1>Página Um</h1>");
    expect(explicitPages[1]).toContain("<h2>Página Dois</h2>");

    const longParagraph = `<p>${"Cláusula extensa de prestação de serviços turísticos com detalhamento operacional. ".repeat(20)}</p>`;
    const longHtml = `${longParagraph}${longParagraph}${longParagraph}`;
    const autoPages = paginateContractMarkdown(longHtml, 1);
    expect(autoPages.length).toBeGreaterThanOrEqual(2);
    for (const page of autoPages) {
      expect(page.startsWith("<p>")).toBe(true);
      expect(page.endsWith("</p>")).toBe(true);
    }

    // Legacy Markdown pagination continues working
    const legacyPages = paginateContractMarkdown("Parte A\n\n---\n\nParte B", 1);
    expect(legacyPages).toEqual(["Parte A", "Parte B"]);
  });

  it("sanitizes unsafe HTML payloads and normalizes markdown cleanly", () => {
    const sanitized = sanitizeDocumentHtml(
      '<p onclick="evil()">Texto</p><script>alert(1)</script><a href="javascript:alert(1)">Link</a>',
    );
    expect(sanitized).not.toContain("<script");
    expect(sanitized).not.toContain("onclick=");
    expect(sanitized).not.toContain("javascript:");

    const normalized = normalizeInitialDocumentContent("# Título\n\n**CONTRATANTE:** João");
    expect(normalized).toContain("<h1>Título</h1>");
    expect(normalized).toContain("<strong>CONTRATANTE:</strong>");
  });

  it("renders WaesyDocumentEditor in word_header mode with horizontal header ribbon separated from the A4 paper", () => {
    const markup = renderToStaticMarkup(
      <WaesyDocumentEditor
        layoutMode="word_header"
        value="<h1>Contrato de Serviços</h1><p><strong>CONTRATANTE:</strong> {{cliente_nome}}</p>"
        onChange={vi.fn()}
        documentTitleHeader="Contrato de Prestação de Serviços"
        pageBadgeLabel="Página 1 de 1"
      />,
    );

    expect(markup).toContain('data-editor-layout="word_header"');
    const toolbarIdx = markup.indexOf('role="toolbar"');
    const paperIdx = markup.indexOf('data-builder-canvas-isolated="light"');
    expect(toolbarIdx).toBeGreaterThan(-1);
    expect(paperIdx).toBeGreaterThan(toolbarIdx);

    // Word/Google Docs header controls
    expect(markup).toContain('aria-label="Barra de ferramentas do documento"');
    expect(markup).toContain('aria-label="Estilo do texto"');
    expect(markup).toContain('aria-label="Família da fonte"');
    expect(markup).toContain('aria-label="Tamanho da fonte"');
    expect(markup).toContain('aria-label="Negrito"');
    expect(markup).toContain('aria-label="Inserir tabela 3x3"');
    expect(markup).toContain('aria-label="Variáveis dinâmicas"');
    expect(markup).toContain("Contrato de Prestação de Serviços");
    expect(markup).toContain("Página 1 de 1");

    // Variables bar collapsed by default to keep header single-row and clean
    expect(markup).not.toContain("Inserir Nome do Cliente ({{cliente_nome}})");

    const openVarsMarkup = renderToStaticMarkup(
      <WaesyDocumentEditor
        layoutMode="word_header"
        defaultVariablesOpen
        value="<p>Contrato</p>"
        onChange={vi.fn()}
      />,
    );
    expect(openVarsMarkup).toContain("{{cliente_nome}}");
  });

  it("supports compact toolbar variant for narrow embedded panels without ribbon overflow", () => {
    const compactMarkup = renderToStaticMarkup(
      <WaesyDocumentEditor
        value="<p>Conteúdo compacto</p>"
        toolbarVariant="compact"
        onChange={vi.fn()}
      />,
    );

    expect(compactMarkup).not.toContain('aria-label="Família da fonte"');
    expect(compactMarkup).toContain('aria-label="Estilo do texto"');
    expect(compactMarkup).toContain('aria-label="Mais ferramentas"');
  });

  it("renders TipTap HTML cleanly in SignaturePositionerCanvas without raw HTML tags or paper-nested editor", () => {
    const html =
      "<h1>Instrumento Particular</h1><p><strong>CONTRATADO(A):</strong> EXCELENCIA TOUR</p>";

    const readMarkup = renderToStaticMarkup(
      <SignaturePositionerCanvas
        hideSidePanel
        signers={[
          {
            index: 0,
            name: "Cliente Teste",
            email: "cliente@teste.com",
            role: "party",
            colorCode: "#2563EB",
          },
        ]}
        fields={[]}
        pageCount={1}
        currentPage={1}
        onPageChange={vi.fn()}
        onFieldsChange={vi.fn()}
        documentTitle="Contrato de Prestação de Serviços"
        contentMarkdown={html}
        isEditingInPage={false}
      />,
    );

    expect(readMarkup).toContain("<h1>Instrumento Particular</h1>");
    expect(readMarkup).toContain("<strong>CONTRATADO(A):</strong>");
    expect(readMarkup).not.toContain("&lt;h1&gt;");
    expect(readMarkup).not.toContain("&lt;strong&gt;");

    // Even when isEditingInPage=true, toolbar sits in word_header layout above A4 sheet
    const editMarkup = renderToStaticMarkup(
      <SignaturePositionerCanvas
        hideSidePanel
        signers={[]}
        fields={[]}
        pageCount={1}
        currentPage={1}
        onPageChange={vi.fn()}
        onFieldsChange={vi.fn()}
        documentTitle="Contrato"
        contentMarkdown={html}
        isEditingInPage
        onContentMarkdownChange={vi.fn()}
      />,
    );
    expect(editMarkup).toContain('data-editor-layout="word_header"');
    expect(editMarkup.indexOf('role="toolbar"')).toBeLessThan(
      editMarkup.indexOf('data-builder-canvas-isolated="light"'),
    );
  });

  it("enforces architectural separation: zero WaesyDocumentEditor in ContractWorkspaceStudio aside, word_header in main section, compact in UniversalDocumentStudio sidebar", () => {
    const studioSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/contracts/contract-workspace-studio.tsx"),
      "utf8",
    );

    const asideStart = studioSource.indexOf('data-contract-sidebar="true"');
    const asideEnd = studioSource.indexOf("</aside>", asideStart);
    expect(asideStart).toBeGreaterThan(-1);
    expect(asideEnd).toBeGreaterThan(asideStart);

    const asideSlice = studioSource.slice(asideStart, asideEnd);
    expect(asideSlice).not.toContain("<WaesyDocumentEditor");

    const wordWorkspaceStart = studioSource.indexOf('data-contract-word-workspace="true"');
    expect(wordWorkspaceStart).toBeGreaterThan(asideEnd);
    const wordWorkspaceSlice = studioSource.slice(wordWorkspaceStart, wordWorkspaceStart + 900);
    expect(wordWorkspaceSlice).toContain("<WaesyDocumentEditor");
    expect(wordWorkspaceSlice).toContain('layoutMode="word_header"');

    const universalSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/documents/UniversalDocumentStudio.tsx"),
      "utf8",
    );
    expect(universalSource).toContain('toolbarVariant="compact"');
  });

  it("enforces minimal non-duplicated ContractWorkspaceStudio header and flat ContractVariablePicker without AI-smell or containeritis", () => {
    const studioSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/contracts/contract-workspace-studio.tsx"),
      "utf8",
    );
    expect(studioSource).not.toContain("Barra Rápida de Origem");
    expect(studioSource).not.toContain("Seletor Contextual de 4 Etapas");
    expect(studioSource).toContain('aria-label="Etapas do contrato"');

    const pickerMarkup = renderToStaticMarkup(
      <ContractVariablePicker onInsertVariable={vi.fn()} />,
    );
    expect(pickerMarkup).not.toContain("Preenchimento Inteligente");
    expect(pickerMarkup).not.toContain("O sistema preenche na hora da venda");
    expect(pickerMarkup).not.toContain("shadow-xs");
  });
});
