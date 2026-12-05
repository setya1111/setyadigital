/**
 * Utilitas keamanan (XSS, URL validation, CSV Formula Injection), format, dan UI feedback.
 */

export function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, m => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  }[m]));
}

/**
 * Validasi protokol URL agar hanya mengizinkan http/https (mencegah javascript: / data: XSS).
 */
export function sanitizeSafeUrl(rawUrl) {
  if (!rawUrl) return '';
  const trimmed = String(rawUrl).trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch (_) {
    return '';
  }
  return '';
}

export function openSafeUrl(rawUrl) {
  const safe = sanitizeSafeUrl(rawUrl);
  if (!safe) {
    toast('Tautan tidak valid atau kosong.', 'error');
    return;
  }
  window.open(safe, '_blank', 'noopener,noreferrer');
}

/**
 * Mencegah CSV / Spreadsheet Formula Injection saat Admin mengekspor data.
 */
export function sanitizeCsvCell(val) {
  const str = String(val ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * Validasi input form sebelum dikirim ke Supabase.
 */
export function validateText(value, { label, required = false, maxLen = 500, isUrl = false } = {}) {
  const trimmed = String(value ?? '').trim();
  if (required && !trimmed) {
    throw new Error(`${label} wajib diisi.`);
  }
  if (trimmed.length > maxLen) {
    throw new Error(`${label} maksimal ${maxLen} karakter.`);
  }
  if (isUrl && trimmed && !sanitizeSafeUrl(trimmed)) {
    throw new Error(`${label} harus berupa URL valid (diawali http:// atau https://).`);
  }
  return trimmed;
}

export function normalizeWhatsapp(raw) {
  let digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    digits = '62' + digits.slice(1);
  } else if (digits.startsWith('8')) {
    digits = '62' + digits;
  }
  return digits;
}

export function youtubeId(url) {
  if (!url) return '';
  try {
    const u = new URL(String(url).trim());
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    const allowedHosts = ['youtube.com', 'm.youtube.com', 'youtu.be', 'youtube-nocookie.com'];
    if (!allowedHosts.includes(host)) return '';

    let id = '';
    if (host === 'youtu.be') {
      id = u.pathname.split('/').filter(Boolean)[0] || '';
    } else if (u.pathname.startsWith('/shorts/') || u.pathname.startsWith('/embed/')) {
      id = u.pathname.split('/').filter(Boolean)[1] || '';
    } else {
      id = u.searchParams.get('v') || '';
    }

    return /^[A-Za-z0-9_-]{6,20}$/.test(id) ? id : '';
  } catch (_) {
    return '';
  }
}

export function youtubeEmbed(url) {
  const id = youtubeId(url);
  return id ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?rel=0` : '';
}

export function byOrder(a, b) {
  return (a?.sort_order || 0) - (b?.sort_order || 0);
}

export function formatRupiah(amount) {
  const num = Number(amount) || 0;
  if (num <= 0) return 'Gratis';
  return `Rp ${num.toLocaleString('id-ID')}`;
}

export function formatDate(iso) {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  } catch (_) {
    return '-';
  }
}

export function timeAgo(iso) {
  if (!iso) return 'Belum aktif';
  const diffSec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (Number.isNaN(diffSec) || diffSec < 0) return 'Baru saja';
  if (diffSec < 60) return 'Baru saja';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} mnt lalu`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} jam lalu`;
  return `${Math.floor(diffSec / 86400)} hari lalu`;
}

export async function copyText(text, successMsg = 'Berhasil disalin.') {
  if (!text) {
    toast('Teks kosong.', 'error');
    return;
  }
  if (!navigator.clipboard) {
    toast('Browser tidak mendukung salin otomatis.', 'error');
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    toast(successMsg, 'success');
  } catch (_) {
    toast('Gagal menyalin ke clipboard.', 'error');
  }
}

export function toast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const bg =
    type === 'success'
      ? 'bg-emerald-600'
      : type === 'error'
        ? 'bg-rose-600'
        : 'bg-slate-900 dark:bg-slate-800';

  const el = document.createElement('div');
  el.className = `${bg} text-white px-4 py-3 rounded-2xl shadow-xl text-xs font-bold pointer-events-auto transition-all`;
  el.textContent = message;
  container.appendChild(el);

  setTimeout(() => {
    el.remove();
  }, 3200);
}

export function loading(show, text = 'Memuat...') {
  const overlay = document.getElementById('loadingOverlay');
  const label = document.getElementById('loadingText');
  if (!overlay) return;
  if (label) label.textContent = text;
  overlay.classList.toggle('hidden', !show);
  overlay.classList.toggle('flex', show);
}

export function initTheme() {
  const saved = localStorage.getItem('setya_theme');
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  if (saved === 'dark' || (!saved && prefersDark)) {
    document.documentElement.classList.add('dark');
  }
}

export function toggleDarkMode() {
  document.documentElement.classList.toggle('dark');
  const isDark = document.documentElement.classList.contains('dark');
  localStorage.setItem('setya_theme', isDark ? 'dark' : 'light');
}
