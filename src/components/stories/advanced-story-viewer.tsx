/**
 * advanced-story-viewer.tsx — Visualizador de Stories Imersivo
 * Suporte a Fotos, Vídeos de até 60s, Interrupção de Vídeos Longos (5s countdown), Stickers, Collabs e Telemetria
 */

import React, { useState, useEffect, useRef, useCallback } from "react";
import { X, CaretLeft, CaretRight, SpeakerHigh, SpeakerSimpleSlash, ShoppingBag, SealCheck, Handshake, ArrowRight, Storefront, WhatsappLogo, ShareNetwork, Clock, WarningCircle, Play, Pause } from "@phosphor-icons/react";
import { type StoryGroupDTO, type StoryMediaItemDTO, recordStoryTelemetry } from "@/services/stories.functions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface AdvancedStoryViewerProps {
 groups: StoryGroupDTO[];
 initialGroupIndex?: number;
 initialStoryIndex?: number;
 isOpen: boolean;
 onClose: () => void;
 onOpenInternalOffer?: (offerIdOrUrl: string, story: StoryMediaItemDTO) => void;
 onSelectProduct?: (productId: string) => void;
 isBrandedApp?: boolean;
}

function isBlockedGlobalWaesyUrl(rawUrl?: string | null): boolean {
 if (!rawUrl) return false;
 const trimmed = rawUrl.trim();
 if (!trimmed || trimmed === "#") return true;
 let pathname = trimmed;
 try {
   if (/^https?:\/\//i.test(trimmed)) {
     pathname = new URL(trimmed).pathname;
   }
 } catch {
   // keep raw pathname
 }
 return /^\/?(checkout|workspace|conta|_store|mercado|entrar|loja|produto|turismo|evento|classificados)(\/|$|\?)/i.test(
   pathname,
 );
}

export function AdvancedStoryViewer({
 groups,
 initialGroupIndex = 0,
 initialStoryIndex = 0,
 isOpen,
 onClose,
 onOpenInternalOffer,
 onSelectProduct,
 isBrandedApp = false,
}: AdvancedStoryViewerProps) {
 const [groupIndex, setGroupIndex] = useState(initialGroupIndex);
 const [storyIndex, setStoryIndex] = useState(initialStoryIndex);
 const [progress, setProgress] = useState(0);
 const [isPaused, setIsPaused] = useState(false);
 const [isMuted, setIsMuted] = useState(false);

 // Controle de Vídeo Longo (>60s)
 const [showLongPrompt, setShowLongPrompt] = useState(false);
 const [longPromptCountdown, setLongPromptCountdown] = useState(5);

 const videoRef = useRef<HTMLVideoElement | null>(null);
 const progressTimerRef = useRef<any>(null);
 const longCountdownTimerRef = useRef<any>(null);
 const holdStartRef = useRef<number | null>(null);

 const currentGroup = groups[groupIndex];
 const currentStory = currentGroup?.stories[storyIndex];

 // Sincronizar índices iniciais ao abrir
 useEffect(() => {
 if (isOpen) {
 setGroupIndex(initialGroupIndex);
 setStoryIndex(initialStoryIndex);
 setProgress(0);
 setShowLongPrompt(false);
 setIsPaused(false);
 }
 }, [isOpen, initialGroupIndex, initialStoryIndex]);

 // Avançar para o próximo story ou próximo grupo
 const handleNext = useCallback(() => {
 setShowLongPrompt(false);
 setProgress(0);

 if (!currentGroup) return;

 if (storyIndex < currentGroup.stories.length - 1) {
 setStoryIndex((prev) => prev + 1);
 } else if (groupIndex < groups.length - 1) {
 setGroupIndex((prev) => prev + 1);
 setStoryIndex(0);
 } else {
 onClose();
 }
 }, [storyIndex, groupIndex, currentGroup, groups.length, onClose]);

 // Voltar para o story anterior ou grupo anterior
 const handlePrev = useCallback(() => {
 setShowLongPrompt(false);
 setProgress(0);

 if (storyIndex > 0) {
 setStoryIndex((prev) => prev - 1);
 } else if (groupIndex > 0) {
 const prevGroup = groups[groupIndex - 1];
 setGroupIndex((prev) => prev - 1);
 setStoryIndex(prevGroup.stories.length - 1);
 } else {
 setProgress(0);
 }
 }, [storyIndex, groupIndex, groups]);

 // Registrar visualização e telemetria
 useEffect(() => {
 if (isOpen && currentStory) {
 recordStoryTelemetry({
 data: {
 storyId: currentStory.id,
 eventType: "view",
 watchTimeSeconds: 0,
 },
 }).catch(() => {});
 }
 }, [isOpen, currentStory?.id]);

 // Motor de Progresso do Story
 useEffect(() => {
 if (!isOpen || !currentStory || isPaused || showLongPrompt) {
 if (progressTimerRef.current) clearInterval(progressTimerRef.current);
 return;
 }

 const duration = (currentStory.duration_seconds || 15) * 1000;
 const intervalMs = 40;
 const increment = (intervalMs / duration) * 100;

 progressTimerRef.current = setInterval(() => {
 setProgress((prev) => {
 // Se ultrapassar 60s em story longo e ainda não exibiu o prompt
 if (currentStory.duration_seconds > 60 && prev >= (60 / currentStory.duration_seconds) * 100 && !showLongPrompt) {
 setShowLongPrompt(true);
 setIsPaused(true);
 return prev;
 }

 if (prev >= 100) {
 handleNext();
 return 0;
 }
 return prev + increment;
 });
 }, intervalMs);

 return () => {
 if (progressTimerRef.current) clearInterval(progressTimerRef.current);
 };
 }, [isOpen, currentStory, isPaused, showLongPrompt, handleNext]);

 // Contagem regressiva de 5 segundos para pular vídeo longo
 useEffect(() => {
 if (showLongPrompt) {
 setLongPromptCountdown(5);
 longCountdownTimerRef.current = setInterval(() => {
 setLongPromptCountdown((prev) => {
 if (prev <= 1) {
 clearInterval(longCountdownTimerRef.current);
 setShowLongPrompt(false);
 setIsPaused(false);
 handleNext(); // Pula automaticamente se não interagir em 5s
 return 0;
 }
 return prev - 1;
 });
 }, 1000);

 return () => {
 if (longCountdownTimerRef.current) clearInterval(longCountdownTimerRef.current);
 };
 }
 }, [showLongPrompt, handleNext]);

 // Ação de Continuar Assistindo Vídeo Longo
 const handleContinueLongStory = () => {
 if (longCountdownTimerRef.current) clearInterval(longCountdownTimerRef.current);
 setShowLongPrompt(false);
 setIsPaused(false);
 if (videoRef.current) {
 videoRef.current.play().catch(() => {});
 }
 };

 // Gestos de Touch / Pointer Hold para pausar
 const handlePointerDown = () => {
 holdStartRef.current = Date.now();
 setIsPaused(true);
 if (videoRef.current) videoRef.current.pause();
 };

 const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
 const holdDuration = Date.now() - (holdStartRef.current || 0);
 setIsPaused(false);
 if (videoRef.current && !showLongPrompt) videoRef.current.play().catch(() => {});

 // Se foi apenas um clique rápido (não hold)
 if (holdDuration < 250) {
 const rect = e.currentTarget.getBoundingClientRect();
 const clickX = e.clientX - rect.left;
 const width = rect.width;

 if (clickX < width * 0.35) {
 handlePrev();
 } else {
 handleNext();
 }
 }
 };

 if (!isOpen || !currentGroup || !currentStory) return null;

 const isVideo =
 currentStory.media_url.includes(".mp4") ||
 currentStory.media_url.includes(".webm") ||
 currentStory.media_url.includes(".mov");

 return (
 <div
 className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/95 transition-colors duration-200 select-none"
 role="dialog"
 aria-modal="true"
 aria-label={`Stories de ${currentGroup.entityName}`}
 >
 {/* Botão de Fechar no Topo Direito */}
 <button
 onClick={onClose}
 className="absolute top-4 right-4 z-50 size-11 min-h-11 min-w-11 rounded-full bg-card hover:bg-muted text-foreground border border-border flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
 aria-label="Fechar visualizador de stories"
 >
 <X size={20} weight="bold" />
 </button>

 {/* Navegação entre Grupos (Desktop Chevrons) */}
 {groupIndex > 0 && (
 <button
 onClick={() => {
 setGroupIndex((prev) => prev - 1);
 setStoryIndex(0);
 setProgress(0);
 }}
 className="hidden md:flex absolute left-8 top-1/2 -translate-y-1/2 z-40 size-11 min-h-11 min-w-11 rounded-full bg-card hover:bg-muted text-foreground border border-border items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
 aria-label="Loja anterior"
 >
 <CaretLeft size={24} weight="bold" />
 </button>
 )}

 {groupIndex < groups.length - 1 && (
 <button
 onClick={() => {
 setGroupIndex((prev) => prev + 1);
 setStoryIndex(0);
 setProgress(0);
 }}
 className="hidden md:flex absolute right-8 top-1/2 -translate-y-1/2 z-40 size-11 min-h-11 min-w-11 rounded-full bg-card hover:bg-muted text-foreground border border-border items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
 aria-label="Próxima loja"
 >
 <CaretRight size={24} weight="bold" />
 </button>
 )}

 {/* ── Frame Central do Story (Proporção 9:16 Responsiva) ── */}
 <div
 className="relative w-full max-w-sm md:max-w-md h-full sm:h-5/6 sm:max-h-full sm:rounded-2xl overflow-hidden bg-zinc-950 border border-zinc-800 flex flex-col justify-between"
 onPointerDown={handlePointerDown}
 onPointerUp={handlePointerUp}
 >
 {/* ── 1. Barras de Progresso Segmentadas no Topo ── */}
 <div className="absolute top-3 inset-x-3 z-30 flex items-center gap-2 pointer-events-none">
 {currentGroup.stories.map((s, idx) => (
 <div key={s.id} className="h-1 flex-1 rounded-full bg-zinc-700 overflow-hidden">
 <div
 className="h-full bg-zinc-100 transition-colors duration-100 ease-linear"
 style={{
 width: idx < storyIndex ? "100%" : idx === storyIndex ? `${progress}%` : "0%",
 }}
 />
 </div>
 ))}
 </div>

 {/* ── 2. Cabeçalho do Autor / Loja / Criador ── */}
 <div className="absolute top-7 inset-x-3 z-30 flex items-center justify-between pointer-events-auto">
 <div className="flex items-center gap-3">
 <div className="size-10 rounded-full overflow-hidden border-2 border-primary bg-zinc-800 shrink-0">
 {currentGroup.entityAvatarUrl ? (
 <img
 src={currentGroup.entityAvatarUrl}
 alt={currentGroup.entityName}
 onError={(e) => {
   (e.currentTarget as HTMLElement).style.display = "none";
 }}
 className="size-full object-cover"
 />
 ) : (
 <div className="size-full flex items-center justify-center bg-zinc-800 text-zinc-100 font-bold text-xs">
 {currentGroup.entityName.slice(0, 2).toUpperCase()}
 </div>
 )}
 </div>

 <div className="min-w-0">
 <div className="flex items-center gap-2">
 <span className="text-sm font-bold text-zinc-100 leading-none truncate">
 {currentGroup.entityName}
 </span>

 {currentGroup.isOfficialAmbassador && (
 <Badge className="bg-violet-950 text-violet-100 border border-violet-700 text-xs font-bold px-2 py-1 rounded-md">
 <SealCheck size={12} weight="fill" className="mr-1" />
 {currentGroup.ambassadorBadgeLabel || "Embaixador"}
 </Badge>
 )}

 {currentStory.is_sponsored && (
 <Badge className="bg-muted text-warning-strong border border-border text-xs font-bold px-2 py-1 rounded-md">
 Patrocinado
 </Badge>
 )}
 </div>

 <div className="flex items-center gap-2 text-xs text-neutral-300">
 {currentGroup.entityHandle && <span>{currentGroup.entityHandle}</span>}
 <span>•</span>
 <span>Há 3h</span>
 </div>
 </div>
 </div>

 <div className="flex items-center gap-1">
 {isVideo && (
 <button
 onClick={(e) => {
 e.stopPropagation();
 setIsMuted(!isMuted);
 }}
 className="size-11 min-h-11 min-w-11 rounded-full bg-card text-foreground hover:bg-muted border border-border flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
 aria-label={isMuted ? "Ativar som" : "Desativar som"}
 >
 {isMuted ? <SpeakerSimpleSlash size={18} weight="bold" /> : <SpeakerHigh size={18} weight="bold" />}
 </button>
 )}
 </div>
 </div>

 {/* ── 3. Mídia Central (Foto ou Vídeo em Alta Definição) ── */}
 <div className="absolute inset-0 size-full flex items-center justify-center bg-zinc-950">
 {isVideo ? (
 <video
 ref={videoRef}
 src={currentStory.media_url}
 autoPlay
 playsInline
 muted={isMuted}
 className="size-full object-cover"
 />
 ) : (
 <img
 src={currentStory.media_url}
 alt="Story"
 onError={(e) => {
   (e.currentTarget as HTMLElement).style.display = "none";
 }}
 className="size-full object-cover"
 loading="eager"
 />
 )}

 {/* Scrim Escuro para Legibilidade */}
 <div className="absolute inset-0 bg-zinc-950/40 pointer-events-none" />
 </div>

 {/* ── 4. Prompt Interativo de Vídeo Longo (>60s com Countdown de 5s) ── */}
 {showLongPrompt && (
 <div className="absolute inset-0 z-40 bg-zinc-950/90 flex flex-col items-center justify-center p-6 text-center space-y-4">
 <div className="size-14 rounded-lg bg-zinc-800 border border-zinc-700 text-zinc-100 flex items-center justify-center">
 <Clock size={32} weight="bold" />
 </div>

 <div className="space-y-1">
 <h4 className="text-base font-bold text-zinc-100">Storie Longo em Exibição</h4>
 <p className="text-xs text-zinc-300 max-w-xs">
 Este conteúdo possui mais de 60 segundos. Deseja continuar assistindo?
 </p>
 </div>

 <div className="flex flex-col gap-3 w-full max-w-xs pt-2">
 <Button
 onClick={(e) => {
 e.stopPropagation();
 handleContinueLongStory();
 }}
 className="w-full h-11 min-h-11 rounded-lg bg-primary text-primary-foreground font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
 >
 <span>Continuar assistindo</span>
 <ArrowRight size={14} weight="bold" />
 </Button>

 <Button
 variant="ghost"
 onClick={(e) => {
 e.stopPropagation();
 handleNext();
 }}
 className="w-full h-11 min-h-11 rounded-lg text-zinc-200 hover:text-zinc-50 hover:bg-zinc-800 text-xs font-semibold cursor-pointer"
 >
 Pular em {longPromptCountdown}s...
 </Button>
 </div>
 </div>
 )}

 {/* ── 5. Rodapé Interativo com Stickers, Links e CTAs ── */}
 <div className="relative z-30 p-4 space-y-3 pointer-events-auto">
 {/* Card Flutuante de Produto Marcado */}
 {currentStory.product_info && (
 <div className="flex items-center justify-between p-3 rounded-lg bg-card border border-border text-foreground">
 <div className="flex items-center gap-3 min-w-0">
 {currentStory.product_info.image_url ? (
 <img
 src={currentStory.product_info.image_url}
 alt={currentStory.product_info.title}
 onError={(e) => {
   (e.currentTarget as HTMLElement).style.display = "none";
 }}
 className="size-10 rounded-lg object-cover shrink-0"
 />
 ) : (
 <div className="size-10 rounded-lg bg-muted border border-border flex items-center justify-center shrink-0">
 <ShoppingBag size={18} weight="bold" />
 </div>
 )}
 <div className="min-w-0">
 <span className="text-xs font-bold block line-clamp-2 text-anti-truncate leading-tight">
 {currentStory.product_info.title}
 </span>
 <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300">
 {(currentStory.product_info.price_cents / 100).toLocaleString("pt-BR", {
 style: "currency",
 currency: "BRL",
 })}
 </span>
 </div>
 </div>

 {onSelectProduct ? (
 <Button
 size="sm"
 type="button"
 onClick={() => {
   const prodId = currentStory.product_info?.id;
   onClose();
   if (prodId) onSelectProduct(prodId);
 }}
 className="h-11 min-h-11 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 font-bold text-xs px-4 shrink-0 flex items-center justify-center cursor-pointer"
 >
 Comprar
 </Button>
 ) : (
 <Button
 size="sm"
 asChild
 className="h-11 min-h-11 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 font-bold text-xs px-4 shrink-0 flex items-center justify-center"
 >
 <a href={`/produto/${currentStory.product_info.id}`}>Comprar</a>
 </Button>
 )}
 </div>
 )}

 {/* Botão de Oferta Interna no App ou Link Externo */}
 {(currentStory.link_url || currentStory.hot_offer_id) && (
   onOpenInternalOffer && (currentStory.hot_offer_id || currentStory.link_url?.includes("offer=")) ? (
     <Button
       type="button"
       data-testid="story-open-internal-offer-btn"
       onClick={() => {
         const targetOffer =
           currentStory.hot_offer_id ||
           new URLSearchParams(currentStory.link_url?.split("?")[1] || "").get("offer") ||
           currentStory.link_url ||
           "";
         onClose();
         onOpenInternalOffer(targetOffer, currentStory);
       }}
       className="w-full h-11 min-h-11 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
     >
       <span>{currentStory.link_cta || "Ver Descrição da Oferta"}</span>
       <ArrowRight size={14} weight="bold" />
     </Button>
   ) : !isBrandedApp || !isBlockedGlobalWaesyUrl(currentStory.link_url) ? (
     <Button
       asChild
       className="w-full h-11 min-h-11 rounded-lg bg-card hover:bg-muted text-foreground border border-border font-bold text-xs flex items-center justify-center gap-2 transition-colors"
     >
       <a href={currentStory.link_url || "#"} target="_blank" rel="noopener noreferrer">
         <span>{currentStory.link_cta || "Ver Descrição da Oferta"}</span>
         <ArrowRight size={14} weight="bold" />
       </a>
     </Button>
   ) : null
 )}

 {/* Hashtags e Badge de Co-Publicação */}
 {currentStory.collab_info && (
 <div className="flex items-center gap-2 text-xs text-zinc-200 font-medium">
 <Handshake size={14} weight="bold" className="text-zinc-200" />
 <span>Publicado em parceria com {currentStory.collab_info.creator_name}</span>
 </div>
 )}
 </div>
 </div>
 </div>
 );
}
