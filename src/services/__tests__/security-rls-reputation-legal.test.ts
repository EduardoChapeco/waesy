import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  "supabase/migrations/20270716000000_security_harden_reputation_and_legal_rls.sql",
  "utf8",
);

describe("migration 20270716 endurece RLS de reputation_interactions e legal_terms_acceptances", () => {
  it("exige authenticated e auth.uid() IS NOT NULL em reputation_interactions", () => {
    expect(migration).toContain("ON public.reputation_interactions");
    expect(migration).toContain("TO authenticated");
    expect(migration).toContain("WITH CHECK (auth.uid() IS NOT NULL)");
  });

  it("remove INSERT aberto de legal_terms_acceptances e restringe a auth.uid()", () => {
    expect(migration).toContain('DROP POLICY IF EXISTS "Anyone can insert legal acceptances"');
    expect(migration).toContain("WITH CHECK (auth.uid() IS NOT NULL AND (user_id IS NULL OR user_id = auth.uid()))");
  });

  it("nao usa WITH CHECK (true) nem DROP destrutivo", () => {
    const sqlWithoutComments = migration.replace(/^\s*--.*$/gm, "");
    expect(sqlWithoutComments).not.toMatch(/WITH\s+CHECK\s*\(\s*true\s*\)/i);
    expect(sqlWithoutComments).not.toMatch(/DROP\s+(TABLE|COLUMN|FUNCTION|SCHEMA)/i);
  });
});
