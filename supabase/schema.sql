-- ==============================================================================
-- STALLION REALTIES - SUPABASE POSTGRESQL SCHEMA, STORAGE & ROW LEVEL SECURITY
-- ==============================================================================
-- Run this entire script once in your Supabase Dashboard -> SQL Editor -> New Query.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. AUTHORIZED ADMIN USERS TABLE
CREATE TABLE IF NOT EXISTS public.admin_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed primary administrator email (link with Supabase Auth user on creation)
INSERT INTO public.admin_users (email, role)
VALUES ('stallionrealities2026@gmail.com', 'admin')
ON CONFLICT (email) DO NOTHING;

-- 2. SECURE ADMIN VERIFICATION FUNCTION (Used by RLS Policies)
-- Requires a confirmed Supabase Auth user matching public.admin_users
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users a
    JOIN auth.users u ON u.id = auth.uid()
    WHERE (a.user_id = u.id OR lower(a.email) = lower(u.email))
      AND u.email_confirmed_at IS NOT NULL
  );
$$;

-- Helper RPC so the frontend can quickly check if the signed-in user is an admin
CREATE OR REPLACE FUNCTION public.check_is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT public.is_admin();
$$;

GRANT EXECUTE ON FUNCTION public.check_is_admin() TO authenticated, anon;

-- 3. PUBLIC PROPERTIES TABLE
CREATE TABLE IF NOT EXISTS public.properties (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT 'For Sale',
  status TEXT NOT NULL DEFAULT 'sale',
  type TEXT NOT NULL DEFAULT 'House',
  price NUMERIC NOT NULL DEFAULT 0,
  price_display TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  area NUMERIC NOT NULL DEFAULT 0,
  area_unit TEXT NOT NULL DEFAULT 'sq. ft.',
  bedrooms INTEGER,
  bathrooms INTEGER,
  short_description TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  main_image TEXT NOT NULL DEFAULT '',
  hero_image TEXT NOT NULL DEFAULT '',
  additional_images JSONB NOT NULL DEFAULT '[]'::jsonb,
  images JSONB NOT NULL DEFAULT '[]'::jsonb,
  features JSONB NOT NULL DEFAULT '[]'::jsonb,
  availability TEXT NOT NULL DEFAULT 'Available',
  parking TEXT NOT NULL DEFAULT '',
  whatsapp_number TEXT NOT NULL DEFAULT '919925027051',
  contact_link TEXT NOT NULL DEFAULT '',
  is_sample BOOLEAN NOT NULL DEFAULT FALSE,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  featured BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Ensure parking column exists on pre-existing deployments
ALTER TABLE public.properties ADD COLUMN IF NOT EXISTS parking TEXT NOT NULL DEFAULT '';

-- 4. CONFIDENTIAL PROPERTY OWNER DETAILS TABLE (ADMIN ONLY)
CREATE TABLE IF NOT EXISTS public.property_owner_details (
  property_id TEXT PRIMARY KEY REFERENCES public.properties(id) ON DELETE CASCADE,
  owner_name TEXT NOT NULL DEFAULT '',
  owner_phone TEXT NOT NULL DEFAULT '',
  owner_email TEXT NOT NULL DEFAULT '',
  owner_notes TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. CUSTOMER ENQUIRIES TABLE
CREATE TABLE IF NOT EXISTS public.enquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_type TEXT NOT NULL DEFAULT 'contact_enquiry' CHECK (source_type IN ('tour_request', 'contact_enquiry')),
  property_id TEXT,
  property_title TEXT DEFAULT '',
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT DEFAULT '',
  interest TEXT DEFAULT '',
  message TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'New',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. SAVED PROPERTIES TABLE (FOR SIGNED-IN CLIENTS)
CREATE TABLE IF NOT EXISTS public.saved_properties (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  property_id TEXT NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, property_id)
);

-- 7. AUTOMATIC updated_at TRIGGER
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_properties_updated_at ON public.properties;
CREATE TRIGGER trg_properties_updated_at
  BEFORE UPDATE ON public.properties
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_owner_details_updated_at ON public.property_owner_details;
CREATE TRIGGER trg_owner_details_updated_at
  BEFORE UPDATE ON public.property_owner_details
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ==============================================================================

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.property_owner_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_properties ENABLE ROW LEVEL SECURITY;

-- admin_users: Admins can read; nobody can self-promote via client API
DROP POLICY IF EXISTS "Admins can view admin_users" ON public.admin_users;
CREATE POLICY "Admins can view admin_users"
  ON public.admin_users FOR SELECT
  TO authenticated
  USING (public.is_admin());

-- properties: Public can read; ONLY authorized admins can insert/update/delete
DROP POLICY IF EXISTS "Public can view properties" ON public.properties;
CREATE POLICY "Public can view properties"
  ON public.properties FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins can insert properties" ON public.properties;
CREATE POLICY "Admins can insert properties"
  ON public.properties FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can update properties" ON public.properties;
CREATE POLICY "Admins can update properties"
  ON public.properties FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can delete properties" ON public.properties;
CREATE POLICY "Admins can delete properties"
  ON public.properties FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- property_owner_details: Strictly ADMIN ONLY (blocked for anon and regular users)
DROP POLICY IF EXISTS "Admins can manage owner details" ON public.property_owner_details;
CREATE POLICY "Admins can manage owner details"
  ON public.property_owner_details FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- enquiries: Public visitors can submit enquiries; ONLY admins can view/update/delete
DROP POLICY IF EXISTS "Anyone can submit enquiries" ON public.enquiries;
CREATE POLICY "Anyone can submit enquiries"
  ON public.enquiries FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    length(trim(coalesce(name, ''))) > 0
    AND length(trim(coalesce(phone, ''))) >= 6
  );

DROP POLICY IF EXISTS "Admins can view enquiries" ON public.enquiries;
CREATE POLICY "Admins can view enquiries"
  ON public.enquiries FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can update enquiries" ON public.enquiries;
CREATE POLICY "Admins can update enquiries"
  ON public.enquiries FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can delete enquiries" ON public.enquiries;
CREATE POLICY "Admins can delete enquiries"
  ON public.enquiries FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- saved_properties: Signed-in users manage only their own bookmarks
DROP POLICY IF EXISTS "Users can view own saved properties" ON public.saved_properties;
CREATE POLICY "Users can view own saved properties"
  ON public.saved_properties FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can save properties" ON public.saved_properties;
CREATE POLICY "Users can save properties"
  ON public.saved_properties FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can remove own saved properties" ON public.saved_properties;
CREATE POLICY "Users can remove own saved properties"
  ON public.saved_properties FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- ==============================================================================
-- SUPABASE STORAGE BUCKET & POLICIES ("property-images")
-- ==============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'property-images',
  'property-images',
  true,
  10485760, -- 10 MB per image
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE
SET public = true,
    file_size_limit = 10485760,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

DROP POLICY IF EXISTS "Public read access for property images" ON storage.objects;
CREATE POLICY "Public read access for property images"
  ON storage.objects FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'property-images');

DROP POLICY IF EXISTS "Admins can upload property images" ON storage.objects;
CREATE POLICY "Admins can upload property images"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'property-images' AND public.is_admin());

DROP POLICY IF EXISTS "Admins can update property images" ON storage.objects;
CREATE POLICY "Admins can update property images"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'property-images' AND public.is_admin())
  WITH CHECK (bucket_id = 'property-images' AND public.is_admin());

DROP POLICY IF EXISTS "Admins can delete property images" ON storage.objects;
CREATE POLICY "Admins can delete property images"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'property-images' AND public.is_admin());
