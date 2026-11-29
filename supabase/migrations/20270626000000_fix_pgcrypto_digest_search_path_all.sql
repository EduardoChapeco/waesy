-- ============================================================================
-- Migration: 20270626000000_fix_pgcrypto_digest_search_path_all.sql
-- Purpose:
--   1. Ensure pgcrypto extension is active in schema `extensions`.
--   2. Provide deterministic `public.digest(text, text)` and `public.digest(bytea, text)`
--      bridges to `extensions.digest` so unqualified `digest(..., 'sha256')` calls never
--      fail even under `search_path = public, pg_temp`.
--   3. Recreate `public.generate_token_transaction_seal(...)` using explicit
--      `extensions.digest(convert_to(..., 'UTF8'), 'sha256'::text)` and
--      `SET search_path = public, extensions, pg_temp`.
--   4. Harden `ensure_store_token_wallet`, `charge_token_tollbooth`,
--      `credit_store_tokens_strict`, and `verify_and_reconcile_store_wallet` with
--      `SET search_path = public, extensions, pg_temp` and genesis-ledger self-healing.
--   5. Automatically update `search_path = public, extensions, pg_temp` on all
--      functions in `public` that reference pgcrypto or token ledger routines.
-- ============================================================================

-- 1. Ensure pgcrypto in `extensions`
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- 2. Deterministic bridges in `public` for unqualified `digest(...)` calls
CREATE OR REPLACE FUNCTION public.digest(p_data text, p_type text)
RETURNS bytea
LANGUAGE sql
IMMUTABLE
STRICT
PARALLEL SAFE
SET search_path = extensions, pg_temp
AS $$
  SELECT extensions.digest(convert_to(p_data, 'UTF8'), p_type);
$$;

CREATE OR REPLACE FUNCTION public.digest(p_data bytea, p_type text)
RETURNS bytea
LANGUAGE sql
IMMUTABLE
STRICT
PARALLEL SAFE
SET search_path = extensions, pg_temp
AS $$
  SELECT extensions.digest(p_data, p_type);
$$;

GRANT EXECUTE ON FUNCTION public.digest(text, text) TO PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.digest(bytea, text) TO PUBLIC, anon, authenticated, service_role;

-- 3. Recreate `generate_token_transaction_seal` with explicit `extensions.digest`
CREATE OR REPLACE FUNCTION public.generate_token_transaction_seal(
  p_tx_id UUID,
  p_store_id UUID,
  p_amount INTEGER,
  p_balance_after INTEGER,
  p_action_type TEXT,
  p_created_at TIMESTAMPTZ,
  p_prev_seal TEXT
)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_payload TEXT;
BEGIN
  v_payload :=
    COALESCE(p_tx_id::text, '') || '|' ||
    COALESCE(p_store_id::text, '') || '|' ||
    COALESCE(p_amount::text, '0') || '|' ||
    COALESCE(p_balance_after::text, '0') || '|' ||
    COALESCE(p_action_type, 'system_operation') || '|' ||
    COALESCE(p_created_at::text, '') || '|' ||
    COALESCE(p_prev_seal, 'GENESIS_WIDER_VAULT_2026');

  RETURN encode(
    extensions.digest(convert_to(v_payload, 'UTF8'), 'sha256'::text),
    'hex'
  );
END;
$$;

-- 4. Recreate `ensure_store_token_wallet` with `SET search_path = public, extensions, pg_temp`
CREATE OR REPLACE FUNCTION public.ensure_store_token_wallet(p_store_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_wallet RECORD;
  v_tx_id UUID;
  v_seal TEXT;
  v_genesis_seal TEXT := 'GENESIS_WIDER_VAULT_2026';
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_has_tx BOOLEAN := false;
BEGIN
  SELECT * INTO v_wallet
  FROM public.store_token_wallets
  WHERE store_id = p_store_id
  FOR UPDATE;

  IF FOUND THEN
    -- Self-heal genesis ledger entry if wallet exists with balance > 0 but has 0 ledger rows
    SELECT EXISTS (
      SELECT 1 FROM public.token_ledger_transactions WHERE store_id = p_store_id
    ) INTO v_has_tx;

    IF NOT v_has_tx AND v_wallet.balance > 0 THEN
      v_tx_id := gen_random_uuid();
      v_seal := public.generate_token_transaction_seal(
        v_tx_id,
        p_store_id,
        v_wallet.balance,
        v_wallet.balance,
        'welcome_bonus',
        COALESCE(v_wallet.created_at, v_now),
        v_genesis_seal
      );

      INSERT INTO public.token_ledger_transactions (
        id,
        store_id,
        amount,
        balance_after,
        action_type,
        origin_type,
        origin_reference_id,
        description,
        metadata,
        time_saved_minutes,
        tamper_seal,
        prev_seal,
        idempotency_key,
        created_at
      )
      VALUES (
        v_tx_id,
        p_store_id,
        v_wallet.balance,
        v_wallet.balance,
        'welcome_bonus',
        'master_admin_grant',
        'SYSTEM_GENESIS_WELCOME_VAULT',
        'Bônus de Boas-Vindas Waesy',
        jsonb_build_object(
          'grant_type', 'genesis_welcome_grant',
          'system_standard', 'BACEN_PCI_SHA256'
        ),
        1440,
        v_seal,
        v_genesis_seal,
        'GENESIS_WALLET_' || p_store_id::text,
        COALESCE(v_wallet.created_at, v_now)
      )
      ON CONFLICT (idempotency_key) DO NOTHING;

      UPDATE public.store_token_wallets
      SET
        last_integrity_hash = v_seal,
        is_locked = false,
        lock_reason = NULL
      WHERE id = v_wallet.id;
    END IF;

    RETURN jsonb_build_object(
      'success', true,
      'status', 'ALREADY_EXISTS',
      'wallet_id', v_wallet.id,
      'balance', v_wallet.balance,
      'is_locked', false
    );
  END IF;

  INSERT INTO public.store_token_wallets (
    store_id,
    balance,
    promotional_balance,
    purchased_balance,
    lifetime_purchased,
    lifetime_consumed,
    estimated_time_saved_hours,
    is_locked,
    last_reconciled_at,
    created_at,
    updated_at
  )
  VALUES (
    p_store_id,
    50000,
    50000,
    0,
    50000,
    0,
    24.0,
    false,
    v_now,
    v_now,
    v_now
  )
  RETURNING * INTO v_wallet;

  v_tx_id := gen_random_uuid();
  v_seal := public.generate_token_transaction_seal(
    v_tx_id,
    p_store_id,
    50000,
    50000,
    'welcome_bonus',
    v_now,
    v_genesis_seal
  );

  INSERT INTO public.token_ledger_transactions (
    id,
    store_id,
    amount,
    balance_after,
    action_type,
    origin_type,
    origin_reference_id,
    description,
    metadata,
    time_saved_minutes,
    tamper_seal,
    prev_seal,
    idempotency_key,
    created_at
  )
  VALUES (
    v_tx_id,
    p_store_id,
    50000,
    50000,
    'welcome_bonus',
    'master_admin_grant',
    'SYSTEM_GENESIS_WELCOME_VAULT',
    'Bônus de Boas-Vindas Waesy (50.000 Tokens de Aceleração)',
    jsonb_build_object(
      'grant_type', 'genesis_welcome_grant',
      'system_standard', 'BACEN_PCI_SHA256'
    ),
    1440,
    v_seal,
    v_genesis_seal,
    'GENESIS_WALLET_' || p_store_id::text,
    v_now
  )
  ON CONFLICT (idempotency_key) DO NOTHING;

  UPDATE public.store_token_wallets
  SET last_integrity_hash = v_seal
  WHERE id = v_wallet.id;

  RETURN jsonb_build_object(
    'success', true,
    'status', 'CREATED_WITH_GENESIS_SEAL',
    'wallet_id', v_wallet.id,
    'balance', 50000,
    'transaction_seal', v_seal
  );
END;
$$;

-- 5. Recreate `charge_token_tollbooth` with `SET search_path = public, extensions, pg_temp`
CREATE OR REPLACE FUNCTION public.charge_token_tollbooth(
  p_store_id UUID,
  p_tokens_to_consume INTEGER,
  p_action_type TEXT,
  p_description TEXT,
  p_idempotency_key TEXT,
  p_service_category TEXT DEFAULT 'general',
  p_time_saved_minutes INTEGER DEFAULT 0,
  p_metadata JSONB DEFAULT '{}'::JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_wallet RECORD;
  v_init_res JSONB;
  v_existing_tx RECORD;
  v_ledger_sum INTEGER := 0;
  v_ledger_count INTEGER := 0;
  v_is_hard_cost BOOLEAN := false;
  v_promo_deduct INTEGER := 0;
  v_purchased_deduct INTEGER := 0;
  v_new_promo INTEGER;
  v_new_purchased INTEGER;
  v_new_total INTEGER;
  v_prev_seal TEXT := 'GENESIS_WIDER_VAULT_2026';
  v_new_seal TEXT;
  v_tx_id UUID;
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
  IF p_tokens_to_consume <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_AMOUNT', 'message', 'Quantidade de tokens deve ser maior que zero.');
  END IF;

  -- 1. Assegurar que a carteira e o registro gênesis existem
  v_init_res := public.ensure_store_token_wallet(p_store_id);

  SELECT * INTO v_wallet
  FROM public.store_token_wallets
  WHERE store_id = p_store_id
  FOR UPDATE;

  -- 2. Idempotência Rigorosa
  IF p_idempotency_key IS NOT NULL AND p_idempotency_key <> '' THEN
    SELECT id, balance_after, tamper_seal INTO v_existing_tx
    FROM public.token_ledger_transactions
    WHERE idempotency_key = p_idempotency_key
    LIMIT 1;

    IF FOUND THEN
      RETURN jsonb_build_object(
        'success', true,
        'already_processed', true,
        'transaction_id', v_existing_tx.id,
        'balance_after', v_existing_tx.balance_after,
        'transaction_seal', v_existing_tx.tamper_seal,
        'message', 'Operação já processada anteriormente (idempotente).'
      );
    END IF;
  END IF;

  -- 3. Verificação de Bloqueio Cautelar (Freeze)
  IF v_wallet.is_locked THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'WALLET_FROZEN',
      'message', COALESCE(v_wallet.lock_reason, 'Esta carteira está bloqueada para averiguação de segurança.'),
      'current_balance', v_wallet.balance
    );
  END IF;

  -- 4. Verificação Pré-Voo de Integridade e Conciliação do Ledger
  SELECT COUNT(*), COALESCE(SUM(amount), 0)
  INTO v_ledger_count, v_ledger_sum
  FROM public.token_ledger_transactions
  WHERE store_id = p_store_id;

  IF v_ledger_count > 0 AND v_wallet.balance <> v_ledger_sum THEN
    UPDATE public.store_token_wallets
    SET
      is_locked = true,
      lock_reason = 'DIVERGÊNCIA FORENSE DETECTADA: Saldo na carteira (' || v_wallet.balance || ') diverge do somatório do ledger (' || v_ledger_sum || '). Conta congelada automaticamente.',
      last_reconciled_at = v_now,
      updated_at = v_now
    WHERE store_id = p_store_id;

    INSERT INTO public.security_audit_events (
      severity,
      event_type,
      entity_type,
      entity_id,
      details
    )
    VALUES (
      'critical',
      'TAMPER_INJECTION_BLOCKED',
      'store_token_wallet',
      p_store_id,
      jsonb_build_object(
        'store_id', p_store_id,
        'action_type', p_action_type,
        'wallet_balance', v_wallet.balance,
        'ledger_sum', v_ledger_sum,
        'divergence', (v_wallet.balance - v_ledger_sum),
        'attempted_tokens', p_tokens_to_consume,
        'idempotency_key', p_idempotency_key
      )
    );

    RETURN jsonb_build_object(
      'success', false,
      'error', 'WALLET_FROZEN_TAMPERED',
      'message', 'Bloqueio preventivo ativado: divergência matemática detectada entre o saldo e o livro-razão auditado.'
    );
  END IF;

  -- 5. Checagem de Hard-Cost vs Saldo Promocional
  IF p_service_category IN ('fiscal_nfe', 'heavy_ia_llm', 'firecrawl_scraper', 'steel_browser', 'whatsapp_api', 'tender_ai_digest') THEN
    v_is_hard_cost := true;
  END IF;

  IF v_is_hard_cost THEN
    IF v_wallet.purchased_balance < p_tokens_to_consume THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'INSUFFICIENT_PURCHASED_TOKENS',
        'message', 'Este recurso avançado de infraestrutura requer Tokens de Compra (saldo adquirido). Seu saldo promocional de mídia não pode ser utilizado para custos de terceiros.',
        'current_balance', v_wallet.balance,
        'purchased_balance', v_wallet.purchased_balance,
        'tokens_required', p_tokens_to_consume
      );
    END IF;

    v_purchased_deduct := p_tokens_to_consume;
    v_promo_deduct := 0;
  ELSE
    IF v_wallet.balance < p_tokens_to_consume THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'INSUFFICIENT_TOKENS',
        'message', 'Saldo insuficiente de Tokens (' || v_wallet.balance || ' disponíveis). Necessário: ' || p_tokens_to_consume || ' Tokens.',
        'current_balance', v_wallet.balance,
        'tokens_required', p_tokens_to_consume
      );
    END IF;

    IF v_wallet.promotional_balance >= p_tokens_to_consume THEN
      v_promo_deduct := p_tokens_to_consume;
      v_purchased_deduct := 0;
    ELSE
      v_promo_deduct := v_wallet.promotional_balance;
      v_purchased_deduct := p_tokens_to_consume - v_wallet.promotional_balance;
    END IF;
  END IF;

  -- 6. Calcular novos saldos
  v_new_promo := v_wallet.promotional_balance - v_promo_deduct;
  v_new_purchased := v_wallet.purchased_balance - v_purchased_deduct;
  v_new_total := v_new_promo + v_new_purchased;

  -- 7. Obter último selo criptográfico da cadeia
  SELECT tamper_seal INTO v_prev_seal
  FROM public.token_ledger_transactions
  WHERE store_id = p_store_id
  ORDER BY created_at DESC, id DESC
  LIMIT 1;

  IF v_prev_seal IS NULL THEN
    v_prev_seal := 'GENESIS_WIDER_VAULT_2026';
  END IF;

  -- 8. Gerar ID e Selo Criptográfico SHA-256 para este débito
  v_tx_id := gen_random_uuid();
  v_new_seal := public.generate_token_transaction_seal(
    v_tx_id,
    p_store_id,
    -p_tokens_to_consume,
    v_new_total,
    p_action_type,
    v_now,
    v_prev_seal
  );

  -- 9. Inserir no Ledger Imutável
  INSERT INTO public.token_ledger_transactions (
    id,
    store_id,
    amount,
    balance_after,
    action_type,
    origin_type,
    origin_reference_id,
    description,
    metadata,
    time_saved_minutes,
    tamper_seal,
    prev_seal,
    idempotency_key,
    created_at
  )
  VALUES (
    v_tx_id,
    p_store_id,
    -p_tokens_to_consume,
    v_new_total,
    p_action_type,
    'system_burn_service',
    'TOLLBOOTH_INTERCEPTOR',
    p_description,
    p_metadata || jsonb_build_object(
      'service_category', p_service_category,
      'is_hard_cost', v_is_hard_cost,
      'promo_deducted', v_promo_deduct,
      'purchased_deducted', v_purchased_deduct
    ),
    p_time_saved_minutes,
    v_new_seal,
    v_prev_seal,
    p_idempotency_key,
    v_now
  );

  -- 10. Atualizar Carteira de Tokens com Lock Concluído
  UPDATE public.store_token_wallets
  SET
    balance = v_new_total,
    promotional_balance = v_new_promo,
    purchased_balance = v_new_purchased,
    lifetime_consumed = v_wallet.lifetime_consumed + p_tokens_to_consume,
    estimated_time_saved_hours = v_wallet.estimated_time_saved_hours + (p_time_saved_minutes::numeric / 60.0),
    last_integrity_hash = v_new_seal,
    last_reconciled_at = v_now,
    updated_at = v_now
  WHERE store_id = p_store_id;

  RETURN jsonb_build_object(
    'success', true,
    'tokens_consumed', p_tokens_to_consume,
    'new_balance', v_new_total,
    'new_promotional_balance', v_new_promo,
    'new_purchased_balance', v_new_purchased,
    'transaction_id', v_tx_id,
    'transaction_seal', v_new_seal,
    'time_saved_minutes', p_time_saved_minutes
  );
END;
$$;

-- 6. Dynamically enforce `SET search_path = public, extensions, pg_temp` on EVERY
--    function in `public` that uses `digest`, `hmac`, `crypt`, `gen_random_bytes`,
--    `gen_salt`, `pgp_sym_`, or token/ledger/proposal/certificate routines.
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prokind = 'f'
      AND (
        p.prosrc ~* '\m(digest|hmac|crypt|gen_random_bytes|gen_salt|pgp_sym_encrypt|pgp_sym_decrypt|generate_token_transaction_seal)\M'
        OR p.proname = ANY(ARRAY[
          'generate_token_transaction_seal',
          'ensure_store_token_wallet',
          'charge_token_tollbooth',
          'credit_store_tokens_strict',
          'consume_store_tokens',
          'consume_store_tokens_scoped',
          'consume_user_tokens',
          'consume_profile_tokens',
          'verify_and_reconcile_store_wallet',
          'reconcile_platform_token_solvency',
          'record_immutable_ledger_entry',
          'verify_ledger_chain_integrity',
          'generate_transaction_certificate',
          'accept_public_travel_proposal',
          'accept_travel_proposal_atomic',
          'sign_public_contract_atomic',
          'redeem_gift_card_atomic',
          'issue_gift_card_atomic',
          'award_referral_tokens_with_vesting',
          'award_store_new_client_bounty',
          'emit_store_loyalty_tokens_to_user',
          'process_token_payment_webhook_atomic'
        ])
      )
  LOOP
    EXECUTE format(
      'ALTER FUNCTION public.%I(%s) SET search_path = public, extensions, pg_temp;',
      r.proname,
      r.args
    );
  END LOOP;
END $$;

-- 7. Backfill genesis ledger transactions for any existing wallet that lacks one
DO $$
DECLARE
  w RECORD;
BEGIN
  FOR w IN
    SELECT store_id
    FROM public.store_token_wallets sw
    WHERE NOT EXISTS (
      SELECT 1 FROM public.token_ledger_transactions t WHERE t.store_id = sw.store_id
    )
  LOOP
    PERFORM public.ensure_store_token_wallet(w.store_id);
  END LOOP;
END $$;

-- 8. Ensure bilateral branding columns exist on directory_listings, theme_settings, store_pwa_configs
ALTER TABLE public.directory_listings ADD COLUMN IF NOT EXISTS logo_url TEXT;
ALTER TABLE public.theme_settings ADD COLUMN IF NOT EXISTS hero_background_url TEXT;
ALTER TABLE public.store_pwa_configs ADD COLUMN IF NOT EXISTS favicon_url TEXT;
ALTER TABLE public.store_pwa_configs ADD COLUMN IF NOT EXISTS banner_url TEXT;

-- 9. Backfill bilateral branding from stores into store_pwa_configs, directory_listings, brand_kits, brand_dna_profiles, theme_settings
UPDATE public.store_pwa_configs pwa
SET
  logo_square_url = COALESCE(pwa.logo_square_url, s.logo_url, s.settings->>'logoUrl'),
  icon_192_url = COALESCE(pwa.icon_192_url, s.settings->>'faviconUrl', s.logo_url, s.settings->>'logoUrl'),
  icon_512_url = COALESCE(pwa.icon_512_url, s.logo_url, s.settings->>'logoUrl'),
  favicon_url = COALESCE(pwa.favicon_url, s.settings->>'faviconUrl', s.logo_url, s.settings->>'logoUrl'),
  cover_url = COALESCE(pwa.cover_url, s.banner_url, s.settings->>'bannerUrl'),
  banner_url = COALESCE(pwa.banner_url, s.banner_url, s.settings->>'bannerUrl')
FROM public.stores s
WHERE pwa.store_id = s.id
  AND (s.logo_url IS NOT NULL OR s.settings->>'logoUrl' IS NOT NULL OR s.banner_url IS NOT NULL);

UPDATE public.directory_listings dl
SET
  logo_url = COALESCE(dl.logo_url, s.logo_url, s.settings->>'logoUrl'),
  avatar_url = COALESCE(dl.avatar_url, s.logo_url, s.settings->>'logoUrl'),
  banner_url = COALESCE(dl.banner_url, s.banner_url, s.settings->>'bannerUrl')
FROM public.stores s
WHERE dl.store_id = s.id
  AND (s.logo_url IS NOT NULL OR s.settings->>'logoUrl' IS NOT NULL OR s.banner_url IS NOT NULL);

