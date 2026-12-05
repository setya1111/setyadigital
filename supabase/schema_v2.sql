-- ============================================================================
-- SETYADIGITAL LEARNING HUB (LMS v2.0) — SUPABASE SCHEMA & RLS
-- Jalankan seluruh skrip ini di SQL Editor pada PROJECT SUPABASE BARU.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. TABEL UTAMA
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  display_name text DEFAULT '',
  avatar_url text DEFAULT '',
  whatsapp text DEFAULT '',
  role text NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
  is_approved boolean NOT NULL DEFAULT false,
  admin_note text DEFAULT '',
  last_active_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.courses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  category text NOT NULL DEFAULT 'Umum',
  description text DEFAULT '',
  cover_url text DEFAULT '',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  is_free boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.modules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  title text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.lessons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  module_id uuid NOT NULL REFERENCES public.modules(id) ON DELETE CASCADE,
  title text NOT NULL,
  youtube_url text DEFAULT '',
  notes text DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  is_published boolean NOT NULL DEFAULT true,
  is_preview boolean NOT NULL DEFAULT false,
  is_new boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.lesson_resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id uuid NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  title text NOT NULL,
  url text NOT NULL,
  resource_type text NOT NULL DEFAULT 'link',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  category text NOT NULL DEFAULT 'Umum',
  description text DEFAULT '',
  sheet_url text DEFAULT '',
  prompt_text text DEFAULT '',
  demo_url text DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  is_published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.tools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  category text NOT NULL DEFAULT 'AI & Tools',
  description text DEFAULT '',
  url text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  is_published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  price numeric(12,0) NOT NULL DEFAULT 0 CHECK (price >= 0),
  description text DEFAULT '',
  image_url text DEFAULT '',
  checkout_url text DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  is_published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.lesson_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  lesson_id uuid NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  completed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, lesson_id)
);

CREATE TABLE IF NOT EXISTS public.testimonials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_name text NOT NULL,
  member_role text DEFAULT 'Alumni Setyadigital',
  avatar_url text DEFAULT '',
  course_title text DEFAULT '',
  rating integer NOT NULL DEFAULT 5 CHECK (rating BETWEEN 1 AND 5),
  quote text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  is_published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.member_showcases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  course_id uuid REFERENCES public.courses(id) ON DELETE SET NULL,
  author_name text NOT NULL,
  title text NOT NULL,
  description text DEFAULT '',
  image_url text DEFAULT '',
  demo_url text DEFAULT '',
  is_approved boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.settings (
  key text PRIMARY KEY,
  value text NOT NULL DEFAULT '',
  label text DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Seed pengaturan default (bisa diubah langsung dari menu Pengaturan Admin)
INSERT INTO public.settings (key, value, label) VALUES
  ('wa_group_url', 'https://chat.whatsapp.com/FVg6eKukPJS1cCZQk4wsBj?s=cl&p=a&ilr=1&amv=0', 'Link Grup WhatsApp Komunitas'),
  ('wa_admin_number', '6281234567890', 'Nomor WhatsApp Admin (format 62...)'),
  ('site_tagline', 'Bangun Ekosistem Digital & Kuasai Skill E-Course', 'Judul Banner Utama'),
  ('support_email', 'support@setyadigital.id', 'Email Bantuan')
ON CONFLICT (key) DO NOTHING;

-- Indeks performa untuk query monitoring & player
CREATE INDEX IF NOT EXISTS idx_modules_course_id ON public.modules(course_id);
CREATE INDEX IF NOT EXISTS idx_lessons_module_id ON public.lessons(module_id);
CREATE INDEX IF NOT EXISTS idx_resources_lesson_id ON public.lesson_resources(lesson_id);
CREATE INDEX IF NOT EXISTS idx_progress_user_id ON public.lesson_progress(user_id);
CREATE INDEX IF NOT EXISTS idx_progress_course_id ON public.lesson_progress(course_id);
CREATE INDEX IF NOT EXISTS idx_showcases_approved ON public.member_showcases(is_approved);

-- ----------------------------------------------------------------------------
-- 2. FUNGSI KEAMANAN & TRIGGER OTOMATIS
-- ----------------------------------------------------------------------------

-- Cek apakah user saat ini admin (SECURITY DEFINER mencegah infinite recursion RLS)
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

-- Cek apakah user saat ini member aktif (atau admin)
CREATE OR REPLACE FUNCTION public.is_approved_member()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND (is_approved = true OR role = 'admin')
  );
$$;

-- Trigger otomatis membuat/melengkapi profil saat user baru daftar via Google OAuth / Email
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text;
  v_avatar text;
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

  INSERT INTO public.profiles (id, email, display_name, avatar_url, role, is_approved)
  VALUES (NEW.id, NEW.email, v_name, v_avatar, 'student', false)
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    display_name = COALESCE(NULLIF(public.profiles.display_name, ''), EXCLUDED.display_name),
    avatar_url = COALESCE(NULLIF(public.profiles.avatar_url, ''), EXCLUDED.avatar_url);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Cegah privilege escalation: non-admin tidak bisa mengubah kolom role, is_approved, atau admin_note miliknya sendiri
CREATE OR REPLACE FUNCTION public.protect_profile_privileged_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    NEW.role := OLD.role;
    NEW.is_approved := OLD.is_approved;
    NEW.admin_note := OLD.admin_note;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_columns ON public.profiles;
CREATE TRIGGER trg_protect_profile_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_privileged_columns();

-- Cegah non-admin menyetujui (is_approved = true) karya member secara langsung saat INSERT/UPDATE
CREATE OR REPLACE FUNCTION public.protect_showcase_approval()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    IF TG_OP = 'INSERT' THEN
      NEW.is_approved := false;
    ELSIF TG_OP = 'UPDATE' THEN
      NEW.is_approved := false; -- Edit karya oleh member wajib review ulang admin
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_showcase_approval ON public.member_showcases;
CREATE TRIGGER trg_protect_showcase_approval
  BEFORE INSERT OR UPDATE ON public.member_showcases
  FOR EACH ROW EXECUTE FUNCTION public.protect_showcase_approval();

-- RPC aman untuk intip silabus (hanya mengembalikan judul & urutan, TANPA youtube_url atau notes)
DROP FUNCTION IF EXISTS public.get_public_syllabus();
CREATE OR REPLACE FUNCTION public.get_public_syllabus()
RETURNS TABLE (
  id uuid,
  module_id uuid,
  course_id uuid,
  title text,
  sort_order integer,
  is_preview boolean,
  is_new boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    l.id,
    l.module_id,
    m.course_id,
    l.title,
    l.sort_order,
    l.is_preview,
    l.is_new
  FROM public.lessons l
  JOIN public.modules m ON m.id = l.module_id
  JOIN public.courses c ON c.id = m.course_id
  WHERE l.is_published = true
    AND c.status = 'published'
  ORDER BY m.sort_order ASC, l.sort_order ASC;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_syllabus() TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. AKTIFKAN ROW LEVEL SECURITY (RLS)
-- ----------------------------------------------------------------------------

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.testimonials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_showcases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;

-- PROFILES
CREATE POLICY "profiles_select_self_or_admin"
  ON public.profiles FOR SELECT
  USING (id = auth.uid() OR public.is_admin());

CREATE POLICY "profiles_update_self_or_admin"
  ON public.profiles FOR UPDATE
  USING (id = auth.uid() OR public.is_admin())
  WITH CHECK (id = auth.uid() OR public.is_admin());

-- COURSES (Publik bisa lihat yang published; Admin full)
CREATE POLICY "courses_select_published_or_admin"
  ON public.courses FOR SELECT
  USING (status = 'published' OR public.is_admin());

CREATE POLICY "courses_admin_all"
  ON public.courses FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- MODULES (Publik bisa lihat modul milik course published; Admin full)
CREATE POLICY "modules_select_published_or_admin"
  ON public.modules FOR SELECT
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = modules.course_id AND c.status = 'published'
    )
  );

CREATE POLICY "modules_admin_all"
  ON public.modules FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- LESSONS (Hanya video preview, kelas gratis untuk user login, member aktif, atau admin)
CREATE POLICY "lessons_select_authorized"
  ON public.lessons FOR SELECT
  USING (
    public.is_admin()
    OR (
      is_published = true
      AND EXISTS (
        SELECT 1
        FROM public.modules m
        JOIN public.courses c ON c.id = m.course_id
        WHERE m.id = lessons.module_id
          AND c.status = 'published'
          AND (
            lessons.is_preview = true
            OR public.is_approved_member()
            OR (auth.uid() IS NOT NULL AND c.is_free = true)
          )
      )
    )
  );

CREATE POLICY "lessons_admin_all"
  ON public.lessons FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- LESSON RESOURCES (Mengikuti hak akses lesson induk)
CREATE POLICY "resources_select_authorized"
  ON public.lesson_resources FOR SELECT
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.lessons l
      JOIN public.modules m ON m.id = l.module_id
      JOIN public.courses c ON c.id = m.course_id
      WHERE l.id = lesson_resources.lesson_id
        AND l.is_published = true
        AND c.status = 'published'
        AND (
          l.is_preview = true
          OR public.is_approved_member()
          OR (auth.uid() IS NOT NULL AND c.is_free = true)
        )
    )
  );

CREATE POLICY "resources_admin_all"
  ON public.lesson_resources FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- TEMPLATES (Khusus Member Aktif & Admin)
CREATE POLICY "templates_select_member_or_admin"
  ON public.templates FOR SELECT
  USING (
    public.is_admin()
    OR (is_published = true AND public.is_approved_member())
  );

CREATE POLICY "templates_admin_all"
  ON public.templates FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- TOOLS (Khusus Member Aktif & Admin)
CREATE POLICY "tools_select_member_or_admin"
  ON public.tools FOR SELECT
  USING (
    public.is_admin()
    OR (is_published = true AND public.is_approved_member())
  );

CREATE POLICY "tools_admin_all"
  ON public.tools FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- PRODUCTS (Terbuka untuk Guest, Free, Member & Admin)
CREATE POLICY "products_select_published_or_admin"
  ON public.products FOR SELECT
  USING (is_published = true OR public.is_admin());

CREATE POLICY "products_admin_all"
  ON public.products FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- LESSON PROGRESS (User kelola progresnya sendiri; Admin bisa lihat & hapus semua)
CREATE POLICY "progress_select_self_or_admin"
  ON public.lesson_progress FOR SELECT
  USING (user_id = auth.uid() OR public.is_admin());

CREATE POLICY "progress_insert_self"
  ON public.lesson_progress FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    AND (
      public.is_approved_member()
      OR EXISTS (
        SELECT 1 FROM public.courses c
        WHERE c.id = lesson_progress.course_id
          AND c.is_free = true
          AND c.status = 'published'
      )
    )
  );

CREATE POLICY "progress_delete_self_or_admin"
  ON public.lesson_progress FOR DELETE
  USING (user_id = auth.uid() OR public.is_admin());

-- TESTIMONIALS (Terbuka untuk publik bila published; Admin full)
CREATE POLICY "testimonials_select_published_or_admin"
  ON public.testimonials FOR SELECT
  USING (is_published = true OR public.is_admin());

CREATE POLICY "testimonials_admin_all"
  ON public.testimonials FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- MEMBER SHOWCASES (Publik lihat yang approved; Member submit; Admin moderasi)
CREATE POLICY "showcases_select_approved_owner_or_admin"
  ON public.member_showcases FOR SELECT
  USING (is_approved = true OR user_id = auth.uid() OR public.is_admin());

CREATE POLICY "showcases_insert_member"
  ON public.member_showcases FOR INSERT
  WITH CHECK (public.is_approved_member() AND user_id = auth.uid());

CREATE POLICY "showcases_update_owner_or_admin"
  ON public.member_showcases FOR UPDATE
  USING (user_id = auth.uid() OR public.is_admin())
  WITH CHECK (user_id = auth.uid() OR public.is_admin());

CREATE POLICY "showcases_delete_owner_or_admin"
  ON public.member_showcases FOR DELETE
  USING (user_id = auth.uid() OR public.is_admin());

-- SETTINGS (Dibaca publik untuk info WA/tagline; hanya Admin yang bisa ubah)
CREATE POLICY "settings_select_public"
  ON public.settings FOR SELECT
  USING (true);

CREATE POLICY "settings_admin_all"
  ON public.settings FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());
