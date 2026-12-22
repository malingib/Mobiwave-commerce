-- Serialize attachment verification so concurrent completion requests cannot
-- scan, promote, or delete the same staging object at the same time.
ALTER TABLE conversation_attachments
  DROP CONSTRAINT conversation_attachments_scan_status_check;
ALTER TABLE conversation_attachments
  ADD CONSTRAINT conversation_attachments_scan_status_check
  CHECK (scan_status IN ('pending','processing','quarantined','available','rejected','deleted'));
