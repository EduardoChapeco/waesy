/**
 * Reconsulta o progresso de onboarding da empresa ativa e notifica o layout
 * (`workspace.tsx`) via evento `waesy:store-onboarding-updated` para atualizar
 * imediatamente o indicador na barra lateral/topo sem exigir reload.
 */
export async function notifyOnboardingProgressUpdated(
  fallbackStoreId?: string | null,
): Promise<void> {
  if (typeof window === "undefined") return;
  const { getOnboardingStatus } = await import("@/services/onboarding.functions");
  const status = await getOnboardingStatus().catch(() => null);
  if (!status) return;
  const progressPct = Number(status.progressPercentage ?? 0);
  window.dispatchEvent(
    new CustomEvent("waesy:store-onboarding-updated", {
      detail: {
        storeId: status.storeId || fallbackStoreId || undefined,
        onboardingCompleted: Boolean(status.onboardingCompleted || progressPct >= 100),
        onboardingProgress: progressPct,
      },
    }),
  );
}
