import { createFileRoute } from "@tanstack/react-router";
import {
  getProfile,
  getUserRegisteredDevices,
  getUserSecurityAuditLogs,
} from "@/services/auth.functions";
import { UserProfileEditor } from "@/components/profile/user-profile-editor";

export const Route = createFileRoute("/workspace/perfil")({
  head: () => ({ meta: [{ title: "Meu Perfil | Workspace" }] }),
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({
    tab: typeof search.tab === "string" ? search.tab : undefined,
  }),
  loader: async () => {
    try {
      const [profile, devices, auditLogs] = await Promise.all([
        getProfile().catch(() => null),
        getUserRegisteredDevices().catch(() => []),
        getUserSecurityAuditLogs().catch(() => []),
      ]);
      return {
        profile: profile || {},
        devices: devices || [],
        auditLogs: auditLogs || [],
      };
    } catch {
      return { profile: {}, devices: [], auditLogs: [] };
    }
  },
  component: WorkspaceProfilePage,
});

function WorkspaceProfilePage() {
  const { profile, devices, auditLogs } = (Route.useLoaderData() as any) || {};
  const search = (Route.useSearch() as { tab?: string }) || {};

  return (
    <UserProfileEditor
      mode="workspace"
      profile={profile || {}}
      initialTab={search?.tab}
      initialDevices={devices || []}
      initialAuditLogs={auditLogs || []}
    />
  );
}
