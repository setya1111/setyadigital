import { sb } from './config.js';
import {
  getUserRoleLabel,
  getWaAdminUrl,
  getWaGroupUrl,
  isAdmin,
  isApprovedMember,
  isLoggedIn,
  state
} from './state.js';
import { loadAllData, updateMyProfile } from './api.js';
import { field, openModal, closeModal } from './components/modal.js';
import { loading, normalizeWhatsapp, sanitizeSafeUrl, toast, validateText } from './utils.js';

let authSyncInFlight = false;

export async function applySession(session, onSynced) {
  if (authSyncInFlight) return;
  authSyncInFlight = true;

  try {
    state.session = session || null;

    if (session?.user?.id) {
      const { data, error } = await sb
        .from('profiles')
        .select('*')
        .eq('id', session.user.id)
        .maybeSingle();

      if (error) {
        console.warn('Gagal mengambil profil:', error.message);
      }

      state.profile = data || {
        id: session.user.id,
        email: session.user.email,
        display_name: session.user.user_metadata?.full_name || session.user.email?.split('@')[0] || 'Member',
        avatar_url: session.user.user_metadata?.avatar_url || '',
        whatsapp: '',
        role: 'student',
        is_approved: false
      };
    } else {
      state.profile = null;
    }

    updateAuthUI();
    await loadAllData();
    bindPortalLinks();
    if (typeof onSynced === 'function') onSynced();
  } finally {
    authSyncInFlight = false;
  }
}

export function updateAuthUI() {
  const loginBtn = document.getElementById('headerLoginBtn');
  const userBox = document.getElementById('headerUserBox');
  const avatarImg = document.getElementById('headerAvatarImg');
  const avatarFallback = document.getElementById('headerAvatarFallback');
  const userNameEl = document.getElementById('headerUserName');
  const statusTextEl = document.getElementById('headerStatusText');
  const statusMobileEl = document.getElementById('headerStatusBadgeMobile');
  const waReminder = document.getElementById('whatsappReminderBanner');

  const logged = isLoggedIn();
  loginBtn?.classList.toggle('hidden', logged);
  userBox?.classList.toggle('hidden', !logged);
  userBox?.classList.toggle('flex', logged);

  const admin = isAdmin();
  document.getElementById('desktopNavMembers')?.classList.toggle('hidden', !admin);
  const mobileMembers = document.getElementById('mobileNavMembers');
  mobileMembers?.classList.toggle('hidden', !admin);
  mobileMembers?.classList.toggle('flex', admin);
  document.getElementById('addCourseBtn')?.classList.toggle('hidden', !admin);
  document.getElementById('addTestimonialBtn')?.classList.toggle('hidden', !admin);
  document.getElementById('addTemplateBtn')?.classList.toggle('hidden', !admin);
  document.getElementById('addToolBtn')?.classList.toggle('hidden', !admin);
  document.getElementById('addProductBtn')?.classList.toggle('hidden', !admin);
  document.getElementById('adminPlayerControls')?.classList.toggle('hidden', !admin);
  document.getElementById('submitShowcaseBtn')?.classList.toggle('hidden', !isApprovedMember());

  if (logged && state.profile) {
    const name = state.profile.display_name || state.profile.email?.split('@')[0] || 'Member';
    const roleLabel = getUserRoleLabel();
    const safeAvatar = sanitizeSafeUrl(state.profile.avatar_url);

    if (userNameEl) userNameEl.textContent = name;
    if (statusTextEl) statusTextEl.textContent = roleLabel;
    if (statusMobileEl) statusMobileEl.textContent = roleLabel;

    if (safeAvatar && avatarImg && avatarFallback) {
      avatarImg.src = safeAvatar;
      avatarImg.classList.remove('hidden');
      avatarFallback.classList.add('hidden');
    } else if (avatarImg && avatarFallback) {
      avatarImg.classList.add('hidden');
      avatarFallback.classList.remove('hidden');
      avatarFallback.textContent = name.charAt(0).toUpperCase();
    }

    const needsWa = !state.profile.whatsapp;
    waReminder?.classList.toggle('hidden', !needsWa);
  } else {
    waReminder?.classList.add('hidden');
  }
}

export function bindPortalLinks() {
  const groupUrl = sanitizeSafeUrl(getWaGroupUrl());
  ['waHeader', 'waHero', 'waFooter'].forEach(id => {
    const el = document.getElementById(id);
    if (el && groupUrl) el.href = groupUrl;
  });

  const tagline = state.settings?.site_tagline;
  const heroTitle = document.getElementById('heroTagline');
  if (heroTitle && tagline) heroTitle.textContent = tagline;

  const supportEmail = state.settings?.support_email;
  const emailLink = document.getElementById('supportEmailLink');
  if (emailLink && supportEmail) {
    emailLink.href = `mailto:${encodeURIComponent(supportEmail)}`;
  }
}

export function openLoginModal() {
  const modal = document.getElementById('loginModal');
  if (!modal) return;
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  document.getElementById('mobileNav')?.classList.add('hidden');
}

export function closeLoginModal() {
  const modal = document.getElementById('loginModal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
  document.getElementById('mobileNav')?.classList.remove('hidden');
}

export async function loginWithGoogle() {
  loading(true, 'Menghubungkan ke Google...');
  const { error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin + window.location.pathname
    }
  });
  if (error) {
    loading(false);
    toast(error.message || 'Gagal membuka login Google.', 'error');
  }
}

export async function loginWithEmail(e, onSuccess) {
  e.preventDefault();
  const emailEl = document.getElementById('loginEmail');
  const passEl = document.getElementById('loginPassword');
  const submitBtn = document.getElementById('emailLoginSubmitBtn');
  const email = emailEl?.value.trim() || '';
  const password = passEl?.value || '';

  if (!email || !password) return;
  if (submitBtn) submitBtn.disabled = true;
  loading(true, 'Memverifikasi akun...');

  try {
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) {
      toast(error.message || 'Email atau password salah.', 'error');
      return;
    }
    if (passEl) passEl.value = '';
    closeLoginModal();
    toast('Berhasil masuk!', 'success');
    await applySession(data.session, onSuccess);
  } finally {
    if (submitBtn) submitBtn.disabled = false;
    loading(false);
  }
}

export async function logout(onAfterLogout) {
  loading(true, 'Keluar...');
  await sb.auth.signOut();
  await applySession(null, onAfterLogout);
  loading(false);
  toast('Anda telah keluar.', 'info');
}

export function openProfileModal(onSaved) {
  if (!isLoggedIn() || !state.profile) return;

  openModal(
    'Profil & Nomor WhatsApp',
    [
      field('display_name', 'Nama Tampilan', state.profile.display_name || '', 'text', 'Nama Anda'),
      field('whatsapp', 'Nomor WhatsApp Aktif', state.profile.whatsapp || '', 'tel', 'Contoh: 081234567890')
    ],
    async values => {
      const display_name = validateText(values.display_name, {
        label: 'Nama Tampilan',
        required: true,
        maxLen: 80
      });
      const whatsapp = normalizeWhatsapp(values.whatsapp);
      if (whatsapp && (whatsapp.length < 10 || whatsapp.length > 16)) {
        throw new Error('Format nomor WhatsApp tidak valid.');
      }

      await updateMyProfile({ display_name, whatsapp });
      updateAuthUI();
      closeModal();
      toast('Profil berhasil diperbarui.', 'success');
      if (typeof onSaved === 'function') onSaved();
    }
  );
}

export function openAccessModal({ title = 'Akses Khusus Member Aktif', desc = '' } = {}) {
  const modal = document.getElementById('accessModal');
  const titleEl = document.getElementById('accessModalTitle');
  const descEl = document.getElementById('accessModalDesc');
  const waBtn = document.getElementById('accessWaBtn');
  const loginBtn = document.getElementById('accessLoginBtn');
  if (!modal) return;

  const logged = isLoggedIn();
  const userInfo = logged
    ? `${state.profile?.display_name || ''} (${state.profile?.email || ''})`
    : 'Calon Member';

  const msg = `Halo Admin Setyadigital, saya ${userInfo} ingin mengaktifkan akses Member LMS.`;

  if (titleEl) titleEl.textContent = title;
  if (descEl) {
    descEl.textContent =
      desc ||
      (logged
        ? 'Akun Anda saat ini berstatus Free. Hubungi Admin WhatsApp untuk aktivasi akses penuh seluruh kelas, template, dan tools.'
        : 'Masuk dengan Google terlebih dahulu atau hubungi Admin WhatsApp untuk mendaftar sebagai Member Aktif.');
  }
  if (waBtn) waBtn.href = getWaAdminUrl(msg);
  if (loginBtn) loginBtn.classList.toggle('hidden', logged);

  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

export function closeAccessModal() {
  const modal = document.getElementById('accessModal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}
