import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Globe, Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/state/states";
import { getStoreSeo, saveStoreSeo } from "@/services/store.functions";

export interface BrandedAppSeoDraft {
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string;
  savedAt: string;
}

export function getSeoDraftStorageKey(storeId: string): string {
  return `waesy:studio-seo-draft:v1:${storeId}`;
}

export function readSeoDraft(storeId: string): BrandedAppSeoDraft | null {
  if (typeof window === "undefined" || !storeId) return null;
  try {
    const raw = window.localStorage.getItem(getSeoDraftStorageKey(storeId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BrandedAppSeoDraft>;
    if (
      typeof parsed?.seoTitle === "string" &&
      typeof parsed?.seoDescription === "string" &&
      typeof parsed?.seoKeywords === "string" &&
      typeof parsed?.savedAt === "string"
    ) {
      return parsed as BrandedAppSeoDraft;
    }
    return null;
  } catch {
    return null;
  }
}

export function writeSeoDraft(storeId: string, draft: BrandedAppSeoDraft): boolean {
  if (typeof window === "undefined" || !storeId) return false;
  try {
    window.localStorage.setItem(getSeoDraftStorageKey(storeId), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearSeoDraft(storeId: string): void {
  if (typeof window === "undefined" || !storeId) return;
  try {
    window.localStorage.removeItem(getSeoDraftStorageKey(storeId));
  } catch {
    // Ignora erro de storage
  }
}

export interface BrandedAppSeoPanelProps {
  storeId: string;
  storeSlug: string;
  appName: string;
  appUrl: string;
  fallbackDescription?: string;
}

export function BrandedAppSeoPanel({
  storeId,
  storeSlug,
  appName,
  appUrl,
  fallbackDescription = "",
}: BrandedAppSeoPanelProps) {
  const queryClient = useQueryClient();
  const [seoTitle, setSeoTitle] = useState("");
  const [seoDescription, setSeoDescription] = useState("");
  const [seoKeywords, setSeoKeywords] = useState("");
  const [serverBaseline, setServerBaseline] = useState<{
    seoTitle: string;
    seoDescription: string;
    seoKeywords: string;
  } | null>(null);
  const [restoredDraftAt, setRestoredDraftAt] = useState<string | null>(null);
  const hydratedStoreRef = useRef<string | null>(null);

  const {
    data: seoData,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["workspace-store-seo", storeId],
    queryFn: () => getStoreSeo(),
    enabled: Boolean(storeId),
  });

  useEffect(() => {
    if (!seoData || hydratedStoreRef.current === storeId) return;
    hydratedStoreRef.current = storeId;
    const base = {
      seoTitle: String(seoData.seo_title || ""),
      seoDescription: String(seoData.seo_description || ""),
      seoKeywords: String(seoData.seo_keywords || ""),
    };
    setServerBaseline(base);
    const localDraft = readSeoDraft(storeId);
    if (
      localDraft &&
      (localDraft.seoTitle !== base.seoTitle ||
        localDraft.seoDescription !== base.seoDescription ||
        localDraft.seoKeywords !== base.seoKeywords)
    ) {
      setSeoTitle(localDraft.seoTitle);
      setSeoDescription(localDraft.seoDescription);
      setSeoKeywords(localDraft.seoKeywords);
      setRestoredDraftAt(localDraft.savedAt);
    } else {
      setSeoTitle(base.seoTitle);
      setSeoDescription(base.seoDescription);
      setSeoKeywords(base.seoKeywords);
      setRestoredDraftAt(null);
    }
  }, [seoData, storeId]);

  const hasUnsavedSeoChanges = Boolean(
    serverBaseline &&
      (seoTitle !== serverBaseline.seoTitle ||
        seoDescription !== serverBaseline.seoDescription ||
        seoKeywords !== serverBaseline.seoKeywords),
  );

  useEffect(() => {
    if (!storeId || !serverBaseline) return;
    if (!hasUnsavedSeoChanges) {
      clearSeoDraft(storeId);
      setRestoredDraftAt(null);
      return;
    }
    const timer = window.setTimeout(() => {
      const savedAt = new Date().toISOString();
      writeSeoDraft(storeId, { seoTitle, seoDescription, seoKeywords, savedAt });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [storeId, serverBaseline, hasUnsavedSeoChanges, seoTitle, seoDescription, seoKeywords]);

  const { mutate: persistSeo, isPending: isSavingSeo } = useMutation({
    mutationFn: saveStoreSeo,
    onSuccess: () => {
      const saved = {
        seoTitle: seoTitle.trim().slice(0, 60),
        seoDescription: seoDescription.trim().slice(0, 160),
        seoKeywords: seoKeywords.trim(),
      };
      setServerBaseline(saved);
      clearSeoDraft(storeId);
      setRestoredDraftAt(null);
      toast.success("Configurações de SEO salvas e aplicadas ao App!");
      queryClient.invalidateQueries({ queryKey: ["workspace-store-seo", storeId] });
      if (storeSlug) {
        queryClient.invalidateQueries({ queryKey: ["branded-app", storeSlug] });
      }
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar SEO.");
    },
  });

  const handleDiscardDraft = () => {
    if (!serverBaseline) return;
    setSeoTitle(serverBaseline.seoTitle);
    setSeoDescription(serverBaseline.seoDescription);
    setSeoKeywords(serverBaseline.seoKeywords);
    clearSeoDraft(storeId);
    setRestoredDraftAt(null);
    toast.info("Alterações locais descartadas.");
  };

  const previewTitle = seoTitle.trim() || appName || "Aplicativo";
  const previewDesc =
    seoDescription.trim() ||
    fallbackDescription.trim() ||
    `Acesse o catálogo digital e atendimento de ${previewTitle}.`;
  const keywordTags = seoKeywords
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean)
    .slice(0, 12);

  return (
    <div data-testid="branded-app-seo-panel" className="space-y-5">
      {/* Prévia SERP imediata (visível mesmo durante carregamento para evitar painel em branco) */}
      <section className="space-y-2 pb-5 border-b border-border/60">
        <div className="flex items-center justify-between gap-2 text-xs font-semibold text-muted-foreground">
          <span className="inline-flex items-center gap-2">
            <Globe className="size-4 text-primary" />
            <span>Prévia nos Buscadores</span>
          </span>
          {hasUnsavedSeoChanges && (
            <Badge variant="outline" className="text-2xs">
              Rascunho local
            </Badge>
          )}
        </div>
        <div className="rounded-xl bg-muted/40 p-4 space-y-1">
          <p className="text-xs font-mono text-muted-foreground truncate">{appUrl}</p>
          <p className="text-sm font-bold text-primary break-words">{previewTitle}</p>
          <p className="text-xs text-muted-foreground line-clamp-2 break-words">
            {previewDesc}
          </p>
        </div>
      </section>

      {isLoading ? (
        <section
          role="status"
          aria-live="polite"
          aria-busy="true"
          className="space-y-4"
        >
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <Loader2 className="size-4 animate-spin motion-reduce:animate-none text-primary shrink-0" />
            <span>Carregando metadados de SEO da loja...</span>
          </div>
          <Skeleton className="h-11 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-11 w-full rounded-xl" />
        </section>
      ) : isError ? (
        <ErrorState
          title="Erro ao carregar SEO"
          description="Não foi possível carregar os metadados de busca da loja."
          onRetry={() => refetch()}
        />
      ) : (
        <section className="space-y-4">
          {restoredDraftAt && (
            <div className="rounded-xl border border-border bg-muted/40 px-3 py-2 flex items-center justify-between gap-2">
              <span className="text-xs text-foreground">
                Rascunho local restaurado.
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleDiscardDraft}
                className="h-9 min-h-11 sm:min-h-0 px-2 text-xs gap-1"
              >
                <RotateCcw className="size-3.5" />
                <span>Descartar</span>
              </Button>
            </div>
          )}

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="studio-seo-title" className="text-xs font-semibold">
                Meta Título
              </Label>
              <span className="text-xs font-mono text-muted-foreground">
                {seoTitle.length}/60
              </span>
            </div>
            <Input
              id="studio-seo-title"
              value={seoTitle}
              maxLength={60}
              onChange={(e) => setSeoTitle(e.target.value)}
              placeholder={appName || "Nome da sua empresa"}
              className="h-11 min-h-11 rounded-xl text-xs bg-background"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="studio-seo-description" className="text-xs font-semibold">
                Meta Descrição
              </Label>
              <span className="text-xs font-mono text-muted-foreground">
                {seoDescription.length}/160
              </span>
            </div>
            <Textarea
              id="studio-seo-description"
              value={seoDescription}
              maxLength={160}
              rows={3}
              onChange={(e) => setSeoDescription(e.target.value)}
              placeholder="Resumo objetivo dos produtos, serviços e cidade de atendimento."
              className="rounded-xl text-xs bg-background"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="studio-seo-keywords" className="text-xs font-semibold">
              Palavras-Chave (separadas por vírgula)
            </Label>
            <Input
              id="studio-seo-keywords"
              value={seoKeywords}
              onChange={(e) => setSeoKeywords(e.target.value)}
              placeholder="ex: turismo, pacotes, chapecó, viagens"
              className="h-11 min-h-11 rounded-xl text-xs bg-background"
            />
            {keywordTags.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Nenhuma palavra-chave cadastrada.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1">
                {keywordTags.map((tag) => (
                  <Badge key={tag} variant="secondary" className="text-xs">
                    {tag}
                  </Badge>
                ))}
              </div>
            )}
          </div>

          <Button
            type="button"
            variant="outline"
            disabled={isSavingSeo}
            onClick={() =>
              persistSeo({
                data: {
                  seo_title: seoTitle.trim().slice(0, 60),
                  seo_description: seoDescription.trim().slice(0, 160),
                  seo_keywords: seoKeywords.trim(),
                },
              })
            }
            className="w-full h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <CheckCircle2 className="size-4" />
            <span>{isSavingSeo ? "Salvando..." : "Salvar SEO"}</span>
          </Button>
        </section>
      )}
    </div>
  );
}
