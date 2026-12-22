-- Complete merchant launch readiness: fulfilment, payment acceptance and storefront policies.
-- Applied after 0031 on an isolated preview before production promotion.

ALTER TABLE store_onboarding
  ADD COLUMN fulfillment_mode text NOT NULL DEFAULT 'delivery'
    CHECK (fulfillment_mode IN ('delivery','pickup','both')),
  ADD COLUMN delivery_instructions text NOT NULL DEFAULT '',
  ADD COLUMN pickup_instructions text NOT NULL DEFAULT '',
  ADD COLUMN payment_methods text[] NOT NULL DEFAULT ARRAY['cash_on_delivery']::text[],
  ADD COLUMN payment_instructions text NOT NULL DEFAULT '',
  ADD COLUMN terms_policy text NOT NULL DEFAULT '',
  ADD COLUMN privacy_policy text NOT NULL DEFAULT '',
  ADD COLUMN returns_policy text NOT NULL DEFAULT '',
  ADD CONSTRAINT store_onboarding_payment_methods_nonempty
    CHECK (cardinality(payment_methods) > 0),
  ADD CONSTRAINT store_onboarding_payment_methods_allowed
    CHECK (payment_methods <@ ARRAY['cash_on_delivery','manual']::text[]),
  ADD CONSTRAINT store_onboarding_delivery_instructions_length
    CHECK (length(delivery_instructions) <= 1000),
  ADD CONSTRAINT store_onboarding_pickup_instructions_length
    CHECK (length(pickup_instructions) <= 1000),
  ADD CONSTRAINT store_onboarding_payment_instructions_length
    CHECK (length(payment_instructions) <= 1000),
  ADD CONSTRAINT store_onboarding_policy_lengths
    CHECK (
      length(terms_policy) <= 10000
      AND length(privacy_policy) <= 10000
      AND length(returns_policy) <= 10000
    );

CREATE INDEX store_onboarding_fulfilment_idx
  ON store_onboarding(fulfillment_mode);

-- Persist the exact customer fulfilment choice and policy acceptance on each order.
ALTER TABLE orders
  ADD COLUMN fulfillment_method text NOT NULL DEFAULT 'delivery'
    CHECK (fulfillment_method IN ('delivery','pickup')),
  ADD COLUMN policy_accepted_at timestamptz,
  ADD COLUMN policy_version_hash text
    CHECK (policy_version_hash IS NULL OR policy_version_hash ~ '^[a-f0-9]{64}$');

-- The public storefront may read only the launch-approved customer-facing profile
-- of an active store. Draft and pending-review records remain private.
CREATE POLICY store_onboarding_public_active_read ON store_onboarding
  FOR SELECT USING (
    launch_status IN ('auto_approved','approved')
    AND EXISTS (
      SELECT 1 FROM stores s
      WHERE s.id = store_onboarding.store_id
        AND s.status = 'active'
    )
  );

-- Public checkout inserts must prove that the customer accepted the current
-- published policy set and that the store has passed the launch gate.
DROP POLICY orders_public_checkout_insert ON orders;
CREATE POLICY orders_public_checkout_insert ON orders
  FOR INSERT WITH CHECK (
    status = 'pending'
    AND payment_status = 'unpaid'
    AND payment_method IN ('cash_on_delivery','manual')
    AND fulfillment_method IN ('delivery','pickup')
    AND policy_accepted_at IS NOT NULL
    AND policy_version_hash ~ '^[a-f0-9]{64}$'
    AND EXISTS (
      SELECT 1 FROM stores s
      JOIN store_onboarding o ON o.store_id=s.id
      WHERE s.id=orders.store_id
        AND s.status='active'
        AND o.launch_status IN ('auto_approved','approved')
    )
  );
