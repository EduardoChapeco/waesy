import React, { useState } from "react";
import { Play, Pause, Scissors, ZoomIn, ZoomOut, Volume2, Type, Film, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface VideoClipTrack {
  id: string;
  name: string;
  type: "video" | "audio" | "subtitle";
  start: number; // segundos
  duration: number; // segundos
  colorToken?: "primary" | "warning" | "success";
  color?: string; // mantido opcional para retrocompatibilidade
}

export interface VideoStudioTimelineProps {
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  onPlayPause: () => void;
  onSeek: (seconds: number) => void;
  onCut?: () => void;
  onAddScene?: () => void;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  tracks?: VideoClipTrack[];
  activeTrackId?: string | null;
  onSelectTrack?: (trackId: string) => void;
  className?: string;
}

const DEFAULT_TRACKS: VideoClipTrack[] = [
  {
    id: "t-1",
    name: "Cena Principal",
    type: "video",
    start: 0,
    duration: 5,
    colorToken: "primary",
  },
  {
    id: "t-2",
    name: "Segunda Cena",
    type: "video",
    start: 5,
    duration: 5,
    colorToken: "warning",
  },
  {
    id: "t-3",
    name: "Encerramento",
    type: "video",
    start: 10,
    duration: 5,
    colorToken: "success",
  },
];

function getTrackToneClass(track: VideoClipTrack, isActive: boolean): string {
  const token =
    track.colorToken ??
    (track.type === "subtitle" ? "warning" : track.type === "audio" ? "success" : "primary");

  if (isActive) {
    if (token === "warning") return "bg-warning/35 border-warning text-foreground ring-2 ring-ring";
    if (token === "success") return "bg-success/35 border-success text-foreground ring-2 ring-ring";
    return "bg-primary/30 border-primary text-foreground ring-2 ring-ring";
  }

  if (token === "warning") {
    return "bg-warning/20 border-warning/50 text-foreground hover:bg-warning/30";
  }
  if (token === "success") {
    return "bg-success/20 border-success/50 text-foreground hover:bg-success/30";
  }
  return "bg-primary/15 border-primary/40 text-foreground hover:bg-primary/25";
}

export function VideoStudioTimeline({
  isPlaying,
  currentTime,
  duration,
  onPlayPause,
  onSeek,
  onCut,
  onAddScene,
  onZoomIn,
  onZoomOut,
  tracks = DEFAULT_TRACKS,
  activeTrackId = null,
  onSelectTrack,
  className = "",
}: VideoStudioTimelineProps) {
  const [zoomLevel, setZoomLevel] = useState(1);

  const safeDuration = Math.max(0.5, Number.isFinite(duration) ? duration : 15);
  const clampedTime = Math.min(safeDuration, Math.max(0, Number.isFinite(currentTime) ? currentTime : 0));
  const playheadPct = Math.min(100, Math.max(0, (clampedTime / safeDuration) * 100));

  const handleZoomIn = () => {
    setZoomLevel((z) => Math.min(4, Number((z + 0.25).toFixed(2))));
    onZoomIn?.();
  };

  const handleZoomOut = () => {
    setZoomLevel((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))));
    onZoomOut?.();
  };

  const formatTime = (secs: number) => {
    const safe = Math.max(0, secs);
    const m = Math.floor(safe / 60);
    const s = Math.floor(safe % 60);
    const tenths = Math.floor((safe % 1) * 10);
    return `${m}:${s.toString().padStart(2, "0")}.${tenths}`;
  };

  return (
    <div className={`p-4 rounded-lg bg-card border border-border space-y-3 ${className}`}>
      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={onPlayPause}
            aria-label={isPlaying ? "Pausar vídeo" : "Reproduzir vídeo"}
            className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            <span className="text-xs font-semibold">{isPlaying ? "Pausar" : "Reproduzir"}</span>
          </Button>

          <span className="text-xs font-mono text-foreground font-semibold tabular-nums">
            {formatTime(clampedTime)} / {formatTime(safeDuration)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onAddScene && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onAddScene}
              aria-label="Adicionar nova cena"
              className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg gap-2 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="w-4 h-4" />
              <span>Nova Cena</span>
            </Button>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onCut?.()}
            disabled={!onCut}
            title="Cortar cena no tempo atual"
            aria-label="Dividir cena no tempo atual"
            className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg gap-2 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Scissors className="w-4 h-4" />
            <span>Dividir</span>
          </Button>

          <div className="flex items-center gap-1 border-l border-border pl-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={handleZoomOut}
              title="Reduzir zoom na timeline"
              aria-label="Reduzir zoom da timeline"
              className="size-11 min-h-11 sm:size-9 sm:min-h-0 rounded-lg text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ZoomOut className="w-4 h-4" />
            </Button>
            <span className="text-xs font-mono text-muted-foreground w-11 text-center tabular-nums">
              {Math.round(zoomLevel * 100)}%
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={handleZoomIn}
              title="Aumentar zoom na timeline"
              aria-label="Aumentar zoom da timeline"
              className="size-11 min-h-11 sm:size-9 sm:min-h-0 rounded-lg text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ZoomIn className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </div>

      {/* Interactive Scrubber */}
      <div className="space-y-1">
        <div className="relative flex items-center gap-3">
          <span className="text-xs font-mono text-muted-foreground w-36 shrink-0 truncate">
            Agulha ({formatTime(clampedTime)})
          </span>
          <div className="relative flex-1 flex items-center">
            <input
              type="range"
              min={0}
              max={safeDuration}
              step={0.1}
              value={clampedTime}
              onChange={(e) => onSeek(Number(e.target.value))}
              aria-label="Linha do tempo do vídeo"
              className="w-full h-11 sm:h-7 accent-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
            />
          </div>
        </div>
      </div>

      {/* Tracks Container */}
      <div className="scroll-area-kanban overflow-x-auto pb-1">
        <div
          style={{ "--dyn-w": `${Math.round(zoomLevel * 100)}%` } as React.CSSProperties}
          className="waesy-dyn-w min-w-full space-y-2 pt-1"
        >
          {tracks.length === 0 ? (
            <div className="p-4 rounded-lg border border-dashed border-border text-center text-xs text-muted-foreground">
              Nenhuma faixa na timeline. Adicione uma cena para começar.
            </div>
          ) : (
            tracks.map((track) => {
              const startSec = Math.max(0, Number.isFinite(track.start) ? track.start : 0);
              const durSec = Math.max(0.5, Number.isFinite(track.duration) ? track.duration : 1);
              const leftPct = Math.min(96, (startSec / safeDuration) * 100);
              const widthPct = Math.max(4, Math.min(100 - leftPct, (durSec / safeDuration) * 100));
              const isActive = activeTrackId === track.id;

              return (
                <div key={track.id} className="flex items-center gap-3">
                  <div className="w-36 shrink-0 flex items-center gap-2 text-xs text-muted-foreground truncate">
                    {track.type === "video" && <Film className="w-4 h-4 text-primary shrink-0" />}
                    {track.type === "subtitle" && (
                      <Type className="w-4 h-4 text-warning-strong shrink-0" />
                    )}
                    {track.type === "audio" && <Volume2 className="w-4 h-4 text-success shrink-0" />}
                    <span className="truncate font-medium text-foreground">{track.name}</span>
                  </div>

                  <div className="flex-1 h-11 sm:h-9 rounded-lg bg-muted/40 relative overflow-hidden border border-border/60">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectTrack?.(track.id);
                        onSeek(startSec);
                      }}
                      aria-label={`Selecionar ${track.name} (${durSec.toFixed(1)}s)`}
                      style={
                        {
                          left: `${leftPct.toFixed(2)}%`,
                          "--dyn-w": `${widthPct.toFixed(2)}%`,
                        } as React.CSSProperties
                      }
                      className={`absolute inset-y-0 waesy-dyn-w min-h-11 sm:min-h-0 rounded-lg border px-2 flex items-center justify-between gap-2 text-xs font-semibold transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${getTrackToneClass(
                        track,
                        isActive,
                      )}`}
                    >
                      <span className="truncate">{track.name}</span>
                      <span className="font-mono text-xs shrink-0 tabular-nums opacity-80">
                        {durSec.toFixed(1)}s
                      </span>
                    </button>

                    {/* Playhead Line */}
                    <div
                      aria-hidden="true"
                      style={{ left: `${playheadPct.toFixed(2)}%` }}
                      className="pointer-events-none absolute inset-y-0 border-l-2 border-primary z-10"
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
