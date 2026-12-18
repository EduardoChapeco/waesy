/**
 * proposal-storage.ts — Contratos Canônicos de Upload e Storage de Propostas (BFF BigTech)
 * Re-exporta Server Functions de storage.functions.ts com zero dependência de client Supabase.
 */

import { uploadStoreMedia } from "./storage.functions";
import { readFileAsDataUrl } from "@/lib/media-utils";

export * from "./storage.functions";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Upload de mídias de proposta (mapa estático, imagens customizadas).
 * Nunca retorna URL `blob:` efêmera que quebra após recarregar a página ou gerar PDF.
 */
export async function uploadProposalMedia(
  agencyId: string,
  proposalId: string,
  file: File,
  slot: string = "media"
): Promise<string> {
  const base64 = await readFileAsDataUrl(file);
  const result = await uploadStoreMedia({
    data: {
      fileName: file.name || `proposal_${slot}_${proposalId || Date.now()}.png`,
      fileType: file.type || "image/png",
      base64Data: base64,
      bucket: "cms-media",
      ...(agencyId && UUID_RE.test(agencyId) ? { storeId: agencyId } : {}),
    },
  });
  if (!result?.url) {
    throw new Error("Upload da mídia não retornou URL pública válida.");
  }
  return result.url;
}

