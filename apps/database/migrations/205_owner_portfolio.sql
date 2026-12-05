-- 205_owner_portfolio.sql
-- "Portefeuille": the owner's control centre for a holding company (Lakenah):
-- brands / products and their live status, every domain, hosting and paid
-- service with its cost and renewal date, legal obligations of the company
-- (LLC annual report, taxes, licences…) with checklists, and SEO audits of
-- every website. Owner-only routes, tenant isolation as usual.

BEGIN;

CREATE TABLE portfolio_brands (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name             text NOT NULL CHECK (btrim(name) <> '' AND length(name) <= 120),
  kind             text NOT NULL DEFAULT 'software' CHECK (kind IN ('software', 'business', 'website', 'other')),
  status           text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'beta', 'planned', 'paused', 'closed')),
  website_url      text CHECK (website_url IS NULL OR length(website_url) <= 500),
  description      text CHECK (description IS NULL OR length(description) <= 2000),
  color            text,
  notes            text CHECK (notes IS NULL OR length(notes) <= 4000),
  uptime_status    text NOT NULL DEFAULT 'unknown' CHECK (uptime_status IN ('unknown', 'up', 'down')),
  uptime_http      integer,
  uptime_ms        integer,
  uptime_checked_at timestamptz,
  sort_order       integer NOT NULL DEFAULT 0,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT portfolio_brands_org_id_unique UNIQUE (organization_id, id)
);
CREATE INDEX portfolio_brands_org_idx ON portfolio_brands(organization_id, sort_order);
SELECT enable_tenant_rls('portfolio_brands');

CREATE TABLE portfolio_services (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  brand_id         uuid,
  category         text NOT NULL DEFAULT 'saas'
    CHECK (category IN ('domain', 'hosting', 'email', 'saas', 'ai', 'payment', 'app_store', 'legal', 'other')),
  name             text NOT NULL CHECK (btrim(name) <> '' AND length(name) <= 160),
  provider         text CHECK (provider IS NULL OR length(provider) <= 120),
  -- Which login is used (e.g. "joel@…, Google SSO"). Never a password.
  account_hint     text CHECK (account_hint IS NULL OR length(account_hint) <= 200),
  url              text CHECK (url IS NULL OR length(url) <= 500),
  cost_amount      numeric(14,2) CHECK (cost_amount IS NULL OR cost_amount >= 0),
  currency         text NOT NULL DEFAULT 'USD' CHECK (currency ~ '^[A-Z]{3}$'),
  billing_cycle    text NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly', 'yearly', 'one_time', 'usage', 'free')),
  renewal_date     date,
  auto_renew       boolean NOT NULL DEFAULT true,
  status           text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'trial', 'cancelled')),
  notes            text CHECK (notes IS NULL OR length(notes) <= 4000),
  last_reminder_key text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT portfolio_services_org_id_unique UNIQUE (organization_id, id),
  CONSTRAINT portfolio_services_brand_fk FOREIGN KEY (organization_id, brand_id)
    REFERENCES portfolio_brands(organization_id, id) ON DELETE SET NULL (brand_id)
);
CREATE INDEX portfolio_services_org_idx ON portfolio_services(organization_id, renewal_date);
SELECT enable_tenant_rls('portfolio_services');

CREATE TABLE portfolio_obligations (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  brand_id         uuid,
  title            text NOT NULL CHECK (btrim(title) <> '' AND length(title) <= 200),
  category         text NOT NULL DEFAULT 'llc' CHECK (category IN ('llc', 'tax', 'license', 'insurance', 'bank', 'contract', 'other')),
  jurisdiction     text CHECK (jurisdiction IS NULL OR length(jurisdiction) <= 120),
  due_date         date,
  recurrence       text NOT NULL DEFAULT 'none' CHECK (recurrence IN ('none', 'monthly', 'quarterly', 'yearly')),
  status           text NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'done')),
  checklist        jsonb NOT NULL DEFAULT '[]'::jsonb,
  link_url         text CHECK (link_url IS NULL OR length(link_url) <= 500),
  notes            text CHECK (notes IS NULL OR length(notes) <= 4000),
  completed_at     timestamptz,
  last_reminder_key text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT portfolio_obligations_org_id_unique UNIQUE (organization_id, id),
  CONSTRAINT portfolio_obligations_brand_fk FOREIGN KEY (organization_id, brand_id)
    REFERENCES portfolio_brands(organization_id, id) ON DELETE SET NULL (brand_id)
);
CREATE INDEX portfolio_obligations_org_idx ON portfolio_obligations(organization_id, status, due_date);
SELECT enable_tenant_rls('portfolio_obligations');

CREATE TABLE portfolio_seo_audits (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  brand_id         uuid,
  url              text NOT NULL CHECK (length(url) <= 500),
  score            integer NOT NULL CHECK (score BETWEEN 0 AND 100),
  checks           jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT portfolio_seo_brand_fk FOREIGN KEY (organization_id, brand_id)
    REFERENCES portfolio_brands(organization_id, id) ON DELETE SET NULL (brand_id)
);
CREATE INDEX portfolio_seo_audits_org_idx ON portfolio_seo_audits(organization_id, url, created_at DESC);
SELECT enable_tenant_rls('portfolio_seo_audits');

COMMIT;
