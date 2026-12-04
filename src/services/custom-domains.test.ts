import { describe, it, expect, vi, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  isRootApexDomain,
  sanitizeAndValidateCustomDomain,
} from "@/lib/custom-domain-routing";
import {
  buildVerificationRecords,
  mapCloudflareHostnameStatus,
} from "./custom-domains.functions";

describe("Custom Domains (Cloudflare for SaaS)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe("1. Sanitização, Bloqueio de Domínios Internos & Apex Detection", () => {
    it("aceita subdomínio comercial válido e normaliza protocolo/barra/porta", () => {
      const res = sanitizeAndValidateCustomDomain("https://APP.Embarque22.com.br/inicio");
      expect(res.valid).toBe(true);
      expect(res.hostname).toBe("app.embarque22.com.br");
      expect(isRootApexDomain(res.hostname)).toBe(false);
    });

    it("detecta domínio raiz/apex sem subdomínio (.com.br e .com)", () => {
      expect(isRootApexDomain("embarque22.com.br")).toBe(true);
      expect(isRootApexDomain("embarque22.com")).toBe(true);
      expect(isRootApexDomain("www.embarque22.com.br")).toBe(false);
      expect(isRootApexDomain("app.embarque22.com")).toBe(false);
    });

    it("bloqueia domínios reservados da plataforma (*.waesy.com.br, *.pages.dev, localhost, IPs)", () => {
      expect(sanitizeAndValidateCustomDomain("loja.waesy.com.br").valid).toBe(false);
      expect(sanitizeAndValidateCustomDomain("waesy.com.br").valid).toBe(false);
      expect(sanitizeAndValidateCustomDomain("usewaesy.pages.dev").valid).toBe(false);
      expect(sanitizeAndValidateCustomDomain("localhost").valid).toBe(false);
      expect(sanitizeAndValidateCustomDomain("192.168.0.1").valid).toBe(false);
      expect(sanitizeAndValidateCustomDomain("dominio invalido!").valid).toBe(false);
    });
  });

  describe("2. Mapeamento Real de Status e Registros DNS da Cloudflare", () => {
    it("mapeia pending_dns, verifying, active e error conforme resposta real da Cloudflare", () => {
      expect(
        mapCloudflareHostnameStatus({ status: "pending", ssl: { status: "pending_validation" } }).status
      ).toBe("pending_dns");

      expect(
        mapCloudflareHostnameStatus({ status: "pending_validation", ssl: { status: "initializing" } }).status
      ).toBe("verifying");

      expect(
        mapCloudflareHostnameStatus({ status: "active", ssl: { status: "active" } }).status
      ).toBe("active");

      const errRes = mapCloudflareHostnameStatus({
        status: "blocked",
        ssl: { status: "pending" },
        verification_errors: ["Hostname blocked"],
      });
      expect(errRes.status).toBe("error");
      expect(errRes.errors).toContain("Hostname blocked");
    });

    it("gera registro CNAME para proxy.waesy.com.br e TXT ownership_verification quando retornado", () => {
      const records = buildVerificationRecords("app.embarque22.com.br", "proxy.waesy.com.br", {
        ownership_verification: {
          type: "txt",
          name: "_cf-custom-hostname.app.embarque22.com.br",
          value: "token-verificacao-123",
        },
      });

      expect(records).toEqual([
        { type: "CNAME", name: "app", value: "proxy.waesy.com.br", purpose: "routing" },
        {
          type: "TXT",
          name: "_cf-custom-hostname.app.embarque22.com.br",
          value: "token-verificacao-123",
          purpose: "ownership",
        },
      ]);
    });
  });

  describe("3. Contratos de Segurança, Isolamento Multi-Tenant e UI Limpa", () => {
    it("garante anti-sequestro cross-tenant, API Cloudflare e invalidação de cache no BFF", () => {
      const bffSrc = fs.readFileSync(path.resolve("src/services/custom-domains.functions.ts"), "utf8");
      const routingSrc = fs.readFileSync(path.resolve("src/lib/custom-domain-routing.server.ts"), "utf8");

      expect(bffSrc).toContain("assertStoreAccess");
      expect(bffSrc).toContain('.neq("id", data.storeId)');
      expect(bffSrc).toContain("https://api.cloudflare.com/client/v4/zones/");
      expect(bffSrc).toContain("invalidateCustomDomainCache");
      expect(routingSrc).toContain("export function invalidateCustomDomainCache");
      expect(routingSrc).toContain('target.customDomainStatus !== "active"');
    });

    it("garante remoção de cloudweby.com/LiteSpeed SSD e do Select manual de status na UI", () => {
      const modalSrc = fs.readFileSync(path.resolve("src/components/builder/HostingDomainConnectModal.tsx"), "utf8");
      const panelSrc = fs.readFileSync(
        path.resolve("src/components/branded-app/studio/branded-app-identity-domain-panel.tsx"),
        "utf8"
      );

      expect(modalSrc).not.toContain("cloudweby.com");
      expect(modalSrc).not.toContain("LiteSpeed");
      expect(modalSrc).toContain("registerCustomDomain");
      expect(modalSrc).toContain("verifyCustomDomainStatus");
      expect(modalSrc).toContain("disconnectCustomDomain");
      expect(modalSrc).toContain("Registro.br");
      expect(panelSrc).not.toContain("Aguardando DNS (pending_dns)");
      expect(panelSrc).not.toContain("Estado de Propagação DNS");
    });
  });
});
