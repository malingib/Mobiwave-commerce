-- Make public checkout eligibility independent of caller-visible RLS rows.
-- The previous inline EXISTS joined stores and store_onboarding under the
-- runtime role's RLS context. That caused valid, policy-accepted checkouts to
-- fail closed even when the public storefront could read the approved profile.
--
-- This narrowly-scoped SECURITY DEFINER predicate returns only a boolean and
-- checks the canonical launch state. It is owned by the migration role so the
-- internal lookup is not filtered by the caller's tenant policies.
CREATE OR REPLACE FUNCTION commerce_public_checkout_store_eligible(p_store_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.stores s
    JOIN public.store_onboarding o ON o.store_id = s.id
    WHERE s.id = p_store_id
      AND s.status = 'active'
      AND o.launch_status IN ('auto_approved', 'approved')
  );
$function$;

REVOKE ALL ON FUNCTION commerce_public_checkout_store_eligible(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commerce_public_checkout_store_eligible(uuid) TO commerce_runtime_app;

DROP POLICY IF EXISTS orders_public_checkout_insert ON orders;
CREATE POLICY orders_public_checkout_insert ON orders
  FOR INSERT
  WITH CHECK (
    status = 'pending'
    AND payment_status = 'unpaid'
    AND payment_method IN ('cash_on_delivery', 'manual')
    AND fulfillment_method IN ('delivery', 'pickup')
    AND current_setting('app.checkout', true) = 'true'
    AND policy_accepted_at IS NOT NULL
    AND policy_version_hash ~ '^[a-f0-9]{64}$'
    AND commerce_public_checkout_store_eligible(store_id)
  );

-- Customer-facing policy text is readable only in an explicit storefront
-- checkout context; member access remains governed by the tenant policies.
DROP POLICY IF EXISTS store_onboarding_public_active_read ON store_onboarding;
CREATE POLICY store_onboarding_public_active_read ON store_onboarding
  FOR SELECT
  USING (
    current_setting('app.checkout', true) = 'true'
    AND launch_status IN ('auto_approved', 'approved')
    AND EXISTS (
      SELECT 1 FROM stores s
      WHERE s.id = store_onboarding.store_id
        AND s.status = 'active'
    )
  );
