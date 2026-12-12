import { describe, expect, it, beforeEach } from "vitest";
import {
  clearAllChatClientCache,
  getCachedThreadMessages,
  mergeMessagesIncremental,
  setCachedThreadMessages,
} from "../chat-client-cache";

describe("chat-client-cache remediation (reference stability & storage cleanup)", () => {
  beforeEach(() => {
    clearAllChatClientCache();
  });

  it("returns the exact same array reference when incoming delta has no substantive changes", () => {
    const existing = [
      {
        id: "msg-1",
        external_message_id: "ext-1",
        message: "Olá, tudo bem?",
        delivery_status: "delivered",
        is_deleted: false,
        attachments: ["https://cdn.waesy.app/media/photo1.jpg"],
        payload: { origin: "waesy_panel" },
      },
    ];

    const identicalIncoming = [
      {
        id: "msg-1",
        external_message_id: "ext-1",
        message: "Olá, tudo bem?",
        delivery_status: "delivered",
        is_deleted: false,
        attachments: [], // Empty webhook echo must NOT wipe persisted attachment or mutate reference
        payload: { origin: "waesy_panel" },
      },
    ];

    const merged = mergeMessagesIncremental(existing, identicalIncoming);
    expect(merged).toBe(existing);
    expect(merged[0].attachments).toEqual(["https://cdn.waesy.app/media/photo1.jpg"]);
  });

  it("returns a new array and updates delivery_status when status progresses", () => {
    const existing = [
      {
        id: "msg-1",
        external_message_id: "ext-1",
        message: "Enviado",
        delivery_status: "sent",
        attachments: ["https://cdn.waesy.app/audio.ogg"],
      },
    ];

    const updated = mergeMessagesIncremental(existing, [
      {
        id: "msg-1",
        external_message_id: "ext-1",
        message: "Enviado",
        delivery_status: "read",
        attachments: [],
      },
    ]);

    expect(updated).not.toBe(existing);
    expect(updated[0].delivery_status).toBe("read");
    // Attachment is preserved even when status update echo has empty attachments
    expect(updated[0].attachments).toEqual(["https://cdn.waesy.app/audio.ogg"]);
  });

  it("clears both in-memory cache and sessionStorage snapshots on clearAllChatClientCache", () => {
    const storeId = "11111111-1111-1111-1111-111111111111";
    const threadId = "22222222-2222-2222-2222-222222222222";
    setCachedThreadMessages(storeId, threadId, [{ id: "m1", message: "oi" }]);
    expect(getCachedThreadMessages(storeId, threadId)).toHaveLength(1);

    clearAllChatClientCache();
    expect(getCachedThreadMessages(storeId, threadId)).toBeNull();
  });
});
