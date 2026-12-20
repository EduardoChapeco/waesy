import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Video,
  Download,
  Plus,
  Copy,
  Trash2,
  Upload,
  Image as ImageIcon,
  Film,
  X,
  Loader2,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TOKEN_HEX } from "@/lib/design-tokens";
import { VideoStudioTimeline, type VideoClipTrack } from "./video-studio-timeline";

export interface VideoScene {
  id: string;
  title: string;
  subtitle: string;
  durationSeconds: number;
  bgPresetId: string;
  accentPresetId: string;
  textPresetId: string;
  mediaUrl?: string | null;
  mediaType?: "image" | "video" | null;
  animation: "fade" | "slide_up" | "zoom";
}

export interface VideoStudioEditorProps {
  isOpen?: boolean;
  onClose?: () => void;
  onExportToStore?: (videoUrl: string, blob?: Blob) => void;
  initialTitle?: string;
  initialAspect?: "9:16" | "16:9";
  variant?: "modal" | "embedded";
}

interface ColorPreset {
  id: string;
  label: string;
  swatchClass: string;
  hex: string;
  gradientEndHex?: string;
}

const BG_PRESETS: ColorPreset[] = [
  {
    id: "obsidian",
    label: "Grafite",
    swatchClass: "bg-foreground",
    hex: TOKEN_HEX.neutral950,
    gradientEndHex: TOKEN_HEX.neutral800,
  },
  {
    id: "slate",
    label: "Carvão",
    swatchClass: "bg-secondary-foreground",
    hex: TOKEN_HEX.neutral900,
    gradientEndHex: TOKEN_HEX.neutral700,
  },
  {
    id: "brand",
    label: "Marca",
    swatchClass: "bg-primary",
    hex: TOKEN_HEX.accentDefault,
    gradientEndHex: TOKEN_HEX.accentHover,
  },
  {
    id: "crimson",
    label: "Carmim",
    swatchClass: "bg-destructive",
    hex: TOKEN_HEX.red700,
    gradientEndHex: TOKEN_HEX.red500,
  },
  {
    id: "emerald",
    label: "Esmeralda",
    swatchClass: "bg-success",
    hex: TOKEN_HEX.green700,
    gradientEndHex: TOKEN_HEX.green500,
  },
  {
    id: "cobalt",
    label: "Cobalto",
    swatchClass: "bg-info",
    hex: TOKEN_HEX.blue700,
    gradientEndHex: TOKEN_HEX.blue500,
  },
  {
    id: "paper",
    label: "Papel",
    swatchClass: "bg-card",
    hex: TOKEN_HEX.white,
    gradientEndHex: TOKEN_HEX.neutral100,
  },
];

const ACCENT_PRESETS: ColorPreset[] = [
  { id: "primary", label: "Marca", swatchClass: "bg-primary", hex: TOKEN_HEX.accentDefault },
  { id: "warning", label: "Ouro", swatchClass: "bg-warning", hex: TOKEN_HEX.amber500 },
  { id: "success", label: "Verde", swatchClass: "bg-success", hex: TOKEN_HEX.green500 },
  { id: "info", label: "Azul", swatchClass: "bg-info", hex: TOKEN_HEX.blue500 },
  { id: "destructive", label: "Coral", swatchClass: "bg-destructive", hex: TOKEN_HEX.red500 },
];

const TEXT_PRESETS: ColorPreset[] = [
  { id: "light", label: "Claro", swatchClass: "bg-background", hex: TOKEN_HEX.white },
  { id: "dark", label: "Escuro", swatchClass: "bg-foreground", hex: TOKEN_HEX.neutral950 },
  { id: "warm", label: "Creme", swatchClass: "bg-warning", hex: TOKEN_HEX.amber100 },
];

const ANIMATION_OPTIONS: Array<{ id: VideoScene["animation"]; label: string }> = [
  { id: "fade", label: "Suave (Fade)" },
  { id: "slide_up", label: "Subir (Slide)" },
  { id: "zoom", label: "Zoom" },
];

function createDefaultScenes(initialTitle?: string): VideoScene[] {
  const headline = initialTitle?.trim() || "Oferta Especial Waesy";
  return [
    {
      id: "scene-1",
      title: headline,
      subtitle: "Condições exclusivas por tempo limitado na nossa vitrine.",
      durationSeconds: 5,
      bgPresetId: "obsidian",
      accentPresetId: "warning",
      textPresetId: "light",
      mediaUrl: null,
      mediaType: null,
      animation: "fade",
    },
    {
      id: "scene-2",
      title: "Qualidade & Entrega Rápida",
      subtitle: "Atendimento local verificado e pedido direto pelo Waesy.",
      durationSeconds: 5,
      bgPresetId: "cobalt",
      accentPresetId: "primary",
      textPresetId: "light",
      mediaUrl: null,
      mediaType: null,
      animation: "slide_up",
    },
    {
      id: "scene-3",
      title: "Garanta o Seu Agora",
      subtitle: "Toque para conferir preços, fotos e disponibilidade.",
      durationSeconds: 5,
      bgPresetId: "emerald",
      accentPresetId: "warning",
      textPresetId: "light",
      mediaUrl: null,
      mediaType: null,
      animation: "zoom",
    },
  ];
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const clean = text.trim();
  if (!clean) return [];

  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        current = word;
      } else {
        // Palavra única maior que maxWidth: quebra por caracteres
        let slice = "";
        for (const ch of word) {
          if (ctx.measureText(slice + ch).width <= maxWidth) {
            slice += ch;
          } else {
            if (slice) lines.push(slice);
            slice = ch;
          }
        }
        current = slice;
      }
      if (lines.length >= maxLines) break;
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  return lines.slice(0, maxLines);
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawObjectCover(
  ctx: CanvasRenderingContext2D,
  source: HTMLImageElement | HTMLVideoElement,
  sourceW: number,
  sourceH: number,
  targetW: number,
  targetH: number,
) {
  if (!sourceW || !sourceH) return;
  const scale = Math.max(targetW / sourceW, targetH / sourceH);
  const drawW = sourceW * scale;
  const drawH = sourceH * scale;
  const offsetX = (targetW - drawW) / 2;
  const offsetY = (targetH - drawH) / 2;
  ctx.drawImage(source, offsetX, offsetY, drawW, drawH);
}

export function VideoStudioEditor({
  isOpen = true,
  onClose,
  onExportToStore,
  initialTitle,
  initialAspect = "9:16",
  variant = "modal",
}: VideoStudioEditorProps) {
  const [scenes, setScenes] = useState<VideoScene[]>(() => createDefaultScenes(initialTitle));
  const [selectedSceneId, setSelectedSceneId] = useState<string>("scene-1");
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [aspect, setAspect] = useState<"9:16" | "16:9">(initialAspect);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const videoCacheRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const createdUrlsRef = useRef<Set<string>>(new Set());
  const exportedUrlsRef = useRef<Set<string>>(new Set());
  const currentTimeRef = useRef<number>(0);

  useEffect(() => {
    setAspect(initialAspect);
  }, [initialAspect]);

  useEffect(() => {
    currentTimeRef.current = currentTime;
  }, [currentTime]);

  useEffect(() => {
    const createdUrls = createdUrlsRef.current;
    const videoCache = videoCacheRef.current;
    return () => {
      for (const vid of videoCache.values()) {
        vid.pause();
        vid.removeAttribute("src");
        vid.load();
      }
      videoCache.clear();
      for (const url of createdUrls) {
        URL.revokeObjectURL(url);
      }
      createdUrls.clear();
    };
  }, []);

  const sceneRanges = useMemo(() => {
    let cursor = 0;
    return scenes.map((scene, index) => {
      const safeDur = Math.min(30, Math.max(1, Number(scene.durationSeconds) || 5));
      const start = cursor;
      const end = cursor + safeDur;
      cursor = end;
      return { scene, index, start, end, duration: safeDur };
    });
  }, [scenes]);

  const totalDuration = useMemo(() => {
    const sum = sceneRanges.reduce((acc, item) => acc + item.duration, 0);
    return Math.max(1, sum);
  }, [sceneRanges]);

  const selectedScene = useMemo(() => {
    return scenes.find((s) => s.id === selectedSceneId) ?? scenes[0] ?? null;
  }, [scenes, selectedSceneId]);

  const tracks = useMemo<VideoClipTrack[]>(() => {
    const palette: Array<"primary" | "warning" | "success"> = ["primary", "warning", "success"];
    return sceneRanges.map((item, idx) => ({
      id: item.scene.id,
      name: item.scene.title.trim() || `Cena ${idx + 1}`,
      type: "video",
      start: item.start,
      duration: item.duration,
      colorToken: palette[idx % palette.length],
    }));
  }, [sceneRanges]);

  const canvasDimensions = useMemo(() => {
    return aspect === "9:16" ? { width: 720, height: 1280 } : { width: 1280, height: 720 };
  }, [aspect]);

  const getOrLoadImage = useCallback((url: string): HTMLImageElement | null => {
    if (typeof window === "undefined") return null;
    const existing = imageCacheRef.current.get(url);
    if (existing) return existing;
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.src = url;
    imageCacheRef.current.set(url, img);
    return img;
  }, []);

  const getOrLoadVideo = useCallback((url: string): HTMLVideoElement | null => {
    if (typeof document === "undefined") return null;
    const existing = videoCacheRef.current.get(url);
    if (existing) return existing;
    const video = document.createElement("video");
    video.src = url;
    video.muted = true;
    video.playsInline = true;
    video.loop = true;
    video.preload = "auto";
    videoCacheRef.current.set(url, video);
    return video;
  }, []);

  const drawFrameAtTime = useCallback(
    (timeSeconds: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const { width, height } = canvasDimensions;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      const clampedT = Math.min(totalDuration, Math.max(0, timeSeconds));
      const activeRange =
        sceneRanges.find((r) => clampedT >= r.start && clampedT < r.end) ??
        sceneRanges[sceneRanges.length - 1];

      if (!activeRange) {
        ctx.fillStyle = TOKEN_HEX.neutral950;
        ctx.fillRect(0, 0, width, height);
        return;
      }

      const { scene, index, start } = activeRange;
      const localTime = Math.max(0, clampedT - start);
      const enterProgress = Math.min(1, localTime / 0.65);
      const eased = 1 - Math.pow(1 - enterProgress, 3);

      const bgPreset = BG_PRESETS.find((p) => p.id === scene.bgPresetId) ?? BG_PRESETS[0];
      const accentPreset =
        ACCENT_PRESETS.find((p) => p.id === scene.accentPresetId) ?? ACCENT_PRESETS[0];
      const textPreset = TEXT_PRESETS.find((p) => p.id === scene.textPresetId) ?? TEXT_PRESETS[0];

      // 1. Background gradient derived strictly from TOKEN_HEX
      const grad = ctx.createLinearGradient(0, 0, width, height);
      grad.addColorStop(0, bgPreset.hex);
      grad.addColorStop(1, bgPreset.gradientEndHex ?? bgPreset.hex);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // 2. Optional local background media (image or hidden video frame)
      if (scene.mediaUrl && scene.mediaType === "image") {
        const img = getOrLoadImage(scene.mediaUrl);
        if (img && img.complete && img.naturalWidth > 0) {
          drawObjectCover(ctx, img, img.naturalWidth, img.naturalHeight, width, height);
          ctx.save();
          ctx.globalAlpha = 0.48;
          ctx.fillStyle = TOKEN_HEX.neutral950;
          ctx.fillRect(0, 0, width, height);
          ctx.restore();
        }
      } else if (scene.mediaUrl && scene.mediaType === "video") {
        const video = getOrLoadVideo(scene.mediaUrl);
        if (video && video.readyState >= 2) {
          const mediaDuration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 10;
          const targetVideoTime = localTime % mediaDuration;
          if (Math.abs(video.currentTime - targetVideoTime) > 0.35) {
            try {
              video.currentTime = targetVideoTime;
            } catch {
              // Ignora seek antes de metadata completa
            }
          }
          drawObjectCover(ctx, video, video.videoWidth || width, video.videoHeight || height, width, height);
          ctx.save();
          ctx.globalAlpha = 0.48;
          ctx.fillStyle = TOKEN_HEX.neutral950;
          ctx.fillRect(0, 0, width, height);
          ctx.restore();
        }
      }

      // 3. Subtle decorative frame lines with alpha
      ctx.save();
      ctx.globalAlpha = 0.14;
      ctx.strokeStyle = textPreset.hex;
      ctx.lineWidth = 2;
      const framePad = aspect === "9:16" ? 36 : 44;
      drawRoundedRectPath(ctx, framePad, framePad, width - framePad * 2, height - framePad * 2, 24);
      ctx.stroke();
      ctx.restore();

      // 4. Animated foreground typography & accent badge
      ctx.save();
      let translateY = 0;
      let scale = 1;
      let contentAlpha = 1;

      if (scene.animation === "fade") {
        contentAlpha = eased;
      } else if (scene.animation === "slide_up") {
        contentAlpha = eased;
        translateY = (1 - eased) * 56;
      } else if (scene.animation === "zoom") {
        contentAlpha = eased;
        scale = 0.88 + 0.12 * eased;
      }

      ctx.globalAlpha = Math.max(0.05, contentAlpha);
      ctx.translate(width / 2, height / 2 + translateY);
      ctx.scale(scale, scale);
      ctx.translate(-width / 2, -height / 2);

      const contentMaxWidth = width - framePad * 3;
      const centerX = width / 2;
      const titleFontSize = aspect === "9:16" ? 56 : 52;
      const subtitleFontSize = aspect === "9:16" ? 30 : 28;

      ctx.font = `800 ${titleFontSize}px Inter, system-ui, sans-serif`;
      const titleLines = wrapCanvasText(ctx, scene.title || "Cena sem título", contentMaxWidth, 3);

      ctx.font = `500 ${subtitleFontSize}px Inter, system-ui, sans-serif`;
      const subtitleLines = wrapCanvasText(ctx, scene.subtitle || "", contentMaxWidth, 3);

      const titleBlockH = titleLines.length * (titleFontSize * 1.18);
      const subtitleBlockH = subtitleLines.length * (subtitleFontSize * 1.32);
      const totalBlockH = 52 + titleBlockH + (subtitleLines.length ? 24 + subtitleBlockH : 0);
      let cursorY = height / 2 - totalBlockH / 2;

      // Accent pill & scene indicator
      const pillW = 148;
      const pillH = 10;
      ctx.fillStyle = accentPreset.hex;
      drawRoundedRectPath(ctx, centerX - pillW / 2, cursorY, pillW, pillH, 5);
      ctx.fill();
      cursorY += 44;

      // Title lines
      ctx.fillStyle = textPreset.hex;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.font = `800 ${titleFontSize}px Inter, system-ui, sans-serif`;
      for (const line of titleLines) {
        ctx.fillText(line, centerX, cursorY);
        cursorY += titleFontSize * 1.18;
      }

      // Subtitle lines
      if (subtitleLines.length > 0) {
        cursorY += 18;
        ctx.save();
        ctx.globalAlpha = Math.max(0.05, contentAlpha) * 0.88;
        ctx.font = `500 ${subtitleFontSize}px Inter, system-ui, sans-serif`;
        for (const line of subtitleLines) {
          ctx.fillText(line, centerX, cursorY);
          cursorY += subtitleFontSize * 1.32;
        }
        ctx.restore();
      }

      ctx.restore();

      // 5. Scene badge top-left
      ctx.save();
      ctx.globalAlpha = 0.72;
      ctx.fillStyle = TOKEN_HEX.neutral950;
      drawRoundedRectPath(ctx, framePad + 16, framePad + 16, 132, 38, 19);
      ctx.fill();
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = TOKEN_HEX.white;
      ctx.font = "700 18px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`Cena ${index + 1}/${scenes.length}`, framePad + 82, framePad + 35);
      ctx.restore();

      // 6. Discrete bottom progress bar
      const barPad = framePad + 16;
      const barY = height - framePad - 22;
      const barW = width - barPad * 2;
      const ratio = Math.min(1, Math.max(0, clampedT / totalDuration));

      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = TOKEN_HEX.neutral500;
      drawRoundedRectPath(ctx, barPad, barY, barW, 8, 4);
      ctx.fill();

      ctx.globalAlpha = 0.95;
      ctx.fillStyle = accentPreset.hex;
      drawRoundedRectPath(ctx, barPad, barY, Math.max(8, barW * ratio), 8, 4);
      ctx.fill();
      ctx.restore();
    },
    [aspect, canvasDimensions, getOrLoadImage, getOrLoadVideo, sceneRanges, scenes.length, totalDuration],
  );

  // Redraw canvas whenever time, scenes or aspect change
  useEffect(() => {
    drawFrameAtTime(currentTime);
  }, [currentTime, drawFrameAtTime]);

  // Playback loop via requestAnimationFrame
  useEffect(() => {
    if (!isPlaying || isExporting) return;

    let rafId = 0;
    let lastTimestamp = performance.now();

    const step = (now: number) => {
      const deltaSec = Math.min(0.1, Math.max(0, (now - lastTimestamp) / 1000));
      lastTimestamp = now;

      const nextTime = currentTimeRef.current + deltaSec;
      if (nextTime >= totalDuration) {
        currentTimeRef.current = totalDuration;
        setCurrentTime(totalDuration);
        setIsPlaying(false);
        drawFrameAtTime(totalDuration);
        return;
      }

      currentTimeRef.current = nextTime;
      setCurrentTime(nextTime);
      drawFrameAtTime(nextTime);
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [isPlaying, isExporting, totalDuration, drawFrameAtTime]);

  const handlePlayPause = () => {
    if (isExporting) return;
    if (!isPlaying && currentTime >= totalDuration - 0.05) {
      currentTimeRef.current = 0;
      setCurrentTime(0);
    }
    setIsPlaying((prev) => !prev);
  };

  const handleSeek = (seconds: number) => {
    if (isExporting) return;
    const clamped = Math.min(totalDuration, Math.max(0, seconds));
    currentTimeRef.current = clamped;
    setCurrentTime(clamped);

    const match = sceneRanges.find((r) => clamped >= r.start && clamped < r.end);
    if (match) {
      setSelectedSceneId(match.scene.id);
    }
  };

  const updateSelectedScene = (patch: Partial<VideoScene>) => {
    if (!selectedScene) return;
    setScenes((prev) =>
      prev.map((scene) => (scene.id === selectedScene.id ? { ...scene, ...patch } : scene)),
    );
  };

  const handleAddScene = () => {
    const newId = `scene-${Date.now()}`;
    const newScene: VideoScene = {
      id: newId,
      title: `Nova Cena ${scenes.length + 1}`,
      subtitle: "Descreva o destaque desta etapa do vídeo.",
      durationSeconds: 5,
      bgPresetId: "slate",
      accentPresetId: "primary",
      textPresetId: "light",
      mediaUrl: null,
      mediaType: null,
      animation: "slide_up",
    };
    setScenes((prev) => [...prev, newScene]);
    setSelectedSceneId(newId);
    toast.success("Nova cena adicionada à timeline.");
  };

  const handleDuplicateScene = () => {
    if (!selectedScene) return;
    const copyId = `scene-${Date.now()}`;
    const duplicate: VideoScene = {
      ...selectedScene,
      id: copyId,
      title: `${selectedScene.title} (Cópia)`,
    };
    const idx = scenes.findIndex((s) => s.id === selectedScene.id);
    setScenes((prev) => {
      const next = [...prev];
      next.splice(idx + 1, 0, duplicate);
      return next;
    });
    setSelectedSceneId(copyId);
    toast.success("Cena duplicada.");
  };

  const handleDeleteScene = () => {
    if (!selectedScene) return;
    if (scenes.length <= 1) {
      toast.info("O vídeo precisa manter pelo menos uma cena ativa.");
      return;
    }
    const remaining = scenes.filter((s) => s.id !== selectedScene.id);
    setScenes(remaining);
    setSelectedSceneId(remaining[0].id);
    const nextMax = remaining.reduce((acc, s) => acc + s.durationSeconds, 0);
    if (currentTime > nextMax) {
      handleSeek(0);
    }
    toast.success("Cena removida.");
  };

  const handleCutAtCurrentTime = () => {
    const activeRange =
      sceneRanges.find((r) => currentTime >= r.start && currentTime < r.end) ??
      sceneRanges.find((r) => r.scene.id === selectedScene?.id);

    if (!activeRange) return;
    if (activeRange.duration < 2) {
      toast.info("A cena precisa de pelo menos 2s para ser dividida.");
      return;
    }

    const rawOffset = currentTime - activeRange.start;
    const splitFirst =
      rawOffset >= 1 && rawOffset <= activeRange.duration - 1
        ? Number(rawOffset.toFixed(1))
        : Number((activeRange.duration / 2).toFixed(1));
    const splitSecond = Math.max(1, Number((activeRange.duration - splitFirst).toFixed(1)));

    const firstId = activeRange.scene.id;
    const secondId = `scene-${Date.now()}`;

    const firstPart: VideoScene = {
      ...activeRange.scene,
      durationSeconds: Math.max(1, Math.round(splitFirst)),
    };
    const secondPart: VideoScene = {
      ...activeRange.scene,
      id: secondId,
      title: `${activeRange.scene.title} (2)`,
      durationSeconds: Math.max(1, Math.round(splitSecond)),
    };

    setScenes((prev) => {
      const next = [...prev];
      next.splice(activeRange.index, 1, firstPart, secondPart);
      return next;
    });
    setSelectedSceneId(secondId);
    toast.success(`Cena dividida aos ${currentTime.toFixed(1)}s.`);
  };

  const handleUploadMedia = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !selectedScene) return;

    const isVideo = file.type.startsWith("video/");
    const isImage = file.type.startsWith("image/");
    if (!isVideo && !isImage) {
      toast.error("Selecione um arquivo de imagem (PNG/JPG/WebP) ou vídeo (MP4/WebM).");
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    createdUrlsRef.current.add(objectUrl);

    if (isImage) {
      getOrLoadImage(objectUrl);
    } else {
      getOrLoadVideo(objectUrl);
    }

    updateSelectedScene({
      mediaUrl: objectUrl,
      mediaType: isVideo ? "video" : "image",
    });
    toast.success(`Mídia "${file.name}" aplicada à cena.`);
  };

  const handleExportWebM = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (
      typeof window === "undefined" ||
      typeof MediaRecorder === "undefined" ||
      typeof canvas.captureStream !== "function"
    ) {
      toast.error("Seu navegador não suporta exportação WebM via Canvas MediaRecorder.");
      return;
    }

    const supportedMime = [
      "video/webm;codecs=vp9",
      "video/webm;codecs=vp8",
      "video/webm",
    ].find((mime) => {
      try {
        return MediaRecorder.isTypeSupported(mime);
      } catch {
        return false;
      }
    });

    setIsPlaying(false);
    setIsExporting(true);
    setExportProgress(0);

    try {
      drawFrameAtTime(0);
      const stream = canvas.captureStream(30);
      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunks.push(ev.data);
        }
      };

      const recordingDone = new Promise<Blob>((resolve, reject) => {
        recorder.onerror = () => reject(new Error("Falha ao gravar stream de vídeo WebM."));
        recorder.onstop = () => {
          resolve(new Blob(chunks, { type: supportedMime || "video/webm" }));
        };
      });

      recorder.start(250);

      await new Promise<void>((resolve) => {
        const startPerf = performance.now();
        const renderStep = (now: number) => {
          const elapsedSec = (now - startPerf) / 1000;
          const clamped = Math.min(totalDuration, elapsedSec);
          currentTimeRef.current = clamped;
          setCurrentTime(clamped);
          setExportProgress(Math.min(99, Math.round((clamped / totalDuration) * 100)));
          drawFrameAtTime(clamped);

          if (elapsedSec >= totalDuration) {
            resolve();
            return;
          }
          window.requestAnimationFrame(renderStep);
        };
        window.requestAnimationFrame(renderStep);
      });

      recorder.stop();
      for (const track of stream.getTracks()) {
        track.stop();
      }

      const blob = await recordingDone;
      setExportProgress(100);

      const url = URL.createObjectURL(blob);
      exportedUrlsRef.current.add(url);

      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "waesy-studio-video.webm";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();

      onExportToStore?.(url, blob);
      if (variant === "modal") {
        const sizeKb = Math.max(1, Math.round(blob.size / 1024));
        toast.success(`Vídeo WebM exportado (${sizeKb} KB).`);
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Erro ao exportar vídeo WebM.";
      toast.error(msg);
    } finally {
      setIsExporting(false);
      setExportProgress(0);
    }
  };

  if (!isOpen) return null;

  const editorContent = (
    <div
      className={
        variant === "modal"
          ? "w-full max-w-6xl h-vh-85 bg-card border border-border rounded-lg flex flex-col overflow-hidden"
          : "flex-1 flex flex-col min-h-0 bg-background overflow-hidden"
      }
    >
      {/* Top Bar */}
      <div className="p-3 sm:p-4 border-b border-border flex flex-wrap items-center justify-between gap-3 bg-card shrink-0">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-muted border border-border text-foreground">
            <Video className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-foreground">Waesy Video Studio</h2>
            <p className="text-xs text-muted-foreground">
              {scenes.length} cenas · {totalDuration}s · {canvasDimensions.width}x
              {canvasDimensions.height}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Aspect Switcher */}
          <div className="flex items-center bg-muted/60 p-1 rounded-lg gap-1 border border-border/60">
            <button
              type="button"
              onClick={() => setAspect("9:16")}
              className={`h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs font-bold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                aspect === "9:16"
                  ? "bg-card text-foreground border border-border"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              9:16 Vertical
            </button>
            <button
              type="button"
              onClick={() => setAspect("16:9")}
              className={`h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs font-bold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                aspect === "16:9"
                  ? "bg-card text-foreground border border-border"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              16:9 Widescreen
            </button>
          </div>

          <Button
            type="button"
            variant="default"
            size="sm"
            disabled={isExporting}
            onClick={handleExportWebM}
            className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-4 rounded-lg gap-2 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {isExporting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none" />
                <span>Renderizando {exportProgress}%</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                <span>Exportar WebM</span>
              </>
            )}
          </Button>

          {variant === "modal" && onClose && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onClose}
              aria-label="Fechar Video Studio"
              className="size-11 min-h-11 sm:size-9 sm:min-h-0 rounded-lg text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="w-4 h-4" />
            </Button>
          )}
        </div>
      </div>

      {/* Main Split Workspace: Canvas + Timeline | Scene & Inspector */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* Left/Center: Canvas Preview + Interactive Timeline */}
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          {/* Canvas Stage */}
          <div className="flex-1 min-h-0 bg-muted/40 flex items-center justify-center p-4 overflow-hidden">
            <div
              className={
                aspect === "9:16"
                  ? "h-full max-h-full aspect-post-moment rounded-lg overflow-hidden border border-border bg-card flex items-center justify-center"
                  : "w-full max-w-2xl aspect-banner-cinema rounded-lg overflow-hidden border border-border bg-card flex items-center justify-center"
              }
            >
              <canvas
                ref={canvasRef}
                width={canvasDimensions.width}
                height={canvasDimensions.height}
                className="w-full h-full object-contain block"
              />
            </div>
          </div>

          {/* Interactive Timeline Footer */}
          <div className="p-3 sm:p-4 border-t border-border bg-card shrink-0">
            <VideoStudioTimeline
              isPlaying={isPlaying}
              currentTime={currentTime}
              duration={totalDuration}
              onPlayPause={handlePlayPause}
              onSeek={handleSeek}
              onCut={handleCutAtCurrentTime}
              onAddScene={handleAddScene}
              tracks={tracks}
              activeTrackId={selectedScene?.id ?? null}
              onSelectTrack={(trackId) => setSelectedSceneId(trackId)}
            />
          </div>
        </div>

        {/* Right: Multi-Scene Manager & Properties Inspector */}
        <aside className="w-full lg:w-80 border-t lg:border-t-0 lg:border-l border-border bg-card overflow-y-auto p-4 space-y-4 shrink-0">
          {/* Scenes Strip */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Cenas ({scenes.length})
              </Label>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={handleAddScene}
                  title="Adicionar cena"
                  aria-label="Adicionar cena"
                  className="size-11 min-h-11 sm:size-9 sm:min-h-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Plus className="w-4 h-4" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={handleDuplicateScene}
                  title="Duplicar cena ativa"
                  aria-label="Duplicar cena ativa"
                  className="size-11 min-h-11 sm:size-9 sm:min-h-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Copy className="w-4 h-4" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={handleDeleteScene}
                  disabled={scenes.length <= 1}
                  title="Remover cena ativa"
                  aria-label="Remover cena ativa"
                  className="size-11 min-h-11 sm:size-9 sm:min-h-0 rounded-lg text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            </div>

            <div className="space-y-1">
              {sceneRanges.map((item, idx) => {
                const isSelected = item.scene.id === selectedScene?.id;
                return (
                  <button
                    key={item.scene.id}
                    type="button"
                    onClick={() => {
                      setSelectedSceneId(item.scene.id);
                      handleSeek(item.start);
                    }}
                    className={`w-full min-h-11 px-3 py-2 rounded-lg border text-left flex items-center justify-between gap-2 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      isSelected
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-border bg-muted/30 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-primary shrink-0">
                        {idx + 1}
                      </span>
                      <span className="text-xs font-semibold truncate">
                        {item.scene.title || `Cena ${idx + 1}`}
                      </span>
                    </div>
                    <span className="text-xs font-mono shrink-0 tabular-nums">
                      {item.duration}s
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {selectedScene && (
            <div className="space-y-4 pt-3 border-t border-border">
              <div className="space-y-2">
                <Label htmlFor="video-scene-title" className="text-xs font-bold text-foreground">
                  Título da Cena
                </Label>
                <Input
                  id="video-scene-title"
                  value={selectedScene.title}
                  onChange={(e) => updateSelectedScene({ title: e.target.value })}
                  placeholder="Título em destaque"
                  className="h-11 sm:h-9 rounded-lg text-xs"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="video-scene-subtitle" className="text-xs font-bold text-foreground">
                  Legenda / Subtítulo
                </Label>
                <Input
                  id="video-scene-subtitle"
                  value={selectedScene.subtitle}
                  onChange={(e) => updateSelectedScene({ subtitle: e.target.value })}
                  placeholder="Texto complementar"
                  className="h-11 sm:h-9 rounded-lg text-xs"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <Label htmlFor="video-scene-duration" className="font-bold text-foreground">
                    Duração da Cena
                  </Label>
                  <span className="font-mono font-semibold text-muted-foreground tabular-nums">
                    {selectedScene.durationSeconds}s
                  </span>
                </div>
                <input
                  id="video-scene-duration"
                  type="range"
                  min={1}
                  max={30}
                  step={1}
                  value={selectedScene.durationSeconds}
                  onChange={(e) =>
                    updateSelectedScene({
                      durationSeconds: Math.min(30, Math.max(1, Number(e.target.value) || 1)),
                    })
                  }
                  className="w-full h-11 sm:h-7 accent-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
                />
              </div>

              {/* Animation Selector */}
              <div className="space-y-2">
                <Label className="text-xs font-bold text-foreground flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-primary" />
                  <span>Animação de Entrada</span>
                </Label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {ANIMATION_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateSelectedScene({ animation: opt.id })}
                      className={`h-11 min-h-11 sm:h-9 sm:min-h-0 px-2 rounded-lg border text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        selectedScene.animation === opt.id
                          ? "border-primary bg-primary/15 text-foreground"
                          : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Background Color Swatches (Semantic classes + TOKEN_HEX in canvas) */}
              <div className="space-y-2">
                <Label className="text-xs font-bold text-foreground">Fundo da Cena</Label>
                <div className="flex flex-wrap items-center gap-2">
                  {BG_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => updateSelectedScene({ bgPresetId: preset.id })}
                      title={preset.label}
                      aria-label={`Fundo ${preset.label}`}
                      className={`size-11 min-h-11 sm:size-9 sm:min-h-0 rounded-lg border flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        selectedScene.bgPresetId === preset.id
                          ? "border-primary ring-2 ring-ring"
                          : "border-border"
                      } ${preset.swatchClass}`}
                    />
                  ))}
                </div>
              </div>

              {/* Accent & Text Presets */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label className="text-xs font-bold text-foreground">Destaque</Label>
                  <div className="flex flex-wrap items-center gap-2">
                    {ACCENT_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => updateSelectedScene({ accentPresetId: preset.id })}
                        title={preset.label}
                        aria-label={`Destaque ${preset.label}`}
                        className={`size-11 min-h-11 sm:size-7 sm:min-h-0 rounded-full border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                          selectedScene.accentPresetId === preset.id
                            ? "border-foreground ring-2 ring-ring"
                            : "border-border"
                        } ${preset.swatchClass}`}
                      />
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-bold text-foreground">Texto</Label>
                  <div className="flex flex-wrap items-center gap-2">
                    {TEXT_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => updateSelectedScene({ textPresetId: preset.id })}
                        title={preset.label}
                        aria-label={`Texto ${preset.label}`}
                        className={`size-11 min-h-11 sm:size-7 sm:min-h-0 rounded-full border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                          selectedScene.textPresetId === preset.id
                            ? "border-primary ring-2 ring-ring"
                            : "border-border"
                        } ${preset.swatchClass}`}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {/* Background Media Upload */}
              <div className="space-y-2 pt-2 border-t border-border">
                <Label className="text-xs font-bold text-foreground">Mídia de Fundo Local</Label>
                <input
                  ref={mediaInputRef}
                  type="file"
                  accept="image/*,video/mp4,video/webm"
                  onChange={handleUploadMedia}
                  className="hidden"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => mediaInputRef.current?.click()}
                    className="flex-1 h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg gap-2 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Upload className="w-4 h-4" />
                    <span>Foto ou Vídeo</span>
                  </Button>

                  {selectedScene.mediaUrl && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => updateSelectedScene({ mediaUrl: null, mediaType: null })}
                      className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Remover
                    </Button>
                  )}
                </div>

                {selectedScene.mediaUrl && (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    {selectedScene.mediaType === "video" ? (
                      <Film className="w-4 h-4 text-primary shrink-0" />
                    ) : (
                      <ImageIcon className="w-4 h-4 text-primary shrink-0" />
                    )}
                    <span className="truncate">
                      {selectedScene.mediaType === "video"
                        ? "Vídeo de fundo ativo na cena"
                        : "Imagem de fundo ativa na cena"}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );

  if (variant === "embedded") {
    return editorContent;
  }

  return (
    <div className="fixed inset-0 z-50 bg-overlay flex items-center justify-center p-4">
      {editorContent}
    </div>
  );
}
