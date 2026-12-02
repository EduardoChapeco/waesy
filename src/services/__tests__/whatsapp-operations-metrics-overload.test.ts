import { describe, expect, it, vi } from "vitest";
import { callWhatsAppOperationsMetricsRpc } from "../whatsapp-operations-metrics.functions";

describe("callWhatsAppOperationsMetricsRpc — overload disambiguation", () => {
  it("passes explicit p_hours to disambiguate overloaded (uuid) vs (uuid, integer) RPCs", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { store_id: "s1", queue: { pending: 0 } },
      error: null,
    });
    const res = await callWhatsAppOperationsMetricsRpc({ rpc }, "s1", 24);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("get_whatsapp_operations_metrics", {
      p_store_id: "s1",
      p_hours: 24,
    });
    expect(res.error).toBeNull();
    expect(res.data?.store_id).toBe("s1");
  });

  it("falls back to 1-arg signature when database only exposes legacy (p_store_id) function", async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({
        data: null,
        error: {
          code: "PGRST202",
          message: "Could not find the function public.get_whatsapp_operations_metrics(p_hours, p_store_id)",
        },
      })
      .mockResolvedValueOnce({
        data: { store_id: "s1", queue: { pending: 2 } },
        error: null,
      });

    const res = await callWhatsAppOperationsMetricsRpc({ rpc }, "s1", 24);
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenNthCalledWith(2, "get_whatsapp_operations_metrics", {
      p_store_id: "s1",
    });
    expect(res.error).toBeNull();
    expect(res.data?.queue?.pending).toBe(2);
  });

  it("propagates authorization/tenant errors without swallowing them", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { code: "P0001", message: "store access denied" },
    });
    const res = await callWhatsAppOperationsMetricsRpc({ rpc }, "s1", 24);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(res.error?.message).toBe("store access denied");
  });
});
