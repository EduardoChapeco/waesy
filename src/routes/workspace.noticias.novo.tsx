import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Newspaper, Plus, Trash2, Image, Video, Quote, Heading, AlignLeft, ArrowLeft, CheckCircle2, Loader2, Eye, Sliders, Globe, Link as LinkIcon, X, Lock, BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NativeBackButton } from "@/components/ui/native-back-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/commerce/page-header";
import { ImageUpload } from "@/components/ui/image-upload";
import { SeoGeoOptimizationPanel, type SeoGeoMetadata } from "@/components/seo";
import { createArticle, type NewsSectionDTO } from "@/services/news.functions";
import {
  listWorkspaceMagazineIssues,
  upsertMagazineIssueArticle,
  type MagazineIssueDTO,
  type MagazineLayoutVariant,
} from "@/services/magazine.functions";
import { processUrlWithAI } from "@/services/mining.functions";
import { toast } from "sonner";
import { NicheOperationalGuard } from "@/components/workspace/niche-operational-guard";

export const Route = createFileRoute("/workspace/noticias/novo")({
 head: () => ({ meta: [{ title: "Nova Matéria | Redação Waesy | Workspace Waesy" }] }),
 component: () => (
   <NicheOperationalGuard
     requiredNiches={["news", "creator"]}
     toolTitle="Nova Matéria Editorial"
     toolDescription="A publicação de reportagens e matérias é exclusiva para portais de notícias e criadores editoriais."
   >
     <WorkspaceNovaMateriaPage />
   </NicheOperationalGuard>
 ),
});

function WorkspaceNovaMateriaPage() {
 const navigate = useNavigate();
 const [isSubmitting, setIsSubmitting] = useState(false);

 // IA Importer State
 const [showAiImport, setShowAiImport] = useState(false);
 const [aiUrl, setAiUrl] = useState("");
 const [aiTone, setAiTone] = useState<"editorial" | "profissional" | "tecnico" | "persuasivo" | "minimalista">("editorial");
 const [isAiProcessing, setIsAiProcessing] = useState(false);
 const [extractedSourceDomain, setExtractedSourceDomain] = useState<string | null>(null);

 // Campos principais
 const [title, setTitle] = useState("");
 const [slug, setSlug] = useState("");
 const [kicker, setKicker] = useState("");
 const [subtitle, setSubtitle] = useState("");
 const [category, setCategory] = useState("cidade");
 const [editorialStage, setEditorialStage] = useState<"em_apuracao" | "apurado" | "publicado" | "oculto">("publicado");
 const [isMembersOnly, setIsMembersOnly] = useState<boolean>(false);
 const [magazineIssues, setMagazineIssues] = useState<MagazineIssueDTO[]>([]);
 const [selectedIssueId, setSelectedIssueId] = useState<string>("");
 const [magazineSection, setMagazineSection] = useState<string>("Reportagem");
 const [magazineLayout, setMagazineLayout] = useState<MagazineLayoutVariant>("double_spread");

 useEffect(() => {
   listWorkspaceMagazineIssues()
     .then((rows) => setMagazineIssues(Array.isArray(rows) ? rows : []))
     .catch(() => setMagazineIssues([]));
 }, []);
 const [coverMediaUrl, setCoverMediaUrl] = useState("");
 const [coverMediaType, setCoverMediaType] = useState<"image" | "video" | "gif">("image");
 const [readingTime, setReadingTime] = useState(3);
 const [tags, setTags] = useState<string[]>([]);
 const [tagsInput, setTagsInput] = useState("");
 const [seoGeo, setSeoGeo] = useState<SeoGeoMetadata>({
   seoTitle: "",
   seoDescription: "",
   keywords: [],
   allowAiIndexing: true,
 });

 // Seções do artigo
 const [sections, setSections] = useState<NewsSectionDTO[]>([
 { type: "paragraph", content: "" },
 ]);

 const handleTitleChange = (val: string) => {
 setTitle(val);
 if (!slug || slug === title.toLowerCase().replace(/[^a-z0-9]+/g, "-")) {
 const generated = val
 .toLowerCase()
 .normalize("NFD")
 .replace(/[\u0300-\u036f]/g, "")
 .replace(/[^a-z0-9]+/g, "-")
 .replace(/(^-|-$)+/g, "");
 setSlug(generated);
 }
 };

 const addSection = (type: "paragraph" | "heading" | "quote" | "gallery" | "video") => {
 setSections([...sections, { type, content: "" }]);
 };

 const updateSectionContent = (index: number, content: string | string[], caption?: string) => {
 const updated = [...sections];
 updated[index] = { ...updated[index], content, caption };
 setSections(updated);
 };

 const removeSection = (index: number) => {
 if (sections.length <= 1) return;
 setSections(sections.filter((_, i) => i !== index));
 };

 const handleAiExtract = async (e: React.FormEvent) => {
 e.preventDefault();
 if (!aiUrl.trim()) return;

 setIsAiProcessing(true);
 try {
 const result = await processUrlWithAI({
 data: {
 url: aiUrl.trim(),
 tone: aiTone,
 content_type: "news",
 auto_enqueue: false,
 consume_tokens: false,
 },
 });

 if (result.ai_structured_title) handleTitleChange(result.ai_structured_title);
 if (result.ai_structured_subtitle) setSubtitle(result.ai_structured_subtitle);
 if (result.ai_suggested_kicker) setKicker(result.ai_suggested_kicker);
 if (result.ai_suggested_category) setCategory(result.ai_suggested_category);
 if (result.ai_suggested_cover_url) setCoverMediaUrl(result.ai_suggested_cover_url);
 if (result.ai_estimated_reading_time) setReadingTime(result.ai_estimated_reading_time);

 if (result.ai_structured_sections && Array.isArray(result.ai_structured_sections) && result.ai_structured_sections.length > 0) {
 setSections(result.ai_structured_sections as NewsSectionDTO[]);
 }

 setExtractedSourceDomain(result.source_domain);
 setShowAiImport(false);
 setAiUrl("");
 toast.success(`Notícia estruturada com sucesso! Qualidade: ${result.quality_score || 80}/100`);
 } catch (err: any) {
 toast.error(err.message || "Erro ao extrair conteúdo da URL");
 } finally {
 setIsAiProcessing(false);
 }
 };

 const handleSubmit = async (status: "published" | "draft") => {
 if (!title.trim() || title.length < 3) {
 toast.error("Informe um título com pelo menos 3 caracteres.");
 return;
 }
 if (!slug.trim()) {
 toast.error("Informe o slug identificador da matéria.");
 return;
 }

 const validSections = sections.filter((s) => String(s.content).trim().length > 0);
 if (validSections.length === 0 && !subtitle.trim()) {
 toast.error("Adicione pelo menos um parágrafo de conteúdo.");
 return;
 }

 setIsSubmitting(true);
 try {
 const created = await createArticle({
 data: {
 title: title.trim(),
 slug: slug.trim(),
 kicker: kicker.trim() || undefined,
 subtitle: subtitle.trim() || undefined,
 content_sections: validSections,
 cover_media_url: coverMediaUrl.trim() || undefined,
 cover_media_type: coverMediaType,
 category,
 tags: tags.length > 0 ? tags : [category, "noticias", "regiao", "brasil"],
 reading_time_minutes: readingTime,
 status,
 editorial_stage: editorialStage,
 is_members_only: isMembersOnly,
 },
 });

 if (created?.id && selectedIssueId) {
   await upsertMagazineIssueArticle({
     data: {
       issue_id: selectedIssueId,
       article_id: created.id,
       section_name: magazineSection.trim() || "Reportagem",
       sort_order: 0,
       layout_variant: magazineLayout,
     },
   });
 }

 toast.success(
 status === "published"
 ? "Matéria publicada com sucesso!"
 : "Rascunho salvo com sucesso!",
 );
 navigate({ to: "/workspace/noticias" });
 } catch (err: unknown) {
 toast.error((err instanceof Error ? err.message : String(err)) || "Erro ao salvar matéria.");
 } finally {
 setIsSubmitting(false);
 }
 };

 return (
 <div className="w-full px-0 sm:px-0 space-y-6 pb-20 animate-in fade-in duration-200">
 {/* Header */}
 <PageHeader /* design-lint-ignore DL-15 reason:"onClick pertence a controle interno do slot; o elemento em si nao e interativo" expiry:"2027-12-31" */
 eyebrow="Redação"
 title="Nova Matéria"
 actions={
 <div className="flex items-center gap-2">
 <NativeBackButton fallbackHref="/workspace/noticias" />
 <Button
 type="button"
 variant="outline"
 size="sm"
 onClick={() => setShowAiImport(!showAiImport)}
 className="rounded-lg font-bold text-xs border-primary/40 text-primary hover:bg-primary/10"
 >
 <Globe className="size-3.5 mr-2" />
 Importar de Link
 </Button>
 <Button
 type="button"
 variant="outline"
 size="sm"
 disabled={isSubmitting}
 onClick={() => handleSubmit("draft")}
 className="rounded-lg font-bold text-xs"
 >
 Salvar Rascunho
 </Button>
 <Button
 type="button"
 size="sm"
 disabled={isSubmitting}
 onClick={() => handleSubmit("published")}
 className="rounded-lg font-bold text-xs bg-primary text-primary-foreground"
 >
 {isSubmitting ? (
 <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none mr-2" />
 ) : (
 <CheckCircle2 className="size-3.5 mr-2" />
 )}
 <span>Publicar</span>
 </Button>
 </div>
 }
 />

 {/* ── Modal / Caixa de Importação IA ── */}
 {showAiImport && (
 <div className="p-5 rounded-lg bg-primary/5 border border-primary/30 space-y-4">
 <div className="flex items-center justify-between">
 <div className="flex items-center gap-2">
 <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
 <Globe className="size-4" />
 </div>
 <div>
 <h3 className="text-sm font-bold text-foreground">Importar Notícia de Link Externo</h3>
 <p className="text-xs text-muted-foreground">Cole a URL de qualquer portal de notícias para estruturar os blocos editoriais automaticamente.</p>
 </div>
 </div>
 <button onClick={() => setShowAiImport(false)} className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring text-muted-foreground hover:text-foreground">
 <X className="size-4" />
 </button>
 </div>

 <form onSubmit={handleAiExtract} className="space-y-3">
 <div className="flex flex-col sm:flex-row gap-2">
 <div className="relative flex-1">
 <LinkIcon className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
 <Input
 type="url"
 placeholder="https://g1.globo.com/sc/..."
 value={aiUrl}
 onChange={(e) => setAiUrl(e.target.value)}
 className="rounded-lg h-10 pl-9 text-xs border-border/60"
 required
 />
 </div>
 <select
 value={aiTone}
 onChange={(e) => setAiTone(e.target.value as any)}
 className="h-10 px-3 rounded-lg border border-border/60 bg-background text-xs font-semibold"
 >
 <option value="editorial">Tom Editorial</option>
 <option value="profissional">Tom Profissional</option>
 <option value="imparcial">Tom Imparcial / Factual</option>
 </select>
 <Button
 type="submit"
 disabled={isAiProcessing || !aiUrl.trim()}
 className="rounded-lg font-bold text-xs bg-primary text-primary-foreground gap-2 h-10 px-4 shrink-0 min-h-11 sm:min-h-0"
 >
 {isAiProcessing ? (
 <>
 <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
 Processando...
 </>
 ) : (
 <>
 <Globe className="size-3.5" />
 Estruturar Matéria
 </>
 )}
 </Button>
 </div>
 </form>
 </div>
 )}

 {extractedSourceDomain && (
 <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-600 font-medium">
 <CheckCircle2 className="size-3.5" />
 <span>Conteúdo importado e reestruturado a partir de: <strong>{extractedSourceDomain}</strong></span>
 </div>
 )}

 <div className="space-y-6">
 {/* ── 1. Metadados e Manchete ── */}
 <div className="p-5 rounded-lg bg-card border border-border/60 space-y-4">
 <span className="text-xs font-black uppercase tracking-wider text-primary">
 1. Estrutura Editorial
 </span>

 <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
 <div className="space-y-2">
 <Label className="text-xs font-bold">Chapéu / Kicker</Label>
 <Input
 placeholder="Ex: POLÍTICA LOCAL"
 value={kicker}
 onChange={(e) => setKicker(e.target.value)}
 className="rounded-lg h-10 uppercase text-xs border-border/60"
 />
 </div>

 <div className="space-y-2 sm:col-span-2">
 <Label className="text-xs font-bold">Categoria / Editoria</Label>
 <select
 value={category}
 onChange={(e) => setCategory(e.target.value)}
 className="w-full h-10 px-3 rounded-lg border border-border/60 bg-background text-xs font-semibold"
 >
 <option value="cidade">Cidade e Região</option>
 <option value="politica">Política</option>
 <option value="economia">Economia e Negócios</option>
 <option value="cultura">Cultura e Lazer</option>
 <option value="esportes">Esportes</option>
 <option value="tecnologia">Inovação e Tecnologia</option>
 <option value="geral">Geral</option>
 </select>
 </div>
 </div>

 <div className="space-y-2">
 <Label className="text-xs font-bold">Manchete / Título Principal *</Label>
 <Input
 placeholder="Digite o título da matéria..."
 value={title}
 onChange={(e) => handleTitleChange(e.target.value)}
 className="rounded-lg h-11 text-sm font-bold border-border/60"
 />
 </div>

 <div className="space-y-2">
 <Label className="text-xs font-bold">Subtítulo / Lead</Label>
 <textarea
 placeholder="Breve resumo ou linha de apoio da matéria..."
 value={subtitle}
 onChange={(e) => setSubtitle(e.target.value)}
 rows={2}
 className="w-full p-3 rounded-lg border border-border/60 bg-background text-xs font-medium resize-none focus:outline-none focus:border-primary"
 />
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
 <div className="space-y-2">
 <Label className="text-xs font-bold">Slug URL *</Label>
 <Input
 placeholder="slug-da-materia"
 value={slug}
 onChange={(e) => setSlug(e.target.value)}
 className="rounded-lg h-10 font-mono text-xs border-border/60"
 />
 </div>

 <div className="space-y-2">
 <Label className="text-xs font-bold">Tempo Estimado de Leitura (minutos)</Label>
 <Input
 type="number"
 min={1}
 max={60}
 value={readingTime}
 onChange={(e) => setReadingTime(parseInt(e.target.value) || 3)}
 className="rounded-lg h-10 text-xs border-border/60"
 />
 </div>
 </div>

 <div className="space-y-2">
 <Label className="text-xs font-bold">Palavras-chave SEO e Indexação (separadas por vírgula)</Label>
 <Input
 placeholder="Ex: politica, economia, chapeco, agricultura, saude"
 value={tagsInput}
 onChange={(e) => {
   setTagsInput(e.target.value);
   const parsed = e.target.value.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
   setTags(parsed);
 }}
 className="rounded-lg h-10 text-xs border-border/60"
 />
 <p className="text-2xs text-muted-foreground">Essas tags alimentam metatags do Googlebot, sitemap de notícias e indexação para IAs.</p>
 </div>

 <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
   <div className="space-y-2">
     <Label htmlFor="editorial-stage" className="text-xs font-bold">
       Estágio Editorial
     </Label>
     <select
       id="editorial-stage"
       value={editorialStage}
       onChange={(e) => setEditorialStage(e.target.value as any)}
       className="h-11 w-full rounded-lg border border-border/60 bg-background px-3 text-xs text-foreground"
     >
       <option value="publicado">Publicado</option>
       <option value="apurado">Apurado (Pronto)</option>
       <option value="em_apuracao">Em Apuração</option>
       <option value="oculto">Oculto</option>
     </select>
   </div>
   <div className="flex items-end">
     <label className="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg border border-border/60 bg-muted/30 px-3 py-2 text-xs font-medium">
       <input
         type="checkbox"
         checked={isMembersOnly}
         onChange={(e) => setIsMembersOnly(e.target.checked)}
         className="size-4"
       />
       <Lock className="size-4 text-primary" />
       <span>Exclusivo para Assinantes (Paywall)</span>
     </label>
   </div>
 </div>

 <div className="space-y-3 rounded-xl border border-border/60 bg-muted/20 p-4">
   <div className="flex items-center gap-2 text-xs font-bold text-foreground">
     <BookOpen className="size-4 text-primary" />
     Publicação Simultânea na Revista Digital Mensal (Opcional)
   </div>
   <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
     <select
       aria-label="Edição da Revista"
       value={selectedIssueId}
       onChange={(e) => setSelectedIssueId(e.target.value)}
       className="h-11 w-full rounded-lg border border-border/60 bg-background px-3 text-xs text-foreground"
     >
       <option value="">Não incluir em edição mensal</option>
       {magazineIssues.map((iss) => (
         <option key={iss.id} value={iss.id}>
           Ed. #{iss.edition_number} ({iss.month}/{iss.year}) - {iss.title}
         </option>
       ))}
     </select>
     <Input
       placeholder="Editoria na revista (ex: Capa)"
       value={magazineSection}
       onChange={(e) => setMagazineSection(e.target.value)}
       disabled={!selectedIssueId}
       className="h-11 text-xs"
     />
     <select
       aria-label="Layout na Revista"
       value={magazineLayout}
       onChange={(e) => setMagazineLayout(e.target.value as MagazineLayoutVariant)}
       disabled={!selectedIssueId}
       className="h-11 w-full rounded-lg border border-border/60 bg-background px-3 text-xs text-foreground"
     >
       <option value="cover_story">Matéria de Capa</option>
       <option value="double_spread">Página Dupla</option>
       <option value="column">Coluna Editorial</option>
       <option value="brief">Nota Rápida</option>
       <option value="photo_essay">Ensaio Fotográfico</option>
     </select>
   </div>
 </div>
 </div>

 {/* ── 2. Mídia de Capa ── */}
 <div className="p-5 rounded-lg bg-card border border-border/60 space-y-4">
 <span className="text-xs font-black uppercase tracking-wider text-primary">
 2. Imagem de Capa
 </span>

 <div className="space-y-2 max-w-xl">
 <ImageUpload
 value={coverMediaUrl}
 onChange={(url) => setCoverMediaUrl(url)}
 aspectPreset="widescreen"
 bucket="cms-media"
 helperText="Upload ou recorte de imagem em formato panorâmico (16:10 / 16:9)"
 />
 </div>
 </div>

 {/* ── 3. Painel de Otimização SEO, GEO e Agentes de IA ── */}
 <SeoGeoOptimizationPanel
   value={seoGeo}
   onChange={(upd) => {
     setSeoGeo(upd);
     if (upd.keywords && upd.keywords.length > 0) {
       setTags(upd.keywords);
       setTagsInput(upd.keywords.join(", "));
     }
   }}
   referenceTitle={title}
   referenceDescription={subtitle}
 />

 {/* ── 4. Corpo da Matéria (Blocos) ── */}
 <div className="p-5 rounded-lg bg-card border border-border/60 space-y-4">
 <div className="flex items-center justify-between">
 <span className="text-xs font-black uppercase tracking-wider text-primary">
 3. Conteúdo da Matéria ({sections.length} seções)
 </span>

 <div className="flex items-center gap-2">
 <Button
 type="button"
 variant="outline"
 size="sm"
 onClick={() => addSection("paragraph")}
 className="h-8 text-xs font-bold gap-1 rounded-lg min-h-11 sm:min-h-0"
 >
 <AlignLeft className="size-3" />
 Parágrafo
 </Button>
 <Button
 type="button"
 variant="outline"
 size="sm"
 onClick={() => addSection("heading")}
 className="h-8 text-xs font-bold gap-1 rounded-lg min-h-11 sm:min-h-0"
 >
 <Heading className="size-3" />
 Subtítulo
 </Button>
 <Button
 type="button"
 variant="outline"
 size="sm"
 onClick={() => addSection("quote")}
 className="h-8 text-xs font-bold gap-1 rounded-lg min-h-11 sm:min-h-0"
 >
 <Quote className="size-3" />
 Citação
 </Button>
 <Button
 type="button"
 variant="outline"
 size="sm"
 onClick={() => addSection("gallery")}
 className="h-8 text-xs font-bold gap-1 rounded-lg min-h-11 sm:min-h-0"
 >
 <Image className="size-3" />
 Foto
 </Button>
 <Button
 type="button"
 variant="outline"
 size="sm"
 onClick={() => addSection("video")}
 className="h-8 text-xs font-bold gap-1 rounded-lg min-h-11 sm:min-h-0"
 >
 <Video className="size-3" />
 Vídeo
 </Button>
 </div>
 </div>

 <div className="space-y-3">
 {sections.map((section, idx) => (
 <div
 key={idx}
 className="p-4 rounded-lg bg-background border border-border/60 space-y-2 relative group"
 >
 <div className="flex items-center justify-between text-xs text-muted-foreground font-mono">
 <span className="uppercase text-xs font-bold">
 {section.type === "paragraph" && "Parágrafo"}
 {section.type === "heading" && "Subtítulo de Seção"}
 {section.type === "quote" && "Citação / Aspas"}
 {section.type === "gallery" && "Foto / Imagem"}
 {section.type === "video" && "Vídeo"}
 </span>
 {sections.length > 1 && (
 <button
 type="button"
 onClick={() => removeSection(idx)}
 className="text-muted-foreground hover:text-destructive p-1 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 title="Remover seção"
 >
 <Trash2 className="size-3.5" />
 </button>
 )}
 </div>

 {section.type === "heading" ? (
 <Input
 placeholder="Digite o subtítulo da seção..."
 value={typeof section.content === "string" ? section.content : ""}
 onChange={(e) => updateSectionContent(idx, e.target.value)}
 className="rounded-lg font-bold text-sm h-10"
 />
 ) : section.type === "quote" ? (
 <div className="space-y-2">
 <textarea
 placeholder="Texto da declaração ou citação..."
 value={typeof section.content === "string" ? section.content : ""}
 onChange={(e) => updateSectionContent(idx, e.target.value, section.caption)}
 rows={2}
 className="w-full p-3 rounded-lg border border-border/60 bg-card text-xs italic resize-none focus:outline-none focus:border-primary"
 />
 <Input
 placeholder="Fonte / Autor da declaração (ex: Prefeito Municipal)"
 value={section.caption || ""}
 onChange={(e) => updateSectionContent(idx, typeof section.content === "string" ? section.content : section.content.join("\n"), e.target.value)}
 className="rounded-lg text-xs h-8"
 />
 </div>
 ) : section.type === "video" ? (
 <div className="space-y-2">
 <Input
 type="url"
 placeholder="URL do vídeo (.mp4, .webm ou stream direto)..."
 value={typeof section.content === "string" ? section.content : ""}
 onChange={(e) => updateSectionContent(idx, e.target.value, section.caption)}
 className="rounded-lg text-xs h-11 sm:h-9"
 />
 <Input
 placeholder="Legenda do vídeo / Crédito..."
 value={section.caption || ""}
 onChange={(e) => updateSectionContent(idx, section.content, e.target.value)}
 className="rounded-lg text-xs h-11 sm:h-9"
 />
 </div>
 ) : section.type === "gallery" ? (
 <div className="space-y-2">
 <ImageUpload
 value={typeof section.content === "string" ? section.content : ""}
 onChange={(url) => updateSectionContent(idx, url, section.caption)}
 aspectPreset="widescreen"
 bucket="cms-media"
 helperText="Upload ou recorte da imagem (16:9 / 4:3)"
 />
 <Input
 placeholder="Legenda da foto / Crédito (ex: Foto: Divulgação / Acervo)"
 value={section.caption || ""}
 onChange={(e) => updateSectionContent(idx, section.content, e.target.value)}
 className="rounded-lg text-xs h-8"
 />
 </div>
 ) : (
 <textarea
 placeholder="Escreva o parágrafo..."
 value={typeof section.content === "string" ? section.content : ""}
 onChange={(e) => updateSectionContent(idx, e.target.value)}
 rows={4}
 className="w-full p-3 rounded-lg border border-border/60 bg-card text-xs font-normal leading-relaxed resize-none focus:outline-none focus:border-primary"
 />
 )}
 </div>
 ))}
 </div>
 </div>
 </div>
 </div>
 );
}
