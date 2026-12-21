/**
 * form-routing-panel.tsx — Destinos múltiplos configuráveis pelo criador
 * (CRM + coluna Kanban, Inbox de Tarefas, Onboarding Comercial, Lista Especial e Webhook).
 */

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { RoutingConfig } from "../schemas";

interface FormRoutingPanelProps {
  routing: RoutingConfig;
  onChange: (next: RoutingConfig) => void;
}

export function FormRoutingPanel({ routing, onChange }: FormRoutingPanelProps) {
  const patch = (partial: Partial<RoutingConfig>) => onChange({ ...routing, ...partial });

  return (
    <div className="space-y-4">
      <div>
        <h4 className="text-sm font-semibold text-foreground">
          Multi-Roteamento de Respostas
        </h4>
        <p className="text-xs text-muted-foreground">
          Escolha simultaneamente em quais módulos cada resposta deve entrar automaticamente.
        </p>
      </div>

      <div className="divide-y divide-border/50 rounded-xl bg-muted/20">
        {/* CRM Kanban */}
        <div className="p-4 space-y-3">
          <label className="flex items-center gap-3 cursor-pointer min-h-11">
            <input
              type="checkbox"
              checked={routing.crm_enabled}
              onChange={(e) => patch({ crm_enabled: e.target.checked })}
              className="size-4 accent-primary rounded"
            />
            <div>
              <span className="text-xs font-semibold text-foreground block">
                Enviar para CRM (Leads & Kanban)
              </span>
              <span className="text-xs text-muted-foreground">
                Cria ou atualiza o lead deduplicado por telefone/e-mail.
              </span>
            </div>
          </label>
          {routing.crm_enabled && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pl-7">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Coluna / Estágio inicial</Label>
                <Input
                  value={routing.crm_stage_id || ""}
                  onChange={(e) => patch({ crm_stage_id: e.target.value || null })}
                  placeholder="Ex: novo, qualificacao (vazio = padrão)"
                  className="h-11 sm:h-9 text-xs rounded-lg bg-background"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Tags automáticas (vírgula)</Label>
                <Input
                  value={(routing.crm_tags || []).join(", ")}
                  onChange={(e) =>
                    patch({
                      crm_tags: e.target.value
                        .split(",")
                        .map((t) => t.trim())
                        .filter(Boolean),
                    })
                  }
                  placeholder="Ex: meta-ads, alta-intencao"
                  className="h-11 sm:h-9 text-xs rounded-lg bg-background"
                />
              </div>
            </div>
          )}
        </div>

        {/* Inbox de Tarefas */}
        <div className="p-4 space-y-3">
          <label className="flex items-center gap-3 cursor-pointer min-h-11">
            <input
              type="checkbox"
              checked={routing.task_inbox_enabled}
              onChange={(e) => patch({ task_inbox_enabled: e.target.checked })}
              className="size-4 accent-primary rounded"
            />
            <div>
              <span className="text-xs font-semibold text-foreground block">
                Enviar para Inbox de Tarefas (Kanban Operacional)
              </span>
              <span className="text-xs text-muted-foreground">
                Abre um card de atendimento vinculado à submissão.
              </span>
            </div>
          </label>
          {routing.task_inbox_enabled && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pl-7">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Coluna Kanban</Label>
                <Input
                  value={routing.task_column_id || "todo"}
                  onChange={(e) => patch({ task_column_id: e.target.value || "todo" })}
                  placeholder="todo"
                  className="h-11 sm:h-9 text-xs rounded-lg bg-background"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Prioridade inicial</Label>
                <select
                  value={routing.task_priority || "medium"}
                  onChange={(e) =>
                    patch({ task_priority: e.target.value as RoutingConfig["task_priority"] })
                  }
                  className="w-full h-11 sm:h-9 px-3 text-xs rounded-lg border border-input bg-background text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <option value="low">Baixa</option>
                  <option value="medium">Média</option>
                  <option value="high">Alta</option>
                  <option value="urgent">Urgente</option>
                </select>
              </div>
            </div>
          )}
        </div>

        {/* Onboarding Comercial */}
        <div className="p-4 space-y-3">
          <label className="flex items-center gap-3 cursor-pointer min-h-11">
            <input
              type="checkbox"
              checked={routing.onboarding_enabled}
              onChange={(e) => patch({ onboarding_enabled: e.target.checked })}
              className="size-4 accent-primary rounded"
            />
            <div>
              <span className="text-xs font-semibold text-foreground block">
                Vincular ao Onboarding Comercial
              </span>
              <span className="text-xs text-muted-foreground">
                Usa as respostas para pré-preencher o cadastro ou briefing de entrada.
              </span>
            </div>
          </label>
          {routing.onboarding_enabled && (
            <div className="pl-7 max-w-sm space-y-1">
              <Label className="text-xs text-muted-foreground">Chave do fluxo de onboarding</Label>
              <Input
                value={routing.onboarding_flow_key || ""}
                onChange={(e) => patch({ onboarding_flow_key: e.target.value || null })}
                placeholder="Ex: comercial_b2b"
                className="h-11 sm:h-9 text-xs rounded-lg bg-background"
              />
            </div>
          )}
        </div>

        {/* Lista Especial + Webhook */}
        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <Label className="text-xs font-semibold text-foreground">
              Nome da Lista Especial de Respostas
            </Label>
            <Input
              value={routing.response_list_name || ""}
              onChange={(e) => patch({ response_list_name: e.target.value || null })}
              placeholder="Ex: Lista VIP Cancun 2026"
              className="h-11 sm:h-9 text-xs rounded-lg bg-background"
            />
            <span className="text-xs text-muted-foreground">
              Identifica a visão planilha/lista dedicada na aba Respostas.
            </span>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold text-foreground">
              Webhook Externo (opcional)
            </Label>
            <Input
              type="url"
              value={routing.webhook_url || ""}
              onChange={(e) => patch({ webhook_url: e.target.value || null })}
              placeholder="https://hooks.seusistema.com/leads"
              className="h-11 sm:h-9 text-xs rounded-lg bg-background"
            />
            <span className="text-xs text-muted-foreground">
              Dispara POST JSON com respostas, score e atribuição.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
