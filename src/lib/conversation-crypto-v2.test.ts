import { describe, expect, it, vi } from "vitest";

const keyRows: any[] = [];
let keyInsertCalls = 0;
vi.mock("@/lib/supabase", () => ({
  getServerClient: () => ({
    from: (table: string) => {
      if (table === "chat_conversation_keys") {
        const filters: Record<string, any> = {};
        const query: any = {
          select: () => query,
          eq: (col: string, val: any) => {
            filters[col] = val;
            return query;
          },
          is: () => query,
          order: () => query,
          limit: () => query,
          maybeSingle: async () => {
            const matched = keyRows.find(
              (r) =>
                (!filters.store_id || r.store_id === filters.store_id) &&
                (!filters.thread_id || r.thread_id === filters.thread_id) &&
                (!filters.key_version || r.key_version === filters.key_version),
            );
            return { data: matched || null, error: null };
          },
          insert: (payload: any) => ({
            select: () => ({
              single: async () => {
                keyInsertCalls += 1;
                const row = { id: `key-${keyRows.length + 1}`, key_version: 1, ...payload };
                keyRows.push(row);
                return { data: row, error: null };
              },
            }),
          }),
        };
        return query;
      }
      return { update: () => ({ eq: () => ({ eq: () => ({ is: async () => ({ data: null, error: null }) }) }) }) };
    },
  }),
}));

import {
  decryptConversationMessageForThread,
  encryptConversationMessageForThread,
  findConversationKeyForDecrypt,
  isConversationMessageV2,
} from "./conversation-crypto.server";

describe("conversation crypto v2", () => {
  it("usa uma DEK por conversa e autentica o thread_id como AAD", async () => {
    process.env.VAULT_MASTER_KEY = "test-master-key-with-at-least-32-characters";
    keyRows.length = 0;
    keyInsertCalls = 0;
    const encrypted = await encryptConversationMessageForThread("store-1", "thread-1", "segredo");
    expect(isConversationMessageV2(encrypted)).toBe(true);
    expect(await decryptConversationMessageForThread("store-1", "thread-1", encrypted)).toBe("segredo");
    await expect(decryptConversationMessageForThread("store-1", "thread-2", encrypted)).rejects.toThrow();
    expect(keyInsertCalls).toBe(1);
  });

  it("descriptografa mensagem pos-merge usando aadThreadId da thread de origem mesmo quando keeper possui DEK propria", async () => {
    process.env.VAULT_MASTER_KEY = "test-master-key-with-at-least-32-characters";
    keyRows.length = 0;
    keyInsertCalls = 0;

    const cipherFromOrphan = await encryptConversationMessageForThread("store-1", "thread-orphan", "mensagem da orfa");
    const cipherFromKeeper = await encryptConversationMessageForThread("store-1", "thread-keeper", "mensagem da keeper");
    expect(keyInsertCalls).toBe(2);

    // Sem aadThreadId na keeper falha (AAD + DEK distintas)
    await expect(decryptConversationMessageForThread("store-1", "thread-keeper", cipherFromOrphan)).rejects.toThrow();
    // Com aadThreadId = thread-orphan, resolve a DEK e valida o AAD da thread de origem
    expect(
      await decryptConversationMessageForThread("store-1", "thread-keeper", cipherFromOrphan, "thread-orphan"),
    ).toBe("mensagem da orfa");
    expect(
      await decryptConversationMessageForThread("store-1", "thread-keeper", cipherFromKeeper, null),
    ).toBe("mensagem da keeper");
    // Multi-hop merge A -> B -> C continua apontando aadThreadId = A
    expect(
      await decryptConversationMessageForThread("store-1", "thread-final-c", cipherFromOrphan, "thread-orphan"),
    ).toBe("mensagem da orfa");
  });

  it("findConversationKeyForDecrypt nunca cria chave aleatoria quando ausente", async () => {
    process.env.VAULT_MASTER_KEY = "test-master-key-with-at-least-32-characters";
    keyRows.length = 0;
    keyInsertCalls = 0;

    await expect(findConversationKeyForDecrypt("store-1", "missing-thread", 1)).rejects.toThrow(
      "conversation_key_not_found",
    );
    expect(keyInsertCalls).toBe(0);
    expect(keyRows).toHaveLength(0);
  });
});
