import { describe, expect, it, vi } from "vitest";
import { sanitizePostgrestFilterValue } from "@/lib/postgrest-sanitize";
import { confirmActionToast } from "@/lib/ui/confirm-action";
import { toast } from "sonner";

vi.mock("sonner", () => ({
  toast: vi.fn(),
}));

describe("Systemic Forensic Regression Suite (DEC-668)", () => {
  describe("sanitizePostgrestFilterValue", () => {
    it("strips PostgREST .or() filter injection metacharacters", () => {
      const malicious = "foo,id.neq.0,role.eq.(admin)%*\\'\"`";
      const sanitized = sanitizePostgrestFilterValue(malicious);
      expect(sanitized).not.toContain(",");
      expect(sanitized).not.toContain("(");
      expect(sanitized).not.toContain(")");
      expect(sanitized).not.toContain("%");
      expect(sanitized).not.toContain("*");
      expect(sanitized).not.toContain("'");
      expect(sanitized).not.toContain('"');
      expect(sanitized).not.toContain("`");
      expect(sanitized).not.toContain("\\");
      expect(sanitized).toBe("foo id.neq.0 role.eq. admin");
    });

    it("handles null, undefined, and enforces maxLength", () => {
      expect(sanitizePostgrestFilterValue(null)).toBe("");
      expect(sanitizePostgrestFilterValue(undefined)).toBe("");
      expect(sanitizePostgrestFilterValue("a".repeat(200), 50).length).toBe(50);
    });

    it("preserves normal Portuguese search strings", () => {
      expect(sanitizePostgrestFilterValue("  São Miguel do Oeste  ")).toBe("São Miguel do Oeste");
    });
  });

  describe("confirmActionToast (B.8 non-blocking confirmation)", () => {
    it("dispatches a Sonner toast with Confirmar/Cancelar actions and runs callback on confirm", () => {
      const onConfirm = vi.fn();
      confirmActionToast("Confirmar exclusão?", onConfirm);

      expect(toast).toHaveBeenCalledTimes(1);
      const [msg, opts] = (toast as any).mock.calls[0];
      expect(msg).toBe("Confirmar exclusão?");
      expect(opts.action.label).toBe("Confirmar");
      expect(opts.cancel.label).toBe("Cancelar");

      opts.action.onClick();
      expect(onConfirm).toHaveBeenCalledTimes(1);
    });
  });
});
