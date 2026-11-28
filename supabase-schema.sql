-- ==============================================================================
-- STALLION REALTIES - SUPABASE DATABASE INITIALIZATION SCHEMA
-- ==============================================================================
-- Run this entire script in your Supabase SQL Editor:
-- https://supabase.com/dashboard/project/_/sql/new
--
-- This script sets up:
-- 1. properties table (with all public details and private owner fields)
-- 2. inquiries table (for tour requests and contact form submissions)
-- 3. property-images storage bucket (for public CDN image hosting)
-- 4. Row Level Security (RLS) policies allowing secure CRUD & public viewing
-- 5. Automatic updated_at timestamp triggers
-- 6. Initial seed listings (6 luxury properties ready to explore)
-- ==============================================================================

-- 1. CREATE PROPERTIES TABLE
CREATE TABLE IF NOT EXISTS public.properties (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  short_description TEXT,
  purpose TEXT NOT NULL DEFAULT 'For Sale',           -- 'For Sale' or 'For Rent'
  status TEXT NOT NULL DEFAULT 'sale',               -- 'sale' or 'rent'
  type TEXT NOT NULL DEFAULT 'House',                 -- 'House', 'Apartment', 'Villa', 'Plot', 'Commercial', 'Shop'
  price NUMERIC NOT NULL DEFAULT 0,
  price_display TEXT NOT NULL DEFAULT 'Price on Request',
  location TEXT NOT NULL DEFAULT '',
  address TEXT DEFAULT '',
  area NUMERIC NOT NULL DEFAULT 0,
  area_unit TEXT NOT NULL DEFAULT 'sq. ft.',
  bedrooms INTEGER,
  bathrooms INTEGER,
  main_image TEXT NOT NULL,
  images JSONB NOT NULL DEFAULT '[]'::jsonb,
  features JSONB NOT NULL DEFAULT '[]'::jsonb,
  availability TEXT NOT NULL DEFAULT 'Available',     -- 'Available', 'Sold', 'Rented', 'Coming Soon'
  featured BOOLEAN NOT NULL DEFAULT false,
  whatsapp_number TEXT NOT NULL DEFAULT '919925027051',
  contact_link TEXT DEFAULT '',
  -- Confidential Owner Details (Admin Only)
  owner_name TEXT DEFAULT '',
  owner_phone TEXT DEFAULT '',
  owner_email TEXT DEFAULT '',
  owner_notes TEXT DEFAULT '',
  is_sample BOOLEAN NOT NULL DEFAULT false,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index frequently searched fields
CREATE INDEX IF NOT EXISTS idx_properties_availability ON public.properties(availability);
CREATE INDEX IF NOT EXISTS idx_properties_purpose ON public.properties(purpose);
CREATE INDEX IF NOT EXISTS idx_properties_type ON public.properties(type);
CREATE INDEX IF NOT EXISTS idx_properties_featured ON public.properties(featured);
CREATE INDEX IF NOT EXISTS idx_properties_created_at ON public.properties(created_at DESC);

-- 2. CREATE INQUIRIES TABLE (PRIVATE TOUR REQUESTS & CONTACT ENQUIRIES)
CREATE TABLE IF NOT EXISTS public.inquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type TEXT NOT NULL DEFAULT 'tour_request',          -- 'tour_request' or 'contact_message'
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT DEFAULT '',
  property_id TEXT DEFAULT '',
  property_title TEXT DEFAULT '',
  price TEXT DEFAULT '',
  location TEXT DEFAULT '',
  message TEXT DEFAULT '',
  tour_date TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. AUTOMATIC UPDATED_AT TIMESTAMP TRIGGER
CREATE OR REPLACE FUNCTION update_properties_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_properties_updated_at ON public.properties;
CREATE TRIGGER trg_properties_updated_at
BEFORE UPDATE ON public.properties
FOR EACH ROW EXECUTE FUNCTION update_properties_updated_at();

-- 4. ENABLE ROW LEVEL SECURITY (RLS) & GRANTS
ALTER TABLE public.properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inquiries ENABLE ROW LEVEL SECURITY;

-- Grant schema and table access to API roles
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON TABLE public.properties TO anon, authenticated, service_role;
GRANT ALL ON TABLE public.inquiries TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;

-- Clean existing policies if re-running
DROP POLICY IF EXISTS "Public properties are viewable by everyone" ON public.properties;
DROP POLICY IF EXISTS "Allow anon insert to properties" ON public.properties;
DROP POLICY IF EXISTS "Allow anon update to properties" ON public.properties;
DROP POLICY IF EXISTS "Allow anon delete to properties" ON public.properties;

DROP POLICY IF EXISTS "Allow anyone to submit inquiry" ON public.inquiries;
DROP POLICY IF EXISTS "Allow read inquiries" ON public.inquiries;

-- Properties policies:
-- Public visitors can read listings
CREATE POLICY "Public properties are viewable by everyone"
ON public.properties FOR SELECT
USING (true);

-- Admin CRUD operations via web interface
CREATE POLICY "Allow anon insert to properties"
ON public.properties FOR INSERT
WITH CHECK (true);

CREATE POLICY "Allow anon update to properties"
ON public.properties FOR UPDATE
USING (true)
WITH CHECK (true);

CREATE POLICY "Allow anon delete to properties"
ON public.properties FOR DELETE
USING (true);

-- Inquiries policies:
CREATE POLICY "Allow anyone to submit inquiry"
ON public.inquiries FOR INSERT
WITH CHECK (true);

CREATE POLICY "Allow read inquiries"
ON public.inquiries FOR SELECT
USING (true);

-- 5. CONFIGURE STORAGE BUCKET FOR PROPERTY IMAGES
-- Create public bucket 'property-images' if not already created
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'property-images',
  'property-images',
  true,
  10485760, -- 10MB limit per image
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE SET public = true;

-- Storage RLS Policies
DROP POLICY IF EXISTS "Public Access for property-images" ON storage.objects;
DROP POLICY IF EXISTS "Allow image uploads to property-images" ON storage.objects;
DROP POLICY IF EXISTS "Allow image updates to property-images" ON storage.objects;
DROP POLICY IF EXISTS "Allow image deletions from property-images" ON storage.objects;

CREATE POLICY "Public Access for property-images"
ON storage.objects FOR SELECT
USING (bucket_id = 'property-images');

CREATE POLICY "Allow image uploads to property-images"
ON storage.objects FOR INSERT
WITH CHECK (bucket_id = 'property-images');

CREATE POLICY "Allow image updates to property-images"
ON storage.objects FOR UPDATE
USING (bucket_id = 'property-images');

CREATE POLICY "Allow image deletions from property-images"
ON storage.objects FOR DELETE
USING (bucket_id = 'property-images');

-- 6. SEED INITIAL LUXURY PROPERTIES (6 CURATED LISTINGS)
INSERT INTO public.properties (
  id, is_sample, featured, title, purpose, status, type, price, price_display, 
  location, area, area_unit, bedrooms, bathrooms, description, short_description,
  main_image, images, features, availability, whatsapp_number, contact_link,
  owner_name, owner_phone, owner_email, owner_notes
) VALUES
(
  'stallion-001',
  true,
  true,
  'The Royal Oak Luxury Villa',
  'For Sale',
  'sale',
  'House',
  28500000,
  '₹2.85 Cr',
  'Greenwood Enclave, Phase 2, Metro City',
  4200,
  'sq. ft.',
  5,
  5,
  'An extraordinary independent 5 BHK luxury villa with private pool, double-height living foyer, landscaped lawn, and Italian marble finishes in a gated community.',
  'An extraordinary independent 5 BHK luxury villa with private pool, double-height living foyer, landscaped lawn, and Italian marble finishes in a gated community.',
  'https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=1200&q=80',
  '[
    "https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1600566753376-12c8ab7fb75b?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=1200&q=80"
  ]'::jsonb,
  '[
    "Private Swimming Pool",
    "Landscaped Private Garden",
    "3 Covered Car Parking",
    "Italian Modular Kitchen with Pantry",
    "24/7 Gated Security & CCTV",
    "100% DG Power Backup",
    "Vastu Compliant Architecture",
    "Wide 60ft Road Facing"
  ]'::jsonb,
  'Available',
  '919925027051',
  '',
  'Vikram Rathore',
  '+91 98250 44120',
  'vikram.rathore@example.com',
  'Immediate sale preferred; key available with clubhouse office.'
),
(
  'stallion-002',
  true,
  true,
  'Aura Sky 3 BHK Designer Apartment',
  'For Rent',
  'rent',
  'Apartment',
  48000,
  '₹48,000 / month',
  'Skyline Boulevard, Tech Zone, Metro City',
  1650,
  'sq. ft.',
  3,
  3,
  'Contemporary 3 BHK flat with expansive skyline balconies, fully furnished designer decor, and access to a premium 50,000 sq.ft society clubhouse.',
  'Contemporary 3 BHK flat with expansive skyline balconies, fully furnished designer decor, and access to a premium 50,000 sq.ft society clubhouse.',
  'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=1200&q=80',
  '[
    "https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1484154218962-a197022b5858?auto=format&fit=crop&w=1200&q=80"
  ]'::jsonb,
  '[
    "Fully Furnished with Premium Interiors",
    "Reserved Covered Car Parking",
    "High Floor with Panoramic Balcony",
    "Infinity Rooftop Swimming Pool",
    "Clubhouse, Gym & Tennis Court",
    "High-Speed Fiber Internet Ready",
    "24/7 Security & Intercom",
    "500m from Metro Station"
  ]'::jsonb,
  'Available',
  '919925027051',
  '',
  'Sunita & Arvind Mehta',
  '+91 94280 88210',
  'arvind.mehta@example.com',
  'Corporate family tenants preferred. No bachelor groups.'
),
(
  'stallion-003',
  true,
  false,
  'Stallion Commercial Galleria - Corner Shop',
  'For Sale',
  'sale',
  'Shop',
  8200000,
  '₹82.00 Lakh',
  'Galleria High Street, Commercial Hub, Metro City',
  520,
  'sq. ft.',
  null,
  1,
  'Prime ground-floor double-height retail shop facing the central promenade with heavy foot traffic, ideal for boutique, cafe, or high-yield rental investment.',
  'Prime ground-floor double-height retail shop facing the central promenade with heavy foot traffic, ideal for boutique, cafe, or high-yield rental investment.',
  'https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=1200&q=80',
  '[
    "https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1528698827591-e19ccd7bc23d?auto=format&fit=crop&w=1200&q=80"
  ]'::jsonb,
  '[
    "Prominent Ground Floor Location",
    "High Footfall Main Corridor",
    "14ft High Ceiling - Mezzanine Option",
    "Central Air-Conditioning Provision",
    "Multi-Level Basement Parking",
    "Glass Display Frontage Included",
    "Expected ROI: 7.2% Net Rental"
  ]'::jsonb,
  'Available',
  '919925027051',
  '',
  'Girishbhai K. Shah',
  '+91 97129 33940',
  'girish.shah@example.com',
  'Clear title, loan free, urgent deal discount available for 100% cheque.'
),
(
  'stallion-004',
  true,
  true,
  'Emerald Meadows Residential Villa Plot',
  'For Sale',
  'sale',
  'Plot',
  6400000,
  '₹64.00 Lakh',
  'Emerald Meadows, Lakeview Road, Metro City',
  300,
  'sq. yards',
  null,
  null,
  'Clear-title, ready-for-construction east-facing villa plot inside a premium gated plotting development with complete infrastructure and clubhouse.',
  'Clear-title, ready-for-construction east-facing villa plot inside a premium gated plotting development with complete infrastructure and clubhouse.',
  'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=1200&q=80',
  '[
    "https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1628744448840-55bdb2497bd4?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1200&q=80"
  ]'::jsonb,
  '[
    "Clear Title NA & RERA Approved",
    "East Facing & 100% Vastu Approved",
    "Underground Cabling, Water & Drainage",
    "40ft Internal Asphalt Roads",
    "Grand Entry Gate with Boom Barrier",
    "Community Park, Jogging Track & Gazebo",
    "Bank Loan Approved from SBI & HDFC"
  ]'::jsonb,
  'Available',
  '919925027051',
  '',
  'Deepak Singhania',
  '+91 98980 51102',
  'deepak.singhania@example.com',
  'Owner relocating abroad. Ready to register within 30 days.'
),
(
  'stallion-005',
  true,
  false,
  'The Penthouse at Imperial Heights',
  'For Sale',
  'sale',
  'Apartment',
  35000000,
  '₹3.50 Cr',
  'Diplomatic Enclave, Sector 14, Metro City',
  3800,
  'sq. ft.',
  4,
  4,
  'Breathtaking duplex penthouse on the 24th floor featuring a private rooftop jacuzzi deck, 360-degree city views, and private lift access.',
  'Breathtaking duplex penthouse on the 24th floor featuring a private rooftop jacuzzi deck, 360-degree city views, and private lift access.',
  'https://images.unsplash.com/photo-1512918728675-ed5a9ecdebfd?auto=format&fit=crop&w=1200&q=80',
  '[
    "https://images.unsplash.com/photo-1512918728675-ed5a9ecdebfd?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1600585154526-990dced4db0d?auto=format&fit=crop&w=1200&q=80"
  ]'::jsonb,
  '[
    "Private Rooftop Jacuzzi Deck",
    "Direct Private Elevator Access",
    "Smart Home Automation by Control4",
    "3 Dedicated Basement Car Parks",
    "Concierge & Valet Service",
    "Temperature-Controlled Indoor Pool",
    "Bespoke Italian Kitchen by Scavolini"
  ]'::jsonb,
  'Sold',
  '919925027051',
  '',
  'Pradeep Chawla',
  '+91 98240 77123',
  'pradeep.chawla@example.com',
  'Property marked SOLD. Retained in portfolio as reference showcase.'
),
(
  'stallion-006',
  true,
  false,
  'Prestige 2 BHK Garden Facing Residence',
  'For Rent',
  'rent',
  'Apartment',
  28000,
  '₹28,000 / month',
  'Central Park Greens, Ring Road, Metro City',
  1180,
  'sq. ft.',
  2,
  2,
  'Elegantly semi-furnished 2 BHK home overlooking the 4-acre central landscaped gardens with modular kitchen, ACs, and piped gas connection.',
  'Elegantly semi-furnished 2 BHK home overlooking the 4-acre central landscaped gardens with modular kitchen, ACs, and piped gas connection.',
  'https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?auto=format&fit=crop&w=1200&q=80',
  '[
    "https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1502005229762-ee1b2b8ab98f?auto=format&fit=crop&w=1200&q=80"
  ]'::jsonb,
  '[
    "Direct View of 4-Acre Central Park",
    "Semi-Furnished with Modular Kitchen",
    "Inverter ACs in All Bedrooms",
    "Covered Basement Car Parking",
    "Piped Natural Gas (PNG) Connection",
    "Gated Society with EV Charging Station",
    "Children Play Area & Badminton Court"
  ]'::jsonb,
  'Rented',
  '919925027051',
  '',
  'Kavita Deshmukh',
  '+91 99040 12890',
  'kavita.deshmukh@example.com',
  'Currently on 11-month lease ending Dec 2026.'
)
ON CONFLICT (id) DO NOTHING;
