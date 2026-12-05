/**
 * Konfigurasi koneksi Supabase & konstanta aplikasi.
 * Catatan: Hanya gunakan Publishable / Anon Key di frontend.
 */

export const SUPABASE_URL = 'https://smkjhpntyzrijzopmdpa.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_tvCRmQJwoM8fWnAPz0kUFw_ilxwyb3K';

export const DEFAULT_WA_GROUP_URL =
  'https://chat.whatsapp.com/FVg6eKukPJS1cCZQk4wsBj?s=cl&p=a&ilr=1&amv=0';

export const DEFAULT_WA_ADMIN_NUMBER = '6281234567890';

export const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
