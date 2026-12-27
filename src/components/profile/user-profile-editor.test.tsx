import React from "react";
import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, className, ...props }: any) => (
    <a href={typeof to === "string" ? to : "#"} className={className} {...props}>
      {children}
    </a>
  ),
  useRouter: () => ({ invalidate: vi.fn(), navigate: vi.fn() }),
}));

vi.mock("@/services/auth.functions", () => ({
  checkHandleAvailability: vi.fn(async () => ({ available: true })),
  getUserRegisteredDevices: vi.fn(async () => []),
  getUserSecurityAuditLogs: vi.fn(async () => []),
  requestAccountDeletion: vi.fn(async () => ({ ok: true })),
  revokeUserDevice: vi.fn(async () => ({ ok: true })),
  trustUserDevice: vi.fn(async () => ({ ok: true })),
  updatePassword: vi.fn(async () => ({ ok: true })),
  updateProfile: vi.fn(async () => ({ ok: true })),
}));

vi.mock("@/services/storage.functions", () => ({
  uploadProfileMediaDirect: vi.fn(async () => ({ publicUrl: "https://example.com/a.png" })),
}));

vi.mock("@/services/contracts-vault.functions", () => ({
  getUserSignatureProfile: vi.fn(async () => ({
    profileId: "u-1",
    savedSignature: null,
    savedInitials: null,
  })),
  saveUserSignatureAndInitials: vi.fn(async () => ({
    savedSignature: null,
    savedInitials: null,
  })),
}));

vi.mock("@/components/profile/professional-resume-editor", () => ({
  ProfessionalResumeEditor: () => <div data-testid="resume-editor" />,
}));

vi.mock("@/components/ui/image-upload", () => ({
  ImageUpload: () => <div data-testid="image-upload" />,
}));

vi.mock("@/components/ui/city-select", () => ({
  CitySelect: () => <div data-testid="city-select" />,
}));

import { UserProfileEditor } from "./user-profile-editor";

const baseProfile = {
  id: "u-1",
  email: "operador@agencia.com.br",
  fullName: "Eduardo Ramos",
  username: "eduardo_ramos",
  cpf: "10780979923",
  birthDate: "1999-03-06",
  isVerified: true,
  city: "Chapecó",
  state: "SC",
};

describe("UserProfileEditor — Isolamento Workspace vs Civil & Anti-AI Design", () => {
  it("isola modo workspace sem abas/links públicos da Waesy e sem caixas explicativas AI-smell", () => {
    const html = renderToStaticMarkup(
      <UserProfileEditor mode="workspace" profile={baseProfile} />,
    );

    // Abas exclusivas de operador (incluindo Segurança com senha/dispositivos/LGPD)
    expect(html).toContain("Dados");
    expect(html).toContain("Assinatura");
    expect(html).toContain("Segurança");
    // Sem vazamento comunitário / público Waesy
    expect(html).not.toContain("Currículo");
    expect(html).not.toContain("Privacidade");
    expect(html).not.toContain("Ver perfil público");
    expect(html).not.toContain("/membro/");
    // Anti-AI design: zero banners/badges descritivos
    expect(html).not.toContain("Conta Civil");
    expect(html).not.toContain("Perfil Oficial");
    expect(html).not.toContain("1:1 Squircle");
    expect(html).not.toContain("Formato Quadrado Recomendado");
    expect(html).not.toContain("Governança do @");
    expect(html).not.toContain("Verificado Oficial (KYC)");
    expect(html).not.toContain("Dado Civil Imutável");
    expect(html).not.toContain("Registro Civil Bloqueado");
    expect(html).not.toContain("ouvidoria");
    expect(html).not.toContain("comunidade civil");
    // Pílulas curtas de 1 palavra
    expect(html).toContain("Verificado");
    expect(html).toContain("Bloqueado");
  });

  it("preserva modo civil completo (Waesy) com todas as 6 abas e Prévia de links sem AI-smell", () => {
    const civilProfile = {
      ...baseProfile,
      biolinks: [
        { id: "b1", label: "Meu Site", url: "https://waesy.com.br" },
        { id: "b2", label: "Banner Promo", url: "https://waesy.com.br/p", imageUrl: "https://example.com/b.png" },
      ],
      featuredBannerUrl: "https://example.com/f.png",
    };
    const html = renderToStaticMarkup(
      <UserProfileEditor mode="civil" profile={civilProfile} initialTab="links" />,
    );

    // Todas as 6 abas preservadas
    expect(html).toContain("Identidade");
    expect(html).toContain("Currículo");
    expect(html).toContain("Links");
    expect(html).toContain("Privacidade");
    expect(html).toContain("Assinatura");
    expect(html).toContain("Segurança");
    expect(html).toContain("Ver perfil público");
    // Prévia restaurada com overlay semântico corrigido (sem bg-background/80 from-black/75)
    expect(html).toContain("Prévia");
    expect(html).toContain("Banner Promo");
    expect(html).toContain("bg-foreground/55");
    expect(html).not.toContain("from-black/");
    // Sem AI-smell
    expect(html).not.toContain("Conta Civil");
    expect(html).not.toContain("Perfil Oficial");
    expect(html).not.toContain("1:1 Squircle");
    expect(html).not.toContain("Formato Quadrado Recomendado");
    expect(html).not.toContain("Governança do @");
    expect(html).not.toContain("Dado Civil Imutável");
    expect(html).not.toContain("Registro Civil Bloqueado");
    expect(html).not.toContain("comunidade civil");
    expect(html).not.toContain("ouvidoria");
  });
});
