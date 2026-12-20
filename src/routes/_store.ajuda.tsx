import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_store/ajuda")({
  beforeLoad: () => {
    throw redirect({ to: "/faq" });
  },
  component: () => null,
});
