import { deleteRowById, loadAllData, saveRow } from '../api.js';
import { sb } from '../config.js';
import { isAdmin, isApprovedMember, state } from '../state.js';
import { esc, sanitizeSafeUrl, toast, validateText } from '../utils.js';
import { checkboxField, closeModal, confirmDialog, field, openModal, selectField } from './modal.js';

let listenersBound = false;

export function bindCommunityListeners() {
  if (listenersBound) return;
  listenersBound = true;

  document.getElementById('addTestimonialBtn')?.addEventListener('click', () => openTestimonialModal());
  document.getElementById('submitShowcaseBtn')?.addEventListener('click', () => openShowcaseModal());

  document.getElementById('testimonialGrid')?.addEventListener('click', e => {
    const editBtn = e.target.closest('[data-edit-testimonial]');
    if (editBtn) {
      openTestimonialModal(editBtn.dataset.editTestimonial);
      return;
    }
    const delBtn = e.target.closest('[data-delete-testimonial]');
    if (delBtn) {
      deleteTestimonial(delBtn.dataset.deleteTestimonial);
    }
  });

  const handleShowcaseClick = async e => {
    const approveBtn = e.target.closest('[data-toggle-showcase-approve]');
    if (approveBtn) {
      const id = approveBtn.dataset.toggleShowcaseApprove;
      const nextVal = approveBtn.dataset.nextVal === 'true';
      try {
        await saveRow('member_showcases', { is_approved: nextVal }, id);
        await loadAllData({ silent: true });
        renderShowcases();
        renderHomeShowcases();
        toast(nextVal ? 'Karya disetujui & tampil publik!' : 'Karya disembunyikan.', 'success');
      } catch (err) {
        toast(err.message || 'Gagal memperbarui status karya.', 'error');
      }
      return;
    }

    const editBtn = e.target.closest('[data-edit-showcase]');
    if (editBtn) {
      openShowcaseModal(editBtn.dataset.editShowcase);
      return;
    }

    const delBtn = e.target.closest('[data-delete-showcase]');
    if (delBtn) {
      deleteShowcase(delBtn.dataset.deleteShowcase);
    }
  };

  document.getElementById('showcasesGrid')?.addEventListener('click', handleShowcaseClick);
  document.getElementById('homeShowcaseGrid')?.addEventListener('click', handleShowcaseClick);
}

/* ============================================================
   PAMERAN KARYA MEMBER
   ============================================================ */

export function renderHomeShowcases() {
  bindCommunityListeners();
  const grid = document.getElementById('homeShowcaseGrid');
  if (!grid) return;

  const list = state.showcases.filter(s => s.is_approved).slice(0, 3);
  if (!list.length) {
    grid.innerHTML = `
      <div class="col-span-full py-8 text-center text-xs text-slate-400 bg-white dark:bg-dark-card rounded-3xl border border-slate-100 dark:border-dark-border">
        Belum ada karya member yang ditampilkan.
      </div>
    `;
    return;
  }

  grid.innerHTML = list.map(s => renderShowcaseCardHtml(s, false)).join('');
}

export function renderShowcases() {
  bindCommunityListeners();
  const grid = document.getElementById('showcasesGrid');
  if (!grid) return;

  const myId = state.session?.user?.id;
  const list = state.showcases.filter(s => s.is_approved || s.user_id === myId || isAdmin());

  if (!list.length) {
    grid.innerHTML = `
      <div class="col-span-full py-12 text-center text-xs sm:text-sm text-slate-400 bg-white dark:bg-dark-card rounded-3xl border border-slate-100 dark:border-dark-border">
        Belum ada karya member. Member Aktif dapat mengirim proyek pertamanya lewat tombol <b>Kirim Karya Saya</b>.
      </div>
    `;
    return;
  }

  grid.innerHTML = list.map(s => renderShowcaseCardHtml(s, true)).join('');
}

function renderShowcaseCardHtml(s, showManageControls) {
  const imgUrl = sanitizeSafeUrl(s.image_url);
  const demoUrl = sanitizeSafeUrl(s.demo_url);
  const course = state.courses.find(c => c.id === s.course_id);

  return `
    <article class="bg-white dark:bg-dark-card rounded-3xl border border-slate-100 dark:border-dark-border overflow-hidden shadow-sm flex flex-col">
      <div class="aspect-video bg-slate-100 dark:bg-dark-border/60 relative overflow-hidden flex items-center justify-center">
        ${
          imgUrl
            ? `<img src="${esc(imgUrl)}" alt="${esc(s.title)}" class="w-full h-full object-cover">`
            : `<div class="text-slate-400"><i class="fa-solid fa-laptop-code text-4xl"></i></div>`
        }
        ${
          !s.is_approved
            ? `<span class="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-amber-500 text-white text-[10px] font-extrabold">Menunggu ACC</span>`
            : ''
        }
      </div>

      <div class="p-5 flex-1 flex flex-col">
        <div class="flex items-center justify-between gap-2 text-[10px] font-bold text-slate-400">
          <span class="text-rose-600 dark:text-rose-400 uppercase truncate">
            <i class="fa-solid fa-user-pen mr-1"></i>${esc(s.author_name)}
          </span>
          ${course ? `<span class="truncate max-w-[140px]">${esc(course.title)}</span>` : ''}
        </div>

        <h3 class="mt-1.5 text-base font-extrabold line-clamp-2">${esc(s.title)}</h3>
        <p class="mt-1.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-3 leading-relaxed">
          ${esc(s.description || '')}
        </p>

        <div class="mt-auto pt-4 space-y-2">
          ${
            demoUrl
              ? `<a href="${esc(demoUrl)}" target="_blank" rel="noopener noreferrer"
                   class="w-full py-2.5 bg-slate-100 dark:bg-dark-border hover:bg-brand-600 hover:text-white text-xs font-bold rounded-xl flex justify-center items-center transition">
                   <i class="fa-solid fa-arrow-up-right-from-square mr-1.5"></i>Lihat Karya / Demo
                 </a>`
              : ''
          }

          ${
            showManageControls && isAdmin()
              ? `<div class="grid grid-cols-3 gap-1.5 pt-1">
                   <button type="button" data-toggle-showcase-approve="${esc(s.id)}" data-next-val="${!s.is_approved}"
                     class="py-2 rounded-xl text-[11px] font-bold ${
                       s.is_approved
                         ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-300'
                         : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300'
                     }">
                     ${s.is_approved ? 'Sembunyikan' : 'ACC'}
                   </button>
                   <button type="button" data-edit-showcase="${esc(s.id)}" class="py-2 bg-slate-100 dark:bg-dark-border rounded-xl text-[11px] font-bold">Edit</button>
                   <button type="button" data-delete-showcase="${esc(s.id)}" class="py-2 bg-rose-50 dark:bg-rose-950/30 text-rose-600 rounded-xl text-[11px] font-bold">Hapus</button>
                 </div>`
              : ''
          }
        </div>
      </div>
    </article>
  `;
}

export function openShowcaseModal(id = '') {
  if (!isApprovedMember()) return;
  const x = state.showcases.find(a => a.id === id) || {};
  const courseOpts = [['', 'Umum / Bebas'], ...state.courses.map(c => [c.id, c.title])];

  openModal(
    id ? 'Edit Karya Member' : 'Kirim Karya Saya',
    [
      field('title', 'Judul Karya / Aplikasi', x.title || ''),
      field('author_name', 'Nama Pembuat', x.author_name || state.profile?.display_name || ''),
      selectField('course_id', 'Dari Kelas', x.course_id || '', courseOpts),
      field('description', 'Cerita Singkat Karya', x.description || '', 'textarea'),
      field('image_url', 'URL Screenshot Karya (opsional)', x.image_url || '', 'url', 'https://...'),
      field('demo_url', 'URL Live Demo / Link Proyek', x.demo_url || '', 'url', 'https://...'),
      ...(isAdmin() ? [checkboxField('is_approved', 'Tampilkan di Publik (ACC)', Boolean(x.is_approved))] : [])
    ],
    async values => {
      const payload = {
        user_id: x.user_id || state.session.user.id,
        course_id: values.course_id || null,
        author_name: validateText(values.author_name, { label: 'Nama Pembuat', required: true, maxLen: 80 }),
        title: validateText(values.title, { label: 'Judul Karya', required: true, maxLen: 140 }),
        description: validateText(values.description, { label: 'Cerita Singkat', maxLen: 1200 }),
        image_url: validateText(values.image_url, { label: 'URL Screenshot', isUrl: true, maxLen: 500 }),
        demo_url: validateText(values.demo_url, { label: 'URL Demo', isUrl: true, maxLen: 500 }),
        is_approved: isAdmin() ? Boolean(values.is_approved) : false
      };

      if (id) {
        const { error } = await sb.from('member_showcases').update(payload).eq('id', id);
        if (error) throw error;
      } else {
        const { error } = await sb.from('member_showcases').insert(payload);
        if (error) throw error;
      }

      await loadAllData({ silent: true });
      closeModal();
      renderShowcases();
      renderHomeShowcases();
      toast(
        isAdmin() ? 'Karya tersimpan.' : 'Karya berhasil dikirim! Menunggu persetujuan Admin.',
        'success'
      );
    }
  );
}

async function deleteShowcase(id) {
  if (!isAdmin()) return;
  const ok = await confirmDialog({
    title: 'Hapus Karya Member?',
    message: 'Karya ini akan dihapus permanen.',
    okText: 'Hapus'
  });
  if (!ok) return;

  try {
    await deleteRowById('member_showcases', id);
    await loadAllData();
    renderShowcases();
    renderHomeShowcases();
    toast('Karya dihapus.', 'success');
  } catch (err) {
    toast(err.message || 'Gagal menghapus karya.', 'error');
  }
}

/* ============================================================
   TESTIMONI
   ============================================================ */

export function renderTestimonials() {
  bindCommunityListeners();
  const grid = document.getElementById('testimonialGrid');
  if (!grid) return;

  const list = state.testimonials.filter(t => t.is_published || isAdmin());
  if (!list.length) {
    grid.innerHTML = `
      <div class="col-span-full py-8 text-center text-xs text-slate-400 bg-white dark:bg-dark-card rounded-3xl border border-slate-100 dark:border-dark-border">
        Belum ada testimoni yang dipublikasikan.
      </div>
    `;
    return;
  }

  grid.innerHTML = list
    .map(t => {
      const avatar = sanitizeSafeUrl(t.avatar_url);
      const stars = Math.min(5, Math.max(1, Number(t.rating) || 5));
      const starIcons = Array.from({ length: stars }, () => '<i class="fa-solid fa-star text-amber-400 text-[11px]"></i>').join('');

      return `
        <article class="bg-white dark:bg-dark-card rounded-3xl border border-slate-100 dark:border-dark-border p-5 shadow-sm flex flex-col justify-between gap-4">
          <div>
            <div class="flex items-center justify-between gap-2 mb-3">
              <div class="flex items-center gap-0.5">${starIcons}</div>
              ${
                !t.is_published && isAdmin()
                  ? `<span class="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-dark-border text-[9px] font-bold">Draft</span>`
                  : ''
              }
            </div>
            <p class="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed italic">
              "${esc(t.quote)}"
            </p>
          </div>

          <div class="pt-3 border-t border-slate-100 dark:border-dark-border">
            <div class="flex items-center gap-3">
              ${
                avatar
                  ? `<img src="${esc(avatar)}" alt="${esc(t.member_name)}" class="w-9 h-9 rounded-full object-cover shrink-0">`
                  : `<div class="w-9 h-9 rounded-full bg-brand-100 dark:bg-brand-900/50 text-brand-700 dark:text-sky-300 font-extrabold text-xs flex items-center justify-center shrink-0">${esc((t.member_name || 'M').charAt(0).toUpperCase())}</div>`
              }
              <div class="min-w-0">
                <div class="text-xs font-extrabold truncate">${esc(t.member_name)}</div>
                <div class="text-[10px] text-slate-400 truncate">
                  ${esc(t.member_role || 'Member')}${t.course_title ? ` • ${esc(t.course_title)}` : ''}
                </div>
              </div>
            </div>

            ${
              isAdmin()
                ? `<div class="grid grid-cols-2 gap-2 mt-3">
                     <button type="button" data-edit-testimonial="${esc(t.id)}" class="py-1.5 bg-slate-100 dark:bg-dark-border rounded-lg text-[11px] font-bold">Edit</button>
                     <button type="button" data-delete-testimonial="${esc(t.id)}" class="py-1.5 bg-rose-50 dark:bg-rose-950/30 text-rose-600 rounded-lg text-[11px] font-bold">Hapus</button>
                   </div>`
                : ''
            }
          </div>
        </article>
      `;
    })
    .join('');
}

export function openTestimonialModal(id = '') {
  if (!isAdmin()) return;
  const x = state.testimonials.find(a => a.id === id) || {};

  openModal(
    id ? 'Edit Testimoni' : 'Tambah Testimoni',
    [
      field('member_name', 'Nama Member', x.member_name || ''),
      field('member_role', 'Profesi / Status', x.member_role || 'Alumni Setyadigital'),
      field('course_title', 'Nama Kelas', x.course_title || ''),
      selectField('rating', 'Rating', x.rating ?? 5, [
        ['5', '5 Bintang'],
        ['4', '4 Bintang'],
        ['3', '3 Bintang']
      ]),
      field('quote', 'Isi Testimoni', x.quote || '', 'textarea'),
      field('avatar_url', 'URL Foto Profil (opsional)', x.avatar_url || '', 'url', 'https://...'),
      field('sort_order', 'Urutan', x.sort_order ?? 0, 'number'),
      checkboxField('is_published', 'Published', x.is_published !== false)
    ],
    async values => {
      const payload = {
        member_name: validateText(values.member_name, { label: 'Nama Member', required: true, maxLen: 80 }),
        member_role: validateText(values.member_role || 'Alumni Setyadigital', { label: 'Profesi', maxLen: 80 }),
        course_title: validateText(values.course_title, { label: 'Nama Kelas', maxLen: 120 }),
        rating: Math.min(5, Math.max(1, Number(values.rating) || 5)),
        quote: validateText(values.quote, { label: 'Isi Testimoni', required: true, maxLen: 1000 }),
        avatar_url: validateText(values.avatar_url, { label: 'URL Foto', isUrl: true, maxLen: 500 }),
        sort_order: Number(values.sort_order) || 0,
        is_published: Boolean(values.is_published)
      };

      await saveRow('testimonials', payload, id);
      await loadAllData({ silent: true });
      closeModal();
      renderTestimonials();
      toast('Testimoni tersimpan.', 'success');
    }
  );
}

async function deleteTestimonial(id) {
  if (!isAdmin()) return;
  const ok = await confirmDialog({
    title: 'Hapus Testimoni?',
    message: 'Testimoni ini akan dihapus permanen.',
    okText: 'Hapus'
  });
  if (!ok) return;

  try {
    await deleteRowById('testimonials', id);
    await loadAllData();
    renderTestimonials();
    toast('Testimoni dihapus.', 'success');
  } catch (err) {
    toast(err.message || 'Gagal menghapus testimoni.', 'error');
  }
}
