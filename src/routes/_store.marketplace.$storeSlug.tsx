import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_store/marketplace/$storeSlug")({
  loader: ({ params }) => {
    try {
      throw redirect({
        to: "/loja/$slug",
        params: { slug: params.storeSlug || "" },
      });
    } catch (err) {
      if (err && typeof err === "object" && ("to" in err || "status" in err)) {
        throw err;
      }
      return null;
    }
  },
  component: () => null,
});
