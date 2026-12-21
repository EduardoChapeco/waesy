/**
 * visual-document-whatsapp.ts
 * Channel Adapter: converte qualquer HydratedUIArtifact (roteiro, comparação de hotéis,
 * guia visual, praias) em texto escaneável seguro para WhatsApp + link revogável/público.
 * Zero HTML falso, zero vazamento de dados internos/custos.
 */

import type { HydratedUIArtifact } from "./genui-travel-schema";

export interface WhatsAppAdaptationOptions {
  shareUrl?: string | null;
  maxBullets?: number;
  agencySignature?: string | null;
}

export function adaptVisualArtifactToWhatsAppText(
  artifact: HydratedUIArtifact,
  options: WhatsAppAdaptationOptions = {},
): string {
  const maxBullets = Math.min(Math.max(options.maxBullets ?? 6, 1), 12);
  const lines: string[] = [];

  if (artifact.title) {
    lines.push(`*${artifact.title.trim()}*`);
  }
  if (artifact.subtitle) {
    lines.push(artifact.subtitle.trim());
  }

  const bulletEntries: string[] = [];
  const seenPlaceIds = new Set<string>();

  const pushPlace = (placeId: string | undefined, note?: string) => {
    if (!placeId || seenPlaceIds.has(placeId) || bulletEntries.length >= maxBullets) return;
    const place = artifact.placesById[placeId];
    if (!place) return;
    seenPlaceIds.add(placeId);
    const summary = note || place.editorial_data.short_summary || place.neighborhood || "";
    bulletEntries.push(
      summary ? `- *${place.name}*: ${summary.slice(0, 140)}` : `- *${place.name}*`,
    );
  };

  for (const block of artifact.blocks) {
    if (bulletEntries.length >= maxBullets) break;
    switch (block.type) {
      case "priority_ranking_card":
        for (const item of block.items) {
          if (bulletEntries.length >= maxBullets) break;
          bulletEntries.push(`${item.rank}. *${item.label}* — ${item.reason.slice(0, 120)}`);
        }
        break;
      case "place_card_grid_2col":
        for (const item of block.items) pushPlace(item.placeId, item.contextualNote ?? undefined);
        break;
      case "compact_horizontal_list":
        for (const item of block.items) pushPlace(item.placeId, item.contextualSummary ?? undefined);
        break;
      case "decision_comparison_table":
        for (const row of block.rows) {
          if (bulletEntries.length >= maxBullets) break;
          bulletEntries.push(`- *${row.cells[0]}*: ${row.cells.slice(1).join(" · ")}`);
        }
        break;
      case "featured_full_card":
      case "hotel_detail_card":
      case "restaurant_detail_card":
        pushPlace(block.placeId);
        break;
      default:
        break;
    }
  }

  if (bulletEntries.length > 0) {
    lines.push("", ...bulletEntries);
  }

  if (artifact.disclaimer) {
    lines.push("", `_${artifact.disclaimer.trim()}_`);
  }

  if (options.shareUrl && /^https?:\/\//i.test(options.shareUrl.trim())) {
    lines.push("", `Veja o mapa completo e personalize seus dias: ${options.shareUrl.trim()}`);
  }

  if (options.agencySignature) {
    lines.push("", options.agencySignature.trim());
  }

  return lines.join("\n").trim();
}
