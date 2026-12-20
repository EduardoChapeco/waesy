import {
  CheckCircle2,
  MessageSquare,
  PhoneCall,
  Send,
  Sparkles,
  Upload,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toSafePortalHref } from "@/lib/tourism/traveler-portal-normalization";
import { TravelGenuiArtifactRenderer } from "@/components/chat/visual-blocks/TravelGenuiBlocks";
import type { HydratedUIArtifact } from "@/lib/ai/genui-travel-schema";

export interface GroupAlbumItem {
  id: string;
  url: string;
  mediaType: "image" | "video";
  caption?: string | null;
  uploadedAt?: string;
}

interface TravelerGroupTabProps {
  trip: any;
  destination: string;
  passengersCount: number;
  firstPickupTime: string | null;
  groupAlbumItems: GroupAlbumItem[];
  isUploadingGroupMedia: boolean;
  onUploadGroupMemory: (file: File | undefined) => Promise<void>;
}

export function TravelerGroupTab({
  trip,
  destination,
  passengersCount,
  firstPickupTime,
  groupAlbumItems,
  isUploadingGroupMedia,
  onUploadGroupMemory,
}: TravelerGroupTabProps) {
  const whatsappGroupHref = toSafePortalHref(
    trip?.whatsapp_group_url || trip?.metadata?.whatsapp_group_url,
  );
  const guidePhone = trip?.guide_phone || trip?.metadata?.guide_phone || null;

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Users className="size-5" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-bold text-foreground">
              Mural Coletivo & Memórias da Viagem
            </h2>
            <p className="text-xs text-muted-foreground">
              Avisos da coordenação, canais do guia e álbum compartilhado de fotos e vídeos.
            </p>
          </div>
        </div>

        <Badge variant="secondary" className="font-mono text-xs">
          {passengersCount} viajante(s)
        </Badge>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
        {/* Coordenação & Avisos */}
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 divide-y divide-border/60">
          <h3 className="text-sm font-bold text-foreground pb-3">
            Pontos de Encontro & Coordenação
          </h3>

          <div className="py-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-foreground">Horário de Embarque</span>
              {firstPickupTime && (
                <Badge variant="secondary" className="font-mono text-xs">
                  {firstPickupTime}
                </Badge>
              )}
            </div>
            <p className="text-muted-foreground leading-relaxed">
              Apresente-se com antecedência no ponto combinado portando documento oficial com foto (RG ou Passaporte).
            </p>
          </div>

          <div className="py-4 space-y-2">
            <span className="font-bold text-foreground block">Bagagem e Documentos</span>
            <p className="text-muted-foreground leading-relaxed">
              Respeite a franquia prevista em seu contrato e mantenha documentos, remédios e eletrônicos na bagagem de mão.
            </p>
          </div>

          <div className="pt-4">
            <div className="p-4 rounded-xl bg-emerald-500/10 space-y-3 text-emerald-800 dark:text-emerald-300">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-sm flex items-center gap-2">
                  <CheckCircle2 className="size-4 text-emerald-600 shrink-0" />
                  <span>Canal Oficial de Avisos</span>
                </span>
                <Badge variant="outline" className="text-xs font-mono border-emerald-600/30">
                  {trip?.guide_name ? `Guia: ${trip.guide_name}` : "Equipe Oficial"}
                </Badge>
              </div>
              <p className="text-xs leading-relaxed">
                Consulte o guia responsável ou o canal oficial para avisos de embarque e alterações locais.
              </p>

              {(whatsappGroupHref || guidePhone) && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {whatsappGroupHref && (
                    <Button
                      asChild
                      size="sm"
                      className="h-11 min-h-11 px-4 rounded-xl text-xs font-bold gap-2 bg-emerald-600 hover:bg-emerald-700 text-primary-foreground"
                    >
                      <a href={whatsappGroupHref} target="_blank" rel="noreferrer">
                        <MessageSquare className="size-3.5" />
                        <span>Grupo no WhatsApp</span>
                      </a>
                    </Button>
                  )}

                  {guidePhone && (
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="h-11 min-h-11 px-4 rounded-xl text-xs font-bold gap-2 border-emerald-600/40"
                    >
                      <a
                        href={`https://wa.me/${String(guidePhone).replace(/\D/g, "")}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <PhoneCall className="size-3.5" />
                        <span>Falar com o Guia</span>
                      </a>
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Álbum de Memórias */}
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border/60">
            <h3 className="text-sm font-bold text-foreground">
              Álbum de Memórias ({groupAlbumItems.length})
            </h3>
            <label
              htmlFor="group-memory-upload"
              className={`h-11 min-h-11 px-4 rounded-xl border border-input bg-background hover:bg-muted text-foreground text-xs font-semibold inline-flex items-center gap-2 cursor-pointer focus-within:ring-2 focus-within:ring-ring ${
                isUploadingGroupMedia ? "opacity-60 pointer-events-none" : ""
              }`}
            >
              <Upload className="size-4 shrink-0" />
              <span>{isUploadingGroupMedia ? "Publicando..." : "Enviar Foto / Vídeo"}</span>
              <input
                id="group-memory-upload"
                type="file"
                accept="image/*,video/mp4,video/webm,video/quicktime"
                disabled={isUploadingGroupMedia}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  void onUploadGroupMemory(f);
                }}
                className="sr-only"
              />
            </label>
          </div>

          {groupAlbumItems.length === 0 ? (
            <div className="p-8 rounded-xl bg-muted/30 flex flex-col items-center justify-center text-center space-y-2">
              <div className="size-10 rounded-full bg-primary/10 text-primary flex items-center justify-center">
                <Upload className="size-5" />
              </div>
              <p className="font-semibold text-foreground text-sm">
                Nenhuma foto ou vídeo publicado ainda
              </p>
              <p className="text-xs text-muted-foreground max-w-xs">
                Publique fotos e vídeos dos passeios para montar o álbum oficial desta viagem.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {groupAlbumItems.map((item) => (
                <figure key={item.id} className="rounded-xl overflow-hidden bg-muted/40">
                  {item.mediaType === "video" ? (
                    <video
                      src={item.url}
                      controls
                      preload="metadata"
                      className="w-full aspect-video object-cover bg-muted"
                    />
                  ) : (
                    <div className="aspect-video w-full overflow-hidden">
                      <img
                        src={item.url}
                        alt={item.caption || `${destination} — Memória do Grupo`}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                    </div>
                  )}
                  {item.caption && (
                    <figcaption className="px-3 py-2 text-xs text-muted-foreground break-words">
                      {item.caption}
                    </figcaption>
                  )}
                </figure>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export interface CopilotMessageItem {
  role: "user" | "assistant";
  content: string;
  citations?: string[];
  actions?: Array<{ label: string; actionKey: string }>;
  artifact?: HydratedUIArtifact | null;
}

interface TravelerCopilotTabProps {
  destination: string;
  messages: CopilotMessageItem[];
  inputValue: string;
  isAsking: boolean;
  onInputChange: (val: string) => void;
  onAsk: (question?: string) => void;
}

const QUICK_PROMPTS = [
  "Monte um roteiro visual com mapa e passeios diferentes",
  "Qual minha franquia de bagagem?",
  "Quais os horários dos meus voos?",
  "Quais documentos preciso para embarcar?",
];

export function TravelerCopilotTab({
  destination,
  messages,
  inputValue,
  isAsking,
  onInputChange,
  onAsk,
}: TravelerCopilotTabProps) {
  return (
    <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-5">
      <div className="flex items-start gap-3 pb-4 border-b border-border/60">
        <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
          <Sparkles className="size-5" />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-bold text-foreground">
            Assistente da Viagem
          </h2>
          <p className="text-xs text-muted-foreground">
            Tire dúvidas instantâneas sobre seus voos, hotel em {destination}, bagagem e regras do contrato.
          </p>
        </div>
      </div>

      {/* Perguntas Rápidas */}
      <div className="flex flex-wrap gap-2">
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={isAsking}
            onClick={() => onAsk(q)}
            className="h-11 min-h-11 px-4 rounded-xl bg-muted/50 hover:bg-muted text-xs font-semibold text-foreground transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Histórico de Conversa */}
      <div className="space-y-3 max-h-96 overflow-y-auto p-4 rounded-xl bg-muted/30">
        {messages.map((msg, idx) => (
          <div
            key={idx}
            className={`p-4 rounded-xl text-xs space-y-2 ${
              msg.role === "user"
                ? "bg-primary text-primary-foreground ml-auto max-w-xl"
                : "bg-card text-foreground max-w-3xl"
            }`}
          >
            <div className="whitespace-pre-line leading-relaxed break-words">
              {msg.content}
            </div>
            {msg.artifact && Array.isArray(msg.artifact.blocks) && msg.artifact.blocks.length > 0 && (
              <div className="pt-3">
                <TravelGenuiArtifactRenderer artifact={msg.artifact} />
              </div>
            )}
            {Array.isArray(msg.citations) && msg.citations.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {msg.citations.map((c, cIdx) => (
                  <Badge key={cIdx} variant="secondary" className="text-2xs">
                    {c}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Campo de Pergunta */}
      <div className="flex items-center gap-2">
        <Input
          value={inputValue}
          onChange={(e) => onInputChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") onAsk();
          }}
          placeholder="Pergunte sobre horários de voo, bagagem, hotel ou contrato..."
          className="h-11 rounded-xl text-sm flex-1"
        />
        <Button
          type="button"
          disabled={isAsking}
          onClick={() => onAsk()}
          className="h-11 min-h-11 px-5 rounded-xl text-xs font-semibold gap-2 cursor-pointer"
        >
          <Send className="size-4" />
          <span>{isAsking ? "Consultando..." : "Perguntar"}</span>
        </Button>
      </div>
    </section>
  );
}
