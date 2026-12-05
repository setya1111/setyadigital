import { deleteRowById, loadAllData, saveRow } from '../api.js';
import { openAccessModal, openLoginModal } from '../auth.js';
import { isAdmin, isApprovedMember, isLoggedIn, state } from '../state.js';
import { esc, sanitizeSafeUrl, toast, validateText } from '../utils.js';
import { checkboxField, closeModal, confirmDialog, field, openModal } from './modal.js';

let listenersBound = false;

function bindListeners() {
  if (listenersBound) return;
  listenersBound = true;

  document.getElementById('addToolBtn')?.addEventListener('click', () => openToolModal());

  document.getElementById('toolSearchInput')?.addEventListener('input', e => {
    state.filters.toolSearch = e.target.value.trim().toLowerCase();
    renderToolsGridOnly();
  });

  document.getElementById('toolCategoryPills')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-category]');
    if (!btn) return;
    state.filters.toolCategory = btn.dataset.category || 'Semua';
    renderTools();
  });

  document.getElementById('toolsGrid')?.addEventListener('click', e => {
    const editBtn = e.target.closest('[data-edit-tool]');
    if (editBtn) {
      openToolModal(editBtn.dataset.editTool);
      return;
    }
    const delBtn = e.target.closest('[data-delete-tool]');
    if (delBtn) {
      deleteTool(delBtn.dataset.deleteTool);
      return;
    }
    const lockAction = e.target.closest('[data-tool-lock-cta]');
    if (lockAction) {
      isLoggedIn() ? openAccessModal() : openLoginModal();
    }
  });
}

export function renderTools() {
  bindListeners();

  const searchWrap = document.getElementById('toolSearchWrap');
  const pillsBox = document.getElementById('toolCategoryPills');
  const grid = document.getElementById('toolsGrid');
  if (!grid) return;

  if (!isApprovedMember()) {
    searchWrap?.classList.add('hidden');
    if (pillsBox) pillsBox.innerHTML = '';
    grid.innerHTML = `
      <div class="col-span-full bg-white dark:bg-dark-card rounded-3xl border border-slate-100 dark:border-dark-border p-8 text-center max-w-lg mx-auto shadow-sm">
        <div class="mx-auto w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-300 flex items-center justify-center text-xl mb-3">
          <i class="fa-solid fa-lock"></i>
        </div>
        <h3 class="text-base font-extrabold">Koleksi Tools Khusus Member Aktif</h3>
        <p class="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
          Akses daftar AI Toolkit dan tools pilihan Setyadigital terbuka penuh setelah status Member Anda disetujui Admin.
        </p>
        <button type="button" data-tool-lock-cta="1"
          class="mt-5 px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold">
          ${isLoggedIn() ? 'Aktifkan Akses Member' : 'Masuk dengan Google'}
        </button>
      </div>
    `;
    return;
  }

  searchWrap?.classList.remove('hidden');
  renderCategoryPills();
  renderToolsGridOnly();
}

function renderCategoryPills() {
  const box = document.getElementById('toolCategoryPills');
  if (!box) return;

  const list = state.tools.filter(x => x.is_published || isAdmin());
  const cats = ['Semua', ...new Set(list.map(x => x.category || 'Umum').filter(Boolean))];
  if (!cats.includes(state.filters.toolCategory)) state.filters.toolCategory = 'Semua';

  box.innerHTML = cats
    .map(cat => {
      const active = state.filters.toolCategory === cat ? 'active' : '';
      return `
        <button type="button" data-category="${esc(cat)}"
          class="filter-pill ${active} px-3.5 py-1.5 rounded-full border border-slate-200 dark:border-dark-border bg-white dark:bg-dark-card text-xs font-bold">
          ${esc(cat)}
        </button>
      `;
    })
    .join('');
}

function renderToolsGridOnly() {
  const grid = document.getElementById('toolsGrid');
  if (!grid) return;

  const search = state.filters.toolSearch;
  const cat = state.filters.toolCategory;

  const list = state.tools.filter(x => {
    if (!x.is_published && !isAdmin()) return false;
    if (cat !== 'Semua' && (x.category || 'Umum') !== cat) return false;
    if (search) {
      const hay = `${x.name} ${x.category} ${x.description}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  if (!list.length) {
    grid.innerHTML = `
      <div class="col-span-full py-12 text-center text-xs sm:text-sm text-slate-400 bg-white dark:bg-dark-card rounded-3xl border border-slate-100 dark:border-dark-border">
        Belum ada tools yang sesuai.
      </div>
    `;
    return;
  }

  grid.innerHTML = list
    .map(t => {
      const safeUrl = sanitizeSafeUrl(t.url);
      return `
        <article class="bg-white dark:bg-dark-card rounded-3xl border border-slate-100 dark:border-dark-border p-5 sm:p-6 shadow-sm flex flex-col">
          <span class="text-[10px] font-extrabold uppercase text-emerald-600 dark:text-emerald-400">
            ${esc(t.category || 'Tools')}
          </span>
          <h3 class="mt-2 text-base font-extrabold">${esc(t.name)}</h3>
          <p class="mt-2 text-xs text-slate-500 dark:text-slate-400 line-clamp-3 leading-relaxed">
            ${esc(t.description || '')}
          </p>

          <div class="mt-auto pt-5 space-y-2">
            ${
              safeUrl
                ? `<a href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer"
                     class="w-full py-2.5 bg-slate-100 dark:bg-dark-border hover:bg-emerald-500 hover:text-white text-xs font-bold rounded-xl flex justify-center items-center transition">
                     <i class="fa-solid fa-arrow-up-right-from-square mr-1.5"></i>Buka Tool
                   </a>`
                : ''
            }
            ${
              isAdmin()
                ? `<div class="grid grid-cols-2 gap-2">
                     <button type="button" data-edit-tool="${esc(t.id)}" class="py-2 bg-slate-100 dark:bg-dark-border rounded-xl text-xs font-bold">Edit</button>
                     <button type="button" data-delete-tool="${esc(t.id)}" class="py-2 bg-rose-50 dark:bg-rose-950/30 text-rose-600 rounded-xl text-xs font-bold">Hapus</button>
                   </div>`
                : ''
            }
          </div>
        </article>
      `;
    })
    .join('');
}

export function openToolModal(id = '') {
  if (!isAdmin()) return;
  const x = state.tools.find(a => a.id === id) || {};

  openModal(
    id ? 'Edit Tool' : 'Tambah Tool',
    [
      field('name', 'Nama Tool', x.name || ''),
      field('category', 'Kategori', x.category || 'AI Toolkit'),
      field('description', 'Deskripsi', x.description || '', 'textarea'),
      field('url', 'URL Tool', x.url || '', 'url', 'https://...'),
      field('sort_order', 'Urutan', x.sort_order ?? 0, 'number'),
      checkboxField('is_published', 'Published', x.is_published !== false)
    ],
    async values => {
      const payload = {
        name: validateText(values.name, { label: 'Nama Tool', required: true, maxLen: 120 }),
        category: validateText(values.category || 'AI Toolkit', { label: 'Kategori', required: true, maxLen: 60 }),
        description: validateText(values.description, { label: 'Deskripsi', maxLen: 1500 }),
        url: validateText(values.url, { label: 'URL Tool', required: true, isUrl: true, maxLen: 500 }),
        sort_order: Number(values.sort_order) || 0,
        is_published: Boolean(values.is_published)
      };

      await saveRow('tools', payload, id);
      await loadAllData({ silent: true });
      closeModal();
      renderTools();
      toast('Tool tersimpan.', 'success');
    }
  );
}

async function deleteTool(id) {
  if (!isAdmin()) return;
  const ok = await confirmDialog({
    title: 'Hapus Tool?',
    message: 'Tool ini akan dihapus permanen.',
    okText: 'Hapus'
  });
  if (!ok) return;

  try {
    await deleteRowById('tools', id);
    await loadAllData();
    renderTools();
    toast('Tool dihapus.', 'success');
  } catch (err) {
    toast(err.message || 'Gagal menghapus tool.', 'error');
  }
}
