import { createFileRoute } from "@tanstack/react-router";
import { getProfile } from "@/services/auth.functions";
import { UserProfileEditor } from "@/components/profile/user-profile-editor";

export const Route = createFileRoute("/_store/conta/perfil")({
  head: () => ({ meta: [{ title: "Meu Perfil | Waesy" }] }),
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({
    tab: typeof search.tab === "string" ? search.tab : undefined,
  }),
  loader: async () => {
    try {
      const res = await getProfile().catch(() => null);
      return { profile: res || {} };
    } catch {
      return { profile: {} };
    }
  },
  component: ProfileCivilPage,
});

function ProfileCivilPage() {
  const { profile } = (Route.useLoaderData() as any) || {};
  const search = (Route.useSearch() as { tab?: string }) || {};

  return (
    <UserProfileEditor
      mode="civil"
      profile={profile || {}}
      initialTab={search?.tab}
    />
  );
}
