import { describe, expect, it } from "vitest";
import {
  _generateStaffMagicLink,
  _revokeStaffMagicLink,
  _validateAndConsumeStaffMagicLink,
  hashMagicToken,
} from "./staff-magic-link.functions";

function createInMemoryMagicLinkDb() {
  const rows: any[] = [];
  return {
    rows,
    from(table: string) {
      if (table !== "staff_magic_links") {
        throw new Error(`Unexpected table: ${table}`);
      }
      return {
        insert(payload: any) {
          const row = {
            id: `ml-${rows.length + 1}`,
            created_at: new Date().toISOString(),
            used_at: null,
            revoked_at: null,
            ...payload,
          };
          rows.push(row);
          return {
            select() {
              return {
                single: async () => ({ data: row, error: null }),
              };
            },
          };
        },
        update(patch: any) {
          const filters: Array<(r: any) => boolean> = [];
          const chain: any = {
            eq(col: string, val: any) {
              filters.push((r) => r[col] === val);
              return chain;
            },
            is(col: string, val: any) {
              filters.push((r) => r[col] === val);
              return chain;
            },
            select() {
              return {
                maybeSingle: async () => {
                  const match = rows.find((r) => filters.every((fn) => fn(r)));
                  if (!match) return { data: null, error: null };
                  Object.assign(match, patch);
                  return { data: match, error: null };
                },
              };
            },
            then(resolve: any) {
              const matched = rows.filter((r) => filters.every((fn) => fn(r)));
              for (const m of matched) Object.assign(m, patch);
              return Promise.resolve({ data: matched, error: null }).then(resolve);
            },
          };
          return chain;
        },
        select() {
          const filters: Array<(r: any) => boolean> = [];
          const chain: any = {
            eq(col: string, val: any) {
              filters.push((r) => r[col] === val);
              return chain;
            },
            maybeSingle: async () => {
              const match = rows.find((r) => filters.every((fn) => fn(r))) || null;
              return { data: match, error: null };
            },
          };
          return chain;
        },
      };
    },
  };
}

const OWNER_IDENTITY = {
  id: "user-owner-1",
  store_id: "11111111-1111-1111-1111-111111111111",
  role: "owner",
  isPlatformAdmin: false,
};

describe("Staff Magic Link (Zero-Trust Scoped Invites)", () => {
  it("gera token criptográfico com hash SHA-256 e consome com sucesso na primeira utilização", async () => {
    const db = createInMemoryMagicLinkDb();
    const generated = await _generateStaffMagicLink(
      {
        email: "colab@empresa.com",
        fullName: "Maria Vendedora",
        role: "seller",
        expiresInHours: 48,
        maxUses: 1,
      },
      { db, identity: OWNER_IDENTITY },
    );

    expect(generated.token).toHaveLength(64);
    expect(generated.magicLinkUrl).toContain("staffToken=");
    expect(db.rows[0].token_hash).toBe(await hashMagicToken(generated.token));
    expect(db.rows[0].token_hash).not.toBe(generated.token);

    const consumed = await _validateAndConsumeStaffMagicLink(
      { token: generated.token, expectedStoreId: OWNER_IDENTITY.store_id },
      { db },
    );
    expect(consumed.valid).toBe(true);
    expect(consumed.role).toBe("seller");
    expect(consumed.storeId).toBe(OWNER_IDENTITY.store_id);

    // Segunda tentativa deve falhar por uso único
    await expect(
      _validateAndConsumeStaffMagicLink({ token: generated.token }, { db }),
    ).rejects.toThrow(/limite de utilizações/i);
  });

  it("rejeita token expirado, token revogado e violação de escopo multi-tenant", async () => {
    const db = createInMemoryMagicLinkDb();
    const generated = await _generateStaffMagicLink(
      {
        email: "parceira@salao.com",
        fullName: "Ana Esteticista",
        role: "partner_professional",
        expiresInHours: 1,
        maxUses: 1,
      },
      { db, identity: OWNER_IDENTITY },
    );

    // Isolamento multi-tenant: outra loja tentando validar
    await expect(
      _validateAndConsumeStaffMagicLink(
        {
          token: generated.token,
          expectedStoreId: "22222222-2222-2222-2222-222222222222",
        },
        { db },
      ),
    ).rejects.toThrow(/outra empresa/i);

    // Expirado
    const future = new Date(Date.now() + 2 * 3600 * 1000);
    await expect(
      _validateAndConsumeStaffMagicLink({ token: generated.token }, { db, now: future }),
    ).rejects.toThrow(/expirou/i);

    // Revogado
    await _revokeStaffMagicLink({ id: generated.id }, { db, identity: OWNER_IDENTITY });
    await expect(
      _validateAndConsumeStaffMagicLink({ token: generated.token }, { db }),
    ).rejects.toThrow(/revogado/i);
  });

  it("bloqueia geração de magic link para outra loja por usuário sem permissão", async () => {
    const db = createInMemoryMagicLinkDb();
    await expect(
      _generateStaffMagicLink(
        {
          storeId: "22222222-2222-2222-2222-222222222222",
          email: "intruder@test.com",
          fullName: "Intruder",
          role: "admin",
          expiresInHours: 24,
          maxUses: 1,
        },
        { db, identity: OWNER_IDENTITY },
      ),
    ).rejects.toThrow(/escopo de loja divergente/i);
  });
});
