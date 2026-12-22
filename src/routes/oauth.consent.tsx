import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { getBrowserClient } from "@/lib/supabase";
import { getChatGptMcpConsentContext } from "@/services/chatgpt-mcp-grants.functions";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";

export const Route = createFileRoute("/oauth/consent")({
  validateSearch: (s: Record<string, unknown>) => ({
    authorization_id: typeof s.authorization_id === "string" ? s.authorization_id : "",
  }),
  component: ConsentPage,
});

function sameCallback(value: string, expected: string) {
  try {
    const got = new URL(value),
      want = new URL(expected);
    return (
      got.origin === want.origin &&
      got.pathname === want.pathname &&
      !got.username &&
      !got.password &&
      !got.hash
    );
  } catch {
    return false;
  }
}
function ConsentPage() {
  const { authorization_id: id } = Route.useSearch();
  const [status, setStatus] = useState<"loading" | "login" | "ready" | "unavailable">("loading");
  const [context, setContext] = useState<Extract<
    Awaited<ReturnType<typeof getChatGptMcpConsentContext>>,
    { status: "ready" }
  > | null>(null);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!id || id.length > 512) {
        setStatus("unavailable");
        return;
      }
      try {
        const ctx = await getChatGptMcpConsentContext();
        if (cancelled) return;
        if (ctx.status !== "ready") {
          setStatus(ctx.status);
          return;
        }
        const { data, error } = await getBrowserClient().auth.oauth.getAuthorizationDetails(id);
        if (cancelled) return;
        if (error || !data) {
          setStatus("unavailable");
          return;
        }
        if ("redirect_url" in data) {
          if (sameCallback(data.redirect_url, ctx.callback)) {
            window.location.assign(data.redirect_url);
            return;
          }
          setStatus("unavailable");
          return;
        }
        if (
          data.client.id !== ctx.clientId ||
          data.user.id !== ctx.userId ||
          !sameCallback(data.redirect_uri, ctx.callback)
        ) {
          setStatus("unavailable");
          return;
        }
        setContext(ctx);
        setStatus("ready");
      } catch {
        if (!cancelled) setStatus("unavailable");
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [id]);
  const decide = async (allow: boolean) => {
    if (!context || pending) return;
    setPending(true);
    try {
      const api = getBrowserClient().auth.oauth;
      const response = allow
        ? await api.approveAuthorization(id, { skipBrowserRedirect: true })
        : await api.denyAuthorization(id, { skipBrowserRedirect: true });
      if (
        response.error ||
        !response.data ||
        !sameCallback(response.data.redirect_url, context.callback)
      )
        throw new Error("invalid");
      window.location.assign(response.data.redirect_url);
    } catch {
      setStatus("unavailable");
      setPending(false);
    }
  };
  return (
    <main className="mx-auto max-w-lg p-4">
      <Card>
        <CardHeader>
          <CardTitle>Conectar o ChatGPT</CardTitle>
          <CardDescription>
            Autorize somente as empresas e níveis já liberados no Waesy.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {status === "loading" && <p role="status">Verificando solicitação…</p>}
          {status === "login" && (
            <Button asChild className="h-11 min-h-11 focus-visible:ring-2">
              <Link
                to="/entrar"
                search={{ returnUrl: `/oauth/consent?authorization_id=${encodeURIComponent(id)}` }}
              >
                Entrar no Waesy
              </Link>
            </Button>
          )}
          {status === "unavailable" && (
            <p role="alert">
              Solicitação inválida ou acesso não concedido. Consulte o administrador da sua empresa.
            </p>
          )}
          {status === "ready" && context && (
            <>
              <ul className="space-y-2">
                {context.workspaces.map((w, i) => (
                  <li key={i} className="text-sm">
                    {w.name} —{" "}
                    {w.access === "read"
                      ? "Leitura"
                      : w.access === "operations"
                        ? "Operações"
                        : "Execução completa"}
                  </li>
                ))}
              </ul>
              <p className="text-sm text-muted-foreground">
                O plano, a equipe e a concessão são verificados a cada chamada. Você pode solicitar
                revogação a qualquer momento.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button className="h-11 min-h-11 focus-visible:ring-2" disabled={pending} onClick={() => void decide(true)}>
                  Autorizar
                </Button>
                <Button variant="outline" className="h-11 min-h-11 focus-visible:ring-2" disabled={pending} onClick={() => void decide(false)}>
                  Negar
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
