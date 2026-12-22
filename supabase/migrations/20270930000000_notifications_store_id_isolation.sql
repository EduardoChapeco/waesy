-- P0 Multi-Tenant Isolation for public.notifications
-- Prevents cross-store notification leakage when the same user_id belongs to multiple stores.

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS store_id uuid REFERENCES public.stores(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_notifications_user_store_created
  ON public.notifications (user_id, store_id, created_at DESC);

-- Ensure notify_new_order trigger uses workspace_members (stores has no owner_id) and always records store_id
CREATE OR REPLACE FUNCTION public.notify_new_order()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_store_owner UUID;
  v_token TEXT;
BEGIN
  v_token := COALESCE(NEW.public_token, LEFT(NEW.id::TEXT, 8));

  SELECT COALESCE(wm.user_id, wm.profile_id) INTO v_store_owner
  FROM public.workspace_members wm
  WHERE wm.store_id = NEW.store_id
    AND wm.role = 'owner'
    AND COALESCE(wm.is_active, true) = true
  ORDER BY wm.created_at ASC
  LIMIT 1;

  IF v_store_owner IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, store_id, type, title, message, link_url)
    VALUES (
      v_store_owner,
      NEW.store_id,
      'order',
      'Novo pedido recebido',
      'Pedido #' || v_token || ' recebido.',
      '/workspace/pedidos/' || NEW.id::TEXT
    );
  END IF;
  RETURN NEW;
END;
$function$;

-- Exact relational backfill (zero guesswork):
-- 1. Orders
UPDATE public.notifications n
SET store_id = o.store_id
FROM public.orders o
WHERE n.store_id IS NULL
  AND n.link_url = '/workspace/pedidos/' || o.id::text;

-- 2. Tourism quotes matched by exact protocol_number in message
UPDATE public.notifications n
SET store_id = tq.store_id
FROM public.travel_quotes tq
WHERE n.store_id IS NULL
  AND n.link_url LIKE '/workspace/turismo%'
  AND tq.protocol_number IS NOT NULL
  AND n.message LIKE '%' || tq.protocol_number || '%';

-- 3. Remaining tourism quote/proposal notifications: only when user is owner/staff of exactly 1 tourism store
WITH single_tourism_store AS (
  SELECT COALESCE(wm.user_id, wm.profile_id) AS member_user_id, (array_agg(DISTINCT s.id))[1] AS store_id
  FROM public.workspace_members wm
  JOIN public.stores s ON s.id = wm.store_id
  WHERE s.primary_niche_id = 'tourism'
    AND wm.role <> 'customer'
    AND COALESCE(wm.user_id, wm.profile_id) IS NOT NULL
  GROUP BY COALESCE(wm.user_id, wm.profile_id)
  HAVING count(DISTINCT s.id) = 1
)
UPDATE public.notifications n
SET store_id = sts.store_id
FROM single_tourism_store sts
WHERE n.store_id IS NULL
  AND n.user_id = sts.member_user_id
  AND n.link_url LIKE '/workspace/turismo%';

-- 4. Workspace task notifications matched by exact task_code inside title (TSK-XXXX) or id inside link_url
UPDATE public.notifications n
SET store_id = wt.store_id
FROM public.workspace_tasks wt
WHERE n.store_id IS NULL
  AND n.link_url LIKE '/workspace/tarefas%'
  AND wt.store_id IS NOT NULL
  AND (
    n.link_url LIKE '%' || wt.id::text || '%'
    OR (
      wt.task_code IS NOT NULL
      AND n.title LIKE '%' || wt.task_code || '%'
    )
  );

NOTIFY pgrst, 'reload schema';
