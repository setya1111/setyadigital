import { toast } from './utils.js';

let deferredPrompt = null;

function isStandaloneMode() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

function isIosSafari() {
  const ua = window.navigator.userAgent || '';
  const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isWebkit = /WebKit/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
  return isIos && isWebkit;
}

function showInstallUI(show) {
  const headerBtn = document.getElementById('installAppBtn');
  const banner = document.getElementById('pwaInstallBanner');

  headerBtn?.classList.toggle('hidden', !show);
  headerBtn?.classList.toggle('inline-flex', show);

  const dismissed = localStorage.getItem('setya_pwa_dismissed') === '1';
  banner?.classList.toggle('hidden', !show || dismissed);
  banner?.classList.toggle('flex', show && !dismissed);
}

function openIosModal() {
  const modal = document.getElementById('iosInstallModal');
  if (!modal) return;
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

function closeIosModal() {
  const modal = document.getElementById('iosInstallModal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

async function triggerInstall() {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    deferredPrompt = null;
    if (outcome === 'accepted') {
      showInstallUI(false);
      toast('Aplikasi sedang dipasang ke layar utama!', 'success');
    }
    return;
  }

  if (isIosSafari()) {
    openIosModal();
    return;
  }

  toast('Gunakan menu browser (⋮) lalu pilih "Install app" / "Tambahkan ke layar utama".', 'info');
}

export function initPWA() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(err => {
        console.warn('SW registration failed:', err);
      });
    });
  }

  if (isStandaloneMode()) {
    showInstallUI(false);
    return;
  }

  if (isIosSafari()) {
    showInstallUI(true);
  }

  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredPrompt = e;
    showInstallUI(true);
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    showInstallUI(false);
    toast('Setyadigital berhasil dipasang di layar HP Anda!', 'success');
  });

  document.getElementById('installAppBtn')?.addEventListener('click', triggerInstall);
  document.getElementById('pwaInstallBannerBtn')?.addEventListener('click', triggerInstall);
  document.getElementById('pwaDismissBannerBtn')?.addEventListener('click', () => {
    localStorage.setItem('setya_pwa_dismissed', '1');
    document.getElementById('pwaInstallBanner')?.classList.add('hidden');
    document.getElementById('pwaInstallBanner')?.classList.remove('flex');
  });
  document.getElementById('closeIosInstallBtn')?.addEventListener('click', closeIosModal);
}
