import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  KeyRound,
  Loader2,
  Pause,
  Pencil,
  Plane,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Wifi,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  deleteTravelGdsIntegrationFn,
  listTravelGdsIntegrationsFn,
  saveTravelGdsIntegrationFn,
  testTravelGdsIntegrationFn,
  toggleTravelGdsIntegrationStatusFn,
  type TravelGdsIntegrationStatusItem,
  type TravelGdsProviderCode,
} from "@/services/travel-gds-workbench.functions";
import { cn } from "@/lib/utils";
import {
  buildTravelGdsDiagnosticHint,
  type TravelGdsDiagnosticHint,
} from "@/lib/travel/gds-diagnostics";

interface ProviderFormState {
  displayName: string;
  baseUrl: string;
  username: string;
  secretToken: string;
  agencyCode: string;
  clientCode: string;
  authMode: "infotravel_v1" | "bearer" | "api_key";
  apiKeyHeader: string;
  environment: "production" | "homologation";
  isActive: boolean;
}

const OPERATOR_QUICK_SUGGESTIONS: Array<{
  name: string;
  slug: string;
  engine: "infotravel_v1" | "wooba";
  defaultBaseUrl: string;
}> = [
  { name: "Orinter Tour", slug: "orinter", engine: "infotravel_v1", defaultBaseUrl: "https://api.orinter.com.br" },
  { name: "Incomum Viagens", slug: "incomum", engine: "infotravel_v1", defaultBaseUrl: "https://api.incomumviagens.com.br" },
  { name: "FRT Operadora", slug: "frt", engine: "infotravel_v1", defaultBaseUrl: "https://api.frt.com.br" },
  { name: "Cativa Operadora", slug: "cativa", engine: "infotravel_v1", defaultBaseUrl: "https://api.cativaoperadora.com.br" },
  { name: "Confiança Turismo", slug: "confianca", engine: "infotravel_v1", defaultBaseUrl: "https://api.confiancaturismo.com.br" },
  { name: "Sakura Consolidadora", slug: "sakura", engine: "infotravel_v1", defaultBaseUrl: "https://api.sakuratur.com.br" },
  { name: "BRT Operadora", slug: "brt", engine: "infotravel_v1", defaultBaseUrl: "https://api.grupobrt.com.br" },
  { name: "Wooba Travellink", slug: "wooba", engine: "wooba", defaultBaseUrl: "https://api.wooba.com.br" },
];

function buildInitialForm(existing: TravelGdsIntegrationStatusItem): ProviderFormState {
  const existingAuth = existing.authMode;
  const resolvedAuth: ProviderFormState["authMode"] =
    existingAuth === "bearer" || existingAuth === "api_key"
      ? existingAuth
      : "infotravel_v1";

  return {
    displayName: existing.displayName || existing.providerCode,
    baseUrl: existing.baseUrl || (existing.providerCode === "wooba" ? "https://api.wooba.com.br" : "https://api.infotravel.com.br"),
    username: existing.username || "",
    secretToken: "",
    agencyCode: existing.agencyCode || "",
    clientCode: existing.clientCode || "",
    authMode: resolvedAuth,
    apiKeyHeader: "x-api-key",
    environment: existing.environment === "homologation" ? "homologation" : "production",
    isActive: existing.isActive,
  };
}

function formatLastTested(iso?: string | null): string {
  if (!iso) return "Não testado";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Não testado";
  return date.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function TravelGdsConnectorsPanel({
  initialItems = [],
  selfLoad = false,
  onRefresh,
}: {
  initialItems?: TravelGdsIntegrationStatusItem[];
  selfLoad?: boolean;
  onRefresh?: () => void;
}) {
  // Exibe estritamente integrações realmente configuradas (zero grade vazia hardcoded)
  const [items, setItems] = useState<TravelGdsIntegrationStatusItem[]>(() =>
    initialItems.filter((i) => i.hasSecretConfigured || Boolean(i.baseUrl)),
  );
  const [isLoadingList, setIsLoadingList] = useState(selfLoad && initialItems.length === 0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editingCode, setEditingCode] = useState<string | null>(null);

  // Modal 2-Etapas: "+ Nova Integração"
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState<1 | 2>(1);
  const [newEngine, setNewEngine] = useState<"infotravel_v1" | "wooba">("infotravel_v1");
  const [newAuthMode, setNewAuthMode] = useState<"infotravel_v1" | "bearer">("infotravel_v1");
  const [newOperatorName, setNewOperatorName] = useState("");
  const [newSlug, setNewSlug] = useState("");
  const [newBaseUrl, setNewBaseUrl] = useState("https://api.infotravel.com.br");
  const [newClientCode, setNewClientCode] = useState("CLIENT");
  const [newAgencyCode, setNewAgencyCode] = useState("");
  const [newUsername, setNewUsername] = useState("");
  const [newSecret, setNewSecret] = useState("");
  const [newEnvironment, setNewEnvironment] = useState<"production" | "homologation">("production");
  const [savingNew, setSavingNew] = useState(false);

  const [forms, setForms] = useState<Record<string, ProviderFormState>>(() => {
    const map: Record<string, ProviderFormState> = {};
    for (const item of initialItems.filter((i) => i.hasSecretConfigured || Boolean(i.baseUrl))) {
      map[item.providerCode] = buildInitialForm(item);
    }
    return map;
  });
  const [savingCode, setSavingCode] = useState<string | null>(null);
  const [testingCode, setTestingCode] = useState<string | null>(null);
  const [togglingCode, setTogglingCode] = useState<string | null>(null);
  const [deletingCode, setDeletingCode] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<
    Record<
      string,
      {
        ok: boolean;
        latencyMs: number;
        message: string;
        exceptionCode?: string;
        testedAt?: string;
        diagnosticHint?: TravelGdsDiagnosticHint | null;
      }
    >
  >({});

  const hydrateList = useCallback((list: TravelGdsIntegrationStatusItem[]) => {
    const configured = list.filter((i) => i.hasSecretConfigured || Boolean(i.baseUrl));
    setItems(configured);
    setForms((prev) => {
      const next = { ...prev };
      for (const item of configured) {
        next[item.providerCode] = buildInitialForm(item);
      }
      return next;
    });
  }, []);

  const fetchIntegrations = useCallback(async () => {
    setIsLoadingList(true);
    setLoadError(null);
    try {
      const res = await listTravelGdsIntegrationsFn();
      hydrateList(res?.items || []);
    } catch (err: any) {
      setLoadError(err?.message || "Falha ao carregar integrações GDS.");
    } finally {
      setIsLoadingList(false);
    }
  }, [hydrateList]);

  useEffect(() => {
    if (selfLoad) {
      void fetchIntegrations();
    }
  }, [selfLoad, fetchIntegrations]);

  useEffect(() => {
    if (!selfLoad) {
      hydrateList(initialItems);
    }
  }, [initialItems, selfLoad, hydrateList]);

  const resetAddWizard = () => {
    setWizardStep(1);
    setNewEngine("infotravel_v1");
    setNewAuthMode("infotravel_v1");
    setNewOperatorName("");
    setNewSlug("");
    setNewBaseUrl("https://api.infotravel.com.br");
    setNewClientCode("CLIENT");
    setNewAgencyCode("");
    setNewUsername("");
    setNewSecret("");
    setNewEnvironment("production");
  };

  const applySuggestion = (preset: (typeof OPERATOR_QUICK_SUGGESTIONS)[number]) => {
    setNewEngine(preset.engine);
    setNewOperatorName(preset.name);
    setNewSlug(preset.slug);
    setNewBaseUrl(preset.defaultBaseUrl);
    if (preset.engine === "wooba") {
      setNewAuthMode("infotravel_v1");
    }
  };

  const handleSaveNewIntegration = async () => {
    const providerCode =
      newEngine === "wooba"
        ? "wooba"
        : (newSlug || newOperatorName)
            .trim()
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-z0-9_-]+/g, "_")
            .replace(/^_+|_+$/g, "");

    if (!newOperatorName.trim() || providerCode.length < 2) {
      toast.error("Informe o nome da operadora.");
      return;
    }
    if (!newBaseUrl.trim()) {
      toast.error("Informe a URL base (HTTPS) da operadora.");
      return;
    }
    if (newEngine === "wooba" && (!newAgencyCode.trim() || !newUsername.trim())) {
      toast.error("Informe Agency Code e UserName do Wooba Travellink.");
      return;
    }
    if (newEngine === "infotravel_v1" && newAuthMode === "infotravel_v1" && !newUsername.trim()) {
      toast.error("Informe o Username de autenticação InfoTravel v1.");
      return;
    }
    if (!newSecret.trim()) {
      toast.error("Informe a senha ou token de API.");
      return;
    }

    setSavingNew(true);
    try {
      const cleanUrl = newBaseUrl
        .trim()
        .replace(/\/+$/, "")
        .replace(/(?:\/api\/v1)+$/i, "")
        .replace(/\/+$/, "");
      await saveTravelGdsIntegrationFn({
        data: {
          providerCode,
          displayName: newOperatorName.trim(),
          baseUrl: cleanUrl,
          username: newUsername.trim(),
          secretToken: newSecret.trim(),
          clientCode: newEngine === "infotravel_v1" ? newClientCode.trim() : "",
          agencyCode: newAgencyCode.trim(),
          authMode: newEngine === "wooba" ? "infotravel_v1" : newAuthMode,
          environment: newEnvironment,
          isActive: true,
        },
      });
      const newItem: TravelGdsIntegrationStatusItem = {
        providerCode,
        displayName: newOperatorName.trim(),
        engineType: newEngine === "wooba" ? "manual_portal" : "infotravel_v1",
        isActive: true,
        isCustom: true,
        sourceTable: "travel_operator_integrations",
        baseUrl: cleanUrl,
        username: newUsername.trim() || undefined,
        clientCode: newClientCode.trim() || undefined,
        agencyCode: newAgencyCode.trim() || undefined,
        defaultMarkupPercent: 10,
        defaultFixedFeeCents: 0,
        environment: newEnvironment,
        authMode: newEngine === "wooba" ? "infotravel_v1" : newAuthMode,
        hasSecretConfigured: true,
        lastTestOk: null,
        lastTestAt: null,
        lastTestLatencyMs: null,
        lastTestMessage: null,
        lastTestExceptionCode: null,
      };
      setItems((prev) => [...prev.filter((i) => i.providerCode !== providerCode), newItem]);
      setForms((prev) => ({ ...prev, [providerCode]: buildInitialForm(newItem) }));
      setIsAddModalOpen(false);
      resetAddWizard();
      toast.success(`"${newItem.displayName}" conectada no cofre.`);
      onRefresh?.();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao adicionar integração.");
    } finally {
      setSavingNew(false);
    }
  };

  const updateField = <K extends keyof ProviderFormState>(
    code: string,
    key: K,
    value: ProviderFormState[K],
  ) => {
    setForms((prev) => ({
      ...prev,
      [code]: {
        ...prev[code],
        [key]: value,
      },
    }));
  };

  const handleSave = async (code: TravelGdsProviderCode) => {
    const form = forms[code];
    if (!form) return;
    setSavingCode(code);
    try {
      const cleanUrl = form.baseUrl
        .trim()
        .replace(/\/+$/, "")
        .replace(/(?:\/api\/v1)+$/i, "")
        .replace(/\/+$/, "");
      await saveTravelGdsIntegrationFn({
        data: {
          providerCode: code,
          displayName: form.displayName.trim() || undefined,
          baseUrl: cleanUrl,
          username: form.username.trim(),
          secretToken: form.secretToken.trim(),
          agencyCode: form.agencyCode.trim(),
          clientCode: form.clientCode.trim(),
          authMode: form.authMode,
          apiKeyHeader: form.apiKeyHeader.trim() || "x-api-key",
          environment: form.environment,
          isActive: form.isActive,
        },
      });
      toast.success(`Credenciais ${form.displayName || code.toUpperCase()} salvas.`);
      setItems((prev) =>
        prev.map((i) =>
          i.providerCode === code
            ? {
                ...i,
                displayName: form.displayName.trim() || i.displayName,
                baseUrl: cleanUrl,
                username: form.username.trim() || undefined,
                agencyCode: form.agencyCode.trim() || undefined,
                clientCode: form.clientCode.trim() || undefined,
                environment: form.environment,
                authMode: form.authMode,
                isActive: form.isActive,
                hasSecretConfigured: true,
                lastTestOk: null,
                lastTestAt: null,
                lastTestLatencyMs: null,
                lastTestMessage: null,
                lastTestExceptionCode: null,
              }
            : i,
        ),
      );
      setTestResults((prev) => {
        const next = { ...prev };
        delete next[code];
        return next;
      });
      setEditingCode(null);
      onRefresh?.();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar credencial.");
    } finally {
      setSavingCode(null);
    }
  };

  const handleToggleActive = async (item: TravelGdsIntegrationStatusItem) => {
    const code = item.providerCode;
    const nextActive = !item.isActive;
    setTogglingCode(code);
    try {
      await toggleTravelGdsIntegrationStatusFn({
        data: { providerCode: code, isActive: nextActive },
      });
      setItems((prev) =>
        prev.map((i) => (i.providerCode === code ? { ...i, isActive: nextActive } : i)),
      );
      setForms((prev) =>
        prev[code] ? { ...prev, [code]: { ...prev[code], isActive: nextActive } } : prev,
      );
      toast.success(nextActive ? `${item.displayName} ativada.` : `${item.displayName} pausada.`);
      onRefresh?.();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao alterar status.");
    } finally {
      setTogglingCode(null);
    }
  };

  const handleTest = async (code: TravelGdsProviderCode) => {
    setTestingCode(code);
    try {
      const res = await testTravelGdsIntegrationFn({ data: { providerCode: code } });
      const testedAt = new Date().toISOString();
      setTestResults((prev) => ({
        ...prev,
        [code]: {
          ok: res.ok,
          latencyMs: res.latencyMs,
          message: res.message,
          exceptionCode: res.exceptionCode,
          testedAt,
          diagnosticHint: res.diagnosticHint ?? null,
        },
      }));
      setItems((prev) =>
        prev.map((i) =>
          i.providerCode === code
            ? {
                ...i,
                lastTestOk: res.ok,
                lastTestAt: testedAt,
                lastTestLatencyMs: res.latencyMs,
                lastTestMessage: res.message,
                lastTestExceptionCode: res.exceptionCode ?? null,
              }
            : i,
        ),
      );
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
    } catch (err: any) {
      const msg = err?.message || "Erro ao testar conectividade.";
      setTestResults((prev) => ({ ...prev, [code]: { ok: false, latencyMs: 0, message: msg } }));
      toast.error(msg);
    } finally {
      setTestingCode(null);
    }
  };

  const handleDelete = async (code: TravelGdsProviderCode) => {
    setDeletingCode(code);
    try {
      await deleteTravelGdsIntegrationFn({ data: { providerCode: code } });
      toast.success(`Integração ${code.toUpperCase()} removida.`);
      setItems((prev) => prev.filter((i) => i.providerCode !== code));
      if (editingCode === code) setEditingCode(null);
      onRefresh?.();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao remover credencial.");
    } finally {
      setDeletingCode(null);
    }
  };

  const activeCount = items.filter((i) => i.isActive && i.hasSecretConfigured).length;
  const editingItem = editingCode ? items.find((i) => i.providerCode === editingCode) || null : null;
  const editingForm = editingCode && editingItem ? forms[editingCode] || buildInitialForm(editingItem) : null;
  const editingIsWooba = editingCode === "wooba";
  const editingTestRes = editingCode ? testResults[editingCode] : undefined;
  const editingDiagnostic = editingTestRes
    ? {
        ok: editingTestRes.ok,
        message: editingTestRes.message,
        exceptionCode: editingTestRes.exceptionCode,
        hint:
          editingTestRes.diagnosticHint ??
          (editingTestRes.ok
            ? null
            : buildTravelGdsDiagnosticHint({
                exceptionCode: editingTestRes.exceptionCode,
                message: editingTestRes.message,
              })),
      }
    : editingItem && editingItem.lastTestOk !== null && editingItem.lastTestOk !== undefined && editingItem.lastTestMessage
      ? {
          ok: Boolean(editingItem.lastTestOk),
          message: editingItem.lastTestMessage,
          exceptionCode: editingItem.lastTestExceptionCode ?? undefined,
          hint: editingItem.lastTestOk
            ? null
            : buildTravelGdsDiagnosticHint({
                exceptionCode: editingItem.lastTestExceptionCode,
                message: editingItem.lastTestMessage,
              }),
        }
      : null;

  return (
    <div className="space-y-4">
      <div className="pb-3 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-4 text-primary shrink-0" />
          <h3 className="font-bold text-base text-foreground">Conectores GDS</h3>
          {activeCount > 0 && (
            <Badge variant="secondary" className="text-xs tabular-nums">
              {activeCount} ativa{activeCount > 1 ? "s" : ""}
            </Badge>
          )}
        </div>
        <Button
          type="button"
          onClick={() => {
            resetAddWizard();
            setIsAddModalOpen(true);
          }}
          className="h-11 min-h-11 gap-2 font-semibold self-start sm:self-auto"
        >
          <Plus className="size-4" />
          <span>Nova Integração</span>
        </Button>
      </div>

      {/* Estado 1: Carregamento */}
      {isLoadingList ? (
        <div className="space-y-3 py-4">
          <Skeleton className="h-12 w-full rounded-lg" />
          <Skeleton className="h-12 w-full rounded-lg" />
        </div>
      ) : loadError ? (
        /* Estado 2: Erro */
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-destructive">
            <AlertCircle className="size-4 shrink-0" />
            <span>{loadError}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => void fetchIntegrations()}
            className="h-11 min-h-11 gap-2 text-xs font-semibold"
          >
            <RefreshCw className="size-4" />
            <span>Tentar Novamente</span>
          </Button>
        </div>
      ) : items.length === 0 ? (
        /* Estado 3: Vazio */
        <div className="rounded-lg border border-dashed border-border p-10 text-center space-y-3">
          <Plane className="size-8 text-muted-foreground mx-auto" />
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-foreground">Nenhuma integração ativa</h4>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              Cadastre credenciais InfoTravel v1 ou Wooba Travellink no cofre criptografado.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              resetAddWizard();
              setIsAddModalOpen(true);
            }}
            className="h-11 min-h-11 px-4 text-xs font-semibold gap-2"
          >
            <Plus className="size-4" />
            <span>Nova Integração</span>
          </Button>
        </div>
      ) : (
        /* Estado 4: Dados — Tabela Minimalista Borda a Borda (Zero Containeritis DL-31) */
        <div className="overflow-x-auto scroll-area border-y border-border/60">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border/60 text-xs font-semibold text-muted-foreground">
                <th className="py-3 pr-3">Operadora</th>
                <th className="py-3 px-3 hidden sm:table-cell">Motor</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3 hidden md:table-cell">Último Teste</th>
                <th className="py-3 pl-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {items.map((existing) => {
                const code = existing.providerCode;
                const isWooba = code === "wooba";
                const liveRes = testResults[code];
                const lastOk = liveRes ? liveRes.ok : existing.lastTestOk;
                const lastLatency = liveRes ? liveRes.latencyMs : existing.lastTestLatencyMs;
                const lastTestedAt = liveRes?.testedAt || existing.lastTestAt;
                const lastErrMsg = liveRes && !liveRes.ok ? liveRes.message : !existing.lastTestOk ? existing.lastTestMessage : null;
                const lastExcCode = liveRes?.exceptionCode || existing.lastTestExceptionCode;

                const statusLabel = !existing.isActive
                  ? "Pausada"
                  : lastOk === true
                    ? "Conectado"
                    : lastOk === false
                      ? "Erro"
                      : "Pendente";

                return (
                  <tr key={code} className="hover:bg-muted/30 transition-colors">
                    <td className="py-3 pr-3 align-middle">
                      <div className="min-w-36">
                        <div className="font-semibold text-sm text-foreground">
                          {existing.displayName || code}
                        </div>
                        <div className="text-xs text-muted-foreground font-mono truncate max-w-xs">
                          {existing.baseUrl || "URL não informada"}
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-3 align-middle whitespace-nowrap hidden sm:table-cell">
                      <span className="text-xs font-medium text-foreground">
                        {isWooba ? "Wooba Travellink" : "InfoTravel v1"}
                      </span>
                    </td>

                    <td className="py-3 px-3 align-middle">
                      <div className="space-y-1">
                        <Badge
                          variant={
                            statusLabel === "Conectado"
                              ? "default"
                              : statusLabel === "Erro"
                                ? "destructive"
                                : "outline"
                          }
                          className="text-xs gap-1"
                        >
                          {statusLabel === "Conectado" && <CheckCircle2 className="size-3" />}
                          {statusLabel === "Erro" && <AlertCircle className="size-3" />}
                          {statusLabel === "Pendente" && <Clock className="size-3" />}
                          <span>{statusLabel}</span>
                          {statusLabel === "Erro" && lastExcCode ? ` · ${lastExcCode}` : ""}
                        </Badge>
                        {statusLabel === "Erro" && lastErrMsg && (
                          <p className="text-2xs text-destructive max-w-xs line-clamp-2" title={lastErrMsg}>
                            {lastErrMsg}
                          </p>
                        )}
                      </div>
                    </td>

                    <td className="py-3 px-3 align-middle whitespace-nowrap hidden md:table-cell">
                      <div className="text-xs text-foreground tabular-nums">
                        {typeof lastLatency === "number" && lastLatency > 0 ? `${lastLatency}ms` : "—"}
                      </div>
                      <div className="text-2xs text-muted-foreground tabular-nums">
                        {formatLastTested(lastTestedAt)}
                      </div>
                    </td>

                    <td className="py-3 pl-3 align-middle">
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => handleTest(code)}
                          disabled={testingCode === code}
                          className="h-11 min-h-11 px-3 text-xs font-semibold gap-2"
                        >
                          {testingCode === code ? (
                            <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                          ) : (
                            <Wifi className="size-4" />
                          )}
                          <span>Testar</span>
                        </Button>

                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            setForms((prev) => ({
                              ...prev,
                              [code]: prev[code] || buildInitialForm(existing),
                            }));
                            setEditingCode(code);
                          }}
                          className="h-11 min-h-11 px-3 text-xs font-semibold gap-2"
                        >
                          <Pencil className="size-4" />
                          <span>Editar</span>
                        </Button>

                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => handleToggleActive(existing)}
                          disabled={togglingCode === code}
                          className="h-11 min-h-11 px-3 text-xs font-semibold gap-2"
                        >
                          {togglingCode === code ? (
                            <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                          ) : existing.isActive ? (
                            <Pause className="size-4" />
                          ) : (
                            <Play className="size-4" />
                          )}
                          <span>{existing.isActive ? "Pausar" : "Ativar"}</span>
                        </Button>

                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => handleDelete(code)}
                          disabled={deletingCode === code}
                          aria-label={`Remover ${existing.displayName}`}
                          className="h-11 min-h-11 px-3 text-xs text-destructive hover:text-destructive gap-2"
                        >
                          {deletingCode === code ? (
                            <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                          ) : (
                            <Trash2 className="size-4" />
                          )}
                          <span className="hidden xl:inline">Remover</span>
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal de Edição de Credenciais Técnicas (Zero Markups) */}
      <Dialog open={Boolean(editingCode && editingItem && editingForm)} onOpenChange={(open) => !open && setEditingCode(null)}>
        <DialogContent className="sm:max-w-lg p-6 space-y-5">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-foreground">
              Editar {editingItem?.displayName || editingCode}
            </DialogTitle>
          </DialogHeader>

          {editingCode && editingItem && editingForm && (
            <div className="space-y-4">
              <div className="flex items-center justify-between py-1">
                <Label htmlFor={`gds-active-edit-${editingCode}`} className="text-xs font-semibold text-foreground">
                  Conector Ativo
                </Label>
                <Switch
                  id={`gds-active-edit-${editingCode}`}
                  checked={editingForm.isActive}
                  onCheckedChange={(checked) => updateField(editingCode, "isActive", checked)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs text-muted-foreground">
                    {editingIsWooba ? "Endpoint URL (HTTPS)" : "Base URL (HTTPS)"}
                  </Label>
                  <Input
                    value={editingForm.baseUrl}
                    onChange={(e) => updateField(editingCode, "baseUrl", e.target.value)}
                    placeholder={editingIsWooba ? "https://api.wooba.com.br" : "https://api.operadora.com.br"}
                    className="h-11 bg-background"
                  />
                </div>

                {editingIsWooba ? (
                  <>
                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">Agency Code</Label>
                      <Input
                        value={editingForm.agencyCode}
                        onChange={(e) => updateField(editingCode, "agencyCode", e.target.value)}
                        placeholder="Ex: AG12345"
                        className="h-11 bg-background"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">Ambiente</Label>
                      <select
                        value={editingForm.environment}
                        onChange={(e) =>
                          updateField(editingCode, "environment", e.target.value as "production" | "homologation")
                        }
                        className="w-full h-11 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <option value="production">Produção</option>
                        <option value="homologation">Homologação</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">UserName</Label>
                      <Input
                        value={editingForm.username}
                        onChange={(e) => updateField(editingCode, "username", e.target.value)}
                        placeholder="Usuário Wooba"
                        className="h-11 bg-background"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">Password</Label>
                      <Input
                        type="password"
                        value={editingForm.secretToken}
                        onChange={(e) => updateField(editingCode, "secretToken", e.target.value)}
                        placeholder={editingItem.hasSecretConfigured ? "•••••••• (salva no cofre)" : "Senha de acesso"}
                        className="h-11 bg-background"
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <div className="space-y-1 sm:col-span-2">
                      <Label className="text-xs text-muted-foreground">Modo de Autenticação</Label>
                      <select
                        value={editingForm.authMode}
                        onChange={(e) =>
                          updateField(
                            editingCode,
                            "authMode",
                            e.target.value as "infotravel_v1" | "bearer" | "api_key",
                          )
                        }
                        className="w-full h-11 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <option value="infotravel_v1">Credenciais InfoTravel v1 (/api/v1/authenticate)</option>
                        <option value="bearer">Bearer Token Fixo</option>
                        <option value="api_key">Header API Key</option>
                      </select>
                    </div>
                    {editingForm.authMode === "infotravel_v1" && (
                      <>
                        <div className="space-y-1">
                          <Label className="text-xs text-muted-foreground">Username</Label>
                          <Input
                            value={editingForm.username}
                            onChange={(e) => updateField(editingCode, "username", e.target.value)}
                            placeholder="Usuário API"
                            className="h-11 bg-background"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs text-muted-foreground">Password</Label>
                          <Input
                            type="password"
                            value={editingForm.secretToken}
                            onChange={(e) => updateField(editingCode, "secretToken", e.target.value)}
                            placeholder={editingItem.hasSecretConfigured ? "•••••••• (salvo no cofre)" : "Senha"}
                            className="h-11 bg-background"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs text-muted-foreground">Client (padrão: CLIENT)</Label>
                          <Input
                            value={editingForm.clientCode}
                            onChange={(e) => updateField(editingCode, "clientCode", e.target.value)}
                            placeholder="CLIENT"
                            className="h-11 bg-background"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs text-muted-foreground">Agency (padrão: 2)</Label>
                          <Input
                            value={editingForm.agencyCode}
                            onChange={(e) => updateField(editingCode, "agencyCode", e.target.value)}
                            placeholder="Ex: 2"
                            className="h-11 bg-background"
                          />
                        </div>
                      </>
                    )}
                    {editingForm.authMode !== "infotravel_v1" && (
                      <div className="space-y-1 sm:col-span-2">
                        <Label className="text-xs text-muted-foreground">Bearer Token</Label>
                        <Input
                          type="password"
                          value={editingForm.secretToken}
                          onChange={(e) => updateField(editingCode, "secretToken", e.target.value)}
                          placeholder={editingItem.hasSecretConfigured ? "•••••••• (salvo no cofre)" : "Informe o token"}
                          className="h-11 bg-background"
                        />
                      </div>
                    )}
                  </>
                )}
              </div>

              {editingDiagnostic && (
                <div
                  className={cn(
                    "rounded-lg border p-3 text-xs space-y-2",
                    editingDiagnostic.ok
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : "border-destructive/30 bg-destructive/10 text-destructive",
                  )}
                >
                  <div className="flex items-start gap-2">
                    {editingDiagnostic.ok ? (
                      <CheckCircle2 className="size-4 shrink-0 mt-1" />
                    ) : (
                      <AlertCircle className="size-4 shrink-0 mt-1" />
                    )}
                    <span className="break-words">{editingDiagnostic.message}</span>
                  </div>
                  {editingDiagnostic.hint && (
                    <div className="pl-6 space-y-1 text-foreground/90">
                      <p className="font-semibold">{editingDiagnostic.hint.title}</p>
                      <ul className="list-disc pl-4 space-y-1 text-muted-foreground">
                        {editingDiagnostic.hint.steps.map((step) => (
                          <li key={step}>{step}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleTest(editingCode)}
                  disabled={testingCode === editingCode}
                  className="h-11 min-h-11 gap-2 font-semibold"
                >
                  {testingCode === editingCode ? (
                    <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                  ) : (
                    <Wifi className="size-4" />
                  )}
                  <span>Testar Conexão</span>
                </Button>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setEditingCode(null)}
                    className="h-11 min-h-11"
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="button"
                    onClick={() => handleSave(editingCode)}
                    disabled={savingCode === editingCode}
                    className="h-11 min-h-11 gap-2 font-semibold"
                  >
                    {savingCode === editingCode ? (
                      <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                    ) : (
                      <KeyRound className="size-4" />
                    )}
                    <span>Salvar</span>
                  </Button>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal 2-Etapas: Nova Integração Técnica (Zero Markups) */}
      <Dialog open={isAddModalOpen} onOpenChange={(open) => !open && setIsAddModalOpen(false)}>
        <DialogContent className="sm:max-w-lg p-6 space-y-5">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-foreground">
              Nova Integração ({wizardStep}/2)
            </DialogTitle>
          </DialogHeader>

          {wizardStep === 1 ? (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label className="text-xs font-semibold text-foreground">Motor de Conexão</Label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setNewEngine("infotravel_v1");
                      if (newBaseUrl.includes("wooba")) setNewBaseUrl("https://api.infotravel.com.br");
                    }}
                    className={cn(
                      "h-11 min-h-11 rounded-lg border px-3 text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      newEngine === "infotravel_v1"
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-background text-foreground hover:bg-muted",
                    )}
                  >
                    InfoTravel v1
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewEngine("wooba");
                      setNewOperatorName("Wooba Travellink");
                      setNewSlug("wooba");
                      setNewBaseUrl("https://api.wooba.com.br");
                    }}
                    className={cn(
                      "h-11 min-h-11 rounded-lg border px-3 text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      newEngine === "wooba"
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-background text-foreground hover:bg-muted",
                    )}
                  >
                    Wooba Travellink
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-semibold text-foreground">Operadora</Label>
                <Input
                  value={newOperatorName}
                  onChange={(e) => setNewOperatorName(e.target.value)}
                  placeholder="Ex: Orinter, FRT, Incomum, Schultz..."
                  className="h-11 min-h-11"
                />
                <div className="flex flex-wrap gap-1 pt-1">
                  {OPERATOR_QUICK_SUGGESTIONS.map((preset) => (
                    <button
                      key={preset.slug}
                      type="button"
                      onClick={() => applySuggestion(preset)}
                      className="h-11 min-h-11 px-3 rounded-lg border border-border bg-muted/40 hover:bg-muted text-2xs font-medium text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsAddModalOpen(false)}
                  className="h-11 min-h-11"
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    if (!newOperatorName.trim()) {
                      toast.error("Informe o nome da operadora.");
                      return;
                    }
                    setWizardStep(2);
                  }}
                  className="h-11 min-h-11 font-semibold"
                >
                  Avançar
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">
                  {newEngine === "wooba" ? "Endpoint URL (HTTPS) *" : "Base URL (HTTPS) *"}
                </Label>
                <Input
                  value={newBaseUrl}
                  onChange={(e) => setNewBaseUrl(e.target.value)}
                  placeholder={newEngine === "wooba" ? "https://api.wooba.com.br" : "https://api.operadora.com.br"}
                  className="h-11"
                />
              </div>

              {newEngine === "wooba" ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Agency Code *</Label>
                    <Input
                      value={newAgencyCode}
                      onChange={(e) => setNewAgencyCode(e.target.value)}
                      placeholder="Ex: AG12345"
                      className="h-11"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Ambiente</Label>
                    <select
                      value={newEnvironment}
                      onChange={(e) => setNewEnvironment(e.target.value as "production" | "homologation")}
                      className="w-full h-11 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <option value="production">Produção</option>
                      <option value="homologation">Homologação</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">UserName *</Label>
                    <Input
                      value={newUsername}
                      onChange={(e) => setNewUsername(e.target.value)}
                      placeholder="Usuário Wooba"
                      className="h-11"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Password *</Label>
                    <Input
                      type="password"
                      value={newSecret}
                      onChange={(e) => setNewSecret(e.target.value)}
                      placeholder="Senha"
                      className="h-11"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Modo de Autenticação</Label>
                    <select
                      value={newAuthMode}
                      onChange={(e) => setNewAuthMode(e.target.value as "infotravel_v1" | "bearer")}
                      className="w-full h-11 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <option value="infotravel_v1">Credenciais (/api/v1/authenticate)</option>
                      <option value="bearer">Bearer Token</option>
                    </select>
                  </div>
                  {newAuthMode === "infotravel_v1" ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label className="text-xs text-muted-foreground">Username *</Label>
                        <Input
                          value={newUsername}
                          onChange={(e) => setNewUsername(e.target.value)}
                          placeholder="Usuário"
                          className="h-11"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs text-muted-foreground">Password *</Label>
                        <Input
                          type="password"
                          value={newSecret}
                          onChange={(e) => setNewSecret(e.target.value)}
                          placeholder="Senha"
                          className="h-11"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs text-muted-foreground">Client</Label>
                        <Input
                          value={newClientCode}
                          onChange={(e) => setNewClientCode(e.target.value)}
                          placeholder="CLIENT"
                          className="h-11"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs text-muted-foreground">Agency</Label>
                        <Input
                          value={newAgencyCode}
                          onChange={(e) => setNewAgencyCode(e.target.value)}
                          placeholder="Ex: 2"
                          className="h-11"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">Bearer Token *</Label>
                      <Input
                        type="password"
                        value={newSecret}
                        onChange={(e) => setNewSecret(e.target.value)}
                        placeholder="Token Bearer"
                        className="h-11"
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setWizardStep(1)}
                  className="h-11 min-h-11"
                >
                  Voltar
                </Button>
                <Button
                  type="button"
                  onClick={handleSaveNewIntegration}
                  disabled={savingNew}
                  className="h-11 min-h-11 gap-2 font-semibold"
                >
                  {savingNew ? (
                    <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                  ) : (
                    <KeyRound className="size-4" />
                  )}
                  <span>Salvar no Cofre</span>
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
