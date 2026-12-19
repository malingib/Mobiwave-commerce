-- The original member policy was created for every role. PostgreSQL
-- evaluates permissive INSERT policies together, so the checkout executor
-- also evaluated its membership subquery and failed because it deliberately
-- has no access to store_memberships. Restrict that policy to the commerce
-- runtime role; the dedicated checkout executor is governed only by its
-- narrowly-scoped public checkout policy.
ALTER POLICY orders_member_access ON public.orders TO commerce_runtime;
