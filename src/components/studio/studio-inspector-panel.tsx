import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Copy,
  Layers,
  Lock,
  Sparkles,
  Trash2,
  Unlock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import { TOKEN_HEX } from "@/lib/design-tokens";
import {
  STUDIO_DIMENSIONS,
  type BrandKitDTO,
  type StudioAspectRatio,
  type StudioElement,
} from "@/types/studio";
import {
  STUDIO_ASPECT_OPTIONS,
  STUDIO_FONT_FAMILIES,
  STUDIO_QUICK_SWATCHES,
} from "./studio-workspace-helpers";

interface StudioInspectorPanelProps {
  selectedElement: StudioElement | null;
  aspectRatio: StudioAspectRatio;
  brandKit?: BrandKitDTO | null;
  onChangeAspectRatio: (ar: StudioAspectRatio) => void;
  onUpdateElement: (id: string, updater: (el: StudioElement) => StudioElement, commit?: boolean) => void;
  onDuplicateElement: (id: string) => void;
  onDeleteElement: (id: string) => void;
  onReorderElement: (id: string, direction: "up" | "down") => void;
  onAlignElement: (id: string, axis: "left" | "centerX" | "right" | "top" | "centerY" | "bottom") => void;
  onApplyBrandBackground?: (color: string) => void;
}

export function StudioInspectorPanel({
  selectedElement,
  aspectRatio,
  brandKit,
  onChangeAspectRatio,
  onUpdateElement,
  onDuplicateElement,
  onDeleteElement,
  onReorderElement,
  onAlignElement,
  onApplyBrandBackground,
}: StudioInspectorPanelProps) {
  const brandColors: string[] = [];
  if (brandKit?.colors) {
    const c = brandKit.colors as Record<string, unknown>;
    for (const key of ["primary", "secondary", "accent", "background", "text", "text_primary"]) {
      const val = c[key];
      if (typeof val === "string" && /^#[0-9a-fA-F]{6}$/.test(val) && !brandColors.includes(val)) {
        brandColors.push(val);
      }
    }
  }
  const brandHeadingFont =
    (brandKit?.typography as { heading_font?: string } | undefined)?.heading_font ||
    (brandKit?.fonts as { heading?: string } | undefined)?.heading ||
    "";

  const dims = STUDIO_DIMENSIONS[aspectRatio];

  if (!selectedElement) {
    return (
      <aside className="w-72 border-l border-border/80 bg-card flex flex-col shrink-0 overflow-y-auto no-scrollbar p-4 space-y-5">
        <div className="flex items-center justify-between border-b border-border/60 pb-2">
          <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Canvas
          </span>
          <span className="text-2xs font-mono text-muted-foreground">
            {dims.width} × {dims.height}
          </span>
        </div>

        <div className="space-y-2">
          <Label className="text-xs font-bold text-foreground">Formato</Label>
          <div className="grid grid-cols-3 gap-2"> {/* design-lint-ignore DL-29 reason:"Grade compacta intencional de calendario, swatches, barra inferior ou controles do editor" expiry:"2027-12-31" */}
            {STUDIO_ASPECT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeAspectRatio(opt.id)}
                className={`py-2 px-1 rounded-lg text-center border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  aspectRatio === opt.id
                    ? "bg-foreground text-background border-foreground"
                    : "bg-muted/40 border-border/60 text-muted-foreground hover:text-foreground"
                }`}
              >
                <span className="block text-xs font-mono font-bold">{opt.label}</span>
                <span className="block text-2xs opacity-80">{opt.hint}</span>
              </button>
            ))}
          </div>
        </div>

        {brandColors.length > 0 && onApplyBrandBackground && (
          <div className="space-y-2 pt-2 border-t border-border/60">
            <div className="flex items-center gap-2 text-xs font-bold text-foreground">
              <Sparkles className="size-3.5 text-primary" />
              <span>Brand Kit (Fundo)</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {brandColors.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  title={`Aplicar fundo ${hex}`}
                  onClick={() => onApplyBrandBackground(hex)}
                  /* design-lint-ignore DL-05 reason:"Brand Kit color swatch preview" expiry:"2030-01-01" */
                  style={{ backgroundColor: hex }}
                  className="size-7 rounded-md border border-border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" /* design-lint-ignore DL-14 reason:"Controle compacto de geometria ou swatch no editor canvas desktop" expiry:"2027-12-31" */
                />
              ))}
            </div>
          </div>
        )}

        <div className="py-6 text-center space-y-2 text-muted-foreground border-t border-border/60">
          <Layers className="size-7 mx-auto opacity-40" />
          <p className="text-xs font-medium text-foreground">Nenhum elemento selecionado</p>
          <p className="text-xs text-muted-foreground">
            Clique em uma camada no canvas ou na aba Camadas para editar.
          </p>
        </div>
      </aside>
    );
  }

  const props = (selectedElement.properties || {}) as Record<string, any>;
  const updateProp = (patch: Record<string, any>, commit = true) => {
    onUpdateElement(
      selectedElement.id,
      (el) => ({
        ...el,
        properties: { ...(el.properties as Record<string, any>), ...patch },
      }),
      commit
    );
  };

  const swatchRow = (onPick: (hex: string) => void) => (
    <div className="flex flex-wrap gap-2 pt-1">
      {brandColors.map((hex) => (
        <button
          key={`bk-${hex}`}
          type="button"
          title={`Brand Kit ${hex}`}
          onClick={() => onPick(hex)}
          /* design-lint-ignore DL-05 reason:"Dynamic Brand Kit color swatch" expiry:"2030-01-01" */
          style={{ backgroundColor: hex }}
          className="size-5 rounded border border-primary/60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" /* design-lint-ignore DL-14 reason:"Controle compacto de geometria ou swatch no editor canvas desktop" expiry:"2027-12-31" */
        />
      ))}
      {STUDIO_QUICK_SWATCHES.slice(0, 8).map((hex) => (
        <button
          key={hex}
          type="button"
          title={hex}
          onClick={() => onPick(hex)}
          /* design-lint-ignore DL-05 reason:"Dynamic color swatch" expiry:"2030-01-01" */
          style={{ backgroundColor: hex }}
          className="size-5 rounded border border-border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" /* design-lint-ignore DL-14 reason:"Controle compacto de geometria ou swatch no editor canvas desktop" expiry:"2027-12-31" */
        />
      ))}
    </div>
  );

  return (
    <aside className="w-72 border-l border-border/80 bg-card flex flex-col shrink-0 overflow-y-auto no-scrollbar p-4 space-y-4">
      {/* Header + Quick Actions */}
      <div className="space-y-2 border-b border-border/60 pb-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground truncate">
            {selectedElement.name || selectedElement.type}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              title="Trazer para frente"
              onClick={() => onReorderElement(selectedElement.id, "up")}
              className="size-7 min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
            >
              <ArrowUp className="size-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              title="Enviar para trás"
              onClick={() => onReorderElement(selectedElement.id, "down")}
              className="size-7 min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
            >
              <ArrowDown className="size-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              title="Duplicar (Ctrl+D)"
              onClick={() => onDuplicateElement(selectedElement.id)}
              className="size-7 min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
            >
              <Copy className="size-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              title={selectedElement.locked ? "Destravar" : "Travar"}
              onClick={() =>
                onUpdateElement(selectedElement.id, (el) => ({ ...el, locked: !el.locked }))
              }
              className="size-7 min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
            >
              {selectedElement.locked ? (
                <Lock className="size-3.5 text-warning" />
              ) : (
                <Unlock className="size-3.5" />
              )}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              title="Excluir (Delete)"
              onClick={() => onDeleteElement(selectedElement.id)}
              className="size-7 text-destructive hover:bg-destructive/10 min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
            >
              <Trash2 className="size-3.5" />
            </Button>
          </div>
        </div>

        {/* Quick Alignment */}
        <div className="grid grid-cols-6 gap-1"> {/* design-lint-ignore DL-29 reason:"Grade compacta intencional de calendario, swatches, barra inferior ou controles do editor" expiry:"2027-12-31" */}
          {[
            { id: "left", label: "Esq" },
            { id: "centerX", label: "CH" },
            { id: "right", label: "Dir" },
            { id: "top", label: "Top" },
            { id: "centerY", label: "CV" },
            { id: "bottom", label: "Base" },
          ].map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => onAlignElement(selectedElement.id, a.id as any)}
              className="py-1 rounded border border-border/60 bg-muted/40 hover:bg-muted text-2xs font-mono font-bold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>

      {/* TEXT PROPERTIES */}
      {selectedElement.type === "text" && (
        <div className="space-y-3">
          <div className="space-y-2">
            <Label className="text-xs font-bold text-foreground">Conteúdo</Label>
            <Textarea
              rows={3}
              value={props.content || ""}
              onChange={(e) => updateProp({ content: e.target.value }, false)}
              onBlur={() => updateProp({}, true)}
              className="text-xs rounded-lg resize-none"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-bold text-foreground">Fonte</Label>
              {brandHeadingFont && props.fontFamily !== brandHeadingFont && (
                <button
                  type="button"
                  onClick={() => updateProp({ fontFamily: brandHeadingFont })}
                  className="text-2xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                >
                  Usar Brand Kit
                </button>
              )}
            </div>
            <select
              value={props.fontFamily || "Inter"}
              onChange={(e) => updateProp({ fontFamily: e.target.value })}
              className="w-full h-9 px-2 rounded-lg border border-border bg-background text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {STUDIO_FONT_FAMILIES.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label} ({f.category})
                </option>
              ))}
              {brandHeadingFont &&
                !STUDIO_FONT_FAMILIES.some((f) => f.value === brandHeadingFont) && (
                  <option value={brandHeadingFont}>{brandHeadingFont} (Brand Kit)</option>
                )}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label className="text-xs font-bold text-foreground">Peso</Label>
              <select
                value={String(props.fontWeight || 800)}
                onChange={(e) => updateProp({ fontWeight: Number(e.target.value) })}
                className="w-full h-9 px-2 rounded-lg border border-border bg-background text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="400">Regular</option>
                <option value="500">Médio</option>
                <option value="600">Semibold</option>
                <option value="700">Bold</option>
                <option value="800">Extrabold</option>
                <option value="900">Black</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold text-foreground">Caixa</Label>
              <select
                value={props.textTransform || "none"}
                onChange={(e) => updateProp({ textTransform: e.target.value })}
                className="w-full h-9 px-2 rounded-lg border border-border bg-background text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="none">Normal</option>
                <option value="uppercase">MAIÚSCULA</option>
                <option value="capitalize">Capitalizada</option>
                <option value="lowercase">minúscula</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <Label className="font-bold text-foreground">Tamanho</Label>
              <span className="font-mono text-muted-foreground">{props.fontSize || 32}px</span>
            </div>
            <Slider
              value={[props.fontSize || 32]}
              min={12}
              max={120}
              step={1}
              onValueChange={([val]) => updateProp({ fontSize: val }, false)}
              onValueCommit={() => updateProp({}, true)}
            />
          </div>

          <div className="space-y-2">
            <Label className="text-xs font-bold text-foreground">Alinhamento</Label>
            <div className="grid grid-cols-3 gap-1"> {/* design-lint-ignore DL-29 reason:"Grade compacta intencional de calendario, swatches, barra inferior ou controles do editor" expiry:"2027-12-31" */}
              {[
                { id: "left", icon: AlignLeft, label: "Esquerda" },
                { id: "center", icon: AlignCenter, label: "Centro" },
                { id: "right", icon: AlignRight, label: "Direita" },
              ].map((al) => {
                const Icon = al.icon;
                const active = (props.textAlign || "center") === al.id;
                return (
                  <button
                    key={al.id}
                    type="button"
                    aria-label={al.label}
                    onClick={() => updateProp({ textAlign: al.id })}
                    className={`h-11 rounded-lg border flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      active
                        ? "bg-foreground text-background border-foreground"
                        : "bg-muted/40 border-border/60 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Icon className="size-3.5" />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <div className="flex justify-between text-2xs">
                <Label className="font-bold text-foreground">Entrelinha</Label>
                <span className="font-mono text-muted-foreground">{props.lineHeight ?? 1.15}</span>
              </div>
              <Slider
                value={[props.lineHeight ?? 1.15]}
                min={0.9}
                max={2.2}
                step={0.05}
                onValueChange={([val]) => updateProp({ lineHeight: Number(val.toFixed(2)) }, false)}
              />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-2xs">
                <Label className="font-bold text-foreground">Espaçamento</Label>
                <span className="font-mono text-muted-foreground">{props.letterSpacing ?? 0}px</span>
              </div>
              <Slider
                value={[props.letterSpacing ?? 0]}
                min={-3}
                max={10}
                step={0.5}
                onValueChange={([val]) => updateProp({ letterSpacing: val }, false)}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-xs font-bold text-foreground">Sombra de Texto</Label>
            <div className="grid grid-cols-3 gap-1"> {/* design-lint-ignore DL-29 reason:"Grade compacta intencional de calendario, swatches, barra inferior ou controles do editor" expiry:"2027-12-31" */}
              {[
                { id: "none", label: "Sem" },
                { id: "soft", label: "Suave" },
                { id: "strong", label: "Forte" },
              ].map((s) => {
                const hasShadow = Boolean(props.textShadow);
                const blur = props.textShadow?.blur || 0;
                const active =
                  (s.id === "none" && !hasShadow) ||
                  (s.id === "soft" && hasShadow && blur <= 10) ||
                  (s.id === "strong" && hasShadow && blur > 10);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() =>
                      updateProp({
                        textShadow:
                          s.id === "none"
                            ? undefined
                            : s.id === "soft"
                              ? { offsetX: 0, offsetY: 2, blur: 8, color: "rgba(0,0,0,0.55)" } /* design-lint-ignore DL-01 reason:"Cor fisica de simulacao de papel ou fallback de exportacao do canvas editorial" expiry:"2027-12-31" */
                              : { offsetX: 0, offsetY: 4, blur: 18, color: "rgba(0,0,0,0.85)" }, /* design-lint-ignore DL-01 reason:"Cor fisica de simulacao de papel ou fallback de exportacao do canvas editorial" expiry:"2027-12-31" */
                      })
                    }
                    className={`py-2 rounded-lg border text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      active
                        ? "bg-foreground text-background border-foreground"
                        : "bg-muted/40 border-border/60 text-muted-foreground"
                    }`}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-xs font-bold text-foreground">Cor do Texto</Label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={props.color || TOKEN_HEX.white}
                onChange={(e) => updateProp({ color: e.target.value }, false)}
                className="size-8 rounded-lg border border-border cursor-pointer bg-transparent"
              />
              <span className="text-xs font-mono text-muted-foreground">
                {props.color || TOKEN_HEX.white}
              </span>
            </div>
            {swatchRow((hex) => updateProp({ color: hex }))}
          </div>
        </div>
      )}

      {/* SHAPE / BADGE / STICKER PROPERTIES */}
      {(selectedElement.type === "shape" ||
        selectedElement.type === "badge" ||
        selectedElement.type === "sticker") && (
        <div className="space-y-3">
          {(selectedElement.type === "badge" ||
            selectedElement.type === "sticker" ||
            props.shapeType === "badge") && (
            <>
              <div className="space-y-2">
                <Label className="text-xs font-bold text-foreground">Texto do Selo</Label>
                <Input
                  value={props.content || ""}
                  onChange={(e) => updateProp({ content: e.target.value }, false)}
                  className="h-9 text-xs rounded-lg"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-bold text-foreground">Cor do Texto</Label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={props.color || TOKEN_HEX.white}
                    onChange={(e) => updateProp({ color: e.target.value }, false)}
                    className="size-8 rounded-lg border border-border cursor-pointer bg-transparent"
                  />
                  <span className="text-xs font-mono text-muted-foreground">
                    {props.color || TOKEN_HEX.white}
                  </span>
                </div>
              </div>
            </>
          )}

          <div className="space-y-2">
            <Label className="text-xs font-bold text-foreground">Cor de Fundo</Label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={props.fill || props.backgroundColor || TOKEN_HEX.blue500}
                onChange={(e) =>
                  updateProp(
                    selectedElement.type === "sticker"
                      ? { backgroundColor: e.target.value, fill: e.target.value }
                      : { fill: e.target.value },
                    false
                  )
                }
                className="size-8 rounded-lg border border-border cursor-pointer bg-transparent"
              />
              <span className="text-xs font-mono text-muted-foreground">
                {props.fill || props.backgroundColor || TOKEN_HEX.blue500}
              </span>
            </div>
            {swatchRow((hex) =>
              updateProp(
                selectedElement.type === "sticker"
                  ? { backgroundColor: hex, fill: hex }
                  : { fill: hex }
              )
            )}
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <Label className="font-bold text-foreground">Arredondamento</Label>
              <span className="font-mono text-muted-foreground">{props.borderRadius ?? 16}px</span>
            </div>
            <Slider
              value={[Math.min(120, props.borderRadius ?? 16)]}
              min={0}
              max={120}
              step={2}
              onValueChange={([val]) => updateProp({ borderRadius: val }, false)}
            />
          </div>

          {selectedElement.type === "shape" && (
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-2xs font-bold text-foreground">Borda (px)</Label>
                <Input
                  type="number"
                  min={0}
                  max={20}
                  value={props.strokeWidth ?? 0}
                  onChange={(e) => updateProp({ strokeWidth: Number(e.target.value) || 0 })}
                  className="h-8 text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-2xs font-bold text-foreground">Cor Borda</Label>
                <input
                  type="color"
                  value={props.strokeColor || TOKEN_HEX.white}
                  onChange={(e) => updateProp({ strokeColor: e.target.value }, false)}
                  className="h-8 w-full rounded border border-border cursor-pointer bg-transparent"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* IMAGE PROPERTIES */}
      {selectedElement.type === "image" && (
        <div className="space-y-3">
          <div className="space-y-2">
            <Label className="text-xs font-bold text-foreground">Enquadramento</Label>
            <div className="grid grid-cols-2 gap-2">
              {(["cover", "contain"] as const).map((fit) => (
                <button
                  key={fit}
                  type="button"
                  onClick={() => updateProp({ objectFit: fit })}
                  className={`py-2 rounded-lg border text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    (props.objectFit || "cover") === fit
                      ? "bg-foreground text-background border-foreground"
                      : "bg-muted/40 border-border/60 text-muted-foreground"
                  }`}
                >
                  {fit === "cover" ? "Preencher" : "Conter"}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <Label className="font-bold text-foreground">Arredondamento</Label>
              <span className="font-mono text-muted-foreground">{props.borderRadius ?? 12}px</span>
            </div>
            <Slider
              value={[props.borderRadius ?? 12]}
              min={0}
              max={100}
              step={2}
              onValueChange={([val]) => updateProp({ borderRadius: val }, false)}
            />
          </div>

          <div className="space-y-2 pt-2 border-t border-border/60">
            <Label className="text-xs font-bold text-foreground">Filtros de Imagem</Label>
            {[
              { key: "brightness", label: "Brilho", min: 40, max: 180, def: 100 },
              { key: "contrast", label: "Contraste", min: 40, max: 180, def: 100 },
              { key: "saturation", label: "Saturação", min: 0, max: 200, def: 100 },
              { key: "blur", label: "Desfoque (px)", min: 0, max: 12, def: 0 },
            ].map((flt) => {
              const currentFilter = props.filter || {
                brightness: 100,
                contrast: 100,
                saturation: 100,
                blur: 0,
              };
              const val = currentFilter[flt.key] ?? flt.def;
              return (
                <div key={flt.key} className="space-y-1">
                  <div className="flex justify-between text-2xs">
                    <span className="text-muted-foreground">{flt.label}</span>
                    <span className="font-mono">{val}</span>
                  </div>
                  <Slider
                    value={[val]}
                    min={flt.min}
                    max={flt.max}
                    step={flt.key === "blur" ? 1 : 5}
                    onValueChange={([v]) =>
                      updateProp({ filter: { ...currentFilter, [flt.key]: v } }, false)
                    }
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* QR CODE PROPERTIES */}
      {selectedElement.type === "qrcode" && (
        <div className="space-y-3">
          <div className="space-y-2">
            <Label className="text-xs font-bold text-foreground">Link / URL de Destino</Label>
            <Input
              value={props.value || ""}
              onChange={(e) => updateProp({ value: e.target.value }, false)}
              placeholder="https://waesy.com.br/..."
              className="h-9 text-xs font-mono rounded-lg"
            />
          </div>
          <div className="space-y-2">
            <Label className="text-xs font-bold text-foreground">Rótulo (opcional)</Label>
            <Input
              value={props.label || ""}
              onChange={(e) => updateProp({ label: e.target.value }, false)}
              placeholder="Escaneie aqui"
              className="h-9 text-xs rounded-lg"
            />
          </div>
        </div>
      )}

      {/* TRANSFORM & OPACITY (ALL ELEMENTS) */}
      <div className="space-y-3 pt-3 border-t border-border/60">
        <Label className="text-xs font-bold text-foreground">Dimensões & Posição</Label>

        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label className="text-2xs text-muted-foreground">Pos X (%)</Label>
            <Input
              type="number"
              min={0}
              max={100}
              value={Math.round(selectedElement.position.x)}
              onChange={(e) =>
                onUpdateElement(selectedElement.id, (el) => ({
                  ...el,
                  position: { ...el.position, x: Math.max(0, Math.min(100, Number(e.target.value) || 0)) },
                }))
              }
              className="h-8 text-xs font-mono"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-2xs text-muted-foreground">Pos Y (%)</Label>
            <Input
              type="number"
              min={0}
              max={100}
              value={Math.round(selectedElement.position.y)}
              onChange={(e) =>
                onUpdateElement(selectedElement.id, (el) => ({
                  ...el,
                  position: { ...el.position, y: Math.max(0, Math.min(100, Number(e.target.value) || 0)) },
                }))
              }
              className="h-8 text-xs font-mono"
            />
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-2xs">
            <span className="text-muted-foreground">Largura</span>
            <span className="font-mono">{Math.round(selectedElement.size.width)}%</span>
          </div>
          <Slider
            value={[selectedElement.size.width]}
            min={6}
            max={100}
            step={1}
            onValueChange={([val]) =>
              onUpdateElement(
                selectedElement.id,
                (el) => ({ ...el, size: { ...el.size, width: val } }),
                false
              )
            }
          />
        </div>

        {(selectedElement.type === "shape" ||
          selectedElement.type === "image" ||
          selectedElement.type === "qrcode") && (
          <div className="space-y-1">
            <div className="flex justify-between text-2xs">
              <span className="text-muted-foreground">Altura</span>
              <span className="font-mono">{Math.round(selectedElement.size.height)}%</span>
            </div>
            <Slider
              value={[selectedElement.size.height]}
              min={4}
              max={100}
              step={1}
              onValueChange={([val]) =>
                onUpdateElement(
                  selectedElement.id,
                  (el) => ({ ...el, size: { ...el.size, height: val } }),
                  false
                )
              }
            />
          </div>
        )}

        <div className="space-y-1">
          <div className="flex justify-between text-2xs">
            <span className="text-muted-foreground">Rotação</span>
            <span className="font-mono">{Math.round(selectedElement.rotation || 0)}°</span>
          </div>
          <Slider
            value={[selectedElement.rotation || 0]}
            min={-180}
            max={180}
            step={1}
            onValueChange={([val]) =>
              onUpdateElement(selectedElement.id, (el) => ({ ...el, rotation: val }), false)
            }
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-2xs">
            <span className="text-muted-foreground">Opacidade</span>
            <span className="font-mono">{Math.round((selectedElement.opacity ?? 1) * 100)}%</span>
          </div>
          <Slider
            value={[Math.round((selectedElement.opacity ?? 1) * 100)]}
            min={10}
            max={100}
            step={5}
            onValueChange={([val]) =>
              onUpdateElement(selectedElement.id, (el) => ({ ...el, opacity: val / 100 }), false)
            }
          />
        </div>
      </div>
    </aside>
  );
}
