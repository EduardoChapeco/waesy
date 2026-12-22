/**
 * lead-form-fields-editor.tsx — Editor dinâmico de campos com chaves estáveis,
 * reordenação, duplicação, todos os 13 tipos e ramificação por opção.
 */

import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createClientId,
  slugifyKey,
  type BuilderFieldDraft,
  type LeadFormFieldType,
} from "../types";

interface LeadFormFieldsEditorProps {
  fields: BuilderFieldDraft[];
  onChange: (next: BuilderFieldDraft[]) => void;
}

const FIELD_TYPE_OPTIONS: Array<{ value: LeadFormFieldType; label: string }> = [
  { value: "text", label: "Texto Curto" },
  { value: "textarea", label: "Texto Longo" },
  { value: "phone", label: "Telefone / WhatsApp" },
  { value: "email", label: "E-mail" },
  { value: "cpf", label: "CPF" },
  { value: "cep", label: "CEP" },
  { value: "address", label: "Endereço Completo" },
  { value: "select", label: "Seleção (Dropdown)" },
  { value: "radio", label: "Escolha Única (Cards)" },
  { value: "checkbox", label: "Confirmação (Sim/Não)" },
  { value: "currency", label: "Moeda (R$)" },
  { value: "date", label: "Data" },
  { value: "number", label: "Número" },
];

const OPTION_FIELD_TYPES = new Set<LeadFormFieldType>(["select", "radio"]);

export function LeadFormFieldsEditor({ fields, onChange }: LeadFormFieldsEditorProps) {
  const maxStep = Math.max(
    5,
    ...fields.map((f) => f.step_index || 1),
  );
  const stepOptions = Array.from({ length: maxStep }, (_, i) => i + 1);

  const handleAddField = () => {
    const nextKey = `campo_${fields.length + 1}_${Math.random().toString(36).slice(2, 5)}`;
    onChange([
      ...fields,
      {
        clientId: createClientId("fld"),
        field_key: nextKey,
        field_type: "text",
        label: "Nova Pergunta",
        placeholder: "",
        helper_text: "",
        is_required: false,
        step_index: fields.length > 0 ? fields[fields.length - 1].step_index || 1 : 1,
        skip_to_step: null,
        options: [],
      },
    ]);
  };

  const updateField = (clientId: string, patch: Partial<BuilderFieldDraft>) => {
    onChange(fields.map((f) => (f.clientId === clientId ? { ...f, ...patch } : f)));
  };

  const moveField = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= fields.length) return;
    const copy = [...fields];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    onChange(copy);
  };

  const duplicateField = (index: number) => {
    const src = fields[index];
    const clone: BuilderFieldDraft = {
      ...src,
      id: undefined,
      clientId: createClientId("fld"),
      field_key: `${slugifyKey(src.field_key)}_copia_${Math.random().toString(36).slice(2, 5)}`,
      label: `${src.label} (cópia)`,
      options: (src.options || []).map((o) => ({
        ...o,
        clientId: createClientId("opt"),
      })),
    };
    const copy = [...fields];
    copy.splice(index + 1, 0, clone);
    onChange(copy);
  };

  const removeField = (clientId: string) => {
    onChange(fields.filter((f) => f.clientId !== clientId));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-semibold text-foreground">Campos do Formulário</h4>
          <p className="text-xs text-muted-foreground">
            Nome e WhatsApp são coletados obrigatoriamente por padrão.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleAddField}
          className="rounded-lg h-11 min-h-11 px-4 text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <Plus className="w-4 h-4" />
          <span>Adicionar Campo</span>
        </Button>
      </div>

      {fields.length === 0 ? (
        <div className="py-10 px-4 text-center rounded-xl bg-muted/30">
          <p className="text-sm font-medium text-foreground">Nenhum campo customizado</p>
          <p className="text-xs text-muted-foreground mt-1">
            Adicione perguntas ou aplique um modelo pronto no topo.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-border/60 rounded-xl bg-card border border-border/60">
          {fields.map((field, idx) => (
            <div key={field.clientId} className="p-4 sm:p-5 space-y-4">
              {/* Linha principal: Rótulo + Tipo + Ações */}
              <div className="flex flex-col lg:flex-row lg:items-center gap-2">
                <span className="text-xs font-mono text-muted-foreground w-6 shrink-0">
                  {idx + 1}.
                </span>
                <Input
                  value={field.label}
                  onChange={(e) => updateField(field.clientId, { label: e.target.value })}
                  placeholder="Rótulo da pergunta..."
                  className="h-11 min-h-11 text-sm rounded-lg font-medium flex-1"
                />
                <select
                  value={field.field_type}
                  onChange={(e) =>
                    updateField(field.clientId, {
                      field_type: e.target.value as LeadFormFieldType,
                    })
                  }
                  aria-label="Tipo de campo"
                  className="h-11 min-h-11 px-3 text-xs rounded-lg border border-input bg-background text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  {FIELD_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-1 self-end lg:self-center">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => moveField(idx, -1)}
                    disabled={idx === 0}
                    aria-label="Mover campo para cima"
                    className="size-11 min-h-11 min-w-11 sm:size-9 sm:min-h-0 sm:min-w-0 rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => moveField(idx, 1)}
                    disabled={idx === fields.length - 1}
                    aria-label="Mover campo para baixo"
                    className="size-11 min-h-11 min-w-11 sm:size-9 sm:min-h-0 sm:min-w-0 rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => duplicateField(idx)}
                    aria-label="Duplicar campo"
                    className="size-11 min-h-11 min-w-11 sm:size-9 sm:min-h-0 sm:min-w-0 rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <Copy className="w-4 h-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => removeField(field.clientId)}
                    aria-label="Remover campo"
                    className="size-11 min-h-11 min-w-11 sm:size-9 sm:min-h-0 sm:min-w-0 rounded-lg text-muted-foreground hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>

              {/* Placeholder, Texto de Ajuda e Chave Interna */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Placeholder</Label>
                  <Input
                    value={field.placeholder || ""}
                    onChange={(e) => updateField(field.clientId, { placeholder: e.target.value })}
                    placeholder="Texto de exemplo..."
                    className="h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Texto de ajuda</Label>
                  <Input
                    value={field.helper_text || ""}
                    onChange={(e) => updateField(field.clientId, { helper_text: e.target.value })}
                    placeholder="Orientação abaixo do campo"
                    className="h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Chave interna (key)</Label>
                  <Input
                    value={field.field_key}
                    onChange={(e) =>
                      updateField(field.clientId, { field_key: slugifyKey(e.target.value, field.field_key) })
                    }
                    className="h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs font-mono rounded-lg"
                  />
                </div>
              </div>

              {/* Etapas e Ramificação */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Etapa do Assistente</Label>
                  <select
                    value={field.step_index || 1}
                    onChange={(e) =>
                      updateField(field.clientId, { step_index: parseInt(e.target.value, 10) || 1 })
                    }
                    className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 text-xs rounded-lg border border-input bg-background text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    {stepOptions.map((step) => (
                      <option key={step} value={step}>
                        Etapa {step}{step === 1 ? " (Início)" : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Pular para Etapa</Label>
                  <select
                    value={field.skip_to_step ?? ""}
                    onChange={(e) =>
                      updateField(field.clientId, {
                        skip_to_step: e.target.value ? parseInt(e.target.value, 10) : null,
                      })
                    }
                    className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 text-xs rounded-lg border border-input bg-background text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <option value="">Fluxo sequencial</option>
                    {stepOptions.map((step) => (
                      <option key={step} value={step}>
                        Ir para Etapa {step}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex items-center gap-2 h-11 sm:h-9 px-3 rounded-lg bg-muted/40 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={field.is_required}
                    onChange={(e) => updateField(field.clientId, { is_required: e.target.checked })}
                    className="size-4 accent-primary rounded"
                  />
                  <span className="text-xs font-medium text-foreground">Obrigatório</span>
                </label>
              </div>

              {/* Editor de Opções (Select / Radio) sem borda aninhada (DL-31) */}
              {OPTION_FIELD_TYPES.has(field.field_type) && (
                <div className="p-3 rounded-lg bg-muted/30 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">
                      Opções de Escolha ({field.options.length})
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        const nextOpts = [
                          ...field.options,
                          {
                            clientId: createClientId("opt"),
                            label: `Opção ${field.options.length + 1}`,
                            value: `opt_${Date.now()}`,
                            skip_to_step: null,
                            submit_on_select: false,
                          },
                        ];
                        updateField(field.clientId, { options: nextOpts });
                      }}
                      className="h-11 text-xs text-primary px-3 rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      + Adicionar Opção
                    </Button>
                  </div>

                  <div className="space-y-2">
                    {field.options.map((opt) => (
                      <div
                        key={opt.clientId}
                        className="flex flex-col sm:flex-row sm:items-center gap-2"
                      >
                        <Input
                          value={opt.label}
                          onChange={(e) => {
                            const val = e.target.value;
                            updateField(field.clientId, {
                              options: field.options.map((o) =>
                                o.clientId === opt.clientId ? { ...o, label: val } : o,
                              ),
                            });
                          }}
                          placeholder="Texto da opção..."
                          className="h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs rounded-lg flex-1 bg-background"
                        />
                        <select
                          value={opt.skip_to_step ?? ""}
                          onChange={(e) => {
                            const nextStep = e.target.value ? parseInt(e.target.value, 10) : null;
                            updateField(field.clientId, {
                              options: field.options.map((o) =>
                                o.clientId === opt.clientId ? { ...o, skip_to_step: nextStep } : o,
                              ),
                            });
                          }}
                          aria-label="Pular para etapa ao selecionar"
                          className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-2 text-xs rounded-lg border border-input bg-background text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                        >
                          <option value="">Etapa padrão</option>
                          {stepOptions.map((step) => (
                            <option key={step} value={step}>
                              Ir para Etapa {step}
                            </option>
                          ))}
                        </select>
                        <label className="flex items-center gap-2 h-11 sm:h-9 px-2 text-xs text-muted-foreground whitespace-nowrap cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(opt.submit_on_select)}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              updateField(field.clientId, {
                                options: field.options.map((o) =>
                                  o.clientId === opt.clientId
                                    ? { ...o, submit_on_select: checked }
                                    : o,
                                ),
                              });
                            }}
                            className="size-4 accent-primary rounded"
                          />
                          <span>Enviar ao clicar</span>
                        </label>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() =>
                            updateField(field.clientId, {
                              options: field.options.filter((o) => o.clientId !== opt.clientId),
                            })
                          }
                          aria-label="Remover opção"
                          className="size-11 min-h-11 min-w-11 sm:size-9 sm:min-h-0 sm:min-w-0 text-muted-foreground hover:text-destructive rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
