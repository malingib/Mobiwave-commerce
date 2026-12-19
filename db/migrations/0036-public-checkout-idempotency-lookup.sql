-- Resolve idempotency replays without evaluating unrelated tenant-member
-- SELECT policies on orders. The helper returns one matching order only to the
-- dedicated non-login checkout executor; the browser-facing runtime role has
-- no EXECUTE privilege on this helper.
CREATE OR REPLACE FUNCTION public.commerce_public_checkout_existing_order(
  p_store_id uuid,
  p_idempotency_key text
)
RETURNS SETOF public.orders
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
  SELECT o
  FROM public.orders o
  WHERE o.store_id = p_store_id
    AND o.idempotency_key = p_idempotency_key
  LIMIT 1
$function$;

ALTER FUNCTION public.commerce_public_checkout_existing_order(uuid, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.commerce_public_checkout_existing_order(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.commerce_public_checkout_existing_order(uuid, text) TO commerce_checkout_executor;

CREATE OR REPLACE FUNCTION public.commerce_create_public_checkout_order(
  p_store_id uuid,
  p_customer_name text,
  p_customer_email text,
  p_customer_phone text,
  p_delivery_address jsonb,
  p_payment_method public.payment_method,
  p_subtotal_minor bigint,
  p_customer_note text,
  p_idempotency_key text,
  p_idempotency_hash text,
  p_fulfillment_method text,
  p_policy_version_hash text
)
RETURNS TABLE (
  id uuid,
  order_number bigint,
  total_minor bigint,
  currency char(3),
  status public.order_status,
  created_at timestamptz,
  idempotent_replay boolean
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_store_currency char(3);
  v_onboarding public.store_onboarding%ROWTYPE;
  v_existing public.orders%ROWTYPE;
  v_onboarding_found boolean;
BEGIN
  IF current_setting('app.checkout', true) IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'public_checkout_context_required' USING ERRCODE = '42501';
  END IF;

  IF p_customer_name IS NULL OR length(btrim(p_customer_name)) NOT BETWEEN 1 AND 160
     OR p_customer_phone IS NULL OR length(btrim(p_customer_phone)) NOT BETWEEN 7 AND 40
     OR (p_customer_email IS NOT NULL AND length(p_customer_email) > 254)
     OR p_subtotal_minor IS NULL OR p_subtotal_minor < 0
     OR p_delivery_address IS NULL OR jsonb_typeof(p_delivery_address) <> 'object'
     OR (p_customer_note IS NOT NULL AND length(p_customer_note) > 1000)
     OR p_idempotency_key IS NULL
     OR length(p_idempotency_key) NOT BETWEEN 16 AND 128
     OR p_idempotency_key !~ '^[A-Za-z0-9._:-]+$'
     OR p_idempotency_hash IS NULL OR p_idempotency_hash !~ '^[a-f0-9]{64}$'
     OR p_policy_version_hash IS NULL OR p_policy_version_hash !~ '^[a-f0-9]{64}$'
     OR p_fulfillment_method NOT IN ('delivery', 'pickup')
     OR p_payment_method NOT IN ('cash_on_delivery', 'manual') THEN
    RAISE EXCEPTION 'invalid_public_checkout_order' USING ERRCODE = '22023';
  END IF;

  v_store_currency := public.commerce_public_checkout_store_currency(p_store_id);

  IF v_store_currency IS NULL THEN
    RAISE EXCEPTION 'public_checkout_store_not_eligible' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_onboarding
  FROM public.commerce_public_checkout_onboarding(p_store_id);
  v_onboarding_found := FOUND;

  IF NOT v_onboarding_found
     OR (v_onboarding.fulfillment_mode NOT IN ('both', p_fulfillment_method))
     OR (p_fulfillment_method = 'delivery' AND length(btrim(v_onboarding.delivery_instructions)) < 20)
     OR (p_fulfillment_method = 'pickup' AND length(btrim(v_onboarding.pickup_instructions)) < 20)
     OR NOT (p_payment_method::text = ANY(v_onboarding.payment_methods))
     OR (p_payment_method = 'manual' AND length(btrim(v_onboarding.payment_instructions)) < 20)
     OR length(btrim(v_onboarding.terms_policy)) < 30
     OR length(btrim(v_onboarding.privacy_policy)) < 30
     OR length(btrim(v_onboarding.returns_policy)) < 30
     OR encode(
          public.digest(
            convert_to(
              btrim(v_onboarding.terms_policy) || E'\\n---\\n' ||
              btrim(v_onboarding.privacy_policy) || E'\\n---\\n' ||
              btrim(v_onboarding.returns_policy),
              'UTF8'
            ),
            'sha256'
          ),
          'hex'
        ) <> p_policy_version_hash THEN
    RAISE EXCEPTION 'public_checkout_policy_or_options_changed' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_store_id::text || ':' || p_idempotency_key, 0));

  SELECT * INTO v_existing
  FROM public.commerce_public_checkout_existing_order(p_store_id, p_idempotency_key);

  IF FOUND THEN
    IF v_existing.idempotency_hash IS DISTINCT FROM p_idempotency_hash THEN
      RAISE EXCEPTION 'public_checkout_idempotency_conflict' USING ERRCODE = '23505';
    END IF;
    RETURN QUERY SELECT v_existing.id, v_existing.order_number, v_existing.total_minor,
                        v_existing.currency, v_existing.status, v_existing.created_at, true;
    RETURN;
  END IF;

  RETURN QUERY
  INSERT INTO public.orders (
    store_id, customer_name, customer_email, customer_phone, delivery_address,
    status, payment_status, payment_method, currency, subtotal_minor,
    delivery_fee_minor, total_minor, customer_note, idempotency_key,
    idempotency_hash, fulfillment_method, policy_accepted_at, policy_version_hash
  ) VALUES (
    p_store_id, btrim(p_customer_name), nullif(btrim(p_customer_email), ''),
    btrim(p_customer_phone), p_delivery_address,
    'pending', 'unpaid', p_payment_method, v_store_currency, p_subtotal_minor,
    0, p_subtotal_minor, p_customer_note, p_idempotency_key,
    p_idempotency_hash, p_fulfillment_method, clock_timestamp(), p_policy_version_hash
  )
  RETURNING orders.id, orders.order_number, orders.total_minor,
            orders.currency, orders.status, orders.created_at, false;
END;
$function$;

ALTER FUNCTION public.commerce_create_public_checkout_order(
  uuid, text, text, text, jsonb, public.payment_method, bigint, text, text, text, text, text
) OWNER TO commerce_checkout_executor;

REVOKE ALL ON FUNCTION public.commerce_create_public_checkout_order(
  uuid, text, text, text, jsonb, public.payment_method, bigint, text, text, text, text, text
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.commerce_create_public_checkout_order(
  uuid, text, text, text, jsonb, public.payment_method, bigint, text, text, text, text, text
) TO commerce_runtime_app;

-- All order reads remain tenant-member-only. Public callers get only the
-- narrowly selected return values from the function above.
REVOKE INSERT ON public.orders FROM commerce_runtime;
