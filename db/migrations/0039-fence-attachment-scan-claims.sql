-- A fencing token prevents an expired scanner invocation from finalizing
-- after a newer invocation has reclaimed its abandoned processing lease.
ALTER TABLE conversation_attachments
  ADD COLUMN scan_claim_token uuid;
