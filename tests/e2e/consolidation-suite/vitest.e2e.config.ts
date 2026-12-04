import { defineConfig } from "vitest/config";
import { fileURLToPath, URL } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("../../../src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    pool: "forks",
    testTimeout: 30_000,
    hookTimeout: 30_000,
    include: ["tests/e2e/consolidation-suite/**/*.e2e.ts"],
    setupFiles: ["./tests/e2e/consolidation-suite/e2e.setup.ts"],
  },
});
