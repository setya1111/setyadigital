import { deleteRowById, loadAllData, saveRow } from '../api.js';
import { isAdmin, isLoggedIn, state } from '../state.js';
import { esc, sanitizeSafeUrl, toast, validateText } from '../utils.js';
import { checkboxField, closeModal, confirmDialog, field, openModal, selectField } from './modal.js';
import { openCourse } from './player.js';
import { renderHomeShowcases, renderTestimonials } from './showcases.js';

let listenersBound = false;

export function bindCatalogListeners() {
  if (listenersBound) return;
  listenersBound = true;

  document.getElementById('addCourseBtn')?.addEventListener('click', () => openCourseModal());

  document.getElementById('courseSearchInput')?.addEventListener('input', e => {
    state.filters.courseSearch = e.target.value.trim().toLowerCase();
    renderCourseGridOnly();
  });

  document.getElementById('courseCategoryPills')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-category]');
    if (!btn) return;
    state.filters.courseCategory = btn.dataset.category || 'Semua';
    renderCatalog();
  });

  document.getElementById('courseGrid')?.addEventListener('click', e => {
    const openBtn = e.target.closest('[data-open-course]');
    if (openBtn) {
      openCourse(openBtn.dataset.openCourse);
      return;
    }
    const editBtn = e.target.closest('[data-edit-course]');
    if (editBtn) {
      openCourseModal(editBtn.dataset.editCourse);
      return;
    }
    const delBtn = e.target.closest('[data-delete-course]');
    if (delBtn) {
      deleteCourse(delBtn.dataset.deleteCourse);
    }
  });
}

export function renderCatalog() {
  bindCatalogListeners();
  updateTrustStats();
  renderCategoryPills();
  renderCourseGridOnly();
  renderHomeShowcases();
  renderTestimonials();
}

function updateTrustStats() {
  const publishedCourses = state.courses.filter(c => c.status === 'published');
  const totalLessons = publishedCourses.reduce((sum, c) => sum + (c.lessons?.length || 0), 0);
  const approvedShowcases = state.showcases.filter(s => s.is_approved).length;
  const publishedTestimonials = state.testimonials.filter(t => t.is_published).length;

  const setStat = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val);
  };

  setStat('statCoursesCount', publishedCourses.length);
  setStat('statLessonsCount', totalLessons);
  setStat('statShowcasesCount', approvedShowcases);
  setStat('statTestimonialsCount', publishedTestimonials);
}

function renderCategoryPills() {
  const box = document.getElementById('courseCategoryPills');
  if (!box) return;

  const visibleCourses = state.courses.filter(c => c.status === 'published' || isAdmin());
  const cats = ['Semua', ...new Set(visibleCourses.map(c => c.category || 'Umum').filter(Boolean))];

  if (!cats.includes(state.filters.courseCategory)) {
    state.filters.courseCategory = 'Semua';
  }

  box.innerHTML = cats
    .map(cat => {
      const active = state.filters.courseCategory === cat ? 'active' : '';
      return `
        <button type="button" data-category="${esc(cat)}"
          class="filter-pill ${active} px-3.5 py-1.5 rounded-full border border-slate-200 dark:border-dark-border bg-white dark:bg-dark-card text-xs font-bold">
          ${esc(cat)}
        </button>
      `;
    })
    .join('');
}

function renderCourseGridOnly() {
  const grid = document.getElementById('courseGrid');
  if (!grid) return;

  const search = state.filters.courseSearch;
  const cat = state.filters.courseCategory;

  const list = state.courses.filter(c => {
    if (c.status !== 'published' && !isAdmin()) return false;
    if (cat !== 'Semua' && (c.category || 'Umum') !== cat) return false;
    if (search) {
      const hay = `${c.title} ${c.category} ${c.description}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  if (!list.length) {
    grid.innerHTML = `
      <div class="col-span-full py-12 text-center text-xs sm:text-sm text-slate-400 bg-white dark:bg-dark-card rounded-3xl border border-slate-100 dark:border-dark-border">
        Tidak ada kelas yang cocok dengan filter saat ini.
      </div>
    `;
    return;
  }

  grid.innerHTML = list
    .map(c => {
      const totalLessons = c.lessons?.length || 0;
      const doneLessons = isLoggedIn()
        ? (c.lessons || []).filter(ls => state.myProgressIds.has(ls.id)).length
        : 0;
      const pct = totalLessons > 0 ? Math.round((doneLessons / totalLessons) * 100) : 0;
      const cover = sanitizeSafeUrl(c.cover_url);
      const hasNewLesson = (c.lessons || []).some(ls => ls.is_published !== false && ls.is_new);

      const accessBadge = c.is_free
        ? `<span class="px-2.5 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-extrabold uppercase">Gratis</span>`
        : `<span class="px-2.5 py-0.5 rounded-full bg-slate-900/80 text-white text-[10px] font-extrabold uppercase">Member</span>`;

      const newCourseBadge = hasNewLesson
        ? `<span class="px-2.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-extrabold uppercase shadow-sm">Baru</span>`
        : '';

      const statusBadge = isAdmin()
        ? `<span class="px-2 py-0.5 rounded-full bg-white/90 text-slate-800 text-[9px] font-black uppercase">${esc(c.status)}</span>`
        : '';

      return `
        <article class="bg-white dark:bg-dark-card rounded-2xl sm:rounded-3xl border border-slate-100 dark:border-dark-border overflow-hidden shadow-sm hover:shadow-xl transition flex flex-row md:flex-col">

          <!-- Thumbnail: compact kiri di mobile, penuh atas di desktop -->
          <div class="relative w-28 sm:w-36 md:w-full h-auto md:h-48 shrink-0 bg-slate-200 dark:bg-dark-border">
            ${
              cover
                ? `<img src="${esc(cover)}" alt="${esc(c.title)}" class="w-full h-full object-cover">`
                : `<div class="w-full h-full min-h-[116px] flex items-center justify-center text-slate-400"><i class="fa-solid fa-graduation-cap text-3xl md:text-5xl"></i></div>`
            }
            <div class="absolute top-2 left-2 flex flex-wrap gap-1">
              ${accessBadge}
              ${newCourseBadge}
            </div>
            ${statusBadge ? `<div class="absolute top-2 right-2">${statusBadge}</div>` : ''}
          </div>

          <!-- Konten -->
          <div class="p-3.5 sm:p-5 flex-1 flex flex-col min-w-0">
            <div class="text-[10px] font-extrabold uppercase tracking-wider text-brand-600 dark:text-sky-400 truncate">
              ${esc(c.category || 'Umum')}
            </div>

            <h3 class="text-sm sm:text-base font-extrabold mt-0.5 line-clamp-2 text-slate-900 dark:text-white">
              ${esc(c.title)}
            </h3>

            <p class="hidden md:line-clamp-2 text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
              ${esc(c.description || '')}
            </p>

            <div class="mt-2 md:mt-3 flex items-center justify-between text-[10px] text-slate-400 font-semibold">
              <span><i class="fa-regular fa-circle-play mr-1"></i>${totalLessons} materi</span>
              ${isLoggedIn() && totalLessons > 0 ? `<span class="text-brand-600 dark:text-sky-400 font-bold">${pct}% selesai</span>` : ''}
            </div>

            ${
              isLoggedIn() && totalLessons > 0
                ? `<div class="mt-1.5 h-1.5 bg-slate-100 dark:bg-dark-border rounded-full overflow-hidden">
                     <div class="h-full bg-brand-600 rounded-full" style="width:${pct}%"></div>
                   </div>`
                : ''
            }

            <div class="mt-auto pt-3 flex flex-col gap-1.5">
              <button type="button" data-open-course="${esc(c.id)}"
                class="w-full py-2 sm:py-2.5 bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs rounded-xl transition">
                <i class="fa-solid fa-play mr-1.5"></i>Buka Materi
              </button>

              ${
                isAdmin()
                  ? `<div class="grid grid-cols-2 gap-1.5">
                       <button type="button" data-edit-course="${esc(c.id)}"
                         class="py-1.5 bg-slate-100 dark:bg-dark-border rounded-lg text-[11px] font-bold hover:bg-slate-200 transition">
                         <i class="fa-solid fa-pen mr-1"></i>Edit
                       </button>
                       <button type="button" data-delete-course="${esc(c.id)}"
                         class="py-1.5 bg-rose-50 dark:bg-rose-950/30 text-rose-600 rounded-lg text-[11px] font-bold hover:bg-rose-100 transition">
                         <i class="fa-solid fa-trash mr-1"></i>Hapus
                       </button>
                     </div>`
                  : ''
              }
            </div>
          </div>
        </article>
      `;
    })
    .join('');
}

export function openCourseModal(id = '') {
  if (!isAdmin()) return;
  const c = state.courses.find(x => x.id === id) || {};

  openModal(
    id ? 'Edit Kelas' : 'Tambah Kelas',
    [
      field('title', 'Judul Kelas', c.title || ''),
      field('category', 'Kategori', c.category || 'Umum'),
      field('description', 'Deskripsi Singkat', c.description || '', 'textarea'),
      field('cover_url', 'URL Cover Gambar', c.cover_url || '', 'url', 'https://...'),
      selectField('status', 'Status Publikasi', c.status || 'published', [
        ['draft', 'Draft'],
        ['published', 'Published'],
        ['archived', 'Archived']
      ]),
      checkboxField('is_free', 'Kelas Gratis (Bisa diakses User Free)', Boolean(c.is_free)),
      field('sort_order', 'Urutan Tampil', c.sort_order ?? 0, 'number')
    ],
    async values => {
      const payload = {
        title: validateText(values.title, { label: 'Judul Kelas', required: true, maxLen: 150 }),
        category: validateText(values.category || 'Umum', { label: 'Kategori', required: true, maxLen: 60 }),
        description: validateText(values.description, { label: 'Deskripsi', maxLen: 1500 }),
        cover_url: validateText(values.cover_url, { label: 'URL Cover', isUrl: true, maxLen: 500 }),
        status: ['draft', 'published', 'archived'].includes(values.status) ? values.status : 'draft',
        is_free: Boolean(values.is_free),
        sort_order: Number(values.sort_order) || 0
      };

      await saveRow('courses', payload, id);
      await loadAllData({ silent: true });
      closeModal();
      renderCatalog();
      toast(id ? 'Kelas diperbarui.' : 'Kelas ditambahkan.', 'success');
    }
  );
}

async function deleteCourse(id) {
  if (!isAdmin()) return;
  const ok = await confirmDialog({
    title: 'Hapus Kelas?',
    message: 'Seluruh modul, materi, resource, dan progres terkait kelas ini akan terhapus permanen.',
    okText: 'Hapus Kelas'
  });
  if (!ok) return;

  try {
    await deleteRowById('courses', id);
    await loadAllData();
    renderCatalog();
    toast('Kelas dihapus.', 'success');
  } catch (err) {
    toast(err.message || 'Gagal menghapus kelas.', 'error');
  }
}
