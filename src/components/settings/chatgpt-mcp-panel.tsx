import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import {
  getChatGptMcpGrantOverview,
  setChatGptMcpGrant,
  revokeChatGptMcpGrant,
} from "@/services/chatgpt-mcp-grants.functions";
import { MCP_ACCESS_RANK, type McpAccessLevel } from "@/lib/ai/mcp-chatgpt-policy";
const labels: Record<McpAccessLevel, string> = {
  none: "Sem acesso",
  read: "Leitura",
  operations: "Operações",
  full: "Execução completa",
};

export function ChatGptMcpPanel({ storeId, userId }: { storeId: string; userId: string }) {
  const queryClient = useQueryClient();
  const overview = useQuery({
    queryKey: ["chatgpt-mcp-grants", storeId, userId],
    queryFn: () => getChatGptMcpGrantOverview({ data: { storeId } }),
    retry: false,
  });
  const [profileId, setProfileId] = useState("");
  const [level, setLevel] = useState<"read" | "operations" | "full">("read");
  const [busy, setBusy] = useState(false);
  const data = overview.data;
  const options = (["read", "operations", "full"] as const).filter(
    (l) => data && MCP_ACCESS_RANK[l] <= MCP_ACCESS_RANK[data.maximum],
  );
  const change = async (revoke = false, target = profileId) => {
    if (!target || busy) return;
    setBusy(true);
    try {
      if (revoke) await revokeChatGptMcpGrant({ data: { storeId, profileId: target } });
      else await setChatGptMcpGrant({ data: { storeId, profileId: target, level, days: 30 } });
      await queryClient.invalidateQueries({ queryKey: ["chatgpt-mcp-grants", storeId, userId] });
      toast.success(revoke ? "Acesso revogado" : "Acesso concedido por 30 dias");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Falha ao atualizar acesso");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Waesy no ChatGPT</CardTitle>
        <CardDescription>Controle o acesso do plugin MCP por plano e colaborador.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {overview.isPending && (
          <p role="status" className="text-sm text-muted-foreground">
            Carregando permissões…
          </p>
        )}
        {overview.isError && (
          <p role="alert" className="text-sm text-muted-foreground">
            Gerenciamento indisponível para este perfil ou empresa.
          </p>
        )}
        {data && (
          <>
            <p className="text-sm">
              Nível do plano: <strong>{labels[data.maximum]}</strong>
            </p>
            {!data.configured ? (
              <p className="text-sm text-muted-foreground">Integração OAuth não habilitada.</p>
            ) : (
              <>
                <p className="break-all text-sm text-muted-foreground">{data.resource}</p>
                {options.length > 0 && data.members.length > 0 && (
                  <div className="space-y-3">
                    <Label htmlFor="mcp-member">Colaborador</Label>
                    <Select value={profileId} onValueChange={setProfileId}>
                      <SelectTrigger id="mcp-member" className="h-11 min-h-11 focus-visible:ring-2">
                        <SelectValue placeholder="Selecione" />
                      </SelectTrigger>
                      <SelectContent>
                        {data.members.map((m) => (
                          <SelectItem key={m.id} value={m.id}>
                            {m.name} ({m.role})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Label htmlFor="mcp-level">Nível máximo</Label>
                    <Select value={level} onValueChange={(v) => setLevel(v as typeof level)}>
                      <SelectTrigger id="mcp-level" className="h-11 min-h-11 focus-visible:ring-2">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {options.map((l) => (
                          <SelectItem key={l} value={l}>
                            {labels[l]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      className="h-11 min-h-11 focus-visible:ring-2"
                      disabled={!profileId || busy || !options.includes(level)}
                      onClick={() => void change()}
                    >
                      Conceder por 30 dias
                    </Button>
                  </div>
                )}
                <div className="space-y-2">
                  <p className="text-sm font-medium">Concessões ativas</p>
                  {data.grants.filter((g) => g.active && Date.parse(g.expiresAt) > Date.now())
                    .length === 0 && (
                    <p className="text-sm text-muted-foreground">Nenhum acesso concedido.</p>
                  )}
                  {data.grants
                    .filter((g) => g.active && Date.parse(g.expiresAt) > Date.now())
                    .map((g) => (
                      <div
                        key={g.profileId}
                        className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-2"
                      >
                        <div className="min-w-0">
                          <p className="break-all text-sm font-medium">
                            {data.members.find((m) => m.id === g.profileId)?.name || g.profileId}
                          </p>
                          <p className="text-sm text-muted-foreground">{labels[g.level]}</p>
                        </div>
                        <Button
                          variant="outline"
                          className="h-11 min-h-11 focus-visible:ring-2"
                          disabled={busy}
                          onClick={() => void change(true, g.profileId)}
                        >
                          Revogar
                        </Button>
                      </div>
                    ))}
                </div>
              </>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
