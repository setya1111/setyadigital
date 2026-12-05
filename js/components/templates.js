import { deleteRowById, loadAllData, saveRow } from '../api.js';
import { openAccessModal, openLoginModal } from '../auth.js';
import { isAdmin, isApprovedMember, isLoggedIn, state } from '../state.js';
import { copyText, esc, sanitizeSafeUrl, toast, validateText } from '../utils.js';
import { checkboxField, closeModal, confirmDialog, field, openModal } from './modal.js';

let listenersBound = false;

function bindListeners() {
  if (listenersBound) return;
  listenersBound = true;

  document.getElementById('addTemplateBtn')?.addEventListener('click', () => openTemplateModal());

  document.getElementById('templateSearchInput')?.addEventListener('input', e => {
    state.filters.templateSearch = e.target.value.trim().toLowerCase();
    renderTemplatesGridOnly();
  });

  document.getElementById('templateCategoryPills')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-category]');
    if (!btn) return;
    state.filters.templateCategory = btn.dataset.category || 'Semua';
    renderTemplates();
  });

  document.getElementById('templatesGrid')?.addEventListener('click', e => {
    const promptBtn = e.target.closest('.copy-prompt-btn');
    if (promptBtn) {
      copyText(promptBtn.dataset.prompt || '', 'Prompt AI berhasil disalin.');
      return;
    }
    const editBtn = e.target.closest('[data-edit-template]');
    if (editBtn) {
      openTemplateModal(editBtn.dataset.editTemplate);
      return;
    }
    const delBtn = e.target.closest('[data-delete-template]');
    if (delBtn) {
      deleteTemplate(delBtn.dataset.deleteTemplate);
      return;
    }
    const lockAction = e.target.closest('[data-template-lock-cta]');
    if (lockAction) {
      isLoggedIn() ? openAccessModal() : openLoginModal();
    }
  });
}

export function renderTemplates() {
  bindListeners();

  const searchWrap = document.getElementById('templateSearchWrap');
  const pillsBox = document.getElementById('templateCategoryPills');
  const grid = document.getElementById('templatesGrid');
  if (!grid) return;

  if (!isApprovedMember()) {
    searchWrap?.classList.add('hidden');
    if (pillsBox) pillsBox.innerHTML = '';
    grid.innerHTML = `
      <div class="col-span-full bg-white dark:bg-dark-card rounded-3xl border border-slate-100 dark:border-dark-border p-8 text-center max-w-lg mx-auto shadow-sm">
        <div class="mx-auto w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-300 flex items-center justify-center text-xl mb-3">
          <i class="fa-solid fa-lock"></i>
        </div>
        <h3 class="text-base font-extrabold">Koleksi Template Khusus Member Aktif</h3>
        <p class="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
          Template WebApp, Google Sheets siap duplikat, dan Prompt AI lengkap hanya terbuka untuk Member yang sudah di-ACC Admin.
        </p>
        <button type="button" data-template-lock-cta="1"
          class="mt-5 px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold">
          ${isLoggedIn() ? 'Aktifkan Akses Member' : 'Masuk dengan Google'}
        </button>
      </div>
    `;
    return;
  }

  searchWrap?.classList.remove('hidden');
  renderCategoryPills();
  renderTemplatesGridOnly();
}

function renderCategoryPills() {
  const box = document.getElementById('templateCategoryPills');
  if (!box) return;

  const list = state.templates.filter(x => x.is_published || isAdmin());
  const cats = ['Semua', ...new Set(list.map(x => x.category || 'Umum').filter(Boolean))];
  if (!cats.includes(state.filters.templateCategory)) state.filters.templateCategory = 'Semua';

  box.innerHTML = cats
    .map(cat => {
      const active = state.filters.templateCategory === cat ? 'active' : '';
      return `
        <button type="button" data-category="${esc(cat)}"
          class="filter-pill ${active} px-3.5 py-1.5 rounded-full border border-slate-200 dark:border-dark-border bg-white dark:bg-dark-card text-xs font-bold">
          ${esc(cat)}
        </button>
      `;
    })
    .join('');
}

function renderTemplatesGridOnly() {
  const grid = document.getElementById('templatesGrid');
  if (!grid) return;

  const search = state.filters.templateSearch;
  const cat = state.filters.templateCategory;

  const list = state.templates.filter(x => {
    if (!x.is_published && !isAdmin()) return false;
    if (cat !== 'Semua' && (x.category || 'Umum') !== cat) return false;
    if (search) {
      const hay = `${x.title} ${x.category} ${x.description}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  if (!list.length) {
    grid.innerHTML = `
      <div class="col-span-full py-12 text-center text-xs sm:text-sm text-slate-400 bg-white dark:bg-dark-card rounded-3xl border border-slate-100 dark:border-dark-border">
        Belum ada template yang sesuai.
      </div>
    `;
    return;
  }

  grid.innerHTML = list
    .map(t => {
      const sheetUrl = sanitizeSafeUrl(t.sheet_url);
      const demoUrl = sanitizeSafeUrl(t.demo_url);

      return `
        <article class="bg-white dark:bg-dark-card rounded-3xl border border-slate-100 dark:border-dark-border p-5 sm:p-6 shadow-sm flex flex-col">
          <div class="flex items-center justify-between gap-3">
            <span class="px-3 py-1 rounded-full text-[10px] font-extrabold bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-300">
              ${esc(t.category || 'Umum')}
            </span>
            <i class="fa-solid fa-cubes-stacked text-indigo-500"></i>
          </div>

          <h3 class="mt-3.5 text-base font-extrabold">${esc(t.title)}</h3>
          <p class="mt-1.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-3 leading-relaxed">
            ${esc(t.description || '')}
          </p>

          <div class="mt-auto pt-5 space-y-2">
            <div class="grid grid-cols-2 gap-2">
              ${
                sheetUrl
                  ? `<a href="${esc(sheetUrl)}" target="_blank" rel="noopener noreferrer"
                       class="py-2.5 px-3 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold rounded-xl flex items-center justify-center text-center">
                       <i class="fa-solid fa-table mr-1.5"></i>Duplikat Sheet
                     </a>`
                  : ''
              }
              ${
                demoUrl
                  ? `<a href="${esc(demoUrl)}" target="_blank" rel="noopener noreferrer"
                       class="py-2.5 px-3 bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold rounded-xl flex items-center justify-center text-center ${sheetUrl ? '' : 'col-span-2'}">
                       <i class="fa-solid fa-arrow-up-right-from-square mr-1.5"></i>Live Demo
                     </a>`
                  : ''
              }
            </div>

            ${
              t.prompt_text
                ? `<button type="button" data-prompt="${esc(t.prompt_text)}"
                     class="copy-prompt-btn w-full py-2.5 bg-slate-100 dark:bg-dark-border hover:bg-slate-200 dark:hover:bg-dark-hover text-xs font-bold rounded-xl transition">
                     <i class="fa-solid fa-copy mr-1.5"></i>Salin Prompt AI
                   </button>`
                : ''
            }

            ${
              isAdmin()
                ? `<div class="grid grid-cols-2 gap-2 pt-1">
                     <button type="button" data-edit-template="${esc(t.id)}" class="py-2 bg-slate-100 dark:bg-dark-border rounded-xl text-xs font-bold">Edit</button>
                     <button type="button" data-delete-template="${esc(t.id)}" class="py-2 bg-rose-50 dark:bg-rose-950/30 text-rose-600 rounded-xl text-xs font-bold">Hapus</button>
                   </div>`
                : ''
            }
          </div>
        </article>
      `;
    })
    .join('');
}

export function openTemplateModal(id = '') {
  if (!isAdmin()) return;
  const x = state.templates.find(a => a.id === id) || {};

  openModal(
    id ? 'Edit Template' : 'Tambah Template',
    [
      field('title', 'Judul Template', x.title || ''),
      field('category', 'Kategori', x.category || 'WebApp'),
      field('description', 'Deskripsi', x.description || '', 'textarea'),
      field('sheet_url', 'Spreadsheet URL', x.sheet_url || '', 'url', 'https://docs.google.com/...'),
      field('prompt_text', 'Prompt AI', x.prompt_text || '', 'textarea'),
      field('demo_url', 'Demo URL', x.demo_url || '', 'url', 'https://...'),
      field('sort_order', 'Urutan', x.sort_order ?? 0, 'number'),
      checkboxField('is_published', 'Published', x.is_published !== false)
    ],
    async values => {
      const payload = {
        title: validateText(values.title, { label: 'Judul Template', required: true, maxLen: 150 }),
        category: validateText(values.category || 'Umum', { label: 'Kategori', required: true, maxLen: 60 }),
        description: validateText(values.description, { label: 'Deskripsi', maxLen: 1500 }),
        sheet_url: validateText(values.sheet_url, { label: 'Spreadsheet URL', isUrl: true, maxLen: 500 }),
        prompt_text: validateText(values.prompt_text, { label: 'Prompt AI', maxLen: 10000 }),
        demo_url: validateText(values.demo_url, { label: 'Demo URL', isUrl: true, maxLen: 500 }),
        sort_order: Number(values.sort_order) || 0,
        is_published: Boolean(values.is_published)
      };

      await saveRow('templates', payload, id);
      await loadAllData({ silent: true });
      closeModal();
      renderTemplates();
      toast('Template tersimpan.', 'success');
    }
  );
}

async function deleteTemplate(id) {
  if (!isAdmin()) return;
  const ok = await confirmDialog({
    title: 'Hapus Template?',
    message: 'Template ini akan dihapus permanen.',
    okText: 'Hapus'
  });
  if (!ok) return;

  try {
    await deleteRowById('templates', id);
    await loadAllData();
    renderTemplates();
    toast('Template dihapus.', 'success');
  } catch (err) {
    toast(err.message || 'Gagal menghapus template.', 'error');
  }
}
