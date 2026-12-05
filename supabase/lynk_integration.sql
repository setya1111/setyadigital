-- ============================================================================
-- INTEGRASI LYNK.ID AUTO-APPROVE MEMBER
-- Jalankan skrip ini di SQL Editor pada Project Supabase Baru (smkjhpntyzrijzopmdpa).
-- ============================================================================

-- 1. Tabel pencatat pembayaran sukses dari webhook Lynk.id
CREATE TABLE IF NOT EXISTS public.lynk_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ref_id text UNIQUE NOT NULL,
  message_id text DEFAULT '',
  customer_email text NOT NULL,
  customer_name text DEFAULT '',
  customer_phone text DEFAULT '',
  product_title text DEFAULT '',
  grand_total numeric(12,0) NOT NULL DEFAULT 0,
  raw_event text DEFAULT 'payment.received',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lynk_orders_email_lower
  ON public.lynk_orders (LOWER(TRIM(customer_email)));

ALTER TABLE public.lynk_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "lynk_orders_admin_select" ON public.lynk_orders;
CREATE POLICY "lynk_orders_admin_select"
  ON public.lynk_orders FOR SELECT
  USING (public.is_admin());

-- 2. Perbarui trigger handle_new_user() agar pembeli yang bayar DULU sebelum login
--    otomatis mendapat is_approved = true saat pertama kali masuk dengan Google/Email
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text;
  v_avatar text;
  v_paid_phone text;
  v_is_paid boolean := false;
BEGIN
  v_name := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(TRIM(NEW.raw_user_meta_data ->> 'name'), ''),
    SPLIT_PART(COALESCE(NEW.email, 'Member'), '@', 1)
  );
  v_avatar := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data ->> 'avatar_url'), ''),
    NULLIF(TRIM(NEW.raw_user_meta_data ->> 'picture'), ''),
    ''
  );

  SELECT true, COALESCE(NULLIF(TRIM(customer_phone), ''), '')
  INTO v_is_paid, v_paid_phone
  FROM public.lynk_orders
  WHERE LOWER(TRIM(customer_email)) = LOWER(TRIM(COALESCE(NEW.email, '')))
  ORDER BY created_at DESC
  LIMIT 1;

  INSERT INTO public.profiles (id, email, display_name, avatar_url, whatsapp, role, is_approved)
  VALUES (
    NEW.id,
    NEW.email,
    v_name,
    v_avatar,
    COALESCE(v_paid_phone, ''),
    'student',
    COALESCE(v_is_paid, false)
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    display_name = COALESCE(NULLIF(public.profiles.display_name, ''), EXCLUDED.display_name),
    avatar_url = COALESCE(NULLIF(public.profiles.avatar_url, ''), EXCLUDED.avatar_url),
    whatsapp = COALESCE(NULLIF(public.profiles.whatsapp, ''), EXCLUDED.whatsapp),
    is_approved = public.profiles.is_approved OR EXCLUDED.is_approved;

  RETURN NEW;
END;
$$;

-- 3. RPC khusus service_role (dipanggil webhook Vercel) untuk mengaktifkan akun yang sudah ada
CREATE OR REPLACE FUNCTION public.approve_lynk_buyer(p_email text, p_phone text DEFAULT '')
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.profiles
  SET
    is_approved = true,
    whatsapp = CASE
      WHEN COALESCE(NULLIF(TRIM(whatsapp), ''), '') = ''
           AND COALESCE(NULLIF(TRIM(p_phone), ''), '') <> ''
      THEN p_phone
      ELSE whatsapp
    END
  WHERE LOWER(TRIM(COALESCE(email, ''))) = LOWER(TRIM(COALESCE(p_email, '')));
END;
$$;

REVOKE ALL ON FUNCTION public.approve_lynk_buyer(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.approve_lynk_buyer(text, text) TO service_role;
