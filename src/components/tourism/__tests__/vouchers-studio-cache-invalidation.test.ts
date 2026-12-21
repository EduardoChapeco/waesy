import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const VOUCHER_STUDIO_FILE = path.resolve(
  process.cwd(),
  "src/routes/workspace.turismo.vouchers.$id.tsx",
);

describe("Voucher Studio — Invalidação de cache da lista ao abrir/salvar", () => {
  const studioSource = fs.readFileSync(VOUCHER_STUDIO_FILE, "utf8");

  it("invalida queryKey ['travel-vouchers'] ao montar voucher e após salvar no Studio", () => {
    expect(studioSource).toContain("useQueryClient");
    expect(studioSource).toContain('queryClient.invalidateQueries({ queryKey: ["travel-vouchers"] })');

    const matches = studioSource.match(
      /queryClient\.invalidateQueries\(\{\s*queryKey:\s*\["travel-vouchers"\]\s*\}\)/g,
    );
    expect(matches && matches.length).toBeGreaterThanOrEqual(2);
  });
});
