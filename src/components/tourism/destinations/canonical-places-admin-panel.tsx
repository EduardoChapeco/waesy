import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  GitMerge,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  getSourcePoliciesAdminFn,
  invalidateCanonicalTemplateAdminFn,
  listCanonicalPlacesAdminFn,
  listCanonicalTemplatesAdminFn,
  listReviewsAdminFn,
  mergeCanonicalPlacesAdminFn,
  moderatePlaceReviewAdminFn,
  upsertCanonicalPlaceAdminFn,
} from "@/services/canonical-places-admin.functions";

export function CanonicalPlacesAdminPanel({ city }: { city?: string }) {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<"all" | "candidate" | "active" | "needs_review">("all");
  const [mergeSourceId, setMergeSourceId] = useState("");
  const [mergeTargetId, setMergeTargetId] = useState("");
  const [busy, setBusy] = useState(false);

  const { data: places = [], isLoading } = useQuery({
    queryKey: ["admin-canonical-places", statusFilter, city],
    queryFn: () =>
      listCanonicalPlacesAdminFn({
        data: { status: statusFilter, city: city || undefined, limit: 50 },
      }),
  });

  const { data: templates = [] } = useQuery({
    queryKey: ["admin-canonical-templates"],
    queryFn: () => listCanonicalTemplatesAdminFn(),
  });

  const { data: reviews = [] } = useQuery({
    queryKey: ["admin-canonical-reviews"],
    queryFn: () => listReviewsAdminFn({ data: { status: "all" } }),
  });

  const { data: policies = [] } = useQuery({
    queryKey: ["admin-source-policies"],
    queryFn: () => getSourcePoliciesAdminFn(),
  });

  const handleVerifyPlace = async (p: any) => {
    setBusy(true);
    try {
      await upsertCanonicalPlaceAdminFn({
        data: {
          id: p.id,
          name: p.name,
          entityType: p.entity_type,
          cityName: p.city_name || city || "Brasil",
          stateCode: p.state_code || null,
          neighborhood: p.neighborhood || null,
          latitude: p.latitude ?? null,
          longitude: p.longitude ?? null,
          coverImageUrl: p.visual_assets?.cover_image_url || null,
          shortSummary: p.editorial_data?.short_summary || null,
          insiderSecretTip: p.editorial_data?.insider_secret_tip || null,
          isHiddenGem: Boolean(p.editorial_data?.is_hidden_gem),
          isTraditional: Boolean(p.editorial_data?.is_traditional),
          isVerified: true,
          status: "active",
        },
      });
      await queryClient.invalidateQueries({ queryKey: ["admin-canonical-places"] });
      toast.success(`${p.name} verificado e publicado.`);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao verificar local.");
    } finally {
      setBusy(false);
    }
  };

  const handleMerge = async () => {
    if (!mergeSourceId || !mergeTargetId) return;
    setBusy(true);
    try {
      await mergeCanonicalPlacesAdminFn({
        data: { sourcePlaceId: mergeSourceId, targetPlaceId: mergeTargetId },
      });
      setMergeSourceId("");
      setMergeTargetId("");
      await queryClient.invalidateQueries({ queryKey: ["admin-canonical-places"] });
      toast.success("Merge concluído com redirect preservado.");
    } catch (err: any) {
      toast.error(err?.message || "Falha no merge.");
    } finally {
      setBusy(false);
    }
  };

  const handleInvalidateTemplate = async (t: any) => {
    setBusy(true);
    try {
      await invalidateCanonicalTemplateAdminFn({
        data: {
          templateId: t.id,
          destinationPlaceId: t.destination_place_id,
          profileType: t.profile_type,
        },
      });
      await queryClient.invalidateQueries({ queryKey: ["admin-canonical-templates"] });
      toast.success("Template e cache invalidados.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao invalidar template.");
    } finally {
      setBusy(false);
    }
  };

  const handleModerate = async (reviewId: string, status: "published" | "hidden") => {
    setBusy(true);
    try {
      await moderatePlaceReviewAdminFn({ data: { reviewId, status } });
      await queryClient.invalidateQueries({ queryKey: ["admin-canonical-reviews"] });
      toast.success("Avaliação atualizada.");
    } catch (err: any) {
      toast.error(err?.message || "Erro na moderação.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-foreground flex items-center gap-2">
            <Sparkles className="size-4 text-primary" />
            <span>Curadoria Canônica & GenUI</span>
          </h3>
          <p className="text-xs text-muted-foreground">
            Admin Master: verifique candidatos, execute merge auditável, invalide templates e audite fontes.
          </p>
        </div>
      </div>

      <Tabs defaultValue="places" className="space-y-4">
        <TabsList className="flex flex-wrap h-auto gap-1">
          <TabsTrigger value="places" className="h-11 min-h-11 px-4 text-xs font-semibold">
            Locais ({places.length})
          </TabsTrigger>
          <TabsTrigger value="merge" className="h-11 min-h-11 px-4 text-xs font-semibold">
            Merge
          </TabsTrigger>
          <TabsTrigger value="templates" className="h-11 min-h-11 px-4 text-xs font-semibold">
            Templates ({templates.length})
          </TabsTrigger>
          <TabsTrigger value="governance" className="h-11 min-h-11 px-4 text-xs font-semibold">
            Moderação & Políticas
          </TabsTrigger>
        </TabsList>

        <TabsContent value="places" className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {(["all", "candidate", "needs_review", "active"] as const).map((s) => (
              <Button
                key={s}
                type="button"
                variant={statusFilter === s ? "default" : "outline"}
                onClick={() => setStatusFilter(s)}
                className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold"
              >
                {s === "all" ? "Todos" : s === "candidate" ? "Candidatos" : s === "needs_review" ? "Revisão" : "Ativos"}
              </Button>
            ))}
          </div>

          {isLoading ? (
            <p className="text-xs text-muted-foreground">Carregando entidades canônicas...</p>
          ) : places.length === 0 ? (
            <p className="text-xs text-muted-foreground">Nenhum registro encontrado para este filtro.</p>
          ) : (
            <div className="divide-y divide-border rounded-2xl border border-border bg-card">
              {places.map((p: any) => (
                <div key={p.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-foreground truncate">{p.name}</span>
                      <Badge variant="outline" className="text-xs">{p.entity_type}</Badge>
                      <Badge variant={p.is_verified ? "secondary" : "outline"} className="text-xs">
                        {p.is_verified ? "Verificado" : "Candidato"}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground font-mono">
                      {[p.city_name, p.neighborhood, p.id.slice(0, 8)].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  {!p.is_verified && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      onClick={() => handleVerifyPlace(p)}
                      className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-1"
                    >
                      <CheckCircle2 className="size-4 text-primary" />
                      <span>Verificar</span>
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="merge" className="space-y-3">
          <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
            <p className="text-xs text-muted-foreground">
              Move itens de roteiro, fontes e pins da origem para o destino e mantém redirect em `redirect_to_place_id`.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                value={mergeSourceId}
                onChange={(e) => setMergeSourceId(e.target.value)}
                placeholder="UUID origem (será marcado merged)"
                className="h-11 font-mono text-xs"
              />
              <Input
                value={mergeTargetId}
                onChange={(e) => setMergeTargetId(e.target.value)}
                placeholder="UUID destino (sobrevivente)"
                className="h-11 font-mono text-xs"
              />
            </div>
            <Button
              type="button"
              disabled={busy || !mergeSourceId || !mergeTargetId}
              onClick={handleMerge}
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2"
            >
              <GitMerge className="size-4" />
              <span>Executar Merge</span>
            </Button>
          </div>
        </TabsContent>

        <TabsContent value="templates" className="space-y-3">
          {templates.length === 0 ? (
            <p className="text-xs text-muted-foreground">Nenhum template canônico salvo ainda.</p>
          ) : (
            <div className="divide-y divide-border rounded-2xl border border-border bg-card">
              {templates.map((t: any) => (
                <div key={t.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-foreground">{t.title}</p>
                    <p className="text-xs text-muted-foreground font-mono">
                      {t.profile_type} · {t.is_active ? "ativo" : "inativo"}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy || !t.is_active}
                    onClick={() => handleInvalidateTemplate(t)}
                    className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-1"
                  >
                    <RefreshCw className="size-4" />
                    <span>Invalidar Cache</span>
                  </Button>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="governance" className="space-y-4">
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
              <ShieldCheck className="size-4 text-primary" />
              <span>Políticas de Fonte (Default Deny)</span>
            </h4>
            <div className="divide-y divide-border rounded-2xl border border-border bg-card">
              {policies.map((pol: any) => (
                <div key={pol.policyRef} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-foreground">{pol.label}</span>
                  <div className="flex flex-wrap gap-2">
                    <Badge variant="outline">TTL {pol.ttlDays?.factual}d</Badge>
                    <Badge variant="secondary">default: {pol.defaultPermission}</Badge>
                    {pol.canGenerateEmbeddings && <Badge variant="outline">embeddings</Badge>}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Moderação de Avaliações ({reviews.length})
            </h4>
            {reviews.length === 0 ? (
              <p className="text-xs text-muted-foreground">Nenhuma avaliação registrada.</p>
            ) : (
              <div className="divide-y divide-border rounded-2xl border border-border bg-card">
                {reviews.map((r: any) => (
                  <div key={r.id} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground">
                        {r.title || "Avaliação"} · {r.rating}/5 ({r.status})
                      </p>
                      {r.comment && <p className="text-muted-foreground truncate max-w-md">{r.comment}</p>}
                    </div>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => handleModerate(r.id, "published")}
                        className="h-11 min-h-11 px-3 rounded-xl text-xs"
                      >
                        Aprovar
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={() => handleModerate(r.id, "hidden")}
                        className="h-11 min-h-11 px-3 rounded-xl text-xs text-muted-foreground"
                      >
                        Ocultar
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </TabsContent>
      </Tabs>
    </section>
  );
}
