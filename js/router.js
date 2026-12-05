import { isAdmin, state } from './state.js';

const VIEW_IDS = {
  catalog: 'viewCatalog',
  player: 'viewPlayer',
  templates: 'viewTemplates',
  tools: 'viewTools',
  products: 'viewProducts',
  showcases: 'viewShowcases',
  members: 'viewMembers'
};

let viewRenderers = {};

export function registerViewRenderers(renderers) {
  viewRenderers = renderers || {};
}

export function navigateTo(view) {
  if (view === 'members' && !isAdmin()) {
    view = 'catalog';
  }

  if (!VIEW_IDS[view]) {
    view = 'catalog';
  }

  // Hentikan pemutaran YouTube saat meninggalkan halaman Player
  if (state.currentView === 'player' && view !== 'player') {
    const iframe = document.getElementById('youtubeIframe');
    if (iframe) iframe.src = '';
  }

  state.currentView = view;

  Object.values(VIEW_IDS).forEach(id => {
    document.getElementById(id)?.classList.add('hidden');
  });

  document.getElementById(VIEW_IDS[view])?.classList.remove('hidden');

  document.querySelectorAll('.desktop-nav-item, .mobile-nav-item').forEach(btn => {
    const isActive = btn.dataset.nav === view;
    btn.classList.toggle('active', isActive);
  });

  if (typeof viewRenderers[view] === 'function') {
    viewRenderers[view]();
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
}
