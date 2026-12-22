import { createFileRoute, isRedirect } from "@tanstack/react-router";
import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Type,
  Square,
  Circle,
  Minus,
  Image as ImageIcon,
  Palette,
  Award,
  Layers,
  Save,
  Download,
  FileText,
  Trash2,
  Copy,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  Video,
  QrCode,
  Loader2,
  LayoutTemplate,
  FolderOpen,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Grid3x3,
  Shield,
  Plus,
  Sparkles,
  Film,
  Presentation,
  ArrowUp,
  ArrowDown,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { NativeBackButton } from "@/components/ui/native-back-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import { MediaUploader } from "@/components/ui/media-uploader";
import {
  type StudioElement,
  type SlideBackground,
  type StudioAspectRatio,
  STUDIO_DIMENSIONS,
  DEFAULT_TEXT_PROPERTIES,
  DEFAULT_SHAPE_PROPERTIES,
} from "@/types/studio";
import { StudioCanvas } from "@/components/studio/studio-canvas";
import { StudioInspectorPanel } from "@/components/studio/studio-inspector-panel";
import {
  STUDIO_ASPECT_OPTIONS,
  STUDIO_GRADIENT_PRESETS,
  STUDIO_QUICK_SWATCHES,
  convertCanvaPresetToStudioCanvas,
  createDefaultStudioElements,
} from "@/components/studio/studio-workspace-helpers";
import { CarouselWizardModal } from "@/components/studio/carousel-wizard-modal";
import { MotionStudioPropsPanel } from "@/components/studio/motion/motion-props-panel";
import { MotionStudioViewport } from "@/components/studio/motion/motion-viewport";
import {
  MOTION_STUDIO_TEMPLATES,
  createMotionStudioValues,
} from "@/components/studio/motion/motion-templates";
import { VideoStudioEditor } from "@/components/studio/video-studio-editor";
import {
  listStudioProjects,
  listStudioTemplates,
  saveStudioProject,
  deleteStudioProject,
  getStudioProjectById,
  getBrandKit,
  type StudioTemplateDTO,
} from "@/services/studio.functions";
import { getProductById } from "@/services/admin-catalog.functions";
import { CANVA_STUDIO_TEMPLATES } from "@/lib/builder/studio-post-templates";
import { formatMoney } from "@/lib/money";
import { exportElementAsImage, exportElementAsPdf } from "@/lib/pdf-export";
import { TOKEN_HEX } from "@/lib/design-tokens";

type StudioMode = "graphic" | "carousel" | "motion" | "video";
type LeftTab = "templates" | "elements" | "media" | "background" | "layers" | "projects";

export const Route = createFileRoute("/workspace/estudio/")({
  head: () => ({ meta: [{ title: "Estúdio | Workspace Waesy" }] }),
  validateSearch: (search: Record<string, unknown>) => {
    const rawMode = String(search.mode || "graphic");
    const mode: StudioMode =
      rawMode === "video" || rawMode === "carousel" || rawMode === "motion"
        ? rawMode
        : "graphic";
    return {
      projectId: search.projectId as string | undefined,
      productId: search.productId as string | undefined,
      mode,
    };
  },
  loader: async () => {
    try {
      const { getUserSession } = await import("@/services/auth.functions");
      const session = await getUserSession().catch(() => null);
      if (!session?.user?.id) {
        const { redirect } = await import("@tanstack/react-router");
        throw redirect({ to: "/entrar" });
      }
      return {};
    } catch (err) {
      if (isRedirect(err)) throw err;
      console.error("[loader:workspace.estudio.index] Unhandled loader error:", err);
      return null as any;
    }
  },
  component: StudioWorkspacePage,
});

const TEMPLATE_CATEGORIES = [
  { id: "all", label: "Todos" },
  { id: "veiculos", label: "Veículos" },
  { id: "imoveis", label: "Imóveis" },
  { id: "gastronomia", label: "Gastronomia" },
  { id: "turismo", label: "Turismo" },
  { id: "varejo", label: "Varejo" },
  { id: "servicos", label: "Serviços" },
  { id: "apresentacao", label: "B2B" },
];

const LEFT_NAV_TABS: Array<{ id: LeftTab; label: string; icon: typeof LayoutTemplate }> = [
  { id: "templates", label: "Modelos", icon: LayoutTemplate },
  { id: "elements", label: "Elementos", icon: Plus },
  { id: "media", label: "Mídia", icon: ImageIcon },
  { id: "background", label: "Fundo", icon: Palette },
  { id: "layers", label: "Camadas", icon: Layers },
  { id: "projects", label: "Projetos", icon: FolderOpen },
];

function StudioWorkspacePage() {
  const searchParams = Route.useSearch();

  // Mode: Graphic / Carousel / Motion / Video
  const [studioMode, setStudioMode] = useState<StudioMode>(searchParams.mode || "graphic");
  const [activeTab, setActiveTab] = useState<LeftTab>("templates");

  // Project Meta
  const [projectId, setProjectId] = useState<string | undefined>(searchParams.projectId);
  const [projectTitle, setProjectTitle] = useState("Meu Projeto Studio");
  const [aspectRatio, setAspectRatio] = useState<StudioAspectRatio>("1:1");
  const [zoom, setZoom] = useState(1);
  const [showGrid, setShowGrid] = useState(false);
  const [showSafeZone, setShowSafeZone] = useState(false);
  const [overlayOpacity, setOverlayOpacity] = useState(0.45);
  const [isExporting, setIsExporting] = useState(false);
  const [selectedTemplateCategory, setSelectedTemplateCategory] = useState<string>("all");

  // Graphic Canvas State + History (Undo / Redo)
  const [background, setBackground] = useState<SlideBackground>({
    type: "gradient",
    gradient: STUDIO_GRADIENT_PRESETS[0].gradient,
  });
  const [elements, setElements] = useState<StudioElement[]>(() => createDefaultStudioElements());
  const [selectedElementId, setSelectedElementId] = useState<string | null>("el-title");
  const [historyPast, setHistoryPast] = useState<StudioElement[][]>([]);
  const [historyFuture, setHistoryFuture] = useState<StudioElement[][]>([]);

  const elementsRef = useRef<StudioElement[]>(elements);
  elementsRef.current = elements;

  const commitElements = useCallback((next: StudioElement[]) => {
    setHistoryPast((p) => [...p.slice(-30), elementsRef.current]);
    setHistoryFuture([]);
    setElements(next);
  }, []);

  const pushSnapshot = useCallback(() => {
    setHistoryPast((p) => [...p.slice(-30), elementsRef.current]);
    setHistoryFuture([]);
  }, []);

  const undo = useCallback(() => {
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1];
      setHistoryFuture((f) => [elementsRef.current, ...f.slice(0, 30)]);
      setElements(previous);
      return past.slice(0, -1);
    });
  }, []);

  const redo = useCallback(() => {
    setHistoryFuture((future) => {
      if (future.length === 0) return future;
      const next = future[0];
      setHistoryPast((p) => [...p.slice(-30), elementsRef.current]);
      setElements(next);
      return future.slice(1);
    });
  }, []);

  // Motion Studio State (reusing MOTION_STUDIO_TEMPLATES)
  const [motionTemplateId, setMotionTemplateId] = useState<string>(
    MOTION_STUDIO_TEMPLATES[0]?.id || ""
  );
  const [motionValues, setMotionValues] = useState<Record<string, unknown>>(() =>
    MOTION_STUDIO_TEMPLATES[0] ? createMotionStudioValues(MOTION_STUDIO_TEMPLATES[0].id) : {}
  );
  const [selectedMotionSeqId, setSelectedMotionSeqId] = useState<string | null>(null);
  const activeMotionTemplate = useMemo(
    () =>
      MOTION_STUDIO_TEMPLATES.find((t) => t.id === motionTemplateId) ||
      MOTION_STUDIO_TEMPLATES[0],
    [motionTemplateId]
  );
  const motionSequences = useMemo(
    () => (activeMotionTemplate ? activeMotionTemplate.buildSequences(motionValues) : []),
    [activeMotionTemplate, motionValues]
  );

  // Queries
  const { data: brandKit } = useQuery({
    queryKey: ["studio-brand-kit"],
    queryFn: () => getBrandKit().catch(() => null),
  });

  const { data: dbTemplates = [] } = useQuery({
    queryKey: ["studio-templates", "graphic"],
    queryFn: () => listStudioTemplates({ data: { template_type: "graphic" } }),
  });

  const { data: userProjects = [], refetch: refetchProjects } = useQuery({
    queryKey: ["studio-projects"],
    queryFn: () => listStudioProjects({ data: {} }),
  });

  const filteredDbTemplates = useMemo(() => {
    if (selectedTemplateCategory === "all") return dbTemplates;
    return dbTemplates.filter((t) => t.category === selectedTemplateCategory);
  }, [dbTemplates, selectedTemplateCategory]);

  const filteredCanvaTemplates = useMemo(() => {
    if (selectedTemplateCategory === "all") return CANVA_STUDIO_TEMPLATES;
    return CANVA_STUDIO_TEMPLATES.filter((t) => t.category === selectedTemplateCategory);
  }, [selectedTemplateCategory]);

  // Hydrate existing project by URL param
  const hydratedProjectRef = useRef<string | null>(null);
  useEffect(() => {
    const targetProjectId = searchParams.projectId;
    if (!targetProjectId || hydratedProjectRef.current === targetProjectId) return;
    hydratedProjectRef.current = targetProjectId;

    let cancelled = false;
    void getStudioProjectById({ data: { id: targetProjectId } })
      .then((proj) => {
        if (cancelled || !proj) return;
        setProjectId(proj.id);
        setProjectTitle(proj.title || "Projeto Studio");
        if (proj.project_type === "video" || proj.project_type === "graphic") {
          setStudioMode(proj.project_type);
        }
        if (proj.aspect_ratio) {
          setAspectRatio(proj.aspect_ratio as StudioAspectRatio);
        }
        const cData = (proj.canvas_data || {}) as Record<string, any>;
        if (cData.background) setBackground(cData.background as SlideBackground);
        if (typeof cData.overlayOpacity === "number") setOverlayOpacity(cData.overlayOpacity);
        if (Array.isArray(cData.elements)) {
          setElements(cData.elements as StudioElement[]);
          setSelectedElementId(cData.elements[0]?.id ?? null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          toast.error("Não foi possível carregar o projeto solicitado no Estúdio.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [searchParams.projectId]);

  // Hydrate product from Catalog (?productId=) — previously imported but unused!
  const hydratedProductRef = useRef<string | null>(null);
  useEffect(() => {
    const targetProductId = searchParams.productId;
    if (!targetProductId || searchParams.projectId || hydratedProductRef.current === targetProductId) {
      return;
    }
    hydratedProductRef.current = targetProductId;
    let cancelled = false;
    void getProductById({ data: { id: targetProductId } })
      .then((prod: any) => {
        if (cancelled || !prod) return;
        const priceLabel = formatMoney(prod.price_cents || 0);
        const imageUrl = prod.images?.[0] || prod.image_url || "";
        const nextElements: StudioElement[] = [];
        if (imageUrl) {
          nextElements.push({
            id: `prod-img-${Date.now()}`,
            type: "image",
            name: "Foto do Produto",
            layer: 3,
            zIndex: 1,
            position: { x: 50, y: 34 },
            size: { width: 80, height: 48 },
            rotation: 0,
            opacity: 1,
            locked: false,
            visible: true,
            properties: { src: imageUrl, alt: prod.title || "Produto", objectFit: "cover", borderRadius: 16 },
          });
        }
        nextElements.push(
          {
            id: `prod-title-${Date.now()}`,
            type: "text",
            name: "Nome do Produto",
            layer: 7,
            zIndex: 2,
            position: { x: 50, y: imageUrl ? 66 : 38 },
            size: { width: 86, height: 14 },
            rotation: 0,
            opacity: 1,
            locked: false,
            visible: true,
            properties: {
              ...DEFAULT_TEXT_PROPERTIES,
              content: prod.title || "Produto em Destaque",
              fontSize: 28,
              fontWeight: 900,
              color: TOKEN_HEX.white,
            },
          },
          {
            id: `prod-price-${Date.now()}`,
            type: "text",
            name: "Preço",
            layer: 7,
            zIndex: 3,
            position: { x: 50, y: imageUrl ? 79 : 56 },
            size: { width: 70, height: 12 },
            rotation: 0,
            opacity: 1,
            locked: false,
            visible: true,
            properties: {
              ...DEFAULT_TEXT_PROPERTIES,
              content: priceLabel,
              fontFamily: "JetBrains Mono",
              fontSize: 38,
              fontWeight: 900,
              color: TOKEN_HEX.amber500,
            },
          },
          {
            id: `prod-cta-${Date.now()}`,
            type: "badge",
            name: "Botão CTA",
            layer: 6,
            zIndex: 4,
            position: { x: 50, y: 90 },
            size: { width: 56, height: 9 },
            rotation: 0,
            opacity: 1,
            locked: false,
            visible: true,
            properties: {
              ...DEFAULT_SHAPE_PROPERTIES,
              shapeType: "badge",
              fill: TOKEN_HEX.green500,
              color: TOKEN_HEX.neutral950,
              content: "COMPRAR AGORA",
              fontSize: 13,
              borderRadius: 12,
            },
          }
        );
        setProjectTitle(prod.title || "Arte de Produto");
        setAspectRatio("4:5");
        setElements(nextElements);
        setSelectedElementId(nextElements[0]?.id ?? null);
        toast.success(`Produto "${prod.title}" carregado no Estúdio.`);
      })
      .catch(() => {
        if (!cancelled) {
          toast.error("Não foi possível importar o produto selecionado.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [searchParams.productId, searchParams.projectId]);

  // Save Project Mutation
  const saveMutation = useMutation({
    mutationFn: () =>
      saveStudioProject({
        data: {
          id: projectId,
          title: projectTitle.trim() || "Meu Projeto Studio",
          project_type: studioMode === "video" ? "video" : "graphic",
          aspect_ratio: aspectRatio,
          canvas_data: {
            background,
            elements,
            aspectRatio,
            overlayOpacity,
            mode: studioMode,
          },
        },
      }),
    onSuccess: (saved) => {
      setProjectId(saved.id);
      void refetchProjects();
      toast.success("Projeto salvo.");
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao salvar projeto.");
    },
  });

  const deleteProjectMutation = useMutation({
    mutationFn: (id: string) => deleteStudioProject({ data: { id } }),
    onSuccess: (_res, deletedId) => {
      if (projectId === deletedId) {
        setProjectId(undefined);
      }
      void refetchProjects();
      toast.success("Projeto excluído.");
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao excluir projeto.");
    },
  });

  const selectedElement = useMemo(
    () => elements.find((el) => el.id === selectedElementId) || null,
    [elements, selectedElementId]
  );

  // Element CRUD helpers
  const updateElement = useCallback(
    (id: string, updater: (el: StudioElement) => StudioElement, commit = true) => {
      if (commit) pushSnapshot();
      setElements((prev) => prev.map((el) => (el.id === id ? updater(el) : el)));
    },
    [pushSnapshot]
  );

  const duplicateElement = useCallback(
    (id: string) => {
      const src = elementsRef.current.find((el) => el.id === id);
      if (!src) return;
      const clone: StudioElement = {
        ...src,
        id: `${src.type}-${Date.now()}`,
        name: `${src.name || src.type} (cópia)`,
        zIndex: elementsRef.current.length + 1,
        position: {
          x: Math.min(95, src.position.x + 4),
          y: Math.min(95, src.position.y + 4),
        },
      };
      commitElements([...elementsRef.current, clone]);
      setSelectedElementId(clone.id);
    },
    [commitElements]
  );

  const deleteElement = useCallback(
    (id: string) => {
      const next = elementsRef.current.filter((el) => el.id !== id);
      commitElements(next);
      setSelectedElementId((curr) => (curr === id ? null : curr));
    },
    [commitElements]
  );

  const reorderElement = useCallback(
    (id: string, direction: "up" | "down") => {
      const sorted = [...elementsRef.current].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
      const idx = sorted.findIndex((el) => el.id === id);
      if (idx === -1) return;
      const swapIdx = direction === "up" ? idx + 1 : idx - 1;
      if (swapIdx < 0 || swapIdx >= sorted.length) return;
      const temp = sorted[idx];
      sorted[idx] = sorted[swapIdx];
      sorted[swapIdx] = temp;
      const normalized = sorted.map((el, i) => ({ ...el, zIndex: i + 1 }));
      commitElements(normalized);
    },
    [commitElements]
  );

  const alignElement = useCallback(
    (id: string, axis: "left" | "centerX" | "right" | "top" | "centerY" | "bottom") => {
      updateElement(id, (el) => {
        const halfW = (el.size.width || 20) / 2;
        const halfH = (el.size.height || 10) / 2;
        const pos = { ...el.position };
        if (axis === "left") pos.x = Math.max(4, Math.round(halfW + 4));
        if (axis === "centerX") pos.x = 50;
        if (axis === "right") pos.x = Math.min(96, Math.round(100 - halfW - 4));
        if (axis === "top") pos.y = Math.max(4, Math.round(halfH + 4));
        if (axis === "centerY") pos.y = 50;
        if (axis === "bottom") pos.y = Math.min(96, Math.round(100 - halfH - 4));
        return { ...el, position: pos };
      });
    },
    [updateElement]
  );

  // Keyboard shortcuts (Undo, Redo, Duplicate, Delete, Nudge)
  useEffect(() => {
    if (studioMode !== "graphic") return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d" && selectedElementId) {
        e.preventDefault();
        duplicateElement(selectedElementId);
      } else if ((e.key === "Delete" || e.key === "Backspace") && selectedElementId) {
        e.preventDefault();
        deleteElement(selectedElementId);
      } else if (
        selectedElementId &&
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 5 : 1;
        updateElement(
          selectedElementId,
          (el) => ({
            ...el,
            position: {
              x: Math.max(
                0,
                Math.min(
                  100,
                  el.position.x + (e.key === "ArrowRight" ? step : e.key === "ArrowLeft" ? -step : 0)
                )
              ),
              y: Math.max(
                0,
                Math.min(
                  100,
                  el.position.y + (e.key === "ArrowDown" ? step : e.key === "ArrowUp" ? -step : 0)
                )
              ),
            },
          }),
          false
        );
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [studioMode, selectedElementId, undo, redo, duplicateElement, deleteElement, updateElement]);

  // Add Elements Helpers
  const addTextPreset = (preset: "h1" | "h2" | "body" | "price") => {
    const map = {
      h1: { name: "Título", content: "MANCHETE DE IMPACTO", fontSize: 40, fontWeight: 900, color: TOKEN_HEX.white },
      h2: { name: "Subtítulo", content: "Subtítulo editorial", fontSize: 24, fontWeight: 700, color: TOKEN_HEX.neutral100 },
      body: { name: "Texto", content: "Escreva sua mensagem de forma direta e clara.", fontSize: 16, fontWeight: 500, color: TOKEN_HEX.neutral300 },
      price: { name: "Preço", content: "R$ 199,90", fontSize: 44, fontWeight: 900, color: TOKEN_HEX.amber500, fontFamily: "JetBrains Mono" },
    }[preset];
    const newEl: StudioElement = {
      id: `text-${Date.now()}`,
      type: "text",
      name: map.name,
      layer: 7,
      zIndex: elements.length + 1,
      position: { x: 50, y: 50 },
      size: { width: 80, height: 14 },
      rotation: 0,
      opacity: 1,
      locked: false,
      visible: true,
      properties: { ...DEFAULT_TEXT_PROPERTIES, ...map },
    };
    commitElements([...elements, newEl]);
    setSelectedElementId(newEl.id);
  };

  const addShape = (shapeType: "rectangle" | "circle" | "badge" | "line" | "sticker") => {
    const isSticker = shapeType === "sticker";
    const newEl: StudioElement = {
      id: `${isSticker ? "sticker" : shapeType}-${Date.now()}`,
      type: isSticker ? "sticker" : shapeType === "badge" ? "badge" : "shape",
      name:
        shapeType === "circle"
          ? "Círculo"
          : shapeType === "line"
            ? "Linha"
            : shapeType === "badge"
              ? "Botão / Selo"
              : isSticker
                ? "Sticker"
                : "Retângulo",
      layer: shapeType === "badge" || isSticker ? 6 : 2,
      zIndex: elements.length + 1,
      position: { x: 50, y: 50 },
      size:
        shapeType === "line"
          ? { width: 70, height: 2 }
          : shapeType === "badge" || isSticker
            ? { width: 48, height: 9 }
            : { width: 32, height: 24 },
      rotation: 0,
      opacity: 1,
      locked: false,
      visible: true,
      properties: isSticker
        ? {
            content: "DESTAQUE",
            backgroundColor: TOKEN_HEX.amber500,
            color: TOKEN_HEX.neutral950,
            fontSize: 13,
            borderRadius: 9999,
          }
        : {
            ...DEFAULT_SHAPE_PROPERTIES,
            shapeType: shapeType === "line" ? "line" : shapeType,
            fill:
              shapeType === "badge"
                ? TOKEN_HEX.blue600
                : shapeType === "line"
                  ? TOKEN_HEX.white
                  : TOKEN_HEX.blue500,
            color: TOKEN_HEX.white,
            content: shapeType === "badge" ? "SAIBA MAIS" : undefined,
            fontSize: 13,
            borderRadius: shapeType === "circle" ? 9999 : shapeType === "badge" ? 12 : 16,
            strokeWidth: shapeType === "line" ? 3 : 0,
          },
    };
    commitElements([...elements, newEl]);
    setSelectedElementId(newEl.id);
  };

  const addImageLayer = (url: string) => {
    const newEl: StudioElement = {
      id: `img-${Date.now()}`,
      type: "image",
      name: "Imagem",
      layer: 3,
      zIndex: elements.length + 1,
      position: { x: 50, y: 50 },
      size: { width: 64, height: 42 },
      rotation: 0,
      opacity: 1,
      locked: false,
      visible: true,
      properties: {
        src: url,
        alt: "Mídia enviada",
        objectFit: "cover",
        borderRadius: 16,
        filter: { brightness: 100, contrast: 100, saturation: 100, blur: 0 },
      },
    };
    commitElements([...elements, newEl]);
    setSelectedElementId(newEl.id);
    toast.success("Imagem adicionada ao canvas.");
  };

  const addQrCodeLayer = () => {
    const newEl: StudioElement = {
      id: `qr-${Date.now()}`,
      type: "qrcode",
      name: "QR Code",
      layer: 6,
      zIndex: elements.length + 1,
      position: { x: 80, y: 80 },
      size: { width: 22, height: 22 },
      rotation: 0,
      opacity: 1,
      locked: false,
      visible: true,
      properties: {
        value: "https://waesy.com.br",
        fgColor: TOKEN_HEX.neutral950,
        bgColor: TOKEN_HEX.white,
        label: "Acesse",
      },
    };
    commitElements([...elements, newEl]);
    setSelectedElementId(newEl.id);
  };

  const handleApplyDbTemplate = (template: StudioTemplateDTO) => {
    pushSnapshot();
    if (template.canvas_data?.background) {
      setBackground(template.canvas_data.background);
    }
    if (Array.isArray(template.canvas_data?.elements)) {
      setElements(template.canvas_data.elements as StudioElement[]);
      setSelectedElementId(template.canvas_data.elements[0]?.id ?? null);
    }
    if (template.aspect_ratio) {
      setAspectRatio(template.aspect_ratio as StudioAspectRatio);
    }
    setProjectTitle(template.title);
    toast.success(`Modelo "${template.title}" aplicado.`);
  };

  const handleNewProject = () => {
    pushSnapshot();
    setProjectId(undefined);
    setProjectTitle("Novo Projeto Studio");
    setAspectRatio("1:1");
    setBackground({ type: "gradient", gradient: STUDIO_GRADIENT_PRESETS[0].gradient });
    const defaults = createDefaultStudioElements();
    setElements(defaults);
    setSelectedElementId("el-title");
  };

  const handleExport = async () => {
    if (studioMode !== "graphic") {
      toast.info("Exporte diretamente dentro do modo Vídeo ou Carrossel.");
      return;
    }
    try {
      setIsExporting(true);
      const safeTitle = projectTitle.toLowerCase().replace(/[^a-z0-9]/g, "_");
      await exportElementAsImage("studio-canvas-stage", `${safeTitle || "arte_studio"}.png`);
      toast.success("Arte exportada em PNG.");
    } catch (err: any) {
      if (isRedirect(err)) throw err;
      toast.error(err?.message || "Erro ao exportar arte.");
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportPdf = async () => {
    if (studioMode !== "graphic") {
      toast.info("Alterne para Design Gráfico para exportar PDF.");
      return;
    }
    try {
      setIsExporting(true);
      const safeTitle = projectTitle.toLowerCase().replace(/[^a-z0-9]/g, "_");
      await exportElementAsPdf("studio-canvas-stage", `${safeTitle || "arte_studio"}.pdf`);
      toast.success("Arte exportada em PDF.");
    } catch (err: any) {
      if (isRedirect(err)) throw err;
      toast.error(err?.message || "Erro ao gerar PDF.");
    } finally {
      setIsExporting(false);
    }
  };

  const dims = STUDIO_DIMENSIONS[aspectRatio];

  return (
    <div className="fixed inset-0 w-full h-dvh z-50 flex flex-col bg-background text-foreground overflow-hidden font-sans select-none">
      {/* ── 1. HEADER UNIFICADO ── */}
      <header className="h-14 border-b border-border/80 bg-card px-3 sm:px-4 flex items-center justify-between gap-2 shrink-0 z-20">
        <div className="flex items-center gap-2 min-w-0">
          <NativeBackButton fallbackHref="/workspace" />
          <Input
            value={projectTitle}
            onChange={(e) => setProjectTitle(e.target.value)}
            aria-label="Título do projeto"
            className="h-8 px-2 text-xs font-bold bg-transparent border-transparent hover:border-border/60 focus:border-border rounded-lg w-36 sm:w-52"
          />

          <nav
            aria-label="Modos do Estúdio"
            className="hidden md:flex items-center gap-1 bg-muted/60 p-1 rounded-lg border border-border/60 ml-1"
          >
            {(
              [
                { id: "graphic", label: "Design", icon: Palette },
                { id: "carousel", label: "Carrossel", icon: Presentation },
                { id: "motion", label: "Motion", icon: Sparkles },
                { id: "video", label: "Vídeo", icon: Video },
              ] as const
            ).map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setStudioMode(m.id)}
                  className={`flex items-center gap-2 px-3 py-1 rounded-md text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    studioMode === m.id
                      ? "bg-foreground text-background"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="size-3.5" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {studioMode === "graphic" && (
            <>
              <div className="hidden lg:flex items-center gap-1 bg-muted/40 p-1 rounded-lg border border-border/60">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={historyPast.length === 0}
                  onClick={undo}
                  title="Desfazer (Ctrl+Z)"
                  className="size-11"
                >
                  <Undo2 className="size-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={historyFuture.length === 0}
                  onClick={redo}
                  title="Refazer (Ctrl+Y)"
                  className="size-11"
                >
                  <Redo2 className="size-3.5" />
                </Button>
              </div>

              <div className="hidden lg:flex items-center gap-1 bg-muted/40 p-1 rounded-lg border border-border/60">
                <Button
                  type="button"
                  variant={showGrid ? "secondary" : "ghost"}
                  size="icon"
                  onClick={() => setShowGrid((v) => !v)}
                  title="Grade"
                  className="size-11"
                >
                  <Grid3x3 className="size-3.5" />
                </Button>
                <Button
                  type="button"
                  variant={showSafeZone ? "secondary" : "ghost"}
                  size="icon"
                  onClick={() => setShowSafeZone((v) => !v)}
                  title="Zona Segura"
                  className="size-11"
                >
                  <Shield className="size-3.5" />
                </Button>
              </div>

              <div className="hidden xl:flex items-center gap-1 bg-muted/40 px-2 py-1 rounded-lg border border-border/60 text-xs font-mono">
                <button
                  type="button"
                  aria-label="Diminuir zoom"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.1).toFixed(1))))}
                  className="p-1 hover:text-foreground text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                >
                  <ZoomOut className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  className="w-10 text-center hover:text-foreground focus-visible:outline-none"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  aria-label="Aumentar zoom"
                  onClick={() => setZoom((z) => Math.min(2, Number((z + 0.1).toFixed(1))))}
                  className="p-1 hover:text-foreground text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                >
                  <ZoomIn className="size-3.5" />
                </button>
              </div>
            </>
          )}

          <Button
            size="sm"
            variant="outline"
            disabled={saveMutation.isPending}
            onClick={() => saveMutation.mutate()}
            className="h-8 rounded-lg font-bold text-xs gap-2 min-h-11 sm:min-h-0"
          >
            {saveMutation.isPending ? (
              <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
            ) : (
              <Save className="size-3.5" />
            )}
            <span className="hidden sm:inline">Salvar</span>
          </Button>

          {studioMode === "graphic" && (
            <>
              <Button
                size="sm"
                variant="outline"
                disabled={isExporting}
                onClick={handleExportPdf}
                className="h-8 rounded-lg font-bold text-xs gap-2 min-h-11 sm:min-h-0"
              >
                <FileText className="size-3.5" />
                <span className="hidden sm:inline">PDF</span>
              </Button>
              <Button
                size="sm"
                disabled={isExporting}
                onClick={handleExport}
                className="h-8 rounded-lg font-bold text-xs gap-2 min-h-11 sm:min-h-0"
              >
                {isExporting ? (
                  <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
                ) : (
                  <Download className="size-3.5" />
                )}
                <span>Exportar</span>
              </Button>
            </>
          )}
        </div>
      </header>

      {/* ── 2. CORPO PRINCIPAL POR MODO ── */}
      {studioMode === "video" ? (
        <div className="flex-1 min-h-0 w-full overflow-hidden">
          <VideoStudioEditor
            variant="embedded"
            initialTitle={projectTitle}
            initialAspect={aspectRatio === "16:9" ? "16:9" : "9:16"}
          />
        </div>
      ) : studioMode === "carousel" ? (
        <div className="flex-1 min-h-0 w-full overflow-auto bg-muted/20 p-4 flex items-center justify-center">
          <CarouselWizardModal
            isOpen
            onClose={() => setStudioMode("graphic")}
            onApplyToBanner={(slide) => {
              pushSnapshot();
              setBackground({ type: "color", value: slide.backgroundColor });
              setElements([
                {
                  id: `cw-badge-${Date.now()}`,
                  type: "sticker",
                  name: "Selo",
                  layer: 6,
                  zIndex: 1,
                  position: { x: 50, y: 18 },
                  size: { width: 48, height: 8 },
                  rotation: 0,
                  opacity: 1,
                  locked: false,
                  visible: true,
                  properties: {
                    content: slide.badge,
                    backgroundColor: slide.accentColor,
                    color: TOKEN_HEX.neutral950,
                    fontSize: 13,
                    borderRadius: 9999,
                  },
                },
                {
                  id: `cw-title-${Date.now()}`,
                  type: "text",
                  name: "Título",
                  layer: 7,
                  zIndex: 2,
                  position: { x: 50, y: 42 },
                  size: { width: 84, height: 20 },
                  rotation: 0,
                  opacity: 1,
                  locked: false,
                  visible: true,
                  properties: { ...DEFAULT_TEXT_PROPERTIES, content: slide.title, fontSize: 34, fontWeight: 900, color: TOKEN_HEX.white },
                },
                {
                  id: `cw-body-${Date.now()}`,
                  type: "text",
                  name: "Texto",
                  layer: 7,
                  zIndex: 3,
                  position: { x: 50, y: 66 },
                  size: { width: 80, height: 18 },
                  rotation: 0,
                  opacity: 0.9,
                  locked: false,
                  visible: true,
                  properties: { ...DEFAULT_TEXT_PROPERTIES, content: slide.body, fontSize: 16, fontWeight: 500, color: TOKEN_HEX.neutral300 },
                },
              ]);
              setStudioMode("graphic");
              toast.success("Slide aplicado ao canvas gráfico.");
            }}
          />
        </div>
      ) : studioMode === "motion" && activeMotionTemplate ? (
        <div className="flex-1 flex min-h-0 w-full overflow-hidden">
          <aside className="w-60 border-r border-border/80 bg-card p-3 space-y-2 overflow-y-auto no-scrollbar shrink-0">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground pb-2 border-b border-border/60">
              Templates Motion
            </p>
            {MOTION_STUDIO_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => {
                  setMotionTemplateId(tpl.id);
                  setMotionValues(createMotionStudioValues(tpl.id));
                  setSelectedMotionSeqId(null);
                }}
                className={`w-full text-left p-3 rounded-lg border transition-colors space-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  tpl.id === activeMotionTemplate.id
                    ? "border-primary bg-primary/5"
                    : "border-border/70 hover:bg-muted/40"
                }`}
              >
                <div className="flex items-center gap-2">
                  <Film className="size-3.5 text-primary shrink-0" />
                  <span className="text-xs font-bold truncate">{tpl.label}</span>
                </div>
                <p className="text-2xs text-muted-foreground line-clamp-2">{tpl.description}</p>
              </button>
            ))}
          </aside>
          <div className="flex-1 min-w-0 min-h-0 flex flex-col">
            <MotionStudioViewport
              template={activeMotionTemplate}
              values={motionValues}
              sequences={motionSequences}
              selectedSequenceId={selectedMotionSeqId}
              onSelectSequence={setSelectedMotionSeqId}
            />
          </div>
          <MotionStudioPropsPanel
            template={activeMotionTemplate}
            values={motionValues}
            onChangeValue={(fieldId, value) =>
              setMotionValues((prev) => ({ ...prev, [fieldId]: value }))
            }
            onApplyPatch={(patch) => setMotionValues((prev) => ({ ...prev, ...patch }))}
          />
        </div>
      ) : (
        /* ── MODO DESIGN GRÁFICO: RAIL + DRAWER + CANVAS + INSPECTOR ── */
        <div className="flex-1 flex min-h-0 w-full overflow-hidden">
          {/* Icon Rail */}
          <div className="w-16 border-r border-border/80 bg-card flex flex-col items-center py-2 gap-1 shrink-0">
            {LEFT_NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`w-14 py-2 rounded-lg flex flex-col items-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    active
                      ? "bg-primary/10 text-primary"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/40"
                  }`}
                >
                  <Icon className="size-4" />
                  <span className="text-2xs font-bold leading-none">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Left Drawer */}
          <aside className="w-64 border-r border-border/80 bg-card flex flex-col shrink-0 overflow-y-auto no-scrollbar p-4 space-y-4">
            {activeTab === "templates" && (
              <>
                <div className="space-y-2">
                  <Label className="text-xs font-bold text-foreground">Formato do Canvas</Label>
                  <div className="grid grid-cols-3 gap-2"> {/* design-lint-ignore DL-29 reason:"Grade compacta intencional de calendario, swatches, barra inferior ou controles do editor" expiry:"2027-12-31" */}
                    {STUDIO_ASPECT_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAspectRatio(opt.id)}
                        className={`py-2 px-1 rounded-lg text-center border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                          aspectRatio === opt.id
                            ? "bg-foreground text-background border-foreground"
                            : "bg-muted/40 border-border/60 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <span className="block text-xs font-mono font-bold">{opt.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-border/60">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-foreground">Modelos Prontos</Label>
                    <span className="text-2xs font-mono text-muted-foreground">
                      {filteredDbTemplates.length + filteredCanvaTemplates.length}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {TEMPLATE_CATEGORIES.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setSelectedTemplateCategory(cat.id)}
                        className={`px-2 py-1 rounded-md text-2xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                          selectedTemplateCategory === cat.id
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted/60 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>

                  <div className="space-y-2 pt-1">
                    {filteredDbTemplates.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => handleApplyDbTemplate(tpl)}
                        className="w-full text-left p-3 rounded-lg border border-border/70 bg-card hover:bg-muted/50 transition-colors space-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-foreground truncate">{tpl.title}</span>
                          <Badge variant="secondary" className="text-2xs font-mono shrink-0">
                            {tpl.aspect_ratio}
                          </Badge>
                        </div>
                        <span className="text-2xs text-muted-foreground uppercase font-semibold">
                          {tpl.category}
                        </span>
                      </button>
                    ))}

                    {filteredCanvaTemplates.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          pushSnapshot();
                          const converted = convertCanvaPresetToStudioCanvas(preset);
                          setAspectRatio(converted.aspectRatio);
                          setBackground(converted.background);
                          setElements(converted.elements);
                          setSelectedElementId(converted.elements[1]?.id ?? null);
                          setProjectTitle(preset.name);
                          toast.success(`Modelo "${preset.name}" aplicado.`);
                        }}
                        className="w-full text-left p-3 rounded-lg border border-border/70 bg-card hover:bg-muted/50 transition-colors space-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-foreground truncate">{preset.name}</span>
                          <Badge variant="outline" className="text-2xs font-mono shrink-0">
                            {preset.aspectRatio}
                          </Badge>
                        </div>
                        <span className="text-2xs text-muted-foreground uppercase font-semibold">
                          {preset.categoryLabel}
                        </span>
                      </button>
                    ))}

                    {filteredDbTemplates.length === 0 && filteredCanvaTemplates.length === 0 && (
                      <p className="py-6 text-center text-xs text-muted-foreground">
                        Nenhum modelo neste nicho.
                      </p>
                    )}
                  </div>
                </div>
              </>
            )}

            {activeTab === "elements" && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label className="text-xs font-bold text-foreground">Tipografia</Label>
                  <Button type="button" variant="outline" onClick={() => addTextPreset("h1")} className="w-full h-11 justify-start gap-2 text-xs font-black">
                    <Type className="size-4 text-primary" /> Título Grande
                  </Button>
                  <Button type="button" variant="outline" onClick={() => addTextPreset("h2")} className="w-full h-11 justify-start gap-2 text-xs font-bold">
                    <Type className="size-3.5 text-muted-foreground" /> Subtítulo
                  </Button>
                  <Button type="button" variant="outline" onClick={() => addTextPreset("body")} className="w-full h-11 justify-start gap-2 text-xs">
                    <Type className="size-3.5 text-muted-foreground" /> Corpo de Texto
                  </Button>
                  <Button type="button" variant="outline" onClick={() => addTextPreset("price")} className="w-full h-11 justify-start gap-2 text-xs font-mono font-bold">
                    <Type className="size-3.5 text-warning" /> Preço em Destaque
                  </Button>
                </div>

                <div className="space-y-2 pt-2 border-t border-border/60">
                  <Label className="text-xs font-bold text-foreground">Formas & Selos</Label>
                  <div className="grid grid-cols-2 gap-2">
                    <Button type="button" variant="outline" onClick={() => addShape("rectangle")} className="h-11 text-xs gap-2">
                      <Square className="size-3.5" /> Retângulo
                    </Button>
                    <Button type="button" variant="outline" onClick={() => addShape("circle")} className="h-11 text-xs gap-2">
                      <Circle className="size-3.5" /> Círculo
                    </Button>
                    <Button type="button" variant="outline" onClick={() => addShape("badge")} className="h-11 text-xs gap-2">
                      <Award className="size-3.5" /> Botão
                    </Button>
                    <Button type="button" variant="outline" onClick={() => addShape("sticker")} className="h-11 text-xs gap-2">
                      <Sparkles className="size-3.5" /> Sticker
                    </Button>
                    <Button type="button" variant="outline" onClick={() => addShape("line")} className="h-11 text-xs gap-2 col-span-2">
                      <Minus className="size-3.5" /> Linha Divisória
                    </Button>
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-border/60">
                  <Label className="text-xs font-bold text-foreground">Utilitários</Label>
                  <Button type="button" variant="outline" onClick={addQrCodeLayer} className="w-full h-11 justify-start gap-2 text-xs font-semibold">
                    <QrCode className="size-4 text-primary" /> QR Code Dinâmico
                  </Button>
                </div>
              </div>
            )}

            {activeTab === "media" && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label className="text-xs font-bold text-foreground">Adicionar Imagem</Label>
                  <MediaUploader
                    value={[]}
                    onChange={(urls) => {
                      if (urls[0]) addImageLayer(urls[0]);
                    }}
                    maxFiles={1}
                    bucket="post-media"
                    folder="studio/layers"
                    accept="image"
                    label="Enviar como Camada"
                  />
                </div>
                <div className="space-y-2 pt-2 border-t border-border/60">
                  <Label className="text-xs font-bold text-foreground">Imagem de Fundo</Label>
                  <MediaUploader
                    value={background.type === "image" && background.imageUrl ? [background.imageUrl] : []}
                    onChange={(urls) => {
                      if (urls[0]) {
                        setBackground({ type: "image", imageUrl: urls[0] });
                      } else {
                        setBackground({ type: "gradient", gradient: STUDIO_GRADIENT_PRESETS[0].gradient });
                      }
                    }}
                    maxFiles={1}
                    bucket="post-media"
                    folder="studio/backgrounds"
                    accept="image"
                    label="Fundo do Canvas"
                  />
                </div>
              </div>
            )}

            {activeTab === "background" && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label className="text-xs font-bold text-foreground">Cor Sólida</Label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={background.type === "color" && background.value ? background.value : TOKEN_HEX.neutral900}
                      onChange={(e) => setBackground({ type: "color", value: e.target.value })}
                      className="size-9 rounded-lg border border-border cursor-pointer bg-transparent"
                    />
                    <span className="text-xs font-mono text-muted-foreground">
                      {background.type === "color" ? background.value : "Gradiente/Imagem"}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {STUDIO_QUICK_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        title={hex}
                        onClick={() => setBackground({ type: "color", value: hex })}
                        /* design-lint-ignore DL-05 reason:"Background color swatch" expiry:"2030-01-01" */
                        style={{ backgroundColor: hex }}
                        className="size-11 rounded-md border border-border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                    ))}
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-border/60">
                  <Label className="text-xs font-bold text-foreground">Gradientes</Label>
                  <div className="grid grid-cols-2 gap-2">
                    {STUDIO_GRADIENT_PRESETS.map((gp) => (
                      <button
                        key={gp.id}
                        type="button"
                        onClick={() => setBackground({ type: "gradient", gradient: gp.gradient })}
                        /* design-lint-ignore DL-05 reason:"Gradient preset preview swatch" expiry:"2030-01-01" */
                        style={{
                          backgroundImage: `linear-gradient(${gp.gradient.angle ?? 135}deg, ${gp.gradient.colors[0].color} 0%, ${gp.gradient.colors[1].color} 100%)`,
                        }}
                        className="h-12 rounded-lg border border-border flex items-end p-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span className="text-2xs font-bold px-2 py-1 rounded bg-background/80 text-foreground">
                          {gp.label}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {background.type === "image" && (
                  <div className="space-y-2 pt-2 border-t border-border/60">
                    <div className="flex justify-between text-xs">
                      <Label className="font-bold text-foreground">Escurecer Fundo</Label>
                      <span className="font-mono text-muted-foreground">{Math.round(overlayOpacity * 100)}%</span>
                    </div>
                    <Slider
                      value={[Math.round(overlayOpacity * 100)]}
                      min={0}
                      max={90}
                      step={5}
                      onValueChange={([val]) => setOverlayOpacity(val / 100)}
                    />
                  </div>
                )}
              </div>
            )}

            {activeTab === "layers" && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-bold text-foreground">Camadas ({elements.length})</Label>
                </div>
                {[...elements]
                  .sort((a, b) => (b.zIndex ?? 0) - (a.zIndex ?? 0))
                  .map((el) => {
                    const isSelected = el.id === selectedElementId;
                    const label =
                      el.name ||
                      (el.type === "text" ? String((el.properties as any).content || "Texto").slice(0, 22) : el.type);
                    return (
                      <div
                        key={el.id}
                        className={`flex items-center gap-1 p-2 rounded-lg border transition-colors ${
                          isSelected
                            ? "border-primary bg-primary/10"
                            : "border-border/60 hover:bg-muted/40"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedElementId(el.id)}
                          className="flex-1 text-left text-xs font-semibold truncate focus-visible:outline-none"
                        >
                          {label}
                        </button>
                        <button
                          type="button"
                          aria-label="Mover para cima"
                          onClick={() => reorderElement(el.id, "up")}
                          className="p-1 rounded text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <ArrowUp className="size-3" />
                        </button>
                        <button
                          type="button"
                          aria-label="Mover para baixo"
                          onClick={() => reorderElement(el.id, "down")}
                          className="p-1 rounded text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <ArrowDown className="size-3" />
                        </button>
                        <button
                          type="button"
                          aria-label="Visibilidade"
                          onClick={() => updateElement(el.id, (x) => ({ ...x, visible: x.visible === false }))}
                          className="p-1 rounded text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {el.visible === false ? <EyeOff className="size-3" /> : <Eye className="size-3" />}
                        </button>
                        <button
                          type="button"
                          aria-label="Travar"
                          onClick={() => updateElement(el.id, (x) => ({ ...x, locked: !x.locked }))}
                          className="p-1 rounded text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {el.locked ? <Lock className="size-3 text-warning" /> : <Unlock className="size-3" />}
                        </button>
                        <button
                          type="button"
                          aria-label="Duplicar"
                          onClick={() => duplicateElement(el.id)}
                          className="p-1 rounded text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Copy className="size-3" />
                        </button>
                      </div>
                    );
                  })}
              </div>
            )}

            {activeTab === "projects" && (
              <div className="space-y-3">
                <Button type="button" variant="outline" onClick={handleNewProject} className="w-full h-11 text-xs font-bold gap-2">
                  <Plus className="size-3.5" /> Novo Projeto
                </Button>
                <div className="space-y-2">
                  {userProjects.length === 0 ? (
                    <p className="py-6 text-center text-xs text-muted-foreground">
                      Nenhum projeto salvo ainda.
                    </p>
                  ) : (
                    userProjects.map((proj) => (
                      <div
                        key={proj.id}
                        className={`p-3 rounded-lg border space-y-2 ${
                          proj.id === projectId ? "border-primary bg-primary/5" : "border-border/70"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setProjectId(proj.id);
                            setProjectTitle(proj.title);
                            setAspectRatio((proj.aspect_ratio as StudioAspectRatio) || "1:1");
                            const cData = (proj.canvas_data || {}) as Record<string, any>;
                            if (cData.background) setBackground(cData.background as SlideBackground);
                            if (typeof cData.overlayOpacity === "number") setOverlayOpacity(cData.overlayOpacity);
                            if (Array.isArray(cData.elements)) {
                              setElements(cData.elements as StudioElement[]);
                              setSelectedElementId(cData.elements[0]?.id ?? null);
                            }
                            toast.success(`"${proj.title}" carregado.`);
                          }}
                          className="w-full text-left focus-visible:outline-none"
                        >
                          <p className="text-xs font-bold text-foreground truncate">{proj.title}</p>
                          <div className="flex items-center justify-between text-2xs text-muted-foreground font-mono">
                            <span>{proj.aspect_ratio}</span>
                            <span>{proj.project_type}</span>
                          </div>
                        </button>
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => deleteProjectMutation.mutate(proj.id)}
                            className="text-2xs text-destructive hover:underline flex items-center gap-1 rounded px-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Trash2 className="size-3" /> Excluir
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </aside>

          {/* Center Viewport */}
          <main className="flex-1 flex flex-col min-w-0 min-h-0 bg-muted/20 relative overflow-hidden">
            <div className="flex-1 overflow-auto flex items-center justify-center p-6">
              <StudioCanvas
                hideInternalChrome
                aspectRatio={aspectRatio}
                background={background}
                overlayOpacity={background.type === "image" ? overlayOpacity : 0}
                elements={elements}
                selectedElementId={selectedElementId}
                onSelectElement={setSelectedElementId}
                onUpdateElementPosition={(id, pos) =>
                  setElements((prev) => prev.map((el) => (el.id === id ? { ...el, position: pos } : el)))
                }
                onUpdateElementSize={(id, size) =>
                  setElements((prev) => prev.map((el) => (el.id === id ? { ...el, size } : el)))
                }
                onCommitElementChange={pushSnapshot}
                showGrid={showGrid}
                showSafeZone={showSafeZone}
                zoom={zoom}
              />
            </div>

            <footer className="h-8 border-t border-border/60 bg-card px-4 flex items-center justify-between text-2xs font-mono text-muted-foreground shrink-0">
              <span>
                {aspectRatio} • {dims.width} × {dims.height}px
              </span>
              <span>{elements.length} camadas • Zoom {Math.round(zoom * 100)}%</span>
            </footer>
          </main>

          {/* Right Inspector */}
          <StudioInspectorPanel
            selectedElement={selectedElement}
            aspectRatio={aspectRatio}
            brandKit={brandKit}
            onChangeAspectRatio={setAspectRatio}
            onUpdateElement={updateElement}
            onDuplicateElement={duplicateElement}
            onDeleteElement={deleteElement}
            onReorderElement={reorderElement}
            onAlignElement={alignElement}
            onApplyBrandBackground={(hex) => setBackground({ type: "color", value: hex })}
          />
        </div>
      )}
    </div>
  );
}
