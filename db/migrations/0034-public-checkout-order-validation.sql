-- Evaluate the complete public-order insert predicate in one narrowly-scoped
-- SECURITY DEFINER function. It returns only a boolean and exposes no order data.
CREATE OR REPLACE FUNCTION commerce_public_checkout_order_allowed(
  p_store_id uuid,
  p_status order_status,
  p_payment_status payment_status,
  p_payment_method payment_method,
  p_fulfillment_method text,
  p_policy_accepted_at timestamptz,
  p_policy_version_hash text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
  SELECT
    p_status = 'pending'
    AND p_payment_status = 'unpaid'
    AND p_payment_method IN ('cash_on_delivery', 'manual')
    AND p_fulfillment_method IN ('delivery', 'pickup')
    AND current_setting('app.checkout', true) = 'true'
    AND p_policy_accepted_at IS NOT NULL
    AND p_policy_version_hash ~ '^[a-f0-9]{64}$'
    AND commerce_public_checkout_store_eligible(p_store_id);
$function$;

REVOKE ALL ON FUNCTION commerce_public_checkout_order_allowed(
  uuid, order_status, payment_status, payment_method, text, timestamptz, text
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commerce_public_checkout_order_allowed(
  uuid, order_status, payment_status, payment_method, text, timestamptz, text
) TO commerce_runtime_app;

DROP POLICY IF EXISTS orders_public_checkout_insert ON orders;
CREATE POLICY orders_public_checkout_insert ON orders
  FOR INSERT
  WITH CHECK (
    commerce_public_checkout_order_allowed(
      store_id, status, payment_status, payment_method, fulfillment_method,
      policy_accepted_at, policy_version_hash
    )
  );
