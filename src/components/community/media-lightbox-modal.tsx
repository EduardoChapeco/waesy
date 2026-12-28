import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { X, Heart, MessageSquare, ChevronLeft, ChevronRight, Share2, Download, Eye } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { toggleMediaLike, getPostMediaStats, type MuralFeedItem } from "@/services/social.functions";
import { PostCommentsDrawer } from "@/components/community/post-comments-drawer";
import { toast } from "sonner";

export interface MediaLightboxModalProps {
  isOpen: boolean;
  onClose: () => void;
  post?: MuralFeedItem;
  mediaUrls?: string[];
  initialIndex?: number;
  initialMediaIndex?: number;
  postContext?: {
    authorName?: string;
    authorAvatar?: string | null;
    caption?: string | null;
    createdAt?: string;
  };
}

export function MediaLightboxModal({
  isOpen,
  onClose,
  post: providedPost,
  mediaUrls,
  initialIndex,
  initialMediaIndex,
  postContext,
}: MediaLightboxModalProps) {
  const mediaList = providedPost?.media_urls || mediaUrls || [];
  const startIdx = initialMediaIndex ?? initialIndex ?? 0;
  const post: MuralFeedItem = providedPost || {
    id: "context-preview",
    type: "post",
    content_text: postContext?.caption || null,
    media_urls: mediaList,
    post_type: "photo",
    created_at: postContext?.createdAt || new Date().toISOString(),
    likes_count: 0,
    comments_count: 0,
    user_liked: false,
    author: {
      id: "author",
      name: postContext?.authorName || "Perfil",
      avatar_url: postContext?.authorAvatar || null,
      is_store: false,
    },
    reference_type: "none",
    reference_id: null,
  };

  const [currentIndex, setCurrentIndex] = useState(startIdx);
  const [isCommentDrawerOpen, setIsCommentDrawerOpen] = useState(false);
  const qc = useQueryClient();

  const currentMediaUrl = post.media_urls[currentIndex] || "";

 const isRealPostId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(post.id);

 // Query para estatísticas exclusivas das fotos (ignora modo preview sem UUID real)
 const statsQueryKey = ["post-media-stats", post.id];
 const { data: mediaStats = {}, isLoading: isStatsLoading } = useQuery({
 queryKey: statsQueryKey,
 queryFn: () => getPostMediaStats({ data: { postId: post.id } }),
 enabled: isOpen && isRealPostId,
 });
 void isStatsLoading;

 useEffect(() => {
   if (!isOpen) return;
   const handleKeyDown = (e: KeyboardEvent) => {
     if (e.key === "Escape") {
       e.preventDefault();
       onClose();
     } else if (e.key === "ArrowLeft" && post.media_urls.length > 1) {
       setCurrentIndex((prev) => Math.max(0, prev - 1));
     } else if (e.key === "ArrowRight" && post.media_urls.length > 1) {
       setCurrentIndex((prev) => Math.min(post.media_urls.length - 1, prev + 1));
     }
   };
   window.addEventListener("keydown", handleKeyDown);
   return () => window.removeEventListener("keydown", handleKeyDown);
 }, [isOpen, onClose, post.media_urls.length]);

 const currentStat = mediaStats[currentMediaUrl] || {
 likes_count: 0,
 comments_count: 0,
 user_liked: false,
 };

 const toggleLikeMutation = useMutation({
 mutationFn: () =>
 toggleMediaLike({
 data: {
 postId: post.id,
 mediaUrl: currentMediaUrl,
 },
 }),
 onMutate: async () => {
 await qc.cancelQueries({ queryKey: statsQueryKey });
 const prev = qc.getQueryData(statsQueryKey);
 qc.setQueryData(statsQueryKey, (old: any = {}) => {
 const item = old[currentMediaUrl] || { likes_count: 0, comments_count: 0, user_liked: false };
 return {
 ...old,
 [currentMediaUrl]: {
 ...item,
 user_liked: !item.user_liked,
 likes_count: item.user_liked ? Math.max(0, item.likes_count - 1) : item.likes_count + 1,
 },
 };
 });
 return { prev };
 },
 onError: (_err, _vars, ctx) => {
 if (ctx?.prev) qc.setQueryData(statsQueryKey, ctx.prev);
 toast.error("Erro ao curtir foto.");
 },
 onSettled: () => {
 qc.invalidateQueries({ queryKey: statsQueryKey });
 },
 });

 if (!isOpen || post.media_urls.length === 0 || !currentMediaUrl) return null;

 return (
 <div
   role="dialog"
   aria-modal="true"
   aria-label={`Visualizador de mídia (${currentIndex + 1} de ${post.media_urls.length})`}
   className="fixed inset-0 z-50 bg-neutral-950 flex flex-col justify-between pt-safe-modal animate-in fade-in duration-200 select-none"
 >
 {/* Top Bar */}
 <div className="px-4 py-3 flex items-center justify-between text-neutral-50 z-10 shrink-0">
 <div className="flex items-center gap-3 min-w-0">
 <Avatar className="size-9 border border-neutral-700">
 <AvatarImage src={post.author.avatar_url || undefined} />
 <AvatarFallback className="bg-neutral-800 text-neutral-50 font-bold text-xs">
 {post.author.name.charAt(0).toUpperCase()}
 </AvatarFallback>
 </Avatar>
 <div className="min-w-0">
 <p className="text-sm font-bold line-clamp-1 text-anti-truncate">{post.author.name}</p>
 <p className="text-2xs text-neutral-400">
 Foto {currentIndex + 1} de {post.media_urls.length}
 </p>
 </div>
 </div>

 <button
  type="button"
  onClick={onClose}
  className="size-11 min-h-11 min-w-11 rounded-full bg-card border border-border hover:bg-muted flex items-center justify-center text-foreground transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  aria-label="Fechar"
  >
  <X className="size-5" />
  </button>
 </div>

 {/* Main Image Stage */}
 <div className="relative flex-1 flex items-center justify-center p-2 sm:p-6 overflow-hidden">
 {/* Previous Button */}
 {post.media_urls.length > 1 && currentIndex > 0 && (
  <button
  onClick={() => setCurrentIndex((prev) => prev - 1)}
  className="absolute left-3 sm:left-6 z-20 size-11 min-h-11 min-w-11 rounded-full bg-card border border-border hover:bg-muted text-foreground flex items-center justify-center transition-transform active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  >
  <ChevronLeft className="size-6" />
  </button>
 )}

 <img
 src={currentMediaUrl}
 alt={`Mídia ${currentIndex + 1}`}
 className="max-h-vh-75 max-w-full rounded-lg object-contain transition-colors duration-200"
 />

 {/* Next Button */}
 {post.media_urls.length > 1 && currentIndex < post.media_urls.length - 1 && (
  <button
  onClick={() => setCurrentIndex((prev) => prev + 1)}
  className="absolute right-3 sm:right-6 z-20 size-11 min-h-11 min-w-11 rounded-full bg-card border border-border hover:bg-muted text-foreground flex items-center justify-center transition-transform active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  >
  <ChevronRight className="size-6" />
  </button>
 )}
 </div>

  {/* Bottom Floating Interaction Bar */}
  <div className="px-4 py-4 pb-safe bg-card border-t border-border flex items-center justify-between text-foreground shrink-0">
    <div className="flex items-center gap-3">
      {/* Curtir foto específica */}
      <Button
        variant="ghost"
        onClick={() => toggleLikeMutation.mutate()}
        className={`h-11 px-4 rounded-lg gap-2 text-sm font-semibold transition-colors duration-200 cursor-pointer border ${
          currentStat.user_liked
            ? "bg-destructive text-destructive-foreground border-destructive hover:bg-destructive/90"
            : "bg-muted hover:bg-accent border-border text-foreground"
        }`}
      >
        <Heart
          className={`size-4 ${currentStat.user_liked ? "fill-current" : ""}`}
        />
        <span className="hidden sm:inline">{currentStat.likes_count} curtidas nesta foto</span>
        <span className="sm:hidden">{currentStat.likes_count}</span>
      </Button>

      {/* Comentar na foto específica */}
      <Button
        variant="ghost"
        onClick={() => setIsCommentDrawerOpen(true)}
        className="h-11 px-4 rounded-lg gap-2 text-sm font-semibold bg-muted hover:bg-accent border border-border text-foreground transition-colors duration-200 cursor-pointer"
      >
        <MessageSquare className="size-4.5" />
        <span className="hidden sm:inline">
          {currentStat.comments_count > 0
            ? `${currentStat.comments_count} comentários`
            : "Comentar foto"}
        </span>
        <span className="sm:hidden">{currentStat.comments_count}</span>
      </Button>
    </div>

 {/* Dots de navegação */}
 {post.media_urls.length > 1 && (
 <div className="hidden sm:flex items-center gap-2">
 {post.media_urls.map((_, idx) => (
 <button
 key={idx}
 onClick={() => setCurrentIndex(idx)}
 className={`size-2 rounded-full transition-colors duration-200 ${
 idx === currentIndex ? "w-6 bg-card" : "bg-card/30 hover:bg-card/60"
 } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-h-11 sm:min-h-0 min-w-11 sm:min-w-0`}
 />
 ))}
 </div>
 )}
 </div>

 {/* Drawer de comentários dedicado a esta foto */}
 <PostCommentsDrawer
 isOpen={isCommentDrawerOpen}
 onClose={() => setIsCommentDrawerOpen(false)}
 postId={post.id}
 mediaUrl={currentMediaUrl}
 authorName={post.author.name}
 />
 </div>
 );
}
