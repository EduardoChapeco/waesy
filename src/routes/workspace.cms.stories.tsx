import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Plus, Trash2, Edit3, Image as ImageIcon, Link as LinkIcon, Video, ShoppingBag, Eye, Clock, CheckCircle, XCircle, Share2, BarChart3 } from "lucide-react";
import { useState, useMemo } from "react";
import { toast } from "sonner";

import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { Button } from "@/components/ui/button";
import { CrudActionsMenu } from "@/components/ui/crud-actions-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState, ErrorState } from "@/components/state/states";
import { ImageUpload } from "@/components/ui/image-upload";
import { listAdminStories, upsertStory, deleteStory } from "@/services/cms.functions";
import { createStory } from "@/services/stories.functions";
import { listStoreCollabs, respondToStoryCollab, type StoryCollabDTO } from "@/services/creators.functions";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent } from "@/components/ui/tabs";

export const Route = createFileRoute("/workspace/cms/stories")({
 head: () => ({ meta: [{ title: "Stories | Workspace Waesy" }] }),
 loader: async () => {
   try {
 const [storiesRes, collabsRes] = await Promise.all([
 listAdminStories(),
 listStoreCollabs(),
 ]);
 return {
 stories: storiesRes || [],
 collabs: collabsRes || [],
 loadError: null as string | null,
 };
   } catch (err: any) {
     console.error("[loader:workspace.cms.stories] Unhandled loader error:", err);
     return {
       stories: [] as any[],
       collabs: [] as StoryCollabDTO[],
       loadError: err?.message || "Não foi possível carregar os stories.",
     };
   }
 },
 component: CmsStoriesPage,
});

function CmsStoriesPage() {
 const router = useRouter();
 const loaderData = Route.useLoaderData() as {
 stories: any[];
 collabs: StoryCollabDTO[];
 loadError?: string | null;
 };
 const stories = Array.isArray(loaderData?.stories) ? loaderData.stories : [];
 const collabs = Array.isArray(loaderData?.collabs) ? loaderData.collabs : [];
 const loadError = loaderData?.loadError || null;

 const [activeTab, setActiveTab] = useState("stories");
 const [searchTerm, setSearchTerm] = useState("");
 const [isModalOpen, setIsModalOpen] = useState(false);

 const filteredStories = useMemo(() => {
   const q = searchTerm.trim().toLowerCase();
   if (!q) return stories;
   return stories.filter((s: any) =>
     (s.niche || "").toLowerCase().includes(q) ||
     (s.link_url || "").toLowerCase().includes(q) ||
     (s.title || "").toLowerCase().includes(q)
   );
 }, [stories, searchTerm]);

 const storyKpis = useMemo(() => {
   const activeCount = stories.filter((s: any) => s.status === "active").length;
   const inactiveCount = stories.length - activeCount;
   const pendingCollabs = collabs.filter((c) => c.status === "pending").length;
   const approvedCollabs = collabs.filter((c) => c.status === "approved").length;
   return { activeCount, inactiveCount, pendingCollabs, approvedCollabs };
 }, [stories, collabs]);
 const [isSubmitting, setIsSubmitting] = useState(false);
 const [collabActionId, setCollabActionId] = useState<string | null>(null);

 const [formData, setFormData] = useState({
 id: undefined as string | undefined,
 media_url: "",
 link_url: "",
 link_cta: "Acessar Oferta",
 duration_seconds: 15,
 niche: "geral",
 status: "active" as "active" | "inactive" | "archived",
 sort_order: 0,
 });

 if (loadError) {
   return (
     <div className="p-6 max-w-4xl mx-auto">
       <ErrorState
         title="Erro ao carregar stories"
         description={loadError}
         onRetry={() => router.invalidate()}
       />
     </div>
   );
 }

 const handleOpenNew = () => {
 setFormData({
 id: undefined,
 media_url: "",
 link_url: "",
 link_cta: "Acessar Oferta",
 duration_seconds: 15,
 niche: "geral",
 status: "active",
 sort_order: stories.length,
 });
 setIsModalOpen(true);
 };

 const handleSave = async (e: React.FormEvent) => {
 e.preventDefault();
 if (!formData.media_url) {
 toast.error("A URL da mídia é obrigatória");
 return;
 }

 setIsSubmitting(true);
 try {
 if (formData.id) {
 await upsertStory({
 data: {
 id: formData.id,
 media_url: formData.media_url,
 link_url: formData.link_url || null,
 status: formData.status,
 sort_order: Number(formData.sort_order),
 },
 });
 } else {
 await createStory({
 data: {
 mediaUrl: formData.media_url,
 linkUrl: formData.link_url || undefined,
 linkCta: formData.link_cta || undefined,
 durationSeconds: Number(formData.duration_seconds),
 niche: formData.niche,
 hashtags: [],
 },
 });
 }

 toast.success("Story publicado com sucesso!");
 setIsModalOpen(false);
 router.invalidate();
 } catch (error: any) {
 toast.error(error.message || "Erro ao salvar story");
 } finally {
 setIsSubmitting(false);
 }
 };

 const handleDelete = async (id: string) => {
 try {
 await deleteStory({ data: { id } });
 toast.success("Story excluído com sucesso");
 router.invalidate();
 } catch (error: any) {
 toast.error(error.message || "Erro ao excluir story");
 }
 };

 const handleCollabAction = async (collabId: string, action: "approve" | "reject") => {
 setCollabActionId(collabId);
 try {
 await respondToStoryCollab({
 data: { collabId, action },
 });
 toast.success(action === "approve" ? "Co-publicação aprovada e exibida na vitrine!" : "Co-publicação rejeitada.");
 router.invalidate();
 } catch (error: any) {
 toast.error(error.message || "Erro ao processar co-publicação.");
 } finally {
 setCollabActionId(null);
 }
 };

 return (
 <div className="w-full px-0 sm:px-4 space-y-6 pb-20">
 <WorkspaceCanonicalToolbar
   title="Stories"
   tabs={[
     { id: "stories", label: "Stories Ativos", icon: Video, count: stories.length },
     { id: "collabs", label: "Co-Publicações", icon: Share2, count: collabs.length },
     { id: "dashboard", label: "Visão Geral", icon: BarChart3 },
   ]}
   activeTab={activeTab}
   onTabChange={setActiveTab}
   searchPlaceholder="Buscar por nicho ou link..."
   searchValue={activeTab === "stories" ? searchTerm : undefined}
   onSearchChange={activeTab === "stories" ? setSearchTerm : undefined}
   primaryAction={{
     label: "Novo Story",
     icon: Plus,
     onClick: handleOpenNew,
   }}
 />

 <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">

 <TabsContent value="dashboard" className="space-y-4">
   <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
     <Card className="p-4 rounded-lg border-border/70 bg-card space-y-1">
       <span className="text-xs font-semibold text-muted-foreground">Total de Stories</span>
       <p className="text-2xl font-bold text-foreground">{stories.length}</p>
       <p className="text-xs text-muted-foreground">Publicados na vitrine</p>
     </Card>
     <Card className="p-4 rounded-lg border-border/70 bg-card space-y-1">
       <span className="text-xs font-semibold text-muted-foreground">Stories Ativos</span>
       <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">{storyKpis.activeCount}</p>
       <p className="text-xs text-muted-foreground">{storyKpis.inactiveCount} inativos ou arquivados</p>
     </Card>
     <Card className="p-4 rounded-lg border-border/70 bg-card space-y-1">
       <span className="text-xs font-semibold text-muted-foreground">Collabs Pendentes</span>
       <p className="text-2xl font-bold text-warning-strong">{storyKpis.pendingCollabs}</p>
       <p className="text-xs text-muted-foreground">Aguardando aprovação</p>
     </Card>
     <Card className="p-4 rounded-lg border-border/70 bg-card space-y-1">
       <span className="text-xs font-semibold text-muted-foreground">Collabs Aprovados</span>
       <p className="text-2xl font-bold text-primary">{storyKpis.approvedCollabs}</p>
       <p className="text-xs text-muted-foreground">Co-publicações ativas</p>
     </Card>
   </div>
 </TabsContent>

 <TabsContent value="stories" className="space-y-4">
 {filteredStories.length === 0 ? (
 <EmptyState /* design-lint-ignore DL-15 reason:"onClick pertence a controle interno do slot; o elemento em si nao e interativo" expiry:"2027-12-31" */
 title="Nenhum story ativo"
 description="Publique vídeos ou fotos de até 60s com links para seus produtos e alcance clientes no topo da vitrine."
 action={
 <Button onClick={handleOpenNew} className="rounded-lg font-bold gap-2">
 <Plus className="size-4" />
 <span>Publicar Primeiro Story</span>
 </Button>
 }
 />
 ) : (
 <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
 {filteredStories.map((story: any) => {
 const isVid =
 story.media_url?.includes(".mp4") ||
 story.media_url?.includes(".webm") ||
 story.media_url?.includes(".mov");

 return (
 <Card key={story.id} className="overflow-hidden group border-border/70 rounded-lg bg-card">
 <div className="relative aspect-9/16 bg-zinc-950 flex items-center justify-center overflow-hidden">
 {isVid ? (
 <video
 src={story.media_url}
 className="size-full object-cover"
 muted
 playsInline
 />
 ) : (
 <img
 src={story.media_url}
 alt="Story"
 className="size-full object-cover"
 />
 )}

 <div className="absolute top-2 left-2">
 <Badge
 variant={story.status === "active" ? "default" : "secondary"}
 className="text-xs font-bold"
 >
 {story.status === "active" ? "Ativo" : "Inativo"}
 </Badge>
 </div>

 <div className="absolute top-2 right-2 flex items-center gap-2 bg-foreground/60 px-2 py-1 rounded-md text-foreground text-xs font-mono">
 <Clock className="size-3" />
 <span>{story.duration_seconds || 15}s</span>
 </div>
 </div>

 <CardContent className="p-4 space-y-2">
 <div className="flex items-center justify-between text-xs text-muted-foreground">
 <span className="font-semibold text-foreground truncate max-w-35">
 {story.niche || "Geral"}
 </span>
 <span>Ordem: {story.sort_order}</span>
 </div>

 {story.link_url && (
 <div className="flex items-center gap-2 text-xs text-primary font-medium truncate">
 <LinkIcon className="size-3 shrink-0" />
 <span className="truncate">{story.link_url}</span>
 </div>
 )}

 <div className="pt-2 flex items-center justify-end gap-2 border-t border-border/50">
 <CrudActionsMenu
 entityName="Story"
 onDelete={() => handleDelete(story.id)}
 deleteConfirmTitle={`Excluir story "${story.title || "sem título"}"?`}
 deleteConfirmDescription="Esta ação removerá permanentemente o story e a mídia publicada da vitrine."
 />
 </div>
 </CardContent>
 </Card>
 );
 })}
 </div>
 )}
 </TabsContent>

 <TabsContent value="collabs" className="space-y-4">
 {collabs.length === 0 ? (
 <Card className="rounded-lg border-border/70">
 <CardContent className="p-8 text-center space-y-3">
 <div className="size-14 rounded-lg bg-purple-500/10 text-purple-600 flex items-center justify-center mx-auto">
 <Share2 className="size-7" />
 </div>
 <div className="space-y-1">
 <h3 className="text-base font-bold text-foreground">
 Co-Publicações com Influenciadores Regionais
 </h3>
 <p className="text-xs text-muted-foreground max-w-md mx-auto">
 Quando criadores parceiros e embaixadores marcarem sua empresa nos stories autorizando o compartilhamento, eles aparecerão aqui para sua aprovação em 1 clique.
 </p>
 </div>
 </CardContent>
 </Card>
 ) : (
 <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
 {collabs.map((collab) => (
 <Card key={collab.id} className="rounded-lg border-border/70 overflow-hidden bg-card">
 <CardContent className="p-4 space-y-3">
 <div className="flex items-center justify-between">
 <div className="flex items-center gap-2">
 <div className="size-9 rounded-full overflow-hidden bg-muted border border-border">
 {collab.creator?.avatar_url ? (
 <img src={collab.creator.avatar_url} alt="" className="size-full object-cover" />
 ) : (
 <div className="size-full flex items-center justify-center font-bold text-xs bg-purple-100 text-purple-700">
 {collab.creator?.name.slice(0, 2).toUpperCase()}
 </div>
 )}
 </div>
 <div>
 <span className="text-xs font-bold block text-foreground leading-tight">
 {collab.creator?.name}
 </span>
 <span className="text-xs font-mono text-muted-foreground">
 @{collab.creator?.handle}
 </span>
 </div>
 </div>

 <Badge
 variant={collab.status === "approved" ? "default" : collab.status === "rejected" ? "destructive" : "outline"}
 className="text-xs font-bold"
 >
 {collab.status === "approved" ? "Aprovado" : collab.status === "rejected" ? "Rejeitado" : "Pendente"}
 </Badge>
 </div>

 {collab.story && (
 <div className="aspect-9/16 rounded-lg overflow-hidden bg-zinc-950 max-h-55">
 <img src={collab.story.media_url} alt="" className="size-full object-cover" />
 </div>
 )}

 {collab.status === "pending" && (
 <div className="flex items-center gap-2 pt-2 border-t border-border/50">
 <Button
 size="sm"
 disabled={collabActionId === collab.id}
 onClick={() => handleCollabAction(collab.id, "approve")}
 className="flex-1 rounded-lg text-xs font-bold gap-2"
 >
 <CheckCircle className="size-3.5" />
 <span>Aprovar Story</span>
 </Button>
 <Button
 size="sm"
 variant="outline"
 disabled={collabActionId === collab.id}
 onClick={() => handleCollabAction(collab.id, "reject")}
 className="rounded-lg text-xs font-bold text-destructive hover:bg-destructive/10"
 >
 <XCircle className="size-3.5" />
 <span>Rejeitar</span>
 </Button>
 </div>
 )}
 </CardContent>
 </Card>
 ))}
 </div>
 )}
 </TabsContent>
 </Tabs>

 {/* Modal de Criação / Edição de Story */}
 <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
 <DialogContent className="sm:max-w-md rounded-lg">
 <form onSubmit={handleSave} className="space-y-4">
 <DialogHeader>
 <DialogTitle>{formData.id ? "Editar Story" : "Publicar Novo Story"}</DialogTitle>
 <DialogDescription>
 Informe o link da foto ou vídeo (formato vertical 9:16) para exibição na vitrine.
 </DialogDescription>
 </DialogHeader>

 <div className="space-y-4 py-2">
 <div className="space-y-2">
 <Label className="text-xs font-bold">Mídia do Story (Vertical 9:16)</Label>
 <ImageUpload
 value={formData.media_url}
 onChange={(url) => setFormData({ ...formData, media_url: url })}
 aspect={9 / 16}
 bucket="cms-media"
 helperText="Upload ou recorte de foto vertical 9:16"
 />
 </div>

 <div className="grid grid-cols-2 gap-3">
 <div className="space-y-2">
 <Label htmlFor="niche">Nicho da Vitrine</Label>
 <Select
 value={formData.niche}
 onValueChange={(val) => setFormData({ ...formData, niche: val })}
 >
 <SelectTrigger id="niche" className="rounded-lg">
 <SelectValue placeholder="Selecione o nicho" />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="geral">Geral (Todas as Vitrines)</SelectItem>
 <SelectItem value="gastronomia">Gastronomia e Delivery</SelectItem>
 <SelectItem value="mercado">Supermercado e Feira</SelectItem>
 <SelectItem value="moda">Moda e Vestuário</SelectItem>
 <SelectItem value="turismo">Turismo e Lazer</SelectItem>
 <SelectItem value="servicos">Serviços e Beleza</SelectItem>
 </SelectContent>
 </Select>
 </div>

 <div className="space-y-2">
 <Label htmlFor="duration">Duração (Segundos)</Label>
 <Input
 id="duration"
 type="number"
 min={5}
 max={300}
 value={formData.duration_seconds}
 onChange={(e) =>
 setFormData({ ...formData, duration_seconds: Number(e.target.value) })
 }
 className="rounded-lg font-mono"
 />
 </div>
 </div>

 <div className="space-y-2">
 <Label htmlFor="link_url">Link de Redirecionamento (Opcional)</Label>
 <Input
 id="link_url"
 placeholder="https://..."
 value={formData.link_url}
 onChange={(e) => setFormData({ ...formData, link_url: e.target.value })}
 className="rounded-lg"
 />
 </div>

 <div className="space-y-2">
 <Label htmlFor="link_cta">Texto do Botão CTA</Label>
 <Input
 id="link_cta"
 placeholder="Ex: Ver Produto, Pedir no WhatsApp"
 value={formData.link_cta}
 onChange={(e) => setFormData({ ...formData, link_cta: e.target.value })}
 className="rounded-lg"
 />
 </div>
 </div>

 <DialogFooter className="gap-2 sm:gap-0">
 <Button
 type="button"
 variant="outline"
 onClick={() => setIsModalOpen(false)}
 className="rounded-lg"
 >
 Cancelar
 </Button>
 <Button type="submit" disabled={isSubmitting} className="rounded-lg font-bold">
 {isSubmitting ? "Publicando..." : "Publicar Story"}
 </Button>
 </DialogFooter>
 </form>
 </DialogContent>
 </Dialog>
 </div>
 );
}
