export function formatBrDate(iso?: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("pt-BR");
  } catch {
    return "—";
  }
}

export function translateInvoiceStatus(status?: string | null): {
  label: string;
  variant: "secondary" | "destructive" | "outline";
} {
  switch (String(status || "").toLowerCase()) {
    case "paid":
      return { label: "Paga", variant: "secondary" };
    case "overdue":
      return { label: "Vencida", variant: "destructive" };
    case "failed":
      return { label: "Falhou", variant: "destructive" };
    case "cancelled":
    case "canceled":
      return { label: "Cancelada", variant: "outline" };
    case "pending":
    default:
      return { label: "Em Aberto", variant: "outline" };
  }
}

export function translateSubscriptionStatus(status?: string | null, isExempt?: boolean): string {
  if (isExempt) return "Licença Master";
  switch (String(status || "").toLowerCase()) {
    case "active":
      return "Ativo";
    case "trialing":
    case "trial_active":
      return "Período de Teste";
    case "trial_expiring_soon":
      return "Trial Encerrando";
    case "trial_grace":
      return "Trial Expirado (Carência)";
    case "trial_expired":
      return "Trial Expirado";
    case "past_due":
    case "past_due_grace":
    case "past_due_blocked":
      return "Pagamento Pendente";
    case "canceled":
    case "cancelled":
      return "Cancelado";
    default:
      return "Ativo";
  }
}
