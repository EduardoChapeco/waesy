import { describe, expect, it, vi } from "vitest";
import {
  classifyChatThreadKind,
  mergeDuplicateChatThreadsSafe,
} from "./whatsapp-thread-merge.server";

function createMockDb(rowsById: Record<string, any>) {
  const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
  const from = vi.fn(() => ({
    select: () => ({
      eq: (_col: string, id: string) => ({
        maybeSingle: async () => ({ data: rowsById[id] || null, error: null }),
      }),
    }),
  }));
  return { rpc, from };
}

describe("INV-01 — WhatsApp Thread Merge Isolation (Group != Individual != Channel)", () => {
  it("classifies group, channel and individual threads accurately", () => {
    expect(
      classifyChatThreadKind({
        thread_type: "store",
        entity_id: "120363042918273645@g.us",
      }),
    ).toBe("group");
    expect(
      classifyChatThreadKind({
        thread_type: "channel",
        entity_id: "120363999@newsletter",
      }),
    ).toBe("channel");
    expect(
      classifyChatThreadKind({
        thread_type: "store",
        entity_id: "71094668888946@lid",
      }),
    ).toBe("individual");
  });

  it("BLOCKS merging a @g.us group thread with an individual/@lid thread before calling RPC", async () => {
    const db = createMockDb({
      "thread-group": {
        id: "thread-group",
        store_id: "store-1",
        thread_type: "group",
        entity_id: "120363042918273645@g.us",
        metadata: { is_group: true },
      },
      "thread-lid": {
        id: "thread-lid",
        store_id: "store-1",
        thread_type: "store",
        entity_id: "71094668888946@lid",
        metadata: { is_group: false },
      },
    });

    const res = await mergeDuplicateChatThreadsSafe(db, "thread-group", "thread-lid");
    expect(res).toEqual({ merged: false, method: "noop" });
    expect(db.rpc).not.toHaveBeenCalled();

    const rev = await mergeDuplicateChatThreadsSafe(db, "thread-lid", "thread-group");
    expect(rev).toEqual({ merged: false, method: "noop" });
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("BLOCKS cross-tenant merge across different store_ids", async () => {
    const db = createMockDb({
      "t-a": { id: "t-a", store_id: "store-a", thread_type: "store", entity_id: "+554999999999" },
      "t-b": { id: "t-b", store_id: "store-b", thread_type: "store", entity_id: "+554999999999" },
    });

    const res = await mergeDuplicateChatThreadsSafe(db, "t-a", "t-b");
    expect(res).toEqual({ merged: false, method: "noop" });
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("ALLOWS merging two individual threads within the same store via RPC", async () => {
    const db = createMockDb({
      "t-1": { id: "t-1", store_id: "store-1", thread_type: "store", entity_id: "+554999999999" },
      "t-2": { id: "t-2", store_id: "store-1", thread_type: "store", entity_id: "71094668888946@lid" },
    });

    const res = await mergeDuplicateChatThreadsSafe(db, "t-1", "t-2");
    expect(res).toEqual({ merged: true, method: "rpc" });
    expect(db.rpc).toHaveBeenCalledWith("merge_duplicate_chat_threads", {
      p_keeper_id: "t-1",
      p_orphan_id: "t-2",
    });
  });
});
