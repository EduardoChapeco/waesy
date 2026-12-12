/**
 * onboarding-pipeline.test.ts — Testes do Pipeline de Onboarding Guiado por IA,
 * Segurança Anti-SSRF, Tarifação em 20.000 Tokens e Concílio de Squads.
 */

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  assertSafeUrl,
  OnboardingInputSchema,
  extractInstagramUrlFromContent,
  extractPublicInstagramPostUrls,
  parseBrlPriceToCents,
  extractBestLogoUrl,
  extractDeterministicFactsFromHtml,
  extractCleanBrandName,
  extractGalleryAndPostImages,
} from "./onboarding-pipeline.server";
import { ONBOARDING_AI_COST, ONBOARDING_AI_TIME_SAVED_MINUTES, formatPlatformTokens } from "@/config/platform-billing.config";

describe("Onboarding Guiado por IA — Pipeline & Segurança", () => {
  describe("1. Segurança Anti-SSRF e Validação de URLs", () => {
    it("permite URLs públicas legítimas via HTTPS e HTTP", () => {
      const url1 = assertSafeUrl("https://lojaexemplo.com.br/cardapio");
      expect(url1.hostname).toBe("lojaexemplo.com.br");

      const url2 = assertSafeUrl("https://instagram.com/pizzaria_artesanal");
      expect(url2.hostname).toBe("instagram.com");
    });

    it("bloqueia estritamente URLs locais e de loopback (localhost, 127.0.0.1)", () => {
      expect(() => assertSafeUrl("http://localhost:3000")).toThrowError(/segurança/i);
      expect(() => assertSafeUrl("http://127.0.0.1/admin")).toThrowError(/segurança/i);
      expect(() => assertSafeUrl("http://[::1]:8080")).toThrowError(/segurança/i);
    });

    it("bloqueia estritamente IPs de rede privada interna (10.x, 192.168.x, 172.16.x)", () => {
      expect(() => assertSafeUrl("http://10.0.0.1/status")).toThrowError(/segurança/i);
      expect(() => assertSafeUrl("http://192.168.1.1/router")).toThrowError(/segurança/i);
      expect(() => assertSafeUrl("http://172.20.0.5/api")).toThrowError(/segurança/i);
    });

    it("bloqueia endpoints de metadados de nuvem (169.254.169.254 / GCP metadata)", () => {
      expect(() => assertSafeUrl("http://169.254.169.254/latest/meta-data/")).toThrowError(/segurança/i);
      expect(() => assertSafeUrl("http://metadata.google.internal/computeMetadata/v1/")).toThrowError(/segurança/i);
    });

    it("rejeita protocolos não permitidos (file://, ftp://, javascript:)", () => {
      expect(() => assertSafeUrl("file:///etc/passwd")).toThrowError(/Apenas protocolos HTTP e HTTPS/i);
      expect(() => assertSafeUrl("ftp://ftp.example.com/file")).toThrowError(/Apenas protocolos HTTP e HTTPS/i);
    });
  });

  describe("2. Tarifação Canônica em Tokens da Plataforma", () => {
    it("garante o valor central de 20.000 tokens para o Onboarding Completo", () => {
      expect(ONBOARDING_AI_COST).toBe(20_000);
      expect(ONBOARDING_AI_TIME_SAVED_MINUTES).toBe(360);
      expect(formatPlatformTokens(ONBOARDING_AI_COST)).toBe("20.000");
    });
  });

  describe("3. Validação do Esquema de Entrada", () => {
    it("valida payload de entrada com storeId e URL válidos", () => {
      const validPayload = {
        url: "https://minhaloja.com.br",
        storeId: "123e4567-e89b-12d3-a456-426614174000",
      };

      const result = OnboardingInputSchema.safeParse(validPayload);
      expect(result.success).toBe(true);
    });

    it("rejeita storeId que não seja UUID", () => {
      const invalidPayload = {
        url: "https://minhaloja.com.br",
        storeId: "id-invalido-123",
      };

      const result = OnboardingInputSchema.safeParse(invalidPayload);
      expect(result.success).toBe(false);
    });
  });

  describe("4. Descoberta de Instagram e Integridade Anti-Simulação", () => {
    it("extrai perfil válido do Instagram ignorando rotas genéricas (/p/, /reel/, /explore/)", () => {
      const html = `
        <a href="https://www.instagram.com/p/ABC123/">Post</a>
        <a href="https://instagram.com/reel/XYZ999/">Reel</a>
        <a href="https://www.instagram.com/embarque22oficial/">Siga nosso Instagram</a>
      `;
      const found = extractInstagramUrlFromContent(html);
      expect(found).toEqual({
        url: "https://www.instagram.com/embarque22oficial/",
        handle: "embarque22oficial",
      });
    });

    it("retorna null quando não há perfil válido do Instagram no conteúdo", () => {
      const html = `<a href="https://instagram.com/explore/">Explore</a>`;
      expect(extractInstagramUrlFromContent(html)).toBeNull();
    });

    it("garante que AiLiveExtractionDisplay não contém simulação via setTimeout", () => {
      const displaySource = fs.readFileSync(
        path.resolve("src/components/onboarding/ai-live-extraction-display.tsx"),
        "utf8"
      );
      expect(displaySource).not.toContain("setTimeout");
    });

    it("extrai logo real em alta resolução ignorando favicons e ícones pequenos", () => {
      const htmlWithFaviconAndLogo = `
        <html>
          <head>
            <link rel="icon" href="/favicon.ico" sizes="32x32" />
            <link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180" />
          </head>
          <body>
            <header>
              <img src="/assets/brand-logo-hd.png" class="site-logo" alt="Embarque 22 Logo" />
            </header>
          </body>
        </html>
      `;
      const logo = extractBestLogoUrl(htmlWithFaviconAndLogo, "https://embarque22.com.br/");
      expect(logo).toBe("https://embarque22.com.br/assets/brand-logo-hd.png");

      const htmlFaviconOnly = `
        <html>
          <head>
            <link rel="icon" href="/favicon.ico" />
            <link rel="icon" href="/icon-32x32.png" sizes="32x32" />
          </head>
        </html>
      `;
      expect(
        extractBestLogoUrl(htmlFaviconOnly, "https://embarque22.com.br/", "https://cdn.instagram.com/avatar-hd.jpg")
      ).toBe("https://cdn.instagram.com/avatar-hd.jpg");
    });
  });

  describe("5. Extração Determinística Pré-IA, Steel-Api-Key e Contratos E2E", () => {
    it("extrai WhatsApp, telefone, e-mail, CNPJ, CEP, cores HEX e Google Fonts determinísticamente", () => {
      const html = `
        <html>
          <head>
            <meta name="theme-color" content="#0F4C81" />
            <meta property="og:site_name" content="Embarque 22" />
            <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@600;700&display=swap" />
            <style>:root { --secondary: #FF6B35; } .hero { background: #1E3A8A; color: #1E3A8A; }</style>
            <script type="application/ld+json">
              {"@type":"TravelAgency","address":{"streetAddress":"Av. Getúlio Vargas, 1200","addressLocality":"Chapecó","addressRegion":"SC","postalCode":"89801-000"}}
            </script>
          </head>
          <body>
            <a href="https://wa.me/5549999887766">Fale no WhatsApp</a>
            <a href="mailto:contato@embarque22.com.br">E-mail</a>
            <p>CNPJ 12.345.678/0001-90</p>
            <img src="/uploads/pacote-cancun.jpg" alt="Pacote Cancún All Inclusive" />
          </body>
        </html>
      `;
      const facts = extractDeterministicFactsFromHtml(html, "");
      expect(facts.whatsapp).toBe("49999887766");
      expect(facts.email).toBe("contato@embarque22.com.br");
      expect(facts.cnpj).toBe("12.345.678/0001-90");
      expect(facts.cep).toBe("89801-000");
      expect(facts.address).toBe("Av. Getúlio Vargas, 1200");
      expect(facts.city).toBe("Chapecó");
      expect(facts.state).toBe("SC");
      expect(facts.primaryColor).toBe("#0f4c81");
      expect(facts.secondaryColor).toBe("#ff6b35");
      expect(facts.fontHeading).toBe("Plus Jakarta Sans");

      expect(extractCleanBrandName(html, "Embarque 22 - Agência de Turismo em Chapecó", "embarque22.com.br")).toBe("Embarque 22");
      const posts = extractGalleryAndPostImages(html, "https://embarque22.com.br/", "site");
      expect(posts).toHaveLength(1);
      expect(posts[0]?.imageUrl).toBe("https://embarque22.com.br/uploads/pacote-cancun.jpg");
    });

    it("garante header Steel-Api-Key, onlyMainContent: false, Promise.allSettled e persistência alinhada", () => {
      const pipelineSrc = fs.readFileSync(path.resolve("src/services/onboarding-pipeline.server.ts"), "utf8");
      const magicSrc = fs.readFileSync(path.resolve("src/services/magic-onboarding.functions.ts"), "utf8");
      const mvpSrc = fs.readFileSync(path.resolve("src/services/company-mvp.functions.ts"), "utf8");

      expect(pipelineSrc).toContain('"Steel-Api-Key"');
      expect(pipelineSrc).not.toContain('"x-steel-api-key"');
      expect(pipelineSrc).toContain("onlyMainContent: false");
      expect(pipelineSrc).toContain("persistScreenshotToStorage");
      expect(pipelineSrc).toContain("preserveStoreFields");
      expect(pipelineSrc).toContain("colors: canonicalColors");
      expect(pipelineSrc).toContain("logos: canonicalLogos");
      expect(pipelineSrc).toContain("source_evidence:");
      expect(magicSrc).toContain("Promise.allSettled");
      expect(magicSrc).toContain("partial_result");
      expect(mvpSrc).toContain("preserveStoreFields: true");
      expect(pipelineSrc).toContain("extractPublicInstagramPostUrls");
      expect(pipelineSrc).toContain("parseBrlPriceToCents");
    });

    it("converte preços em formato brasileiro (1.290,00 / R$ 89,90 / Sob consulta -> 0) e extrai até 3 posts públicos", () => {
      expect(parseBrlPriceToCents("R$ 1.290,00")).toBe(129000);
      expect(parseBrlPriceToCents("1.290,50")).toBe(129050);
      expect(parseBrlPriceToCents("89,90")).toBe(8990);
      expect(parseBrlPriceToCents("1290.00")).toBe(129000);
      expect(parseBrlPriceToCents(129000)).toBe(129000);
      expect(parseBrlPriceToCents("Sob consulta")).toBe(0);
      expect(parseBrlPriceToCents(0)).toBe(0);
      expect(parseBrlPriceToCents(null)).toBe(0);

      const igHtml = `
        <a href="https://www.instagram.com/p/POST111/">P1</a>
        <a href="/reel/REEL222/">R2</a>
        <a href="https://instagram.com/p/POST333/">P3</a>
        <a href="https://instagram.com/p/POST444/">P4</a>
      `;
      expect(extractPublicInstagramPostUrls(igHtml, 3)).toEqual([
        "https://www.instagram.com/p/POST111/",
        "https://www.instagram.com/reel/REEL222/",
        "https://www.instagram.com/p/POST333/",
      ]);
    });

    it("extrai chave Pix, formas de pagamento e horário de atendimento do HTML/Markdown (EARS-A04)", () => {
      const facts = extractDeterministicFactsFromHtml(
        "<p>Aceitamos Pix e Cartão de Crédito em até 6x. Chave Pix: financeiro@estudio.com.br</p>",
        "Horário de atendimento: Seg a Sex 09h às 19h",
      );
      expect(facts.pixKey).toBe("financeiro@estudio.com.br");
      expect(facts.paymentMethods).toContain("pix");
      expect(facts.paymentMethods).toContain("credit_card");
      expect(facts.workingHours).toContain("Seg a Sex");
    });
  });
});
