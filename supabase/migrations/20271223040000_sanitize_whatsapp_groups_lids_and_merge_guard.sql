-- ============================================================================
-- MIGRATION: 20271223040000_sanitize_whatsapp_groups_lids_and_merge_guard.sql
-- DESCRIPTION: Saneamento P0 de grupos WhatsApp, @lid crus e barreira INV-01
--   em public.merge_duplicate_chat_threads (Grupo != Individual != Canal).
-- ============================================================================

BEGIN;

-- 1) Normaliza threads de grupo e sincroniza participants_count + group_size
UPDATE public.chat_threads
SET
  thread_type = 'group',
  customer_id = NULL,
  primary_phone_e164 = NULL,
  metadata = COALESCE(metadata, '{}'::jsonb)
    || jsonb_build_object(
         'is_group', true,
         'participants_count', GREATEST(
           jsonb_array_length(COALESCE(metadata->'participants', '[]'::jsonb)),
           COALESCE((metadata->>'participants_count')::int, 0),
           COALESCE((metadata->>'group_size')::int, 0)
         ),
         'group_size', GREATEST(
           jsonb_array_length(COALESCE(metadata->'participants', '[]'::jsonb)),
           COALESCE((metadata->>'participants_count')::int, 0),
           COALESCE((metadata->>'group_size')::int, 0)
         )
       ),
  updated_at = now()
WHERE (
  thread_type = 'group'
  OR COALESCE(entity_id, '') LIKE '%@g.us'
  OR COALESCE((metadata->>'is_group')::boolean, false) = true
  OR COALESCE(metadata->>'whatsapp_jid', '') LIKE '%@g.us'
  OR COALESCE(metadata->>'group_jid', '') LIKE '%@g.us'
  OR regexp_replace(COALESCE(entity_id, ''), '\D', '', 'g') ~ '^120363[0-9]{10,}$'
)
AND (
  thread_type IS DISTINCT FROM 'group'
  OR customer_id IS NOT NULL
  OR primary_phone_e164 IS NOT NULL
  OR COALESCE((metadata->>'is_group')::boolean, false) = false
  OR COALESCE((metadata->>'participants_count')::int, 0) <> GREATEST(
       jsonb_array_length(COALESCE(metadata->'participants', '[]'::jsonb)),
       COALESCE((metadata->>'participants_count')::int, 0),
       COALESCE((metadata->>'group_size')::int, 0)
     )
  OR COALESCE((metadata->>'group_size')::int, 0) <> GREATEST(
       jsonb_array_length(COALESCE(metadata->'participants', '[]'::jsonb)),
       COALESCE((metadata->>'participants_count')::int, 0),
       COALESCE((metadata->>'group_size')::int, 0)
     )
);

-- 2) Preserva ID bruto em sender_lid e remove @lid/número cru de payload.sender_name
UPDATE public.chat_messages
SET payload = (
  COALESCE(payload, '{}'::jsonb)
  || jsonb_build_object(
       'sender_lid',
       COALESCE(
         NULLIF(payload->>'sender_lid', ''),
         CASE
           WHEN COALESCE(payload->>'sender_name', '') LIKE '%@lid' THEN payload->>'sender_name'
           ELSE regexp_replace(COALESCE(payload->>'sender_name', ''), '\D', '', 'g') || '@lid'
         END
       )
     )
) - 'sender_name'
WHERE COALESCE(payload->>'sender_name', '') LIKE '%@lid'
   OR COALESCE(payload->>'sender_name', '') ~ '^[0-9]{13,}$';

-- 3) Sanitiza guest_name numérico cru em threads individuais @lid preservando whatsapp_lid
UPDATE public.chat_threads
SET
  metadata = COALESCE(metadata, '{}'::jsonb)
    || jsonb_build_object(
         'is_lid', true,
         'whatsapp_lid',
         COALESCE(
           NULLIF(metadata->>'whatsapp_lid', ''),
           CASE
             WHEN COALESCE(entity_id, '') LIKE '%@lid' THEN entity_id
             ELSE regexp_replace(COALESCE(guest_name, ''), '\D', '', 'g') || '@lid'
           END
         )
       ),
  guest_name = 'Contato WhatsApp #' || RIGHT(regexp_replace(COALESCE(NULLIF(entity_id, ''), guest_name), '\D', '', 'g'), 4),
  updated_at = now()
WHERE COALESCE(thread_type, '') <> 'group'
  AND (
    COALESCE(guest_name, '') ~ '^[0-9]{12,}$'
    OR COALESCE(guest_name, '') LIKE '%@lid'
  );

-- 4) Hardening: revoga acesso público/anon na RPC de merge
REVOKE ALL ON FUNCTION public.merge_duplicate_chat_threads(uuid, uuid) FROM PUBLIC, anon;

COMMIT;
