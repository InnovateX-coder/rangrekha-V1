import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createClient } from '@supabase/supabase-js';
import {
  Sparkles, Calendar, Phone, Mail, MapPin, Clock, Instagram, MessageCircle,
  User, Lock, ShieldCheck, LogOut, Menu, X, Plus, Edit3, Trash2, Upload,
  CheckCircle2, AlertCircle, Info, Database, Copy, Check, Eye, EyeOff,
  ArrowRight, Heart, Award, Image as ImageIcon, Layers, Inbox, Settings,
  ChevronRight, ExternalLink, Search, Filter, RefreshCw, KeyRound
} from 'lucide-react';

/**
 * ============================================================================
 * COMPLETE SUPABASE POSTGRESQL SCHEMA, TRIGGERS, STORAGE & RLS POLICIES
 * Copyable directly from the "DB Setup & SQL" modal inside the application.
 * ============================================================================
 */
const SUPABASE_SETUP_SQL = `-- ============================================================================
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
-- ============================================================================`;

/**
 * ============================================================================
 * INITIAL EMPTY BUSINESS STRUCTURE (STRICT NO-FAKE-DATA POLICY)
 * ============================================================================
 */
const DEFAULT_EMPTY_BUSINESS = {
  id: 1,
  business_name: 'Rangrekha',
  artist_name: '',
  artist_bio: '',
  phone: '',
  whatsapp: '',
  instagram: '',
  address: '',
  business_hours: ''
};

const BOOKING_STATUSES = ['New', 'Contacted', 'Confirmed', 'Completed', 'Cancelled'];

const STATUS_STYLES = {
  New: 'bg-amber-50 text-amber-800 border-amber-200',
  Contacted: 'bg-sky-50 text-sky-800 border-sky-200',
  Confirmed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Completed: 'bg-purple-50 text-purple-800 border-purple-200',
  Cancelled: 'bg-rose-50 text-rose-800 border-rose-200'
};

/**
 * ============================================================================
 * MAIN APPLICATION COMPONENT
 * ============================================================================
 */
export default function App() {
  // Typography & Luxury Theme Injection
  useEffect(() => {
    if (!document.getElementById('bridalglow-fonts')) {
      const link = document.createElement('link');
      link.id = 'bridalglow-fonts';
      link.rel = 'stylesheet';
      link.href = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,500&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap';
      document.head.appendChild(link);
    }
  }, []);

  // Navigation State (All 13 Required Views)
  const [currentPage, setCurrentPage] = useState('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [preselectedServiceId, setPreselectedServiceId] = useState('');

  // Supabase Connection Configuration (Persisted in localStorage)
  const [supabaseUrl, setSupabaseUrl] = useState(() => localStorage.getItem('bg_supabase_url') || import.meta.env.VITE_SUPABASE_URL || '');
  const [supabaseAnonKey, setSupabaseAnonKey] = useState(() => localStorage.getItem('bg_supabase_key') || import.meta.env.VITE_SUPABASE_ANON_KEY || '');
  const [supabaseClient, setSupabaseClient] = useState(null);
  const [sdkLoaded] = useState(true);
  const [setupModalOpen, setSetupModalOpen] = useState(false);

  // Auth & Profile State
  const [sessionUser, setSessionUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  // Studio Data State (Strictly empty until fetched from Supabase or Sandbox)
  const [businessSettings, setBusinessSettings] = useState(DEFAULT_EMPTY_BUSINESS);
  const [services, setServices] = useState([]);
  const [gallery, setGallery] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [contactMessages, setContactMessages] = useState([]);
  const [dataLoading, setDataLoading] = useState(false);

  // Sync Browser Tab Title with Brand Name
  useEffect(() => {
    const brandName = businessSettings.business_name || 'Rangrekha';
    document.title = `${brandName} – Bridal Mehendi & Makeup Studio Management System`;
  }, [businessSettings.business_name]);

  // Global Toast Notification
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, type = 'success') => {
    setToast({ id: Date.now(), message, type });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  // Initialize Supabase Client when credentials & SDK are ready
  const isLiveSupabase = Boolean(supabaseClient);

  useEffect(() => {
    if (!sdkLoaded) return;
    if (supabaseUrl.trim() && supabaseAnonKey.trim()) {
      try {
        const client = createClient(supabaseUrl.trim(), supabaseAnonKey.trim());
        setSupabaseClient(client);
      } catch (err) {
        console.error('Invalid Supabase URL or Key:', err);
        showToast('Invalid Supabase URL or Anon Key format.', 'error');
        setSupabaseClient(null);
        setAuthLoading(false);
      }
    } else {
      setSupabaseClient(null);
      setAuthLoading(false);
    }
  }, [sdkLoaded, supabaseUrl, supabaseAnonKey, showToast]);

  // Fetch User Profile from Supabase `profiles` table
  const fetchUserProfile = useCallback(async (client, userId) => {
    if (!client || !userId) return null;
    try {
      const { data, error } = await client
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single();
      if (error) {
        console.warn('Profile fetch error:', error.message);
        return null;
      }
      setUserProfile(data);
      return data;
    } catch (err) {
      console.error(err);
      return null;
    }
  }, []);

  // Monitor Supabase Auth State Changes
  useEffect(() => {
    if (!supabaseClient) return;

    let mounted = true;
    setAuthLoading(true);

    supabaseClient.auth.getSession().then(async ({ data: { session } }) => {
      if (!mounted) return;
      const user = session?.user || null;
      setSessionUser(user);
      if (user) {
        await fetchUserProfile(supabaseClient, user.id);
      } else {
        setUserProfile(null);
      }
      setAuthLoading(false);
    });

    const { data: { subscription } } = supabaseClient.auth.onAuthStateChange(
      async (_event, session) => {
        if (!mounted) return;
        const user = session?.user || null;
        setSessionUser(user);
        if (user) {
          await fetchUserProfile(supabaseClient, user.id);
        } else {
          setUserProfile(null);
        }
      }
    );

    return () => {
      mounted = false;
      subscription?.unsubscribe();
    };
  }, [supabaseClient, fetchUserProfile]);

  // Load Studio Data (Live Supabase or Sandbox Empty-Start Storage)
  const refreshAllData = useCallback(async () => {
    setDataLoading(true);
    try {
      if (supabaseClient) {
        // 1. Business Settings
        const { data: settingsData } = await supabaseClient
          .from('business_settings')
          .select('*')
          .eq('id', 1)
          .maybeSingle();
        if (settingsData) {
          setBusinessSettings({ ...DEFAULT_EMPTY_BUSINESS, ...settingsData });
        } else {
          setBusinessSettings(DEFAULT_EMPTY_BUSINESS);
        }

        // 2. Services
        const { data: servicesData } = await supabaseClient
          .from('services')
          .select('*')
          .order('created_at', { ascending: false });
        setServices(servicesData || []);

        // 3. Gallery
        const { data: galleryData } = await supabaseClient
          .from('gallery')
          .select('*')
          .order('created_at', { ascending: false });
        setGallery(galleryData || []);

        // 4. Bookings (RLS automatically restricts customers to own bookings and admins to all)
        if (sessionUser) {
          const { data: bookingsData } = await supabaseClient
            .from('bookings')
            .select('*, services(title, category, price)')
            .order('created_at', { ascending: false });
          setBookings(bookingsData || []);
        } else {
          setBookings([]);
        }

        // 5. Contact Messages (Admins only via RLS)
        if (userProfile?.role === 'admin') {
          const { data: msgData } = await supabaseClient
            .from('contact_messages')
            .select('*')
            .order('created_at', { ascending: false });
          setContactMessages(msgData || []);
        } else {
          setContactMessages([]);
        }
      } else {
        // Sandbox Mode (Empty initial state; persists admin/user edits locally until Supabase is connected)
        const savedSettings = JSON.parse(localStorage.getItem('bg_sb_settings') || 'null');
        setBusinessSettings(savedSettings ? { ...DEFAULT_EMPTY_BUSINESS, ...savedSettings } : DEFAULT_EMPTY_BUSINESS);
        setServices(JSON.parse(localStorage.getItem('bg_sb_services') || '[]'));
        setGallery(JSON.parse(localStorage.getItem('bg_sb_gallery') || '[]'));
        setBookings(JSON.parse(localStorage.getItem('bg_sb_bookings') || '[]'));
        setContactMessages(JSON.parse(localStorage.getItem('bg_sb_messages') || '[]'));
      }
    } catch (err) {
      console.error('Data sync error:', err);
    } finally {
      setDataLoading(false);
    }
  }, [supabaseClient, sessionUser, userProfile?.role]);

  useEffect(() => {
    refreshAllData();
  }, [refreshAllData]);

  // Navigation Helper with Role & Auth Protection
  const navigateTo = useCallback((page, options = {}) => {
    if (options.serviceId) {
      setPreselectedServiceId(options.serviceId);
    }
    setCurrentPage(page);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Route Guard Effect for Protected Pages
  useEffect(() => {
    if (authLoading) return;

    if (currentPage === 'customer-dashboard') {
      if (!sessionUser) {
        showToast('Please log in to access your Customer Dashboard.', 'info');
        setCurrentPage('customer-login');
      } else if (userProfile?.role === 'admin') {
        setCurrentPage('admin-dashboard');
      }
    }

    if (currentPage === 'admin-dashboard') {
      if (!sessionUser) {
        showToast('Administrator authentication required.', 'info');
        setCurrentPage('admin-login');
      } else if (userProfile && userProfile.role !== 'admin') {
        showToast('Access Denied: Administrator privileges required.', 'error');
        setCurrentPage('customer-dashboard');
      }
    }
  }, [currentPage, sessionUser, userProfile, authLoading, showToast]);

  // Logout Handler
  const handleLogout = async () => {
    if (supabaseClient) {
      await supabaseClient.auth.signOut();
    }
    setSessionUser(null);
    setUserProfile(null);
    setBookings([]);
    setContactMessages([]);
    showToast('You have been securely logged out.', 'success');
    navigateTo('home');
  };

  // Save Supabase Connection Config
  const handleSaveSupabaseConfig = (url, key) => {
    const cleanUrl = url.trim();
    const cleanKey = key.trim();
    localStorage.setItem('bg_supabase_url', cleanUrl);
    localStorage.setItem('bg_supabase_key', cleanKey);
    setSupabaseUrl(cleanUrl);
    setSupabaseAnonKey(cleanKey);
    setSetupModalOpen(false);
    if (cleanUrl && cleanKey) {
      showToast('Connected to Supabase cloud backend!', 'success');
    } else {
      showToast('Switched to Local Sandbox Mode.', 'info');
    }
  };

  const isAdmin = Boolean(sessionUser && userProfile?.role === 'admin');
  const isCustomer = Boolean(sessionUser && userProfile?.role !== 'admin');

  return (
    <div
      className="min-h-screen flex flex-col bg-[#FAF7F2] text-[#231F20] selection:bg-[#5C1D24] selection:text-white"
      style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
    >
      {/* Top Utility Bar: Studio Tagline & Supabase Connection Status */}
      <div className="bg-[#3D1217] text-[#F3E8E2] text-xs py-2 px-4 border-b border-[#B8860B]/30">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span className="tracking-wide font-medium">
              {businessSettings.business_name || 'Rangrekha'} — Your Special Day, Our Beautiful Art.
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-[11px]">
              <span
                className={`w-2 h-2 rounded-full ${
                  isLiveSupabase ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                }`}
              />
              {isLiveSupabase ? 'Supabase Cloud Connected' : 'Local Sandbox Mode (Configure DB)'}
            </span>
            <button
              onClick={() => setSetupModalOpen(true)}
              className="inline-flex items-center gap-1.5 bg-[#5C1D24] hover:bg-[#73242D] text-[#FAF7F2] border border-[#D4AF37]/50 px-2.5 py-1 rounded text-[11px] font-medium transition cursor-pointer"
            >
              <Database className="w-3 h-3 text-[#D4AF37]" />
              DB Setup & SQL
            </button>
          </div>
        </div>
      </div>

      {/* Main Navigation Header */}
      <header className="sticky top-0 z-40 bg-[#FAF7F2]/95 backdrop-blur-md border-b border-[#E6DCD2] shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-20">
            {/* Brand Logo */}
            <button
              onClick={() => navigateTo('home')}
              className="flex items-center gap-3 text-left group cursor-pointer"
            >
              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#5C1D24] to-[#8B2E39] flex items-center justify-center text-[#FAF7F2] shadow-md border border-[#D4AF37]/60 group-hover:scale-105 transition">
                <Sparkles className="w-5 h-5 text-[#E6C86E]" />
              </div>
              <div>
                <span
                  className="block text-2xl font-bold tracking-tight text-[#5C1D24] leading-none"
                  style={{ fontFamily: "'Cormorant Garamond', serif" }}
                >
                  {businessSettings.business_name || 'Rangrekha'}
                </span>
                <span className="block text-[10px] uppercase tracking-[0.2em] text-[#8C6D46] mt-1">
                  Mehendi & Bridal Artistry
                </span>
              </div>
            </button>

            {/* Desktop Primary Navigation Links */}
            <nav className="hidden xl:flex items-center gap-1">
              {[
                { id: 'home', label: 'Home' },
                { id: 'about', label: 'About' },
                { id: 'mehendi-gallery', label: 'Mehendi Gallery' },
                { id: 'makeup-gallery', label: 'Makeup Gallery' },
                { id: 'services', label: 'Services & Packages' },
                { id: 'contact', label: 'Contact' }
              ].map((item) => (
                <button
                  key={item.id}
                  onClick={() => navigateTo(item.id)}
                  className={`px-3.5 py-2 rounded-lg text-sm font-medium transition cursor-pointer ${
                    currentPage === item.id
                      ? 'bg-[#5C1D24] text-[#FAF7F2]'
                      : 'text-[#3B3330] hover:bg-[#F3E8E2] hover:text-[#5C1D24]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </nav>

            {/* Desktop Auth Navigation Links */}
            <div className="hidden xl:flex items-center gap-2.5">
              {!sessionUser ? (
                <>
                  <button
                    onClick={() => navigateTo('customer-login')}
                    className={`px-3.5 py-2 rounded-lg text-sm font-medium border transition cursor-pointer ${
                      ['customer-login', 'customer-signup', 'forgot-password'].includes(currentPage)
                        ? 'border-[#5C1D24] bg-[#F3E8E2] text-[#5C1D24]'
                        : 'border-[#D8CBBF] text-[#3B3330] hover:border-[#5C1D24] hover:text-[#5C1D24]'
                    }`}
                  >
                    Customer Login / Sign Up
                  </button>
                  <button
                    onClick={() => navigateTo('admin-login')}
                    className={`px-3.5 py-2 rounded-lg text-sm font-medium transition inline-flex items-center gap-1.5 cursor-pointer ${
                      currentPage === 'admin-login'
                        ? 'bg-[#231F20] text-white'
                        : 'bg-[#F3E8E2] text-[#5C1D24] hover:bg-[#E8D5CB]'
                    }`}
                  >
                    <ShieldCheck className="w-4 h-4" />
                    Admin Login
                  </button>
                </>
              ) : isAdmin ? (
                <>
                  <button
                    onClick={() => navigateTo('admin-dashboard')}
                    className={`px-4 py-2 rounded-lg text-sm font-semibold inline-flex items-center gap-2 transition cursor-pointer ${
                      currentPage === 'admin-dashboard'
                        ? 'bg-[#5C1D24] text-white shadow'
                        : 'bg-[#F3E8E2] text-[#5C1D24] hover:bg-[#E8D5CB]'
                    }`}
                  >
                    <ShieldCheck className="w-4 h-4 text-[#B8860B]" />
                    Admin Dashboard
                  </button>
                  <button
                    onClick={handleLogout}
                    className="px-3.5 py-2 rounded-lg text-sm font-medium border border-[#D8CBBF] text-[#5C1D24] hover:bg-rose-50 inline-flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    Logout
                  </button>
                </>
              ) : (
                <>
                  <button
                    onClick={() => navigateTo('customer-dashboard')}
                    className={`px-4 py-2 rounded-lg text-sm font-semibold inline-flex items-center gap-2 transition cursor-pointer ${
                      currentPage === 'customer-dashboard'
                        ? 'bg-[#5C1D24] text-white shadow'
                        : 'bg-[#F3E8E2] text-[#5C1D24] hover:bg-[#E8D5CB]'
                    }`}
                  >
                    <User className="w-4 h-4" />
                    {userProfile?.full_name || sessionUser.email?.split('@')[0] || 'My Dashboard'}
                  </button>
                  <button
                    onClick={handleLogout}
                    className="px-3.5 py-2 rounded-lg text-sm font-medium border border-[#D8CBBF] text-[#5C1D24] hover:bg-rose-50 inline-flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    Logout
                  </button>
                </>
              )}
            </div>

            {/* Mobile Hamburger Toggle */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="xl:hidden p-2.5 rounded-lg text-[#5C1D24] hover:bg-[#F3E8E2] transition cursor-pointer"
              aria-label="Toggle Menu"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="xl:hidden bg-[#FAF7F2] border-t border-[#E6DCD2] px-4 pt-3 pb-6 space-y-2 shadow-lg">
            {[
              { id: 'home', label: 'Home' },
              { id: 'about', label: 'About' },
              { id: 'mehendi-gallery', label: 'Mehendi Gallery' },
              { id: 'makeup-gallery', label: 'Makeup Gallery' },
              { id: 'services', label: 'Services & Packages' },
              { id: 'booking', label: 'Book Enquiry' },
              { id: 'contact', label: 'Contact' }
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => navigateTo(item.id)}
                className={`block w-full text-left px-4 py-2.5 rounded-lg text-sm font-medium ${
                  currentPage === item.id
                    ? 'bg-[#5C1D24] text-white'
                    : 'text-[#3B3330] hover:bg-[#F3E8E2]'
                }`}
              >
                {item.label}
              </button>
            ))}

            <div className="pt-3 border-t border-[#E6DCD2] space-y-2">
              {!sessionUser ? (
                <>
                  <button
                    onClick={() => navigateTo('customer-login')}
                    className="block w-full text-center px-4 py-2.5 rounded-lg text-sm font-medium border border-[#5C1D24] text-[#5C1D24]"
                  >
                    Customer Login / Sign Up
                  </button>
                  <button
                    onClick={() => navigateTo('admin-login')}
                    className="block w-full text-center px-4 py-2.5 rounded-lg text-sm font-medium bg-[#F3E8E2] text-[#5C1D24]"
                  >
                    Admin Login
                  </button>
                </>
              ) : isAdmin ? (
                <>
                  <button
                    onClick={() => navigateTo('admin-dashboard')}
                    className="block w-full text-center px-4 py-2.5 rounded-lg text-sm font-semibold bg-[#5C1D24] text-white"
                  >
                    Admin Dashboard
                  </button>
                  <button
                    onClick={handleLogout}
                    className="block w-full text-center px-4 py-2.5 rounded-lg text-sm font-medium border border-[#D8CBBF] text-[#5C1D24]"
                  >
                    Logout
                  </button>
                </>
              ) : (
                <>
                  <button
                    onClick={() => navigateTo('customer-dashboard')}
                    className="block w-full text-center px-4 py-2.5 rounded-lg text-sm font-semibold bg-[#5C1D24] text-white"
                  >
                    {userProfile?.full_name || 'Customer Dashboard'}
                  </button>
                  <button
                    onClick={handleLogout}
                    className="block w-full text-center px-4 py-2.5 rounded-lg text-sm font-medium border border-[#D8CBBF] text-[#5C1D24]"
                  >
                    Logout
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Toast Notification Banner */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md animate-fade-in">
          <div
            className={`flex items-start gap-3 px-4 py-3.5 rounded-xl shadow-xl border ${
              toast.type === 'error'
                ? 'bg-rose-950 text-rose-50 border-rose-700'
                : toast.type === 'info'
                ? 'bg-[#231F20] text-[#FAF7F2] border-[#B8860B]'
                : 'bg-[#1D4031] text-emerald-50 border-emerald-600'
            }`}
          >
            {toast.type === 'error' ? (
              <AlertCircle className="w-5 h-5 text-rose-300 shrink-0 mt-0.5" />
            ) : toast.type === 'info' ? (
              <Info className="w-5 h-5 text-[#D4AF37] shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-emerald-300 shrink-0 mt-0.5" />
            )}
            <p className="text-sm font-medium leading-snug">{toast.message}</p>
            <button
              onClick={() => setToast(null)}
              className="text-white/70 hover:text-white ml-2 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Routed Page Content (All 13 Required Pages) */}
      <main className="flex-1">
        {currentPage === 'home' && (
          <HomePage
            businessSettings={businessSettings}
            services={services.filter((s) => s.is_active)}
            gallery={gallery.filter((g) => g.is_published)}
            navigateTo={navigateTo}
            isAdmin={isAdmin}
          />
        )}

        {currentPage === 'about' && (
          <AboutPage
            businessSettings={businessSettings}
            navigateTo={navigateTo}
            isAdmin={isAdmin}
          />
        )}

        {currentPage === 'mehendi-gallery' && (
          <GalleryPage
            category="Mehendi"
            title="Bridal & Festive Mehendi Gallery"
            subtitle="Intricate organic henna artistry curated for weddings, engagements, and celebrations."
            items={gallery.filter((g) => g.is_published && g.category === 'Mehendi')}
            navigateTo={navigateTo}
            isAdmin={isAdmin}
          />
        )}

        {currentPage === 'makeup-gallery' && (
          <GalleryPage
            category="Makeup"
            title="Bridal & Occasion Makeup Gallery"
            subtitle="Luminous, timeless bridal makeup transformations tailored to every skin tone and ceremony."
            items={gallery.filter((g) => g.is_published && g.category === 'Makeup')}
            navigateTo={navigateTo}
            isAdmin={isAdmin}
          />
        )}

        {currentPage === 'services' && (
          <ServicesPage
            services={services.filter((s) => s.is_active)}
            navigateTo={navigateTo}
            isAdmin={isAdmin}
          />
        )}

        {currentPage === 'booking' && (
          <BookingEnquiryPage
            services={services.filter((s) => s.is_active)}
            sessionUser={sessionUser}
            userProfile={userProfile}
            preselectedServiceId={preselectedServiceId}
            supabaseClient={supabaseClient}
            navigateTo={navigateTo}
            showToast={showToast}
            refreshAllData={refreshAllData}
          />
        )}

        {currentPage === 'contact' && (
          <ContactPage
            businessSettings={businessSettings}
            supabaseClient={supabaseClient}
            showToast={showToast}
            refreshAllData={refreshAllData}
          />
        )}

        {currentPage === 'customer-login' && (
          <CustomerLoginPage
            supabaseClient={supabaseClient}
            navigateTo={navigateTo}
            showToast={showToast}
            setSessionUser={setSessionUser}
            setUserProfile={setUserProfile}
          />
        )}

        {currentPage === 'customer-signup' && (
          <CustomerSignUpPage
            supabaseClient={supabaseClient}
            navigateTo={navigateTo}
            showToast={showToast}
            setSessionUser={setSessionUser}
            setUserProfile={setUserProfile}
          />
        )}

        {currentPage === 'forgot-password' && (
          <ForgotPasswordPage
            supabaseClient={supabaseClient}
            navigateTo={navigateTo}
            showToast={showToast}
          />
        )}

        {currentPage === 'customer-dashboard' && (
          <CustomerDashboardPage
            sessionUser={sessionUser}
            userProfile={userProfile}
            services={services.filter((s) => s.is_active)}
            bookings={bookings.filter((b) => !sessionUser || b.customer_id === sessionUser.id)}
            supabaseClient={supabaseClient}
            navigateTo={navigateTo}
            showToast={showToast}
            refreshAllData={refreshAllData}
            setUserProfile={setUserProfile}
            handleLogout={handleLogout}
          />
        )}

        {currentPage === 'admin-login' && (
          <AdminLoginPage
            supabaseClient={supabaseClient}
            navigateTo={navigateTo}
            showToast={showToast}
            setSessionUser={setSessionUser}
            setUserProfile={setUserProfile}
          />
        )}

        {currentPage === 'admin-dashboard' && (
          <AdminDashboardPage
            businessSettings={businessSettings}
            services={services}
            gallery={gallery}
            bookings={bookings}
            contactMessages={contactMessages}
            supabaseClient={supabaseClient}
            showToast={showToast}
            refreshAllData={refreshAllData}
            handleLogout={handleLogout}
            navigateTo={navigateTo}
          />
        )}
      </main>

      {/* Elegant Studio Footer */}
      <footer className="bg-[#231F20] text-[#E6DCD2] border-t border-[#B8860B]/30 mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10">
            <div>
              <div className="flex items-center gap-2.5 mb-4">
                <Sparkles className="w-5 h-5 text-[#D4AF37]" />
                <span
                  className="text-2xl font-bold text-[#FAF7F2]"
                  style={{ fontFamily: "'Cormorant Garamond', serif" }}
                >
                  {businessSettings.business_name || 'Rangrekha'}
                </span>
              </div>
              <p className="text-sm text-[#B8ABA0] leading-relaxed mb-4">
                Your Special Day, Our Beautiful Art. Dedicated bridal Mehendi & Makeup artistry studio management platform.
              </p>
              {businessSettings.artist_name && (
                <p className="text-xs text-[#D4AF37] font-medium">
                  Lead Artist: {businessSettings.artist_name}
                </p>
              )}
            </div>

            <div>
              <h4 className="text-sm font-semibold uppercase tracking-wider text-[#D4AF37] mb-4">
                Explore Studio
              </h4>
              <ul className="space-y-2.5 text-sm">
                {[
                  { id: 'home', label: 'Home' },
                  { id: 'about', label: 'About the Artist' },
                  { id: 'mehendi-gallery', label: 'Mehendi Gallery' },
                  { id: 'makeup-gallery', label: 'Makeup Gallery' },
                  { id: 'services', label: 'Services & Packages' },
                  { id: 'booking', label: 'Book an Enquiry' }
                ].map((link) => (
                  <li key={link.id}>
                    <button
                      onClick={() => navigateTo(link.id)}
                      className="text-[#CFC4BA] hover:text-[#D4AF37] transition cursor-pointer"
                    >
                      {link.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h4 className="text-sm font-semibold uppercase tracking-wider text-[#D4AF37] mb-4">
                Studio Contact
              </h4>
              <ul className="space-y-3 text-sm text-[#CFC4BA]">
                <li className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
                  <span>{businessSettings.address || 'Studio address not configured yet'}</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Phone className="w-4 h-4 text-[#D4AF37] shrink-0" />
                  <span>{businessSettings.phone || 'Phone number not configured yet'}</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Clock className="w-4 h-4 text-[#D4AF37] shrink-0" />
                  <span>{businessSettings.business_hours || 'Business hours not set yet'}</span>
                </li>
              </ul>
            </div>

            <div>
              <h4 className="text-sm font-semibold uppercase tracking-wider text-[#D4AF37] mb-4">
                Portals & Cloud Setup
              </h4>
              <div className="space-y-2.5">
                <button
                  onClick={() => navigateTo(sessionUser ? (isAdmin ? 'admin-dashboard' : 'customer-dashboard') : 'customer-login')}
                  className="w-full text-left px-3.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-sm text-[#FAF7F2] transition cursor-pointer"
                >
                  {sessionUser ? 'Open My Dashboard' : 'Customer Portal Login'}
                </button>
                <button
                  onClick={() => navigateTo(isAdmin ? 'admin-dashboard' : 'admin-login')}
                  className="w-full text-left px-3.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-sm text-[#FAF7F2] transition cursor-pointer"
                >
                  Admin Studio Portal
                </button>
                <button
                  onClick={() => setSetupModalOpen(true)}
                  className="w-full text-left px-3.5 py-2 rounded-lg border border-[#D4AF37]/40 text-xs text-[#D4AF37] hover:bg-[#D4AF37]/10 transition cursor-pointer"
                >
                  Configure Supabase & Copy SQL
                </button>
              </div>
            </div>
          </div>

          <div className="mt-10 pt-6 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#9E9187]">
            <p>© {new Date().getFullYear()} {businessSettings.business_name || 'Rangrekha'}. All rights reserved.</p>
            <p>Powered by Supabase Authentication, PostgreSQL & Cloud Storage</p>
          </div>
        </div>
      </footer>

      {/* Supabase Configuration & PostgreSQL RLS Schema Modal */}
      {setupModalOpen && (
        <SupabaseSetupModal
          currentUrl={supabaseUrl}
          currentKey={supabaseAnonKey}
          onSave={handleSaveSupabaseConfig}
          onClose={() => setSetupModalOpen(false)}
        />
      )}
    </div>
  );
}

/**
 * ============================================================================
 * 1. HOME PAGE
 * ============================================================================
 */
function HomePage({ businessSettings, services, gallery, navigateTo, isAdmin }) {
  return (
    <div>
      {/* Editorial Bridal Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-b from-[#F5ECE4] via-[#FAF7F2] to-[#FAF7F2] border-b border-[#E6DCD2]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#5C1D24]/10 border border-[#5C1D24]/20 text-[#5C1D24] text-xs font-semibold tracking-wider uppercase">
                <Sparkles className="w-3.5 h-3.5 text-[#B8860B]" />
                Bridal Mehendi & Makeup Studio
              </div>

              <h1
                className="text-4xl sm:text-5xl lg:text-6xl font-bold text-[#231F20] leading-[1.1]"
                style={{ fontFamily: "'Cormorant Garamond', serif" }}
              >
                {businessSettings.business_name || 'Rangrekha'}
                <span className="block text-[#5C1D24] italic font-semibold mt-2">
                  Your Special Day, Our Beautiful Art.
                </span>
              </h1>

              <p className="text-base sm:text-lg text-[#574D47] max-w-2xl leading-relaxed">
                {businessSettings.artist_bio
                  ? businessSettings.artist_bio
                  : 'Welcome to our bridal artistry studio. Explore our curated Mehendi and bridal makeup services, browse portfolio work, and manage your bridal appointment enquiries effortlessly.'}
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  onClick={() => navigateTo('booking')}
                  className="px-7 py-3.5 rounded-xl bg-[#5C1D24] hover:bg-[#47151B] text-[#FAF7F2] font-semibold text-sm shadow-lg shadow-[#5C1D24]/20 inline-flex items-center gap-2 transition cursor-pointer"
                >
                  <Calendar className="w-4 h-4 text-[#E6C86E]" />
                  Submit Booking Enquiry
                </button>
                <button
                  onClick={() => navigateTo('services')}
                  className="px-7 py-3.5 rounded-xl bg-white hover:bg-[#F3E8E2] text-[#5C1D24] border border-[#D8CBBF] font-semibold text-sm inline-flex items-center gap-2 transition cursor-pointer"
                >
                  Explore Services & Packages
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              {/* Studio Info Strip (Only displays configured business data) */}
              <div className="pt-6 border-t border-[#E6DCD2] grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                <div className="flex items-start gap-2.5">
                  <Award className="w-4 h-4 text-[#B8860B] shrink-0 mt-1" />
                  <div>
                    <span className="block text-xs uppercase tracking-wider text-[#8C6D46]">Lead Artist</span>
                    <span className="font-medium text-[#231F20]">
                      {businessSettings.artist_name || 'Awaiting studio setup'}
                    </span>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-[#B8860B] shrink-0 mt-1" />
                  <div>
                    <span className="block text-xs uppercase tracking-wider text-[#8C6D46]">Studio Location</span>
                    <span className="font-medium text-[#231F20]">
                      {businessSettings.address || 'Awaiting studio address'}
                    </span>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <Clock className="w-4 h-4 text-[#B8860B] shrink-0 mt-1" />
                  <div>
                    <span className="block text-xs uppercase tracking-wider text-[#8C6D46]">Studio Hours</span>
                    <span className="font-medium text-[#231F20]">
                      {businessSettings.business_hours || 'By Appointment'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Ornamental Feature Frame */}
            <div className="lg:col-span-5">
              <div className="relative rounded-2xl bg-gradient-to-br from-[#5C1D24] to-[#3A1015] p-8 sm:p-10 text-[#FAF7F2] shadow-2xl border border-[#D4AF37]/40">
                <div className="border border-[#D4AF37]/40 rounded-xl p-6 sm:p-8 space-y-6">
                  <div className="w-12 h-12 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/50 flex items-center justify-center">
                    <Heart className="w-6 h-6 text-[#E6C86E]" />
                  </div>
                  <h2
                    className="text-3xl font-bold leading-snug"
                    style={{ fontFamily: "'Cormorant Garamond', serif" }}
                  >
                    Bespoke Bridal Artistry & Seamless Booking
                  </h2>
                  <ul className="space-y-3 text-sm text-[#EADFD7]">
                    <li className="flex items-center gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-[#E6C86E] shrink-0" />
                      Custom Bridal & Festive Mehendi Designs
                    </li>
                    <li className="flex items-center gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-[#E6C86E] shrink-0" />
                      HD & Airbrush Bridal Makeup Services
                    </li>
                    <li className="flex items-center gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-[#E6C86E] shrink-0" />
                      Real-Time Enquiry Tracking in Customer Portal
                    </li>
                  </ul>
                  <div className="pt-2 flex flex-wrap gap-3">
                    <button
                      onClick={() => navigateTo('mehendi-gallery')}
                      className="text-xs font-semibold uppercase tracking-wider px-4 py-2.5 rounded-lg bg-[#D4AF37] text-[#231F20] hover:bg-[#E2BE48] transition cursor-pointer"
                    >
                      Mehendi Portfolio
                    </button>
                    <button
                      onClick={() => navigateTo('makeup-gallery')}
                      className="text-xs font-semibold uppercase tracking-wider px-4 py-2.5 rounded-lg bg-white/10 text-white hover:bg-white/20 transition cursor-pointer"
                    >
                      Makeup Portfolio
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Featured Services Section (Live Data or Clean Empty State) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between mb-10 gap-4">
          <div>
            <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8C6D46]">
              Curated Offerings
            </span>
            <h2
              className="text-3xl sm:text-4xl font-bold text-[#231F20] mt-1"
              style={{ fontFamily: "'Cormorant Garamond', serif" }}
            >
              Services & Bridal Packages
            </h2>
          </div>
          <button
            onClick={() => navigateTo('services')}
            className="text-sm font-semibold text-[#5C1D24] hover:underline inline-flex items-center gap-1.5 cursor-pointer"
          >
            View All Services <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {services.length === 0 ? (
          <EmptyStateCard
            icon={Layers}
            title="No Services Published Yet"
            description="The studio administrator has not published Mehendi or Makeup service packages yet. Once added in the Admin Dashboard, they will appear here automatically."
            actionLabel={isAdmin ? 'Add Services in Admin Dashboard' : 'Submit General Booking Enquiry'}
            onAction={() => navigateTo(isAdmin ? 'admin-dashboard' : 'booking')}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {services.slice(0, 6).map((service) => (
              <ServiceCard key={service.id} service={service} navigateTo={navigateTo} />
            ))}
          </div>
        )}
      </section>

      {/* Featured Portfolio Preview (Live Data or Clean Empty State) */}
      <section className="bg-[#F3E8E2]/60 border-y border-[#E6DCD2] py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between mb-10 gap-4">
            <div>
              <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8C6D46]">
                Portfolio Showcase
              </span>
              <h2
                className="text-3xl sm:text-4xl font-bold text-[#231F20] mt-1"
                style={{ fontFamily: "'Cormorant Garamond', serif" }}
              >
                Recent Mehendi & Makeup Work
              </h2>
            </div>
            <div className="flex gap-4">
              <button
                onClick={() => navigateTo('mehendi-gallery')}
                className="text-sm font-semibold text-[#5C1D24] hover:underline cursor-pointer"
              >
                Mehendi Gallery →
              </button>
              <button
                onClick={() => navigateTo('makeup-gallery')}
                className="text-sm font-semibold text-[#5C1D24] hover:underline cursor-pointer"
              >
                Makeup Gallery →
              </button>
            </div>
          </div>

          {gallery.length === 0 ? (
            <EmptyStateCard
              icon={ImageIcon}
              title="Portfolio Awaiting Real Studio Photographs"
              description="No photographs have been uploaded yet. The studio artist can upload real Mehendi and Makeup portfolio photographs directly from the Admin Dashboard."
              actionLabel={isAdmin ? 'Upload Photos in Admin Dashboard' : 'Contact Studio for Portfolio'}
              onAction={() => navigateTo(isAdmin ? 'admin-dashboard' : 'contact')}
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {gallery.slice(0, 4).map((item) => (
                <div
                  key={item.id}
                  onClick={() =>
                    navigateTo(item.category === 'Mehendi' ? 'mehendi-gallery' : 'makeup-gallery')
                  }
                  className="group bg-white rounded-2xl overflow-hidden border border-[#E6DCD2] shadow-sm hover:shadow-md transition cursor-pointer"
                >
                  <div className="aspect-[4/5] bg-[#EDE3DA] overflow-hidden relative">
                    <img
                      src={item.image_url}
                      alt={item.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                    />
                    <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#231F20]/80 text-[#FAF7F2]">
                      {item.category}
                    </span>
                  </div>
                  <div className="p-4">
                    <h3 className="font-semibold text-[#231F20] truncate">{item.title}</h3>
                    {item.description && (
                      <p className="text-xs text-[#6B5F58] line-clamp-2 mt-1">{item.description}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

/**
 * ============================================================================
 * 2. ABOUT THE ARTIST PAGE
 * ============================================================================
 */
function AboutPage({ businessSettings, navigateTo, isAdmin }) {
  const hasArtistDetails = Boolean(
    businessSettings.artist_name || businessSettings.artist_bio || businessSettings.address
  );

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
      <div className="text-center max-w-2xl mx-auto mb-12">
        <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8C6D46]">
          Studio Story & Artistry
        </span>
        <h1
          className="text-4xl sm:text-5xl font-bold text-[#231F20] mt-2"
          style={{ fontFamily: "'Cormorant Garamond', serif" }}
        >
          About {businessSettings.business_name || 'Rangrekha'}
        </h1>
        <p className="text-sm text-[#6B5F58] mt-3">
          Your Special Day, Our Beautiful Art.
        </p>
      </div>

      {!hasArtistDetails ? (
        <EmptyStateCard
          icon={Sparkles}
          title="Artist Profile & Studio Story Not Configured Yet"
          description="The studio administrator can add the lead artist's name, biography, studio address, and operating hours from the Business Profile tab in the Admin Dashboard."
          actionLabel={isAdmin ? 'Configure Business Profile' : 'View Services & Packages'}
          onAction={() => navigateTo(isAdmin ? 'admin-dashboard' : 'services')}
        />
      ) : (
        <div className="bg-white rounded-2xl border border-[#E6DCD2] p-8 sm:p-12 shadow-sm space-y-8">
          <div className="border-b border-[#E6DCD2] pb-6">
            <span className="text-xs uppercase tracking-widest text-[#8C6D46] font-semibold">
              Lead Bridal Mehendi & Makeup Artist
            </span>
            <h2
              className="text-3xl font-bold text-[#5C1D24] mt-1"
              style={{ fontFamily: "'Cormorant Garamond', serif" }}
            >
              {businessSettings.artist_name || 'Studio Lead Artist'}
            </h2>
          </div>

          <div className="prose max-w-none text-[#3B3330] leading-relaxed whitespace-pre-line">
            {businessSettings.artist_bio || 'Artist biography details will appear here once updated by the studio administrator.'}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-6 border-t border-[#E6DCD2]">
            <div className="bg-[#FAF7F2] p-5 rounded-xl border border-[#E6DCD2]">
              <h3 className="text-sm font-semibold text-[#5C1D24] mb-2 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#B8860B]" /> Studio Address
              </h3>
              <p className="text-sm text-[#4A413C]">
                {businessSettings.address || 'Address not provided yet'}
              </p>
            </div>
            <div className="bg-[#FAF7F2] p-5 rounded-xl border border-[#E6DCD2]">
              <h3 className="text-sm font-semibold text-[#5C1D24] mb-2 flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#B8860B]" /> Operating Hours
              </h3>
              <p className="text-sm text-[#4A413C]">
                {businessSettings.business_hours || 'Operating hours not provided yet'}
              </p>
            </div>
          </div>

          <div className="pt-4 flex flex-wrap gap-4">
            <button
              onClick={() => navigateTo('booking')}
              className="px-6 py-3 rounded-xl bg-[#5C1D24] text-white text-sm font-semibold hover:bg-[#47151B] transition cursor-pointer"
            >
              Book a Consultation / Enquiry
            </button>
            <button
              onClick={() => navigateTo('services')}
              className="px-6 py-3 rounded-xl border border-[#D8CBBF] text-[#5C1D24] text-sm font-semibold hover:bg-[#F3E8E2] transition cursor-pointer"
            >
              Explore Services
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * ============================================================================
 * 3 & 4. MEHENDI GALLERY & MAKEUP GALLERY PAGES
 * ============================================================================
 */
function GalleryPage({ category, title, subtitle, items, navigateTo, isAdmin }) {
  const [selectedItem, setSelectedItem] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');

  const filteredItems = useMemo(() => {
    if (!searchQuery.trim()) return items;
    const q = searchQuery.toLowerCase();
    return items.filter(
      (item) =>
        item.title?.toLowerCase().includes(q) ||
        item.description?.toLowerCase().includes(q)
    );
  }, [items, searchQuery]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
        <div>
          <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8C6D46]">
            {category} Portfolio
          </span>
          <h1
            className="text-4xl font-bold text-[#231F20] mt-1"
            style={{ fontFamily: "'Cormorant Garamond', serif" }}
          >
            {title}
          </h1>
          <p className="text-sm text-[#6B5F58] mt-2 max-w-2xl">{subtitle}</p>
        </div>

        {items.length > 0 && (
          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-[#8C6D46] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${category} designs...`}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-[#D8CBBF] text-sm focus:outline-none focus:border-[#5C1D24]"
            />
          </div>
        )}
      </div>

      {items.length === 0 ? (
        <EmptyStateCard
          icon={ImageIcon}
          title={`No ${category} Photographs Published Yet`}
          description={`The studio artist has not uploaded ${category} portfolio images yet. Authentic client and bridal portfolio uploads will appear here once published from the Admin Dashboard.`}
          actionLabel={isAdmin ? 'Upload Gallery Photos' : 'Submit Booking Enquiry'}
          onAction={() => navigateTo(isAdmin ? 'admin-dashboard' : 'booking')}
        />
      ) : filteredItems.length === 0 ? (
        <div className="text-center py-12 bg-white rounded-2xl border border-[#E6DCD2]">
          <p className="text-sm text-[#6B5F58]">No {category} items match "{searchQuery}".</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
          {filteredItems.map((item) => (
            <div
              key={item.id}
              onClick={() => setSelectedItem(item)}
              className="group bg-white rounded-2xl overflow-hidden border border-[#E6DCD2] shadow-sm hover:shadow-lg transition cursor-pointer"
            >
              <div className="aspect-[4/5] bg-[#EDE3DA] overflow-hidden relative">
                <img
                  src={item.image_url}
                  alt={item.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                />
              </div>
              <div className="p-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold text-lg text-[#231F20]">{item.title}</h3>
                  <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#F3E8E2] text-[#5C1D24]">
                    {item.category}
                  </span>
                </div>
                {item.description && (
                  <p className="text-sm text-[#6B5F58] mt-2 line-clamp-2">{item.description}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Lightbox Modal */}
      {selectedItem && (
        <div
          onClick={() => setSelectedItem(null)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-3xl w-full overflow-hidden shadow-2xl"
          >
            <div className="relative bg-[#1A1617] max-h-[70vh] flex items-center justify-center">
              <img
                src={selectedItem.image_url}
                alt={selectedItem.title}
                className="max-h-[70vh] w-auto object-contain"
              />
              <button
                onClick={() => setSelectedItem(null)}
                className="absolute top-4 right-4 p-2 rounded-full bg-black/60 text-white hover:bg-black cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-[#8C6D46]">
                  {selectedItem.category} Portfolio
                </span>
                <h3 className="text-xl font-bold text-[#231F20]">{selectedItem.title}</h3>
                {selectedItem.description && (
                  <p className="text-sm text-[#574D47] mt-1">{selectedItem.description}</p>
                )}
              </div>
              <button
                onClick={() => {
                  setSelectedItem(null);
                  navigateTo('booking');
                }}
                className="px-5 py-2.5 rounded-xl bg-[#5C1D24] text-white text-sm font-semibold hover:bg-[#47151B] shrink-0 cursor-pointer"
              >
                Enquire About This Style
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * ============================================================================
 * 5. SERVICES & PACKAGES PAGE
 * ============================================================================
 */
function ServicesPage({ services, navigateTo, isAdmin }) {
  const [categoryFilter, setCategoryFilter] = useState('All');

  const filteredServices = useMemo(() => {
    if (categoryFilter === 'All') return services;
    return services.filter((s) => s.category === categoryFilter);
  }, [services, categoryFilter]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
        <div>
          <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8C6D46]">
            Bridal & Festive Menu
          </span>
          <h1
            className="text-4xl font-bold text-[#231F20] mt-1"
            style={{ fontFamily: "'Cormorant Garamond', serif" }}
          >
            Services & Bridal Packages
          </h1>
          <p className="text-sm text-[#6B5F58] mt-2">
            Select a Mehendi, Makeup, or Bridal Package to submit an availability enquiry.
          </p>
        </div>

        {services.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {['All', 'Mehendi', 'Makeup', 'Bridal Package'].map((cat) => (
              <button
                key={cat}
                onClick={() => setCategoryFilter(cat)}
                className={`px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-[#5C1D24] text-white'
                    : 'bg-white border border-[#D8CBBF] text-[#3B3330] hover:bg-[#F3E8E2]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {services.length === 0 ? (
        <EmptyStateCard
          icon={Layers}
          title="No Services or Packages Listed Yet"
          description="Service titles, durations, descriptions, and real pricing have not been published yet. Once the studio administrator creates services in the Admin Dashboard, customers can browse and book them here."
          actionLabel={isAdmin ? 'Add Services in Admin Dashboard' : 'Submit Custom Booking Enquiry'}
          onAction={() => navigateTo(isAdmin ? 'admin-dashboard' : 'booking')}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredServices.map((service) => (
            <ServiceCard key={service.id} service={service} navigateTo={navigateTo} />
          ))}
        </div>
      )}
    </div>
  );
}

function ServiceCard({ service, navigateTo }) {
  return (
    <div className="bg-white rounded-2xl border border-[#E6DCD2] p-6 shadow-sm hover:shadow-md transition flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-[#F3E8E2] text-[#5C1D24]">
            {service.category}
          </span>
          {service.duration && (
            <span className="text-xs text-[#6B5F58] inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-[#B8860B]" />
              {service.duration}
            </span>
          )}
        </div>

        <h3
          className="text-2xl font-bold text-[#231F20]"
          style={{ fontFamily: "'Cormorant Garamond', serif" }}
        >
          {service.title}
        </h3>

        {service.price !== null && service.price !== undefined && service.price !== '' && (
          <p className="text-lg font-bold text-[#5C1D24] mt-2">
            ₹{Number(service.price).toLocaleString('en-IN')}
          </p>
        )}

        <p className="text-sm text-[#574D47] mt-3 leading-relaxed">
          {service.description || 'Custom consultation and bridal artistry tailored to your ceremony.'}
        </p>
      </div>

      <div className="pt-6 mt-6 border-t border-[#F0E7DF]">
        <button
          onClick={() => navigateTo('booking', { serviceId: service.id })}
          className="w-full py-2.5 px-4 rounded-xl bg-[#5C1D24] hover:bg-[#47151B] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition cursor-pointer"
        >
          <Calendar className="w-4 h-4 text-[#E6C86E]" />
          Enquire Now
        </button>
      </div>
    </div>
  );
}

/**
 * ============================================================================
 * 6. BOOKING ENQUIRY PAGE
 * ============================================================================
 */
function BookingEnquiryPage({
  services,
  sessionUser,
  userProfile,
  preselectedServiceId,
  supabaseClient,
  navigateTo,
  showToast,
  refreshAllData
}) {
  const [form, setForm] = useState({
    customer_name: userProfile?.full_name || '',
    mobile_number: userProfile?.mobile_number || '',
    email: sessionUser?.email || '',
    service_id: preselectedServiceId || '',
    event_type: 'Bridal Wedding',
    event_date: '',
    event_location: '',
    preferred_time: '',
    additional_requirements: ''
  });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setForm((prev) => ({
      ...prev,
      customer_name: prev.customer_name || userProfile?.full_name || '',
      mobile_number: prev.mobile_number || userProfile?.mobile_number || '',
      email: prev.email || sessionUser?.email || '',
      service_id: preselectedServiceId || prev.service_id
    }));
  }, [userProfile, sessionUser, preselectedServiceId]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!sessionUser) {
      showToast('Please log in or create a customer account to submit a booking enquiry.', 'info');
      navigateTo('customer-login');
      return;
    }

    if (!form.customer_name || !form.mobile_number || !form.email || !form.event_date || !form.event_location) {
      showToast('Please complete all required booking fields.', 'error');
      return;
    }

    if (!supabaseClient && import.meta.env.PROD) {
      showToast('Live Supabase connection is required to submit booking enquiries. Please try again later.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        customer_id: sessionUser.id,
        customer_name: form.customer_name.trim(),
        mobile_number: form.mobile_number.trim(),
        email: form.email.trim(),
        service_id: form.service_id || null,
        event_type: form.event_type,
        event_date: form.event_date,
        event_location: form.event_location.trim(),
        preferred_time: form.preferred_time.trim(),
        additional_requirements: form.additional_requirements.trim(),
        status: 'New' // Strictly starts as 'New' enquiry, never auto-confirmed
      };

      if (supabaseClient) {
        const { error } = await supabaseClient.from('bookings').insert([payload]);
        if (error) throw error;
      } else {
        const existing = JSON.parse(localStorage.getItem('bg_sb_bookings') || '[]');
        const matchedService = services.find((s) => s.id === payload.service_id);
        existing.unshift({
          ...payload,
          id: crypto.randomUUID(),
          created_at: new Date().toISOString(),
          services: matchedService ? { title: matchedService.title, category: matchedService.category } : null
        });
        localStorage.setItem('bg_sb_bookings', JSON.stringify(existing));
      }

      await refreshAllData();
      showToast('Booking enquiry submitted! Track its status in your Customer Dashboard.', 'success');
      navigateTo('customer-dashboard');
    } catch (err) {
      showToast(err.message || 'Failed to submit booking enquiry.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
      <div className="text-center mb-10">
        <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8C6D46]">
          Reserve Your Date
        </span>
        <h1
          className="text-4xl font-bold text-[#231F20] mt-1"
          style={{ fontFamily: "'Cormorant Garamond', serif" }}
        >
          Bridal Booking Enquiry
        </h1>
        <p className="text-sm text-[#6B5F58] mt-2">
          Submit your event details below. Our studio reviews every enquiry before confirming availability.
        </p>
      </div>

      {!sessionUser && (
        <div className="mb-8 p-5 rounded-2xl bg-[#F3E8E2] border border-[#D8CBBF] flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Lock className="w-5 h-5 text-[#5C1D24] shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-[#231F20]">Customer Account Required</h3>
              <p className="text-xs text-[#574D47] mt-0.5">
                Log in or sign up so your enquiry is securely linked to your personal dashboard.
              </p>
            </div>
          </div>
          <div className="flex gap-2 shrink-0">
            <button
              onClick={() => navigateTo('customer-login')}
              className="px-4 py-2 rounded-lg bg-[#5C1D24] text-white text-xs font-semibold cursor-pointer"
            >
              Login
            </button>
            <button
              onClick={() => navigateTo('customer-signup')}
              className="px-4 py-2 rounded-lg bg-white border border-[#5C1D24] text-[#5C1D24] text-xs font-semibold cursor-pointer"
            >
              Sign Up
            </button>
          </div>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl border border-[#E6DCD2] p-6 sm:p-10 shadow-sm space-y-6"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-2">
              Customer Name *
            </label>
            <input
              type="text"
              required
              value={form.customer_name}
              onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
              placeholder="Enter full name"
              className="w-full px-4 py-3 rounded-xl border border-[#D8CBBF] text-sm focus:outline-none focus:border-[#5C1D24]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-2">
              Mobile Number *
            </label>
            <input
              type="tel"
              required
              value={form.mobile_number}
              onChange={(e) => setForm({ ...form, mobile_number: e.target.value })}
              placeholder="Enter mobile number"
              className="w-full px-4 py-3 rounded-xl border border-[#D8CBBF] text-sm focus:outline-none focus:border-[#5C1D24]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-2">
              Email Address *
            </label>
            <input
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="Enter email address"
              className="w-full px-4 py-3 rounded-xl border border-[#D8CBBF] text-sm focus:outline-none focus:border-[#5C1D24]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-2">
              Select Service
            </label>
            <select
              value={form.service_id}
              onChange={(e) => setForm({ ...form, service_id: e.target.value })}
              className="w-full px-4 py-3 rounded-xl border border-[#D8CBBF] text-sm bg-white focus:outline-none focus:border-[#5C1D24]"
            >
              <option value="">
                {services.length === 0 ? 'General / Custom Bridal Consultation' : '-- Choose a Service --'}
              </option>
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} ({s.category}) {s.price ? `- ₹${s.price}` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-2">
              Event Type *
            </label>
            <select
              value={form.event_type}
              onChange={(e) => setForm({ ...form, event_type: e.target.value })}
              className="w-full px-4 py-3 rounded-xl border border-[#D8CBBF] text-sm bg-white focus:outline-none focus:border-[#5C1D24]"
            >
              <option value="Bridal Wedding">Bridal Wedding</option>
              <option value="Engagement / Roka">Engagement / Roka</option>
              <option value="Mehendi Ceremony">Mehendi Ceremony</option>
              <option value="Sangeet / Reception">Sangeet / Reception</option>
              <option value="Party / Guest Artistry">Party / Guest Artistry</option>
              <option value="Other Celebration">Other Celebration</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-2">
              Event Date *
            </label>
            <input
              type="date"
              required
              value={form.event_date}
              onChange={(e) => setForm({ ...form, event_date: e.target.value })}
              className="w-full px-4 py-3 rounded-xl border border-[#D8CBBF] text-sm focus:outline-none focus:border-[#5C1D24]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-2">
              Event Location / Venue *
            </label>
            <input
              type="text"
              required
              value={form.event_location}
              onChange={(e) => setForm({ ...form, event_location: e.target.value })}
              placeholder="City, Hotel, or Venue address"
              className="w-full px-4 py-3 rounded-xl border border-[#D8CBBF] text-sm focus:outline-none focus:border-[#5C1D24]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-2">
              Preferred Time
            </label>
            <input
              type="text"
              value={form.preferred_time}
              onChange={(e) => setForm({ ...form, preferred_time: e.target.value })}
              placeholder="e.g., Morning 8:00 AM or Afternoon"
              className="w-full px-4 py-3 rounded-xl border border-[#D8CBBF] text-sm focus:outline-none focus:border-[#5C1D24]"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-2">
            Additional Requirements
          </label>
          <textarea
            rows={4}
            value={form.additional_requirements}
            onChange={(e) => setForm({ ...form, additional_requirements: e.target.value })}
            placeholder="Share design preferences, number of family members, skin sensitivities, or special notes..."
            className="w-full px-4 py-3 rounded-xl border border-[#D8CBBF] text-sm focus:outline-none focus:border-[#5C1D24]"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3.5 px-6 rounded-xl bg-[#5C1D24] hover:bg-[#47151B] disabled:opacity-60 text-white font-semibold text-sm shadow-lg transition cursor-pointer"
        >
          {submitting ? 'Submitting Enquiry...' : 'Submit Enquiry'}
        </button>
      </form>
    </div>
  );
}

/**
 * ============================================================================
 * 7. CONTACT PAGE
 * ============================================================================
 */
function ContactPage({ businessSettings, supabaseClient, showToast, refreshAllData }) {
  const [form, setForm] = useState({ name: '', email: '', mobile_number: '', message: '' });
  const [sending, setSending] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name || !form.email || !form.message) {
      showToast('Please fill in your name, email, and message.', 'error');
      return;
    }
    if (!supabaseClient && import.meta.env.PROD) {
      showToast('Live Supabase connection is required to send messages. Please try again later.', 'error');
      return;
    }

    setSending(true);
    try {
      const payload = {
        name: form.name.trim(),
        email: form.email.trim(),
        mobile_number: form.mobile_number.trim(),
        message: form.message.trim(),
        is_read: false
      };

      if (supabaseClient) {
        const { error } = await supabaseClient.from('contact_messages').insert([payload]);
        if (error) throw error;
      } else {
        const list = JSON.parse(localStorage.getItem('bg_sb_messages') || '[]');
        list.unshift({ ...payload, id: crypto.randomUUID(), created_at: new Date().toISOString() });
        localStorage.setItem('bg_sb_messages', JSON.stringify(list));
      }

      await refreshAllData();
      setForm({ name: '', email: '', mobile_number: '', message: '' });
      showToast('Your message has been sent to the studio!', 'success');
    } catch (err) {
      showToast(err.message || 'Unable to send message.', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
      <div className="text-center max-w-2xl mx-auto mb-12">
        <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8C6D46]">
          Get in Touch
        </span>
        <h1
          className="text-4xl font-bold text-[#231F20] mt-1"
          style={{ fontFamily: "'Cormorant Garamond', serif" }}
        >
          Contact {businessSettings.business_name || 'Rangrekha'}
        </h1>
        <p className="text-sm text-[#6B5F58] mt-2">
          Have a question about bridal packages, travel availability, or custom Mehendi designs? Reach out below.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Studio Details Column */}
        <div className="lg:col-span-5 bg-[#231F20] text-[#FAF7F2] rounded-2xl p-8 space-y-6">
          <h2
            className="text-2xl font-bold text-[#E6C86E]"
            style={{ fontFamily: "'Cormorant Garamond', serif" }}
          >
            Studio Information
          </h2>

          <div className="space-y-4 text-sm">
            <div className="flex items-start gap-3">
              <Phone className="w-4 h-4 text-[#D4AF37] shrink-0 mt-1" />
              <div>
                <span className="block text-xs text-[#A89B91]">Phone</span>
                <span>{businessSettings.phone || 'Not configured yet'}</span>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <MessageCircle className="w-4 h-4 text-[#D4AF37] shrink-0 mt-1" />
              <div>
                <span className="block text-xs text-[#A89B91]">WhatsApp</span>
                <span>{businessSettings.whatsapp || 'Not configured yet'}</span>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Instagram className="w-4 h-4 text-[#D4AF37] shrink-0 mt-1" />
              <div>
                <span className="block text-xs text-[#A89B91]">Instagram</span>
                <span>{businessSettings.instagram || 'Not configured yet'}</span>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <MapPin className="w-4 h-4 text-[#D4AF37] shrink-0 mt-1" />
              <div>
                <span className="block text-xs text-[#A89B91]">Studio Address</span>
                <span>{businessSettings.address || 'Not configured yet'}</span>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Clock className="w-4 h-4 text-[#D4AF37] shrink-0 mt-1" />
              <div>
                <span className="block text-xs text-[#A89B91]">Business Hours</span>
                <span>{businessSettings.business_hours || 'Not configured yet'}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Contact Form Column */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 bg-white rounded-2xl border border-[#E6DCD2] p-8 shadow-sm space-y-5"
        >
          <h2
            className="text-2xl font-bold text-[#231F20]"
            style={{ fontFamily: "'Cormorant Garamond', serif" }}
          >
            Send a Direct Message
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1.5">
                Your Name *
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Enter your name"
                className="w-full px-4 py-3 rounded-xl border border-[#D8CBBF] text-sm focus:outline-none focus:border-[#5C1D24]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1.5">
                Mobile Number
              </label>
              <input
                type="tel"
                value={form.mobile_number}
                onChange={(e) => setForm({ ...form, mobile_number: e.target.value })}
                placeholder="Enter mobile number"
                className="w-full px-4 py-3 rounded-xl border border-[#D8CBBF] text-sm focus:outline-none focus:border-[#5C1D24]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1.5">
              Email Address *
            </label>
            <input
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="Enter email address"
              className="w-full px-4 py-3 rounded-xl border border-[#D8CBBF] text-sm focus:outline-none focus:border-[#5C1D24]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1.5">
              Message *
            </label>
            <textarea
              rows={4}
              required
              value={form.message}
              onChange={(e) => setForm({ ...form, message: e.target.value })}
              placeholder="Write your question or enquiry..."
              className="w-full px-4 py-3 rounded-xl border border-[#D8CBBF] text-sm focus:outline-none focus:border-[#5C1D24]"
            />
          </div>

          <button
            type="submit"
            disabled={sending}
            className="px-7 py-3 rounded-xl bg-[#5C1D24] hover:bg-[#47151B] text-white text-sm font-semibold transition cursor-pointer"
          >
            {sending ? 'Sending...' : 'Send Message'}
          </button>
        </form>
      </div>
    </div>
  );
}

/**
 * ============================================================================
 * 8. CUSTOMER LOGIN PAGE
 * ============================================================================
 */
function CustomerLoginPage({ supabaseClient, navigateTo, showToast, setSessionUser, setUserProfile }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e) => {
    e.preventDefault();
    if (!supabaseClient && import.meta.env.PROD) {
      showToast('Live Supabase connection is required for customer login. Connect your database in DB Setup & SQL.', 'error');
      return;
    }
    setLoading(true);
    try {
      if (supabaseClient) {
        const { data, error } = await supabaseClient.auth.signInWithPassword({
          email: email.trim(),
          password
        });
        if (error) throw error;

        const { data: profile } = await supabaseClient
          .from('profiles')
          .select('*')
          .eq('id', data.user.id)
          .single();

        if (profile?.role === 'admin') {
          showToast('Welcome back, Studio Administrator!', 'success');
          navigateTo('admin-dashboard');
        } else {
          showToast('Welcome back to Rangrekha!', 'success');
          navigateTo('customer-dashboard');
        }
      } else {
        // Sandbox Mode Customer Login
        const users = JSON.parse(localStorage.getItem('bg_sb_users') || '[]');
        const found = users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase() && u.password === password);
        if (!found) {
          throw new Error('No sandbox customer account found with those credentials. Please Sign Up first or connect Supabase.');
        }
        setSessionUser({ id: found.id, email: found.email });
        setUserProfile({ id: found.id, full_name: found.full_name, mobile_number: found.mobile_number, role: 'customer' });
        showToast('Logged in (Local Sandbox Mode)!', 'success');
        navigateTo('customer-dashboard');
      }
    } catch (err) {
      showToast(err.message || 'Login failed.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-16">
      <div className="bg-white rounded-2xl border border-[#E6DCD2] p-8 shadow-sm">
        <div className="text-center mb-7">
          <div className="w-12 h-12 rounded-full bg-[#F3E8E2] text-[#5C1D24] flex items-center justify-center mx-auto mb-3">
            <User className="w-6 h-6" />
          </div>
          <h1
            className="text-3xl font-bold text-[#231F20]"
            style={{ fontFamily: "'Cormorant Garamond', serif" }}
          >
            Customer Login
          </h1>
          <p className="text-xs text-[#6B5F58] mt-1">
            Access your profile, submit enquiries, and track booking status
          </p>
        </div>

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1.5">
              Email Address
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full px-4 py-3 rounded-xl border border-[#D8CBBF] text-sm focus:outline-none focus:border-[#5C1D24]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C]">
                Password
              </label>
              <button
                type="button"
                onClick={() => navigateTo('forgot-password')}
                className="text-xs text-[#5C1D24] hover:underline font-medium cursor-pointer"
              >
                Forgot Password?
              </button>
            </div>
            <div className="relative">
              <input
                type={showPwd ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full px-4 py-3 rounded-xl border border-[#D8CBBF] text-sm focus:outline-none focus:border-[#5C1D24]"
              />
              <button
                type="button"
                onClick={() => setShowPwd(!showPwd)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#8C6D46] cursor-pointer"
              >
                {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-[#5C1D24] hover:bg-[#47151B] text-white font-semibold text-sm transition cursor-pointer"
          >
            {loading ? 'Signing In...' : 'Login'}
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-[#E6DCD2] text-center text-xs text-[#6B5F58]">
          New to Rangrekha?{' '}
          <button
            onClick={() => navigateTo('customer-signup')}
            className="text-[#5C1D24] font-semibold hover:underline cursor-pointer"
          >
            Create a Customer Account
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * ============================================================================
 * 9. CUSTOMER SIGN UP PAGE (Strictly enforces role = 'customer')
 * ============================================================================
 */
function CustomerSignUpPage({ supabaseClient, navigateTo, showToast, setSessionUser, setUserProfile }) {
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    mobile_number: '',
    password: '',
    confirm_password: ''
  });
  const [loading, setLoading] = useState(false);

  const handleSignUp = async (e) => {
    e.preventDefault();
    if (!supabaseClient && import.meta.env.PROD) {
      showToast('Live Supabase connection is required for customer registration. Connect your database in DB Setup & SQL.', 'error');
      return;
    }
    if (form.password !== form.confirm_password) {
      showToast('Passwords do not match.', 'error');
      return;
    }
    if (form.password.length < 6) {
      showToast('Password must be at least 6 characters.', 'error');
      return;
    }

    setLoading(true);
    try {
      if (supabaseClient) {
        const { data, error } = await supabaseClient.auth.signUp({
          email: form.email.trim(),
          password: form.password,
          options: {
            data: {
              full_name: form.full_name.trim(),
              mobile_number: form.mobile_number.trim()
            }
          }
        });
        if (error) throw error;

        if (data.user) {
          // Ensure profile row exists with strict 'customer' role
          await supabaseClient.from('profiles').upsert({
            id: data.user.id,
            full_name: form.full_name.trim(),
            mobile_number: form.mobile_number.trim(),
            role: 'customer'
          });
        }

        showToast(
          data.session
            ? 'Account created successfully! Welcome to Rangrekha.'
            : 'Account created! Please check your email to confirm your address before logging in.',
          'success'
        );
        navigateTo(data.session ? 'customer-dashboard' : 'customer-login');
      } else {
        // Sandbox Mode Registration
        const users = JSON.parse(localStorage.getItem('bg_sb_users') || '[]');
        if (users.some((u) => u.email.toLowerCase() === form.email.trim().toLowerCase())) {
          throw new Error('An account with this email already exists.');
        }
        const newUser = {
          id: crypto.randomUUID(),
          full_name: form.full_name.trim(),
          email: form.email.trim(),
          mobile_number: form.mobile_number.trim(),
          password: form.password,
          role: 'customer'
        };
        users.push(newUser);
        localStorage.setItem('bg_sb_users', JSON.stringify(users));
        setSessionUser({ id: newUser.id, email: newUser.email });
        setUserProfile({
          id: newUser.id,
          full_name: newUser.full_name,
          mobile_number: newUser.mobile_number,
          role: 'customer'
        });
        showToast('Customer account created (Local Sandbox Mode)!', 'success');
        navigateTo('customer-dashboard');
      }
    } catch (err) {
      showToast(err.message || 'Registration failed.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-14">
      <div className="bg-white rounded-2xl border border-[#E6DCD2] p-8 shadow-sm">
        <div className="text-center mb-7">
          <div className="w-12 h-12 rounded-full bg-[#F3E8E2] text-[#5C1D24] flex items-center justify-center mx-auto mb-3">
            <Sparkles className="w-6 h-6" />
          </div>
          <h1
            className="text-3xl font-bold text-[#231F20]"
            style={{ fontFamily: "'Cormorant Garamond', serif" }}
          >
            Customer Sign Up
          </h1>
          <p className="text-xs text-[#6B5F58] mt-1">
            Create your bridal portal account to request and manage studio bookings
          </p>
        </div>

        <form onSubmit={handleSignUp} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1.5">
              Full Name *
            </label>
            <input
              type="text"
              required
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              placeholder="Enter your full name"
              className="w-full px-4 py-3 rounded-xl border border-[#D8CBBF] text-sm focus:outline-none focus:border-[#5C1D24]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1.5">
              Email Address *
            </label>
            <input
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="you@example.com"
              className="w-full px-4 py-3 rounded-xl border border-[#D8CBBF] text-sm focus:outline-none focus:border-[#5C1D24]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1.5">
              Mobile Number *
            </label>
            <input
              type="tel"
              required
              value={form.mobile_number}
              onChange={(e) => setForm({ ...form, mobile_number: e.target.value })}
              placeholder="Enter mobile number"
              className="w-full px-4 py-3 rounded-xl border border-[#D8CBBF] text-sm focus:outline-none focus:border-[#5C1D24]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1.5">
              Password *
            </label>
            <input
              type="password"
              required
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="Minimum 6 characters"
              className="w-full px-4 py-3 rounded-xl border border-[#D8CBBF] text-sm focus:outline-none focus:border-[#5C1D24]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1.5">
              Confirm Password *
            </label>
            <input
              type="password"
              required
              value={form.confirm_password}
              onChange={(e) => setForm({ ...form, confirm_password: e.target.value })}
              placeholder="Re-enter your password"
              className="w-full px-4 py-3 rounded-xl border border-[#D8CBBF] text-sm focus:outline-none focus:border-[#5C1D24]"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-[#5C1D24] hover:bg-[#47151B] text-white font-semibold text-sm transition cursor-pointer"
          >
            {loading ? 'Creating Account...' : 'Create Account'}
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-[#E6DCD2] text-center text-xs text-[#6B5F58]">
          Already have an account?{' '}
          <button
            onClick={() => navigateTo('customer-login')}
            className="text-[#5C1D24] font-semibold hover:underline cursor-pointer"
          >
            Customer Login
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * ============================================================================
 * 10. FORGOT PASSWORD PAGE
 * ============================================================================
 */
function ForgotPasswordPage({ supabaseClient, navigateTo, showToast }) {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);

  const handleReset = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (supabaseClient) {
        const { error } = await supabaseClient.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: window.location.origin
        });
        if (error) throw error;
        showToast('Password reset link sent to your email address.', 'success');
      } else {
        showToast('Connect your Supabase project to send live password recovery emails.', 'info');
      }
    } catch (err) {
      showToast(err.message || 'Unable to send password reset email.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-16">
      <div className="bg-white rounded-2xl border border-[#E6DCD2] p-8 shadow-sm">
        <div className="text-center mb-7">
          <div className="w-12 h-12 rounded-full bg-[#F3E8E2] text-[#5C1D24] flex items-center justify-center mx-auto mb-3">
            <KeyRound className="w-6 h-6" />
          </div>
          <h1
            className="text-3xl font-bold text-[#231F20]"
            style={{ fontFamily: "'Cormorant Garamond', serif" }}
          >
            Reset Password
          </h1>
          <p className="text-xs text-[#6B5F58] mt-1">
            Enter your registered email to receive a password recovery link
          </p>
        </div>

        <form onSubmit={handleReset} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1.5">
              Registered Email Address
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full px-4 py-3 rounded-xl border border-[#D8CBBF] text-sm focus:outline-none focus:border-[#5C1D24]"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-[#5C1D24] hover:bg-[#47151B] text-white font-semibold text-sm transition cursor-pointer"
          >
            {loading ? 'Sending Link...' : 'Send Password Reset Link'}
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-[#E6DCD2] flex justify-between text-xs">
          <button
            onClick={() => navigateTo('customer-login')}
            className="text-[#5C1D24] font-semibold hover:underline cursor-pointer"
          >
            ← Customer Login
          </button>
          <button
            onClick={() => navigateTo('admin-login')}
            className="text-[#6B5F58] hover:text-[#5C1D24] cursor-pointer"
          >
            Admin Login →
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * ============================================================================
 * 11. CUSTOMER DASHBOARD PAGE
 * ============================================================================
 */
function CustomerDashboardPage({
  sessionUser,
  userProfile,
  services,
  bookings,
  supabaseClient,
  navigateTo,
  showToast,
  refreshAllData,
  setUserProfile,
  handleLogout
}) {
  const [activeTab, setActiveTab] = useState('bookings');
  const [profileForm, setProfileForm] = useState({
    full_name: userProfile?.full_name || '',
    mobile_number: userProfile?.mobile_number || ''
  });
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    setProfileForm({
      full_name: userProfile?.full_name || '',
      mobile_number: userProfile?.mobile_number || ''
    });
  }, [userProfile]);

  const handleUpdateProfile = async (e) => {
    e.preventDefault();
    if (!sessionUser) return;
    setSavingProfile(true);
    try {
      if (supabaseClient) {
        const { error } = await supabaseClient
          .from('profiles')
          .update({
            full_name: profileForm.full_name.trim(),
            mobile_number: profileForm.mobile_number.trim()
          })
          .eq('id', sessionUser.id);
        if (error) throw error;
      }
      setUserProfile((prev) => ({
        ...prev,
        full_name: profileForm.full_name.trim(),
        mobile_number: profileForm.mobile_number.trim()
      }));
      showToast('Profile details updated successfully!', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to update profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  if (!sessionUser) return null;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl border border-[#E6DCD2] p-6 sm:p-8 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div>
          <span className="text-xs font-semibold uppercase tracking-widest text-[#8C6D46]">
            Customer Portal
          </span>
          <h1
            className="text-3xl font-bold text-[#231F20] mt-1"
            style={{ fontFamily: "'Cormorant Garamond', serif" }}
          >
            Welcome, {userProfile?.full_name || sessionUser.email}
          </h1>
          <p className="text-xs text-[#6B5F58] mt-1">{sessionUser.email}</p>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            onClick={() => navigateTo('booking')}
            className="px-5 py-2.5 rounded-xl bg-[#5C1D24] text-white text-sm font-semibold hover:bg-[#47151B] inline-flex items-center gap-2 transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Booking Enquiry
          </button>
          <button
            onClick={handleLogout}
            className="px-4 py-2.5 rounded-xl border border-[#D8CBBF] text-[#5C1D24] text-sm font-medium hover:bg-rose-50 inline-flex items-center gap-1.5 transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Logout
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 mb-6">
        {[
          { id: 'bookings', label: `My Booking Enquiries (${bookings.length})` },
          { id: 'profile', label: 'My Profile' },
          { id: 'services', label: 'Browse Services' }
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2.5 rounded-xl text-sm font-semibold transition cursor-pointer ${
              activeTab === tab.id
                ? 'bg-[#5C1D24] text-white'
                : 'bg-white border border-[#E6DCD2] text-[#3B3330] hover:bg-[#F3E8E2]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Customer's Own Booking Enquiries */}
      {activeTab === 'bookings' && (
        <div>
          {bookings.length === 0 ? (
            <EmptyStateCard
              icon={Calendar}
              title="No Booking Enquiries Yet"
              description="You have not submitted any bridal Mehendi or Makeup booking enquiries yet."
              actionLabel="Submit Your First Booking Enquiry"
              onAction={() => navigateTo('booking')}
            />
          ) : (
            <div className="space-y-4">
              {bookings.map((b) => (
                <div
                  key={b.id}
                  className="bg-white rounded-2xl border border-[#E6DCD2] p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span
                        className={`px-3 py-1 rounded-full text-xs font-semibold border ${
                          STATUS_STYLES[b.status] || STATUS_STYLES.New
                        }`}
                      >
                        {b.status}
                      </span>
                      <h3 className="font-bold text-lg text-[#231F20]">
                        {b.services?.title || b.event_type}
                      </h3>
                    </div>
                    <p className="text-xs text-[#6B5F58]">
                      Event Type: <strong className="text-[#231F20]">{b.event_type}</strong> • Event Date:{' '}
                      <strong className="text-[#231F20]">{b.event_date}</strong>
                      {b.preferred_time ? ` • Preferred Time: ${b.preferred_time}` : ''}
                    </p>
                    <p className="text-xs text-[#6B5F58]">
                      Venue / Location: <span className="text-[#231F20]">{b.event_location}</span>
                    </p>
                    {b.additional_requirements && (
                      <p className="text-xs text-[#574D47] bg-[#FAF7F2] p-2.5 rounded-lg border border-[#EFE7DF] mt-2">
                        Notes: {b.additional_requirements}
                      </p>
                    )}
                  </div>

                  <div className="text-left md:text-right shrink-0">
                    <span className="block text-[11px] text-[#8C6D46]">Submitted On</span>
                    <span className="text-xs font-medium text-[#231F20]">
                      {b.created_at ? new Date(b.created_at).toLocaleDateString() : 'Recently'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: View & Edit Customer Profile */}
      {activeTab === 'profile' && (
        <form
          onSubmit={handleUpdateProfile}
          className="max-w-xl bg-white rounded-2xl border border-[#E6DCD2] p-8 shadow-sm space-y-5"
        >
          <h2
            className="text-2xl font-bold text-[#231F20]"
            style={{ fontFamily: "'Cormorant Garamond', serif" }}
          >
            Edit Profile Information
          </h2>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1.5">
              Full Name
            </label>
            <input
              type="text"
              required
              value={profileForm.full_name}
              onChange={(e) => setProfileForm({ ...profileForm, full_name: e.target.value })}
              className="w-full px-4 py-3 rounded-xl border border-[#D8CBBF] text-sm focus:outline-none focus:border-[#5C1D24]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1.5">
              Mobile Number
            </label>
            <input
              type="tel"
              required
              value={profileForm.mobile_number}
              onChange={(e) => setProfileForm({ ...profileForm, mobile_number: e.target.value })}
              className="w-full px-4 py-3 rounded-xl border border-[#D8CBBF] text-sm focus:outline-none focus:border-[#5C1D24]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1.5">
              Account Email (Read-only)
            </label>
            <input
              type="email"
              disabled
              value={sessionUser.email || ''}
              className="w-full px-4 py-3 rounded-xl border border-[#E6DCD2] bg-[#FAF7F2] text-sm text-[#6B5F58]"
            />
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            className="px-6 py-3 rounded-xl bg-[#5C1D24] text-white text-sm font-semibold hover:bg-[#47151B] transition cursor-pointer"
          >
            {savingProfile ? 'Saving Changes...' : 'Save Profile'}
          </button>
        </form>
      )}

      {/* Tab 3: Browse Services */}
      {activeTab === 'services' && (
        <div>
          {services.length === 0 ? (
            <EmptyStateCard
              icon={Layers}
              title="No Services Published Yet"
              description="The studio has not added service packages yet. You can still submit a custom booking enquiry."
              actionLabel="Submit General Enquiry"
              onAction={() => navigateTo('booking')}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {services.map((service) => (
                <ServiceCard key={service.id} service={service} navigateTo={navigateTo} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * ============================================================================
 * 12. ADMIN LOGIN PAGE (NO PUBLIC ADMIN SIGN-UP! VERIFIES ROLE FROM DB)
 * ============================================================================
 */
function AdminLoginPage({ supabaseClient, navigateTo, showToast, setSessionUser, setUserProfile }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleAdminLogin = async (e) => {
    e.preventDefault();
    if (!supabaseClient && import.meta.env.PROD) {
      showToast('Live Supabase connection is required for administrator login. Configure the database before using the deployed site.', 'error');
      return;
    }
    setLoading(true);
    try {
      if (supabaseClient) {
        const { data, error } = await supabaseClient.auth.signInWithPassword({
          email: email.trim(),
          password
        });
        if (error) throw error;

        // Verify role directly from Supabase profiles table
        const { data: profile, error: profileError } = await supabaseClient
          .from('profiles')
          .select('*')
          .eq('id', data.user.id)
          .single();

        if (profileError || profile?.role !== 'admin') {
          await supabaseClient.auth.signOut();
          throw new Error(
            'Access Denied: This account does not have administrator privileges in the profiles table.'
          );
        }

        setSessionUser(data.user);
        setUserProfile(profile);
        showToast('Administrator verified. Welcome to Studio Management.', 'success');
        navigateTo('admin-dashboard');
      } else {
        // Sandbox Admin Verification
        if (!email.trim() || !password) {
          throw new Error('Enter your studio email and password.');
        }
        const sandboxAdmin = {
          id: 'sandbox-admin-id',
          email: email.trim()
        };
        setSessionUser(sandboxAdmin);
        setUserProfile({
          id: 'sandbox-admin-id',
          full_name: 'Studio Administrator',
          mobile_number: '',
          role: 'admin'
        });
        showToast('Signed into Admin Studio Portal (Local Sandbox Mode).', 'success');
        navigateTo('admin-dashboard');
      }
    } catch (err) {
      showToast(err.message || 'Admin authentication failed.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-16">
      <div className="bg-[#231F20] text-[#FAF7F2] rounded-2xl border border-[#B8860B]/40 p-8 shadow-xl">
        <div className="text-center mb-7">
          <div className="w-12 h-12 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/50 text-[#E6C86E] flex items-center justify-center mx-auto mb-3">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h1
            className="text-3xl font-bold text-[#FAF7F2]"
            style={{ fontFamily: "'Cormorant Garamond', serif" }}
          >
            Admin Studio Login
          </h1>
          <p className="text-xs text-[#B8ABA0] mt-1">
            Restricted access for authorized Rangrekha studio administrators only
          </p>
        </div>

        <form onSubmit={handleAdminLogin} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1.5">
              Admin Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@studio.com"
              className="w-full px-4 py-3 rounded-xl bg-white/10 border border-white/15 text-white text-sm placeholder:text-white/40 focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
                Password
              </label>
              <button
                type="button"
                onClick={() => navigateTo('forgot-password')}
                className="text-xs text-[#E6C86E] hover:underline cursor-pointer"
              >
                Forgot Password?
              </button>
            </div>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter admin password"
              className="w-full px-4 py-3 rounded-xl bg-white/10 border border-white/15 text-white text-sm placeholder:text-white/40 focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-[#D4AF37] hover:bg-[#E2BE48] text-[#231F20] font-bold text-sm transition cursor-pointer"
          >
            {loading ? 'Verifying Credentials...' : 'Login to Admin Dashboard'}
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-white/10 text-center text-[11px] text-[#9E9187]">
          Admin roles are provisioned strictly in PostgreSQL Row Level Security. Public registration is disabled.
        </div>
      </div>
    </div>
  );
}

/**
 * ============================================================================
 * 13. ADMIN DASHBOARD PAGE (FULL STUDIO MANAGEMENT SYSTEM)
 * ============================================================================
 */
function AdminDashboardPage({
  businessSettings,
  services,
  gallery,
  bookings,
  contactMessages,
  supabaseClient,
  showToast,
  refreshAllData,
  handleLogout
}) {
  const [activeTab, setActiveTab] = useState('overview');

  // KPIs
  const totalEnquiries = bookings.length;
  const newEnquiries = bookings.filter((b) => b.status === 'New').length;
  const confirmedBookings = bookings.filter((b) => b.status === 'Confirmed').length;
  const totalServices = services.length;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      {/* Top Admin Header */}
      <div className="bg-[#231F20] text-[#FAF7F2] rounded-2xl p-6 sm:p-8 border border-[#B8860B]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div>
          <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
            Studio Management Console
          </span>
          <h1
            className="text-3xl font-bold mt-1"
            style={{ fontFamily: "'Cormorant Garamond', serif" }}
          >
            {businessSettings.business_name || 'Rangrekha'} — Admin Dashboard
          </h1>
          <p className="text-xs text-[#B8ABA0] mt-1">
            All edits update the public studio website and PostgreSQL database immediately.
          </p>
        </div>

        <button
          onClick={handleLogout}
          className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-rose-900/50 text-white border border-white/15 text-sm font-medium inline-flex items-center gap-2 transition self-start sm:self-auto cursor-pointer"
        >
          <LogOut className="w-4 h-4 text-[#E6C86E]" />
          Logout
        </button>
      </div>

      {/* Overview KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-8">
        <KpiCard label="Total Booking Enquiries" value={totalEnquiries} icon={Calendar} accent="text-[#5C1D24]" />
        <KpiCard label="New Enquiries" value={newEnquiries} icon={Sparkles} accent="text-amber-700" />
        <KpiCard label="Confirmed Bookings" value={confirmedBookings} icon={CheckCircle2} accent="text-emerald-700" />
        <KpiCard label="Total Services" value={totalServices} icon={Layers} accent="text-[#8C6D46]" />
      </div>

      {/* Admin Management Navigation Tabs */}
      <div className="flex flex-wrap gap-2 mb-8 border-b border-[#E6DCD2] pb-4">
        {[
          { id: 'overview', label: 'Overview', icon: Award },
          { id: 'bookings', label: `Bookings (${bookings.length})`, icon: Calendar },
          { id: 'services', label: `Services (${services.length})`, icon: Layers },
          { id: 'gallery', label: `Gallery (${gallery.length})`, icon: ImageIcon },
          { id: 'messages', label: `Contact Enquiries (${contactMessages.length})`, icon: Inbox },
          { id: 'business', label: 'Business Profile', icon: Settings }
        ].map((tab) => {
          const IconComp = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2 transition cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-[#5C1D24] text-white shadow-sm'
                  : 'bg-white border border-[#E6DCD2] text-[#3B3330] hover:bg-[#F3E8E2]'
              }`}
            >
              <IconComp className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Active Admin Section */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-[#E6DCD2] p-6">
            <h3 className="font-bold text-lg text-[#231F20] mb-4">Quick Studio Checklist</h3>
            <ul className="space-y-3 text-sm">
              <li className="flex items-center justify-between p-3 rounded-xl bg-[#FAF7F2]">
                <span>1. Configure Business Profile & Artist Info</span>
                <button
                  onClick={() => setActiveTab('business')}
                  className="text-xs font-semibold text-[#5C1D24] hover:underline cursor-pointer"
                >
                  Edit Profile →
                </button>
              </li>
              <li className="flex items-center justify-between p-3 rounded-xl bg-[#FAF7F2]">
                <span>2. Add Mehendi & Makeup Services ({services.length})</span>
                <button
                  onClick={() => setActiveTab('services')}
                  className="text-xs font-semibold text-[#5C1D24] hover:underline cursor-pointer"
                >
                  Manage Services →
                </button>
              </li>
              <li className="flex items-center justify-between p-3 rounded-xl bg-[#FAF7F2]">
                <span>3. Upload Portfolio Photos to Storage ({gallery.length})</span>
                <button
                  onClick={() => setActiveTab('gallery')}
                  className="text-xs font-semibold text-[#5C1D24] hover:underline cursor-pointer"
                >
                  Manage Gallery →
                </button>
              </li>
              <li className="flex items-center justify-between p-3 rounded-xl bg-[#FAF7F2]">
                <span>4. Review Customer Booking Enquiries ({bookings.length})</span>
                <button
                  onClick={() => setActiveTab('bookings')}
                  className="text-xs font-semibold text-[#5C1D24] hover:underline cursor-pointer"
                >
                  Manage Bookings →
                </button>
              </li>
            </ul>
          </div>

          <div className="bg-white rounded-2xl border border-[#E6DCD2] p-6">
            <h3 className="font-bold text-lg text-[#231F20] mb-4">Latest Booking Enquiries</h3>
            {bookings.length === 0 ? (
              <p className="text-sm text-[#6B5F58]">
                No booking enquiries received yet. New customer enquiries will appear here automatically.
              </p>
            ) : (
              <div className="space-y-3">
                {bookings.slice(0, 4).map((b) => (
                  <div key={b.id} className="p-3.5 rounded-xl bg-[#FAF7F2] border border-[#EFE7DF] flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-sm text-[#231F20]">{b.customer_name}</p>
                      <p className="text-xs text-[#6B5F58]">
                        {b.event_type} • {b.event_date}
                      </p>
                    </div>
                    <span className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${STATUS_STYLES[b.status]}`}>
                      {b.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'bookings' && (
        <AdminBookingsManager
          bookings={bookings}
          supabaseClient={supabaseClient}
          showToast={showToast}
          refreshAllData={refreshAllData}
        />
      )}

      {activeTab === 'services' && (
        <AdminServicesManager
          services={services}
          supabaseClient={supabaseClient}
          showToast={showToast}
          refreshAllData={refreshAllData}
        />
      )}

      {activeTab === 'gallery' && (
        <AdminGalleryManager
          gallery={gallery}
          supabaseClient={supabaseClient}
          showToast={showToast}
          refreshAllData={refreshAllData}
        />
      )}

      {activeTab === 'messages' && (
        <AdminMessagesManager
          messages={contactMessages}
          supabaseClient={supabaseClient}
          showToast={showToast}
          refreshAllData={refreshAllData}
        />
      )}

      {activeTab === 'business' && (
        <AdminBusinessProfileManager
          businessSettings={businessSettings}
          supabaseClient={supabaseClient}
          showToast={showToast}
          refreshAllData={refreshAllData}
        />
      )}
    </div>
  );
}

function KpiCard({ label, value, icon: IconComp, accent }) {
  return (
    <div className="bg-white rounded-2xl border border-[#E6DCD2] p-5 shadow-sm flex items-center justify-between">
      <div>
        <span className="text-xs font-semibold uppercase tracking-wider text-[#6B5F58]">{label}</span>
        <p className={`text-3xl font-bold mt-1 ${accent}`}>{value}</p>
      </div>
      <div className="w-11 h-11 rounded-xl bg-[#FAF7F2] border border-[#E6DCD2] flex items-center justify-center text-[#5C1D24]">
        <IconComp className="w-5 h-5" />
      </div>
    </div>
  );
}

/**
 * ADMIN SUB-MODULE A: BOOKING MANAGEMENT
 */
function AdminBookingsManager({ bookings, supabaseClient, showToast, refreshAllData }) {
  const [statusFilter, setStatusFilter] = useState('All');

  const filtered = useMemo(() => {
    if (statusFilter === 'All') return bookings;
    return bookings.filter((b) => b.status === statusFilter);
  }, [bookings, statusFilter]);

  const handleStatusChange = async (bookingId, newStatus) => {
    try {
      if (supabaseClient) {
        const { error } = await supabaseClient
          .from('bookings')
          .update({ status: newStatus })
          .eq('id', bookingId);
        if (error) throw error;
      } else {
        const list = JSON.parse(localStorage.getItem('bg_sb_bookings') || '[]');
        const updated = list.map((b) => (b.id === bookingId ? { ...b, status: newStatus } : b));
        localStorage.setItem('bg_sb_bookings', JSON.stringify(updated));
      }
      await refreshAllData();
      showToast(`Booking status updated to "${newStatus}".`, 'success');
    } catch (err) {
      showToast(err.message || 'Failed to update status.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2
          className="text-2xl font-bold text-[#231F20]"
          style={{ fontFamily: "'Cormorant Garamond', serif" }}
        >
          Customer Booking Enquiries
        </h2>
        <div className="flex flex-wrap gap-2">
          {['All', ...BOOKING_STATUSES].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                statusFilter === st
                  ? 'bg-[#5C1D24] text-white'
                  : 'bg-white border border-[#D8CBBF] text-[#3B3330]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyStateCard
          icon={Calendar}
          title="No Booking Enquiries Found"
          description="When customers submit booking enquiries from the public website or their dashboard, full contact details and event requirements will appear here."
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((b) => (
            <div
              key={b.id}
              className="bg-white rounded-2xl border border-[#E6DCD2] p-6 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-6"
            >
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-3">
                  <h3 className="text-lg font-bold text-[#231F20]">{b.customer_name}</h3>
                  <span className={`px-3 py-0.5 rounded-full text-xs font-semibold border ${STATUS_STYLES[b.status]}`}>
                    {b.status}
                  </span>
                  {b.services?.title && (
                    <span className="px-2.5 py-0.5 rounded-md bg-[#F3E8E2] text-[#5C1D24] text-xs font-medium">
                      Service: {b.services.title}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-[#4A413C]">
                  <span className="inline-flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5 text-[#8C6D46]" /> {b.mobile_number}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Mail className="w-3.5 h-3.5 text-[#8C6D46]" /> {b.email}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-[#8C6D46]" /> {b.event_type} on {b.event_date}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-[#8C6D46]" /> {b.event_location}
                  </span>
                  {b.preferred_time && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-[#8C6D46]" /> {b.preferred_time}
                    </span>
                  )}
                </div>

                {b.additional_requirements && (
                  <p className="text-xs text-[#574D47] bg-[#FAF7F2] p-3 rounded-xl border border-[#EFE7DF]">
                    <strong>Requirements:</strong> {b.additional_requirements}
                  </p>
                )}
              </div>

              <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-2 shrink-0">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#8C6D46]">
                  Update Status
                </label>
                <select
                  value={b.status}
                  onChange={(e) => handleStatusChange(b.id, e.target.value)}
                  className="px-3.5 py-2 rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-sm font-semibold text-[#231F20] focus:outline-none focus:border-[#5C1D24]"
                >
                  {BOOKING_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * ADMIN SUB-MODULE B: SERVICES MANAGEMENT (ADD, EDIT, DELETE)
 */
function AdminServicesManager({ services, supabaseClient, showToast, refreshAllData }) {
  const emptyForm = {
    id: null,
    title: '',
    category: 'Mehendi',
    price: '',
    duration: '',
    description: '',
    is_active: true
  };
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const handleSaveService = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) {
      showToast('Service title is required.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        category: form.category,
        price: form.price === '' ? null : Number(form.price),
        duration: form.duration.trim(),
        description: form.description.trim(),
        is_active: form.is_active
      };

      if (supabaseClient) {
        if (form.id) {
          const { error } = await supabaseClient.from('services').update(payload).eq('id', form.id);
          if (error) throw error;
        } else {
          const { error } = await supabaseClient.from('services').insert([payload]);
          if (error) throw error;
        }
      } else {
        const list = JSON.parse(localStorage.getItem('bg_sb_services') || '[]');
        if (form.id) {
          const idx = list.findIndex((s) => s.id === form.id);
          if (idx > -1) list[idx] = { ...list[idx], ...payload };
        } else {
          list.unshift({ ...payload, id: crypto.randomUUID(), created_at: new Date().toISOString() });
        }
        localStorage.setItem('bg_sb_services', JSON.stringify(list));
      }

      await refreshAllData();
      setForm(emptyForm);
      showToast(form.id ? 'Service updated!' : 'New service published!', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to save service.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteService = async (id) => {
    try {
      if (supabaseClient) {
        const { error } = await supabaseClient.from('services').delete().eq('id', id);
        if (error) throw error;
      } else {
        const list = JSON.parse(localStorage.getItem('bg_sb_services') || '[]').filter((s) => s.id !== id);
        localStorage.setItem('bg_sb_services', JSON.stringify(list));
      }
      await refreshAllData();
      showToast('Service deleted.', 'success');
    } catch (err) {
      showToast(err.message || 'Unable to delete service.', 'error');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
      {/* Add / Edit Form */}
      <form
        onSubmit={handleSaveService}
        className="lg:col-span-5 bg-white rounded-2xl border border-[#E6DCD2] p-6 shadow-sm space-y-4 h-fit"
      >
        <h2
          className="text-2xl font-bold text-[#231F20]"
          style={{ fontFamily: "'Cormorant Garamond', serif" }}
        >
          {form.id ? 'Edit Service' : 'Add Mehendi / Makeup Service'}
        </h2>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1">
            Service Title *
          </label>
          <input
            type="text"
            required
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="e.g., Full Bridal Mehendi"
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8CBBF] text-sm"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1">
              Category
            </label>
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8CBBF] text-sm bg-white"
            >
              <option value="Mehendi">Mehendi</option>
              <option value="Makeup">Makeup</option>
              <option value="Bridal Package">Bridal Package</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1">
              Price (₹)
            </label>
            <input
              type="number"
              min="0"
              step="any"
              value={form.price}
              onChange={(e) => setForm({ ...form, price: e.target.value })}
              placeholder="Optional price"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8CBBF] text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1">
            Duration
          </label>
          <input
            type="text"
            value={form.duration}
            onChange={(e) => setForm({ ...form, duration: e.target.value })}
            placeholder="e.g., 3 - 4 Hours"
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8CBBF] text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1">
            Description
          </label>
          <textarea
            rows={3}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="Describe what is included in this service..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8CBBF] text-sm"
          />
        </div>

        <label className="flex items-center gap-2 text-sm text-[#3B3330] cursor-pointer">
          <input
            type="checkbox"
            checked={form.is_active}
            onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
            className="rounded text-[#5C1D24]"
          />
          Active & Visible on Public Website
        </label>

        <div className="flex gap-2 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="flex-1 py-2.5 px-4 rounded-xl bg-[#5C1D24] text-white text-sm font-semibold hover:bg-[#47151B] cursor-pointer"
          >
            {saving ? 'Saving...' : form.id ? 'Update Service' : 'Add Service'}
          </button>
          {form.id && (
            <button
              type="button"
              onClick={() => setForm(emptyForm)}
              className="py-2.5 px-4 rounded-xl border border-[#D8CBBF] text-sm font-medium cursor-pointer"
            >
              Cancel
            </button>
          )}
        </div>
      </form>

      {/* Existing Services List */}
      <div className="lg:col-span-7 space-y-4">
        <h2
          className="text-2xl font-bold text-[#231F20]"
          style={{ fontFamily: "'Cormorant Garamond', serif" }}
        >
          Published & Draft Services ({services.length})
        </h2>

        {services.length === 0 ? (
          <EmptyStateCard
            icon={Layers}
            title="No Services Created Yet"
            description="Use the form on the left to add your real Mehendi, Makeup, or Bridal Packages."
          />
        ) : (
          services.map((s) => (
            <div
              key={s.id}
              className="bg-white rounded-2xl border border-[#E6DCD2] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#F3E8E2] text-[#5C1D24]">
                    {s.category}
                  </span>
                  {!s.is_active && (
                    <span className="px-2 py-0.5 rounded text-[11px] bg-gray-100 text-gray-600">Hidden</span>
                  )}
                  <h3 className="font-bold text-[#231F20]">{s.title}</h3>
                </div>
                <p className="text-xs text-[#6B5F58] mt-1">
                  {s.price ? `₹${Number(s.price).toLocaleString('en-IN')}` : 'Price on enquiry'}
                  {s.duration ? ` • ${s.duration}` : ''}
                </p>
                {s.description && <p className="text-xs text-[#574D47] mt-1.5">{s.description}</p>}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() =>
                    setForm({
                      id: s.id,
                      title: s.title,
                      category: s.category,
                      price: s.price ?? '',
                      duration: s.duration || '',
                      description: s.description || '',
                      is_active: s.is_active
                    })
                  }
                  className="p-2 rounded-lg border border-[#D8CBBF] text-[#5C1D24] hover:bg-[#F3E8E2] cursor-pointer"
                  title="Edit Service"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
                <button
                  onClick={() => handleDeleteService(s.id)}
                  className="p-2 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 cursor-pointer"
                  title="Delete Service"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/**
 * ADMIN SUB-MODULE C: GALLERY MANAGEMENT (SUPABASE STORAGE UPLOAD + CRUD)
 */
function AdminGalleryManager({ gallery, supabaseClient, showToast, refreshAllData }) {
  const [form, setForm] = useState({
    id: null,
    title: '',
    category: 'Mehendi',
    description: '',
    image_url: '',
    is_published: true
  });
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploading, setUploading] = useState(false);

  const handleSaveGalleryItem = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) {
      showToast('Please enter a title for the photograph.', 'error');
      return;
    }
    if (!form.id && !selectedFile && !form.image_url.trim()) {
      showToast('Please choose an image file to upload.', 'error');
      return;
    }

    setUploading(true);
    try {
      let finalImageUrl = form.image_url.trim();
      let storagePath = '';

      if (selectedFile) {
        if (supabaseClient) {
          const ext = selectedFile.name.split('.').pop();
          const fileName = `${form.category.toLowerCase()}/${Date.now()}-${Math.random()
            .toString(36)
            .slice(2)}.${ext}`;
          const { error: uploadError } = await supabaseClient.storage
            .from('studio-gallery')
            .upload(fileName, selectedFile, { upsert: true });
          if (uploadError) throw uploadError;

          const { data: pubUrlData } = supabaseClient.storage
            .from('studio-gallery')
            .getPublicUrl(fileName);
          finalImageUrl = pubUrlData.publicUrl;
          storagePath = fileName;
        } else {
          // Sandbox Mode: convert selected file to Data URL for immediate preview
          finalImageUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(selectedFile);
          });
        }
      }

      const payload = {
        title: form.title.trim(),
        category: form.category,
        description: form.description.trim(),
        image_url: finalImageUrl,
        ...(storagePath ? { storage_path: storagePath } : {}),
        is_published: form.is_published
      };

      if (supabaseClient) {
        if (form.id) {
          const { error } = await supabaseClient.from('gallery').update(payload).eq('id', form.id);
          if (error) throw error;
        } else {
          const { error } = await supabaseClient.from('gallery').insert([payload]);
          if (error) throw error;
        }
      } else {
        const list = JSON.parse(localStorage.getItem('bg_sb_gallery') || '[]');
        if (form.id) {
          const idx = list.findIndex((g) => g.id === form.id);
          if (idx > -1) list[idx] = { ...list[idx], ...payload };
        } else {
          list.unshift({ ...payload, id: crypto.randomUUID(), created_at: new Date().toISOString() });
        }
        localStorage.setItem('bg_sb_gallery', JSON.stringify(list));
      }

      await refreshAllData();
      setForm({ id: null, title: '', category: 'Mehendi', description: '', image_url: '', is_published: true });
      setSelectedFile(null);
      showToast(form.id ? 'Gallery item updated!' : 'Photograph uploaded to gallery!', 'success');
    } catch (err) {
      showToast(err.message || 'Gallery upload failed.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteGallery = async (item) => {
    try {
      if (supabaseClient) {
        if (item.storage_path) {
          await supabaseClient.storage.from('studio-gallery').remove([item.storage_path]);
        }
        const { error } = await supabaseClient.from('gallery').delete().eq('id', item.id);
        if (error) throw error;
      } else {
        const list = JSON.parse(localStorage.getItem('bg_sb_gallery') || '[]').filter((g) => g.id !== item.id);
        localStorage.setItem('bg_sb_gallery', JSON.stringify(list));
      }
      await refreshAllData();
      showToast('Gallery photograph deleted.', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to delete photograph.', 'error');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
      {/* Upload Form */}
      <form
        onSubmit={handleSaveGalleryItem}
        className="lg:col-span-5 bg-white rounded-2xl border border-[#E6DCD2] p-6 shadow-sm space-y-4 h-fit"
      >
        <h2
          className="text-2xl font-bold text-[#231F20]"
          style={{ fontFamily: "'Cormorant Garamond', serif" }}
        >
          {form.id ? 'Edit Gallery Item' : 'Upload Portfolio Photograph'}
        </h2>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1">
            Photograph Title *
          </label>
          <input
            type="text"
            required
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="e.g., Traditional Rajasthani Bridal Mehendi"
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8CBBF] text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1">
            Gallery Category *
          </label>
          <select
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8CBBF] text-sm bg-white"
          >
            <option value="Mehendi">Mehendi</option>
            <option value="Makeup">Makeup</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1">
            Upload Image File (Supabase Storage) {form.id ? '(Optional)' : '*'}
          </label>
          <label className="flex flex-col items-center justify-center p-5 border-2 border-dashed border-[#D8CBBF] rounded-xl bg-[#FAF7F2] hover:bg-[#F3E8E2] transition cursor-pointer">
            <Upload className="w-6 h-6 text-[#5C1D24] mb-1.5" />
            <span className="text-xs font-medium text-[#231F20]">
              {selectedFile ? selectedFile.name : 'Click to choose JPG, PNG, or WEBP photo'}
            </span>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              className="hidden"
            />
          </label>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1">
            Caption / Description
          </label>
          <textarea
            rows={2}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="Optional description of the bridal look or henna style..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8CBBF] text-sm"
          />
        </div>

        <label className="flex items-center gap-2 text-sm text-[#3B3330] cursor-pointer">
          <input
            type="checkbox"
            checked={form.is_published}
            onChange={(e) => setForm({ ...form, is_published: e.target.checked })}
          />
          Published on Public Gallery
        </label>

        <div className="flex gap-2 pt-2">
          <button
            type="submit"
            disabled={uploading}
            className="flex-1 py-2.5 px-4 rounded-xl bg-[#5C1D24] text-white text-sm font-semibold hover:bg-[#47151B] cursor-pointer"
          >
            {uploading ? 'Uploading...' : form.id ? 'Update Photo' : 'Upload to Gallery'}
          </button>
          {form.id && (
            <button
              type="button"
              onClick={() => {
                setForm({ id: null, title: '', category: 'Mehendi', description: '', image_url: '', is_published: true });
                setSelectedFile(null);
              }}
              className="py-2.5 px-4 rounded-xl border border-[#D8CBBF] text-sm cursor-pointer"
            >
              Cancel
            </button>
          )}
        </div>
      </form>

      {/* Gallery Items Grid */}
      <div className="lg:col-span-7">
        <h2
          className="text-2xl font-bold text-[#231F20] mb-4"
          style={{ fontFamily: "'Cormorant Garamond', serif" }}
        >
          Studio Portfolio ({gallery.length})
        </h2>

        {gallery.length === 0 ? (
          <EmptyStateCard
            icon={ImageIcon}
            title="Gallery Is Currently Empty"
            description="Upload real bridal Mehendi and Makeup photographs using the upload form to populate your public galleries."
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {gallery.map((item) => (
              <div
                key={item.id}
                className="bg-white rounded-2xl border border-[#E6DCD2] overflow-hidden flex flex-col"
              >
                <div className="aspect-[4/3] bg-[#EDE3DA] relative">
                  <img src={item.image_url} alt={item.title} className="w-full h-full object-cover" />
                  <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#231F20]/85 text-white">
                    {item.category}
                  </span>
                </div>
                <div className="p-4 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-bold text-sm text-[#231F20] truncate">{item.title}</h3>
                    <p className="text-[11px] text-[#6B5F58]">
                      {item.is_published ? 'Published' : 'Draft / Hidden'}
                    </p>
                  </div>
                  <div className="flex gap-1.5 shrink-0">
                    <button
                      onClick={() =>
                        setForm({
                          id: item.id,
                          title: item.title,
                          category: item.category,
                          description: item.description || '',
                          image_url: item.image_url,
                          is_published: item.is_published
                        })
                      }
                      className="p-2 rounded-lg border border-[#D8CBBF] text-[#5C1D24] hover:bg-[#F3E8E2] cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDeleteGallery(item)}
                      className="p-2 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * ADMIN SUB-MODULE D: CONTACT MESSAGES MANAGEMENT
 */
function AdminMessagesManager({ messages, supabaseClient, showToast, refreshAllData }) {
  const handleToggleRead = async (msg) => {
    try {
      if (supabaseClient) {
        const { error } = await supabaseClient
          .from('contact_messages')
          .update({ is_read: !msg.is_read })
          .eq('id', msg.id);
        if (error) throw error;
      } else {
        const list = JSON.parse(localStorage.getItem('bg_sb_messages') || '[]').map((m) =>
          m.id === msg.id ? { ...m, is_read: !m.is_read } : m
        );
        localStorage.setItem('bg_sb_messages', JSON.stringify(list));
      }
      await refreshAllData();
      showToast('Message status updated.', 'success');
    } catch (err) {
      showToast(err.message || 'Unable to update message.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <h2
        className="text-2xl font-bold text-[#231F20]"
        style={{ fontFamily: "'Cormorant Garamond', serif" }}
      >
        General Contact Enquiries ({messages.length})
      </h2>

      {messages.length === 0 ? (
        <EmptyStateCard
          icon={Inbox}
          title="No Contact Messages Yet"
          description="Messages submitted from the public Contact page will appear here for studio follow-up."
        />
      ) : (
        messages.map((m) => (
          <div
            key={m.id}
            className="bg-white rounded-2xl border border-[#E6DCD2] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div>
              <div className="flex items-center gap-2.5">
                <h3 className="font-bold text-[#231F20]">{m.name}</h3>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                    m.is_read ? 'bg-gray-100 text-gray-600' : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {m.is_read ? 'Reviewed' : 'Unread'}
                </span>
              </div>
              <p className="text-xs text-[#6B5F58] mt-0.5">
                {m.email} {m.mobile_number ? `• ${m.mobile_number}` : ''}
              </p>
              <p className="text-sm text-[#3B3330] mt-2">{m.message}</p>
            </div>
            <button
              onClick={() => handleToggleRead(m)}
              className="px-3.5 py-2 rounded-xl border border-[#D8CBBF] text-xs font-semibold text-[#5C1D24] hover:bg-[#F3E8E2] shrink-0 cursor-pointer"
            >
              Mark as {m.is_read ? 'Unread' : 'Reviewed'}
            </button>
          </div>
        ))
      )}
    </div>
  );
}

/**
 * ADMIN SUB-MODULE E: BUSINESS PROFILE MANAGEMENT
 */
function AdminBusinessProfileManager({ businessSettings, supabaseClient, showToast, refreshAllData }) {
  const [form, setForm] = useState(businessSettings);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(businessSettings);
  }, [businessSettings]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        id: 1,
        business_name: form.business_name.trim() || 'Rangrekha',
        artist_name: form.artist_name.trim(),
        artist_bio: form.artist_bio.trim(),
        phone: form.phone.trim(),
        whatsapp: form.whatsapp.trim(),
        instagram: form.instagram.trim(),
        address: form.address.trim(),
        business_hours: form.business_hours.trim(),
        updated_at: new Date().toISOString()
      };

      if (supabaseClient) {
        const { error } = await supabaseClient.from('business_settings').upsert(payload);
        if (error) throw error;
      } else {
        localStorage.setItem('bg_sb_settings', JSON.stringify(payload));
      }

      await refreshAllData();
      showToast('Business profile saved and updated across the public website!', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to save business settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSave}
      className="max-w-3xl bg-white rounded-2xl border border-[#E6DCD2] p-6 sm:p-8 shadow-sm space-y-5"
    >
      <div>
        <h2
          className="text-2xl font-bold text-[#231F20]"
          style={{ fontFamily: "'Cormorant Garamond', serif" }}
        >
          Business & Artist Profile Settings
        </h2>
        <p className="text-xs text-[#6B5F58] mt-1">
          Enter your authentic studio details below. All fields sync directly to the public website.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1.5">
            Business Name
          </label>
          <input
            type="text"
            value={form.business_name}
            onChange={(e) => setForm({ ...form, business_name: e.target.value })}
            placeholder="Rangrekha"
            className="w-full px-4 py-2.5 rounded-xl border border-[#D8CBBF] text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1.5">
            Lead Artist Name
          </label>
          <input
            type="text"
            value={form.artist_name}
            onChange={(e) => setForm({ ...form, artist_name: e.target.value })}
            placeholder="[Enter Artist Name]"
            className="w-full px-4 py-2.5 rounded-xl border border-[#D8CBBF] text-sm"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1.5">
          Artist Information & Studio Story
        </label>
        <textarea
          rows={4}
          value={form.artist_bio}
          onChange={(e) => setForm({ ...form, artist_bio: e.target.value })}
          placeholder="[Enter your bridal Mehendi & Makeup experience, organic henna preparation, and studio philosophy]"
          className="w-full px-4 py-2.5 rounded-xl border border-[#D8CBBF] text-sm"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1.5">
            Phone Number
          </label>
          <input
            type="text"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            placeholder="[Enter Phone Number]"
            className="w-full px-4 py-2.5 rounded-xl border border-[#D8CBBF] text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1.5">
            WhatsApp Number
          </label>
          <input
            type="text"
            value={form.whatsapp}
            onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
            placeholder="[Enter WhatsApp Number]"
            className="w-full px-4 py-2.5 rounded-xl border border-[#D8CBBF] text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1.5">
            Instagram Handle / Link
          </label>
          <input
            type="text"
            value={form.instagram}
            onChange={(e) => setForm({ ...form, instagram: e.target.value })}
            placeholder="[Enter Instagram URL or @handle]"
            className="w-full px-4 py-2.5 rounded-xl border border-[#D8CBBF] text-sm"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1.5">
            Studio Address
          </label>
          <input
            type="text"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            placeholder="[Add Studio Address]"
            className="w-full px-4 py-2.5 rounded-xl border border-[#D8CBBF] text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#4A413C] mb-1.5">
            Business Hours
          </label>
          <input
            type="text"
            value={form.business_hours}
            onChange={(e) => setForm({ ...form, business_hours: e.target.value })}
            placeholder="[e.g., Mon - Sun: 10:00 AM - 7:00 PM]"
            className="w-full px-4 py-2.5 rounded-xl border border-[#D8CBBF] text-sm"
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={saving}
        className="px-7 py-3 rounded-xl bg-[#5C1D24] hover:bg-[#47151B] text-white text-sm font-semibold transition cursor-pointer"
      >
        {saving ? 'Saving Business Profile...' : 'Save Business Profile'}
      </button>
    </form>
  );
}

/**
 * ============================================================================
 * REUSABLE EMPTY STATE COMPONENT (STRICT NO-FAKE-DATA POLICY)
 * ============================================================================
 */
function EmptyStateCard({ icon: IconComp, title, description, actionLabel, onAction }) {
  return (
    <div className="bg-white rounded-2xl border border-dashed border-[#D8CBBF] p-10 text-center max-w-2xl mx-auto">
      <div className="w-12 h-12 rounded-full bg-[#FAF7F2] border border-[#E6DCD2] text-[#8C6D46] flex items-center justify-center mx-auto mb-4">
        <IconComp className="w-6 h-6" />
      </div>
      <h3
        className="text-2xl font-bold text-[#231F20]"
        style={{ fontFamily: "'Cormorant Garamond', serif" }}
      >
        {title}
      </h3>
      <p className="text-sm text-[#6B5F58] mt-2 leading-relaxed">{description}</p>
      {actionLabel && onAction && (
        <button
          onClick={onAction}
          className="mt-6 px-5 py-2.5 rounded-xl bg-[#5C1D24] hover:bg-[#47151B] text-white text-xs font-semibold uppercase tracking-wider transition cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

/**
 * ============================================================================
 * SUPABASE SETUP & POSTGRESQL / RLS SCHEMA MODAL
 * ============================================================================
 */
function SupabaseSetupModal({ currentUrl, currentKey, onSave, onClose }) {
  const [url, setUrl] = useState(currentUrl);
  const [anonKey, setAnonKey] = useState(currentKey);
  const [copied, setCopied] = useState(false);

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_SETUP_SQL);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-[#E6DCD2]"
      >
        <div className="px-6 py-4 bg-[#231F20] text-[#FAF7F2] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Database className="w-5 h-5 text-[#D4AF37]" />
            <h2 className="font-bold text-base">Supabase Backend Connection & PostgreSQL RLS Schema</h2>
          </div>
          <button onClick={onClose} className="text-white/70 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6">
          {/* Step 1: Connect Live Project */}
          <div className="bg-[#FAF7F2] p-5 rounded-xl border border-[#E6DCD2] space-y-4">
            <h3 className="text-sm font-bold text-[#5C1D24]">
              Step 1: Connect Your Live Supabase Project
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#4A413C] mb-1">
                  Supabase Project URL
                </label>
                <input
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://your-project-id.supabase.co"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#D8CBBF] bg-white text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4A413C] mb-1">
                  Supabase Anon Public Key
                </label>
                <input
                  type="text"
                  value={anonKey}
                  onChange={(e) => setAnonKey(e.target.value)}
                  placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#D8CBBF] bg-white text-xs"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={() => onSave(url, anonKey)}
                className="px-5 py-2 rounded-lg bg-[#5C1D24] text-white text-xs font-semibold hover:bg-[#47151B] cursor-pointer"
              >
                Save & Connect Live Database
              </button>
              {(currentUrl || currentKey) && (
                <button
                  onClick={() => {
                    setUrl('');
                    setAnonKey('');
                    onSave('', '');
                  }}
                  className="px-4 py-2 rounded-lg border border-[#D8CBBF] text-xs font-medium text-[#5C1D24] cursor-pointer"
                >
                  Disconnect (Use Sandbox)
                </button>
              )}
            </div>
          </div>

          {/* Step 2: Copy SQL Schema */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#231F20]">
                Step 2: Run This Complete PostgreSQL + RLS + Storage SQL in Supabase SQL Editor
              </h3>
              <button
                onClick={handleCopySql}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#231F20] text-[#D4AF37] text-xs font-semibold hover:bg-black cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied SQL!' : 'Copy Complete SQL'}
              </button>
            </div>
            <pre className="bg-[#1A1617] text-emerald-300 p-4 rounded-xl text-[11px] leading-relaxed overflow-x-auto max-h-72 font-mono">
              {SUPABASE_SETUP_SQL}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}