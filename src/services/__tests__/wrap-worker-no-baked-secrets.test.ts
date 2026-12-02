import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("scripts/wrap-worker.js Zero-Trust (sem segredos embutidos no bundle)", () => {
  const src = readFileSync("scripts/wrap-worker.js", "utf8");
  const fallbackMatch = src.match(/const fallbackEnv = \{([\s\S]*?)\};/);
  const fallbackBlock = fallbackMatch ? fallbackMatch[1] : "";

  it("declara fallbackEnv sem chaves secretas de backend", () => {
    expect(fallbackMatch).not.toBeNull();
    const forbiddenSecrets = [
      "SUPABASE_SERVICE_ROLE_KEY",
      "SUPABASE_OFFLOAD_SERVICE_ROLE_KEY",
      "SUPABASE_ARCHIVE_SERVICE_ROLE_KEY",
      "VAULT_MASTER_KEY",
      "EVOLUTION_API_KEY",
      "WHATSAPP_WORKER_TOKEN",
    ];
    for (const key of forbiddenSecrets) {
      expect(fallbackBlock).not.toContain(key);
    }
  });

  it("preserva variaveis publicas e de topologia nao secretas", () => {
    expect(fallbackBlock).toContain("VITE_SUPABASE_URL");
    expect(fallbackBlock).toContain("VITE_SUPABASE_ANON_KEY");
    expect(fallbackBlock).toContain("SUPABASE_TOPOLOGY_MODE");
  });
});
