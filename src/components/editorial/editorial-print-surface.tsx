import React from "react";
import {
  PRINT_SUBSTRATE_MAP,
  type EditorialFormatSpec,
  type PrintCutShape,
  type PrintSubstrateId,
} from "@/lib/editorial/editorial-domain";
import { cn } from "@/lib/utils";

interface EditorialPrintSurfaceProps {
  spec: EditorialFormatSpec;
  substrateId: PrintSubstrateId;
  cutShape?: PrintCutShape;
  showGuides?: boolean;
  exportRef?: React.RefObject<HTMLDivElement | null>;
  exportId?: string;
  children: React.ReactNode;
  className?: string;
}

const GRAIN_SVG_URI =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)' opacity='0.14'/%3E%3C/svg%3E\")";

const KRAFT_FIBER_SVG_URI =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200'%3E%3Cfilter id='f'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.06 0.65' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='200' height='200' filter='url(%23f)' opacity='0.22'/%3E%3C/svg%3E\")";

const SUBSTRATE_STYLE: Record<PrintSubstrateId, React.CSSProperties> = {
  couche_matte: {
    // design-lint-ignore DL-01 reason:"Cor fisica simulada do papel couche fosco para preview de impressao" expiry:"2030-01-01"
    backgroundColor: "#faf9f6",
    backgroundImage: GRAIN_SVG_URI,
    backgroundBlendMode: "multiply",
  },
  couche_gloss: {
    // design-lint-ignore DL-01 reason:"Cor fisica simulada do papel couche brilho para preview de impressao" expiry:"2030-01-01"
    backgroundColor: "#ffffff",
    backgroundImage:
      "linear-gradient(125deg, rgba(255,255,255,0.45) 0%, rgba(255,255,255,0.02) 38%, rgba(255,255,255,0.28) 54%, rgba(255,255,255,0) 72%)", /* design-lint-ignore DL-01 reason:"Cor fisica de simulacao de papel ou fallback de exportacao do canvas editorial" expiry:"2027-12-31" */
  },
  offset_natural: {
    // design-lint-ignore DL-01 reason:"Cor fisica simulada do papel offset natural para preview de impressao" expiry:"2030-01-01"
    backgroundColor: "#f7f5f0",
    backgroundImage: GRAIN_SVG_URI,
    backgroundBlendMode: "multiply",
  },
  kraft: {
    // design-lint-ignore DL-01 reason:"Cor fisica simulada do papel kraft natural para preview de impressao" expiry:"2030-01-01"
    backgroundColor: "#c8a97e",
    backgroundImage: KRAFT_FIBER_SVG_URI,
    backgroundBlendMode: "multiply",
  },
  vinyl_white: {
    // design-lint-ignore DL-01 reason:"Cor fisica simulada do adesivo vinil branco para preview de impressao" expiry:"2030-01-01"
    backgroundColor: "#fdfdfe",
    backgroundImage:
      "linear-gradient(135deg, rgba(255,255,255,0.5) 0%, rgba(255,255,255,0.04) 42%, rgba(255,255,255,0.3) 56%, rgba(255,255,255,0) 74%)", /* design-lint-ignore DL-01 reason:"Cor fisica de simulacao de papel ou fallback de exportacao do canvas editorial" expiry:"2027-12-31" */
  },
  vinyl_clear: {
    // design-lint-ignore DL-01 reason:"Padrao quadriculado de transparencia simulando liner de adesivo transparente" expiry:"2030-01-01"
    backgroundColor: "transparent",
    backgroundImage:
      "repeating-conic-gradient(rgba(148,163,184,0.22) 0% 25%, rgba(255,255,255,0.12) 0% 50%)", /* design-lint-ignore DL-01 reason:"Cor fisica de simulacao de papel ou fallback de exportacao do canvas editorial" expiry:"2027-12-31" */
    backgroundSize: "32px 32px",
  },
};

export function EditorialPrintSurface({
  spec,
  substrateId,
  cutShape,
  showGuides = true,
  exportRef,
  exportId,
  children,
  className,
}: EditorialPrintSurfaceProps) {
  const substrate = PRINT_SUBSTRATE_MAP[substrateId];
  const resolvedCut: PrintCutShape = cutShape ?? spec.defaultCutShape ?? "rect";
  const bleed = spec.bleedPx ?? 24;
  const safeTop = spec.safeTopPct ?? 6;
  const safeBottom = spec.safeBottomPct ?? 6;
  const safeSide = spec.safeSidePct ?? 6;

  const cutRadiusClass =
    resolvedCut === "circle"
      ? "rounded-full"
      : resolvedCut === "rounded"
        ? "rounded-3xl"
        : "rounded-none";

  const frameStyle: React.CSSProperties = {
    width: spec.widthPx + bleed * 2,
    height: spec.heightPx + bleed * 2,
    padding: bleed,
  };

  const artStyle: React.CSSProperties = {
    width: spec.widthPx,
    height: spec.heightPx,
    ...SUBSTRATE_STYLE[substrateId],
  };

  return (
    <div
      className={cn(
        "relative flex items-center justify-center bg-muted/40 select-none",
        className,
      )}
      style={frameStyle}
    >
      {/* Marcas de corte (crop marks) nos 4 cantos — fora da área exportada */}
      {showGuides && (
        <div className="pointer-events-none absolute inset-0 z-30" aria-hidden="true">
          {/* Superior esquerdo */}
          <span
            className="absolute bg-foreground/70"
            style={{ top: bleed, left: 0, width: Math.max(10, bleed - 6), height: 2 }} /* design-lint-ignore DL-05 reason:"Dimensao geometrica dinamica em pixels de palco ou marcas de sangria de impressao" expiry:"2027-12-31" */
          />
          <span
            className="absolute bg-foreground/70"
            style={{ left: bleed, top: 0, width: 2, height: Math.max(10, bleed - 6) }} /* design-lint-ignore DL-05 reason:"Dimensao geometrica dinamica em pixels de palco ou marcas de sangria de impressao" expiry:"2027-12-31" */
          />
          {/* Superior direito */}
          <span
            className="absolute bg-foreground/70"
            style={{ top: bleed, right: 0, width: Math.max(10, bleed - 6), height: 2 }} /* design-lint-ignore DL-05 reason:"Dimensao geometrica dinamica em pixels de palco ou marcas de sangria de impressao" expiry:"2027-12-31" */
          />
          <span
            className="absolute bg-foreground/70"
            style={{ right: bleed, top: 0, width: 2, height: Math.max(10, bleed - 6) }} /* design-lint-ignore DL-05 reason:"Dimensao geometrica dinamica em pixels de palco ou marcas de sangria de impressao" expiry:"2027-12-31" */
          />
          {/* Inferior esquerdo */}
          <span
            className="absolute bg-foreground/70"
            style={{ bottom: bleed, left: 0, width: Math.max(10, bleed - 6), height: 2 }} /* design-lint-ignore DL-05 reason:"Dimensao geometrica dinamica em pixels de palco ou marcas de sangria de impressao" expiry:"2027-12-31" */
          />
          <span
            className="absolute bg-foreground/70"
            style={{ left: bleed, bottom: 0, width: 2, height: Math.max(10, bleed - 6) }} /* design-lint-ignore DL-05 reason:"Dimensao geometrica dinamica em pixels de palco ou marcas de sangria de impressao" expiry:"2027-12-31" */
          />
          {/* Inferior direito */}
          <span
            className="absolute bg-foreground/70"
            style={{ bottom: bleed, right: 0, width: Math.max(10, bleed - 6), height: 2 }} /* design-lint-ignore DL-05 reason:"Dimensao geometrica dinamica em pixels de palco ou marcas de sangria de impressao" expiry:"2027-12-31" */
          />
          <span
            className="absolute bg-foreground/70"
            style={{ right: bleed, bottom: 0, width: 2, height: Math.max(10, bleed - 6) }} /* design-lint-ignore DL-05 reason:"Dimensao geometrica dinamica em pixels de palco ou marcas de sangria de impressao" expiry:"2027-12-31" */
          />
        </div>
      )}

      {/* Borda de adesivo / liner */}
      <div
        className={cn(
          "relative overflow-hidden transition-colors duration-200",
          cutRadiusClass,
          substrate.isAdhesive && "ring-2 ring-border",
        )}
        style={{
          width: spec.widthPx,
          height: spec.heightPx,
        }}
      >
        {/* Superfície exportável (dimensão lógica exata do arquivo gerado) */}
        <div
          id={exportId}
          ref={exportRef}
          data-export-surface="true"
          style={artStyle}
          className={cn(
            "relative overflow-hidden",
            cutRadiusClass,
            substrate.isTransparent && "backdrop-blur-none",
          )}
        >
          {children}

          {/* Overlay sutil de textura física para impressão (mistura realista) */}
          {substrateId === "kraft" && (
            <div
              className="pointer-events-none absolute inset-0 z-10 opacity-30"
              style={{
                backgroundImage: KRAFT_FIBER_SVG_URI,
                mixBlendMode: "multiply",
              }}
              aria-hidden="true"
            />
          )}

          {substrateId === "offset_natural" && (
            <div
              className="pointer-events-none absolute inset-0 z-10 opacity-20"
              style={{
                backgroundImage: GRAIN_SVG_URI,
                mixBlendMode: "multiply",
              }}
              aria-hidden="true"
            />
          )}

          {substrate.hasGlossSheen && (
            <div
              className="pointer-events-none absolute inset-0 z-10 opacity-45"
              style={{
                // design-lint-ignore DL-01 reason:"Reflexo especular sutil de papel brilho e vinil" expiry:"2030-01-01"
                backgroundImage:
                  "linear-gradient(125deg, rgba(255,255,255,0.4) 0%, rgba(255,255,255,0) 34%, rgba(255,255,255,0.22) 52%, rgba(255,255,255,0) 68%)", /* design-lint-ignore DL-01 reason:"Cor fisica de simulacao de papel ou fallback de exportacao do canvas editorial" expiry:"2027-12-31" */
              }}
              aria-hidden="true"
            />
          )}
        </div>

        {/* Guia de faca de corte e área de segurança */}
        {showGuides && (
          <>
            <div
              className={cn(
                "pointer-events-none absolute inset-0 z-20 border-2 border-dashed border-destructive/70",
                cutRadiusClass,
              )}
              aria-hidden="true"
            />
            <div
              className={cn(
                "pointer-events-none absolute z-20 border border-dashed border-info/80",
                resolvedCut === "circle" ? "rounded-full" : "rounded-lg",
              )}
              style={{
                top: `${safeTop}%`,
                bottom: `${safeBottom}%`,
                left: `${safeSide}%`,
                right: `${safeSide}%`,
              }}
              aria-hidden="true"
            />
          </>
        )}
      </div>

      {/* Etiqueta discreta do substrato fora da arte */}
      {showGuides && (
        <div className="pointer-events-none absolute bottom-1 right-2 z-30 text-2xs font-mono text-muted-foreground">
          {substrate.label} · {substrate.grammage}
          {spec.widthMm && spec.heightMm ? ` · ${spec.widthMm}×${spec.heightMm}mm` : ""}
        </div>
      )}
    </div>
  );
}
