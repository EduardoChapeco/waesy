import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/workspace/design-system")({
  head: () => ({
    meta: [{ title: "Sistema de Design | Admin Master" }],
  }),
  beforeLoad: async () => {
    throw redirect({ to: "/admin-master/marca" });
  },
  component: () => null,
});
