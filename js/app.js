import {
  applySession,
  closeAccessModal,
  closeLoginModal,
  loginWithEmail,
  loginWithGoogle,
  logout,
  openLoginModal,
  openProfileModal
} from './auth.js';
import { renderCatalog } from './components/catalog.js';
import { renderMembers } from './components/members.js';
import { closeModal } from './components/modal.js';
import { renderPlayer } from './components/player.js';
import { renderProducts } from './components/products.js';
import { renderShowcases } from './components/showcases.js';
import { renderTemplates } from './components/templates.js';
import { renderTools } from './components/tools.js';
import { sb } from './config.js';
import { navigateTo, registerViewRenderers } from './router.js';
import { initPWA } from './pwa.js';
import { state } from './state.js';
import { initTheme, toggleDarkMode } from './utils.js';

function refreshCurrentView() {
  navigateTo(state.currentView || 'catalog');
}

document.addEventListener('DOMContentLoaded', async () => {
  initTheme();
  initPWA();

  const yearEl = document.getElementById('footerYear');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  registerViewRenderers({
    catalog: renderCatalog,
    player: renderPlayer,
    templates: renderTemplates,
    tools: renderTools,
    products: renderProducts,
    showcases: renderShowcases,
    members: renderMembers
  });

  // Event delegation untuk tombol navigasi [data-nav]
  document.addEventListener('click', e => {
    const navBtn = e.target.closest('[data-nav]');
    if (navBtn) {
      navigateTo(navBtn.dataset.nav);
    }
  });

  // Header & Auth Controls
  document.getElementById('themeToggleBtn')?.addEventListener('click', toggleDarkMode);
  document.getElementById('headerLoginBtn')?.addEventListener('click', openLoginModal);
  document.getElementById('closeLoginModalBtn')?.addEventListener('click', closeLoginModal);
  document.getElementById('googleLoginBtn')?.addEventListener('click', loginWithGoogle);
  document.getElementById('emailLoginForm')?.addEventListener('submit', e => loginWithEmail(e, refreshCurrentView));

  document.getElementById('togglePasswordBtn')?.addEventListener('click', () => {
    const input = document.getElementById('loginPassword');
    const icon = document.getElementById('eyeIcon');
    if (!input || !icon) return;
    const hidden = input.type === 'password';
    input.type = hidden ? 'text' : 'password';
    icon.className = hidden ? 'fa-solid fa-eye-slash text-xs' : 'fa-solid fa-eye text-xs';
  });

  document.getElementById('logoutBtn')?.addEventListener('click', () => logout(() => navigateTo('catalog')));
  document.getElementById('profileBtn')?.addEventListener('click', () => openProfileModal(refreshCurrentView));
  document.getElementById('openProfileFromBannerBtn')?.addEventListener('click', () => openProfileModal(refreshCurrentView));

  document.getElementById('closeModalBtn')?.addEventListener('click', closeModal);
  document.getElementById('closeAccessModalBtn')?.addEventListener('click', closeAccessModal);
  document.getElementById('accessLoginBtn')?.addEventListener('click', () => {
    closeAccessModal();
    openLoginModal();
  });

  // Inisialisasi sesi awal Supabase Auth
  const {
    data: { session }
  } = await sb.auth.getSession();

  if (window.location.hash === '#') {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  await applySession(session, () => navigateTo('catalog'));

  sb.auth.onAuthStateChange((event, nextSession) => {
    if (event === 'INITIAL_SESSION') return;
    const sameUser = (nextSession?.user?.id || null) === (state.session?.user?.id || null);
    if (event === 'SIGNED_IN' && sameUser) return;
    setTimeout(() => {
      applySession(nextSession, refreshCurrentView);
    }, 0);
  });
});
