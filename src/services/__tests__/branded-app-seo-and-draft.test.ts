import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  clearSeoDraft,
  getSeoDraftStorageKey,
  readSeoDraft,
  writeSeoDraft,
} from "@/components/branded-app/studio/branded-app-seo-panel";

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
}

describe("BrandedAppSeoPanel — Persistência Local & Estado de Carregamento", () => {
  const originalWindow = (globalThis as any).window;
  let memoryStorage: ReturnType<typeof createMemoryStorage>;

  beforeEach(() => {
    memoryStorage = createMemoryStorage();
    (globalThis as any).window = { localStorage: memoryStorage };
  });

  afterEach(() => {
    (globalThis as any).window = originalWindow;
  });

  it("salva, lê e limpa rascunho local de SEO com isolamento por tenant", () => {
    const keyA = getSeoDraftStorageKey("store-a");
    const keyB = getSeoDraftStorageKey("store-b");
    expect(keyA).not.toBe(keyB);

    const draftA = {
      seoTitle: "Agência A — Viagens",
      seoDescription: "Pacotes nacionais e internacionais",
      seoKeywords: "viagens, pacotes, turismo",
      savedAt: "2026-12-21T17:10:00.000Z",
    };

    expect(writeSeoDraft("store-a", draftA)).toBe(true);
    expect(readSeoDraft("store-a")).toEqual(draftA);
    expect(readSeoDraft("store-b")).toBeNull();

    clearSeoDraft("store-a");
    expect(readSeoDraft("store-a")).toBeNull();
  });

  it("ignora JSON corrompido ou payload incompleto no localStorage", () => {
    memoryStorage.setItem(getSeoDraftStorageKey("store-corrupt"), "{not-json");
    expect(readSeoDraft("store-corrupt")).toBeNull();

    memoryStorage.setItem(
      getSeoDraftStorageKey("store-partial"),
      JSON.stringify({ seoTitle: "Só título" }),
    );
    expect(readSeoDraft("store-partial")).toBeNull();
  });

  it("mantém prévia SERP visível e indicador acessível durante carregamento", () => {
    const source = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/branded-app/studio/branded-app-seo-panel.tsx"),
      "utf8",
    );
    const serpIdx = source.indexOf("Prévia nos Buscadores");
    const loadingIdx = source.indexOf("isLoading ? (");
    expect(serpIdx).toBeGreaterThan(-1);
    expect(loadingIdx).toBeGreaterThan(serpIdx);
    expect(source).toContain('role="status"');
    expect(source).toContain('aria-live="polite"');
    expect(source).toContain("Carregando metadados de SEO da loja...");
    expect(source).toContain("Rascunho local restaurado.");
    expect(source).toContain("Descartar");
  });
});
