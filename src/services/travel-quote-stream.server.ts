/**
 * travel-quote-stream.server.ts — Framing SSE canônico e replay por `Last-Event-ID`
 * para sessões de cotação progressiva (R05 / T04), reutilizando `InfoteraStreamEvent`.
 */

import type { InfoteraStreamEvent } from "@/services/infotera-b2c-adapter.server";

export interface QuoteSseEnvelope {
  id: number;
  sessionId: string;
  event: string;
  data: Record<string, unknown>;
}

/**
 * Formata um evento SSE conforme especificação W3C (`id`, `event`, `data`).
 */
export function formatQuoteSseFrame(envelope: QuoteSseEnvelope): string {
  return `id: ${envelope.id}\nevent: ${envelope.event}\ndata: ${JSON.stringify({
    sessionId: envelope.sessionId,
    ...envelope.data,
  })}\n\n`;
}

/**
 * Filtra eventos já recebidos pelo cliente com base no header `Last-Event-ID`
 * para reconexão idempotente sem duplicar cards.
 */
export function replayQuoteSseEventsAfter(
  journal: QuoteSseEnvelope[],
  lastEventIdHeader?: string | null,
): QuoteSseEnvelope[] {
  const parsed = Number(String(lastEventIdHeader || "").trim());
  const cursor = Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  return journal.filter((evt) => evt.id > cursor).sort((a, b) => a.id - b.id);
}

/**
 * Cria um `Response` `text/event-stream` real a partir de um `AsyncIterable<InfoteraStreamEvent>`,
 * com headers anti-buffering e sanitização customer-safe (sem net/comissão).
 */
export function createQuoteSseResponse(params: {
  sessionId: string;
  source: AsyncIterable<InfoteraStreamEvent>;
  lastEventId?: string | null;
  onEventCommitted?: (envelope: QuoteSseEnvelope) => void;
}): Response {
  const encoder = new TextEncoder();
  const minSeq = Number(String(params.lastEventId || "").trim()) || 0;
  let seq = 0;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const rawEvt of params.source) {
          seq += 1;
          let publicData: Record<string, unknown>;
          if (rawEvt.type === "offer_batch") {
            publicData = {
              atMs: rawEvt.atMs,
              sequence: rawEvt.sequence,
              // Sanitização customer-safe: remove priceNet/commission do stream público
              hotels: rawEvt.hotels.map((h) => ({
                externalCode: h.hotel.externalCode,
                giataCode: h.hotel.giataCode ?? null,
                name: h.hotel.name,
                city: h.hotel.city,
                stars: h.hotel.stars ?? null,
                lowestFareCents: h.lowestFareCents,
                currency: h.currency,
                imageUrls: h.hotel.imageUrls || [],
              })),
              flightsCount: rawEvt.flights.length,
              servicesCount: rawEvt.services.length,
            };
          } else {
            publicData = { ...rawEvt };
          }

          const envelope: QuoteSseEnvelope = {
            id: seq,
            sessionId: params.sessionId,
            event: rawEvt.type,
            data: publicData,
          };
          params.onEventCommitted?.(envelope);
          if (seq > minSeq) {
            controller.enqueue(encoder.encode(formatQuoteSseFrame(envelope)));
          }
        }
      } catch (err: any) {
        seq += 1;
        controller.enqueue(
          encoder.encode(
            formatQuoteSseFrame({
              id: seq,
              sessionId: params.sessionId,
              event: "stream_error",
              data: { message: err?.message || "Erro no stream de cotação." },
            }),
          ),
        );
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
