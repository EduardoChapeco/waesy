import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Globe } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/state/states";
import { getStoreSeo, saveStoreSeo } from "@/services/store.functions";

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
    if (!seoData) return;
    setSeoTitle(String(seoData.seo_title || ""));
    setSeoDescription(String(seoData.seo_description || ""));
    setSeoKeywords(String(seoData.seo_keywords || ""));
  }, [seoData]);

  const { mutate: persistSeo, isPending: isSavingSeo } = useMutation({
    mutationFn: saveStoreSeo,
    onSuccess: () => {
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

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-11 w-full rounded-xl" />
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-11 w-full rounded-xl" />
      </div>
    );
  }

  if (isError) {
    return (
      <ErrorState
        title="Erro ao carregar SEO"
        description="Não foi possível carregar os metadados de busca da loja."
        onRetry={() => refetch()}
      />
    );
  }

  const previewTitle = seoTitle.trim() || appName || "App Oficial";
  const previewDesc =
    seoDescription.trim() ||
    fallbackDescription.trim() ||
    `Acesse o aplicativo oficial e catálogo digital de ${previewTitle}.`;
  const keywordTags = seoKeywords
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean)
    .slice(0, 12);

  return (
    <div data-testid="branded-app-seo-panel" className="space-y-5">
      {/* Prévia SERP (Superfície plana sem containeritis) */}
      <section className="space-y-2 pb-5 border-b border-border/60">
        <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
          <Globe className="size-4 text-primary" />
          <span>Prévia nos Buscadores</span>
        </div>
        <div className="rounded-xl bg-muted/40 p-4 space-y-1">
          <p className="text-xs font-mono text-muted-foreground truncate">{appUrl}</p>
          <p className="text-sm font-bold text-primary break-words">{previewTitle}</p>
          <p className="text-xs text-muted-foreground line-clamp-2 break-words">
            {previewDesc}
          </p>
        </div>
      </section>

      <section className="space-y-4">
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
    </div>
  );
}
