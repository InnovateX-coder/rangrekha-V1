-- ============================================================================
-- RANGREKHA STUDIO MANAGEMENT SYSTEM - SUPABASE POSTGRESQL & RLS SCHEMA
-- Run this complete script inside your Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. PROFILES TABLE (Linked to Supabase Auth)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
  full_name TEXT NOT NULL DEFAULT '',
  mobile_number TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Secure trigger to create profile automatically on user signup.
-- Always enforces role = 'customer' regardless of frontend metadata.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, mobile_number, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    COALESCE(NEW.raw_user_meta_data->>'mobile_number', ''),
    'customer'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Helper function to verify admin role cleanly in RLS policies
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

-- 2. BUSINESS SETTINGS TABLE (Single Row Configuration)
CREATE TABLE IF NOT EXISTS public.business_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  business_name TEXT NOT NULL DEFAULT 'Rangrekha',
  artist_name TEXT NOT NULL DEFAULT '',
  artist_bio TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  whatsapp TEXT NOT NULL DEFAULT '',
  instagram TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  business_hours TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.business_settings (id, business_name)
VALUES (1, 'Rangrekha')
ON CONFLICT (id) DO NOTHING;

-- 3. SERVICES TABLE (Mehendi & Makeup Services / Packages)
CREATE TABLE IF NOT EXISTS public.services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('Mehendi', 'Makeup', 'Bridal Package')),
  price NUMERIC(10, 2),
  duration TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. GALLERY TABLE (Mehendi & Makeup Portfolio)
CREATE TABLE IF NOT EXISTS public.gallery (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('Mehendi', 'Makeup')),
  image_url TEXT NOT NULL,
  storage_path TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. BOOKINGS TABLE (Customer Booking Enquiries)
CREATE TABLE IF NOT EXISTS public.bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  customer_name TEXT NOT NULL,
  mobile_number TEXT NOT NULL,
  email TEXT NOT NULL,
  service_id UUID REFERENCES public.services(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  event_date DATE NOT NULL,
  event_location TEXT NOT NULL,
  preferred_time TEXT NOT NULL DEFAULT '',
  additional_requirements TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'New' CHECK (status IN ('New', 'Contacted', 'Confirmed', 'Completed', 'Cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. CONTACT MESSAGES TABLE (Public Contact Enquiries)
CREATE TABLE IF NOT EXISTS public.contact_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  mobile_number TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- ENABLE ROW LEVEL SECURITY (RLS) ON ALL TABLES
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gallery ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_messages ENABLE ROW LEVEL SECURITY;

-- PROFILES POLICIES
CREATE POLICY "Users can view own profile" ON public.profiles
  FOR SELECT USING (auth.uid() = id OR public.is_admin());

CREATE POLICY "Users can update own safe fields" ON public.profiles
  FOR UPDATE USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND role = (SELECT role FROM public.profiles WHERE id = auth.uid())
  );

CREATE POLICY "Users can insert own customer profile" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id AND role = 'customer');

-- BUSINESS SETTINGS POLICIES
CREATE POLICY "Public can read business settings" ON public.business_settings
  FOR SELECT USING (TRUE);

CREATE POLICY "Admins can update business settings" ON public.business_settings
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- SERVICES POLICIES
CREATE POLICY "Public can read active services" ON public.services
  FOR SELECT USING (is_active = TRUE OR public.is_admin());

CREATE POLICY "Admins can manage services" ON public.services
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- GALLERY POLICIES
CREATE POLICY "Public can read published gallery" ON public.gallery
  FOR SELECT USING (is_published = TRUE OR public.is_admin());

CREATE POLICY "Admins can manage gallery" ON public.gallery
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- BOOKINGS POLICIES
CREATE POLICY "Customers read own bookings and admins read all" ON public.bookings
  FOR SELECT USING (auth.uid() = customer_id OR public.is_admin());

CREATE POLICY "Authenticated customers create own bookings" ON public.bookings
  FOR INSERT WITH CHECK (auth.uid() = customer_id AND status = 'New');

CREATE POLICY "Admins manage all bookings" ON public.bookings
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "Admins delete bookings" ON public.bookings
  FOR DELETE USING (public.is_admin());

-- CONTACT MESSAGES POLICIES
CREATE POLICY "Anyone can submit contact message" ON public.contact_messages
  FOR INSERT WITH CHECK (TRUE);

CREATE POLICY "Admins manage contact messages" ON public.contact_messages
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ============================================================================
-- SUPABASE STORAGE BUCKET & POLICIES ('studio-gallery')
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('studio-gallery', 'studio-gallery', TRUE)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Public read access for studio-gallery"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'studio-gallery');

CREATE POLICY "Admins can upload to studio-gallery"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'studio-gallery' AND public.is_admin());

CREATE POLICY "Admins can update studio-gallery"
  ON storage.objects FOR UPDATE
  USING (bucket_id = 'studio-gallery' AND public.is_admin());

CREATE POLICY "Admins can delete from studio-gallery"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'studio-gallery' AND public.is_admin());

-- ============================================================================
-- HOW TO PROMOTE YOUR FIRST ADMIN ACCOUNT (Run after signing up normally):
-- UPDATE public.profiles SET role = 'admin' WHERE id = 'YOUR-USER-UUID-HERE';
-- ============================================================================
