-- 204_website_domain_connection.sql
-- Self-service custom domains for company websites (same flow as LiteEvent):
-- the owner clicks "Connect", LiteHubs registers the domain on the web service
-- through the Railway API, shows the exact DNS records, then checks DNS and HTTPS.

BEGIN;

ALTER TABLE organization_website_settings
  ADD COLUMN IF NOT EXISTS domain_status text NOT NULL DEFAULT 'none'
    CHECK (domain_status IN ('none', 'pending_dns', 'issuing_ssl', 'active', 'failed')),
  ADD COLUMN IF NOT EXISTS domain_provider_ids jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS domain_dns_records jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS domain_error text,
  ADD COLUMN IF NOT EXISTS domain_checked_at timestamptz,
  ADD COLUMN IF NOT EXISTS domain_activated_at timestamptz;

-- Domains already live before this feature (e.g. congoomega.com) were set up by hand.
UPDATE organization_website_settings
   SET domain_status = 'active', domain_activated_at = COALESCE(domain_activated_at, now())
 WHERE custom_domain IS NOT NULL AND domain_status = 'none' AND publication_status = 'published';

COMMIT;
