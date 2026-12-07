import {
  deleteRowById,
  insertLessonWithResources,
  loadAllData,
  replaceLessonResources,
  saveRow,
  toggleLessonProgress,
  touchLastActive
} from '../api.js';
import { openAccessModal, openLoginModal } from '../auth.js';
import { navigateTo } from '../router.js';
import { canAccessLesson, isAdmin, isApprovedMember, isLoggedIn, state } from '../state.js';
import {
  byOrder,
  copyText,
  esc,
  formatDate,
  openSafeUrl,
  sanitizeSafeUrl,
  toast,
  validateText,
  youtubeEmbed,
  youtubeId
} from '../utils.js';
import { checkboxField, closeModal, confirmDialog, field, openModal, selectField } from './modal.js';

let listenersBound = false;

export function bindPlayerListeners() {
  if (listenersBound) return;
  listenersBound = true;

  document.getElementById('prevLessonBtn')?.addEventListener('click', () => stepLesson(-1));
  document.getElementById('nextLessonBtn')?.addEventListener('click', () => stepLesson(1));

  document.getElementById('toggleLessonCompleteBtn')?.addEventListener('click', async () => {
    const course = getActiveCourse();
    const lesson = getActiveLesson(course);
    if (!course || !lesson) return;
    if (!isLoggedIn()) {
      openLoginModal();
      return;
    }

    const willComplete = !state.myProgressIds.has(lesson.id);
    try {
      await toggleLessonProgress(course.id, lesson.id, willComplete);
      renderModules(course);
      updateCompleteButton(course, lesson);
      toast(willComplete ? 'Materi ditandai selesai!' : 'Status selesai dibatalkan.', 'success');
    } catch (err) {
      toast(err.message || 'Gagal memperbarui progres.', 'error');
    }
  });

  document.getElementById('openCertificateBtn')?.addEventListener('click', () => {
    const course = getActiveCourse();
    if (course) openCertificateModal(course);
  });

  document.getElementById('printCertificateBtn')?.addEventListener('click', () => window.print());
  document.getElementById('closeCertificateBtn')?.addEventListener('click', () => {
    const m = document.getElementById('certificateModal');
    m?.classList.add('hidden');
    m?.classList.remove('flex');
  });

  document.getElementById('addModuleBtn')?.addEventListener('click', () => openModuleModal());
  document.getElementById('addLessonBtn')?.addEventListener('click', () => openLessonModal());

  document.getElementById('moduleAccordionList')?.addEventListener('click', e => {
    const lessonBtn = e.target.closest('[data-load-lesson]');
    if (lessonBtn) {
      loadLesson(lessonBtn.dataset.loadLesson);
      return;
    }
    const editLessonBtn = e.target.closest('[data-edit-lesson]');
    if (editLessonBtn) {
      openLessonModal(editLessonBtn.dataset.editLesson);
      return;
    }
    const delLessonBtn = e.target.closest('[data-delete-lesson]');
    if (delLessonBtn) {
      deleteLesson(delLessonBtn.dataset.deleteLesson);
      return;
    }
    const editModBtn = e.target.closest('[data-edit-module]');
    if (editModBtn) {
      openModuleModal(editModBtn.dataset.editModule);
      return;
    }
    const delModBtn = e.target.closest('[data-delete-module]');
    if (delModBtn) {
      deleteModule(delModBtn.dataset.deleteModule);
    }
  });

  document.getElementById('currentLessonResources')?.addEventListener('click', e => {
    const copyBtn = e.target.closest('.copy-resource-btn');
    if (copyBtn) {
      copyText(copyBtn.dataset.url || '', 'Link resource berhasil disalin.');
      return;
    }
    const openBtn = e.target.closest('.open-resource-btn');
    if (openBtn) {
      openSafeUrl(openBtn.dataset.url || '');
    }
  });

  document.getElementById('playerLockCtaBtn')?.addEventListener('click', () => {
    if (!isLoggedIn()) {
      openLoginModal();
    } else {
      openAccessModal();
    }
  });
}

function getActiveCourse() {
  return state.courses.find(c => c.id === state.activeCourseId) || null;
}

function getActiveLesson(course) {
  return course?.lessons?.find(l => l.id === state.activeLessonId) || null;
}

export function openCourse(courseId) {
  bindPlayerListeners();
  state.activeCourseId = courseId;
  const course = getActiveCourse();
  if (!course) return;

  navigateTo('player');

  const topTitle = document.getElementById('playerCourseTitleTop');
  if (topTitle) topTitle.textContent = course.title;

  renderModules(course);

  if (course.lessons?.length) {
    const firstAccessible = course.lessons.find(ls => canAccessLesson(course, ls));
    loadLesson((firstAccessible || course.lessons[0]).id);
  } else {
    clearLesson();
  }
}

export function renderPlayer() {
  bindPlayerListeners();
  const course = getActiveCourse();
  if (!course) {
    navigateTo('catalog');
    return;
  }
  renderModules(course);
  if (state.activeLessonId) {
    loadLesson(state.activeLessonId);
  }
}

export function renderModules(course) {
  const box = document.getElementById('moduleAccordionList');
  if (!box) return;

  const lessons = course.lessons || [];
  updateCourseProgressUI(course);

  if (!course.modules?.length && !lessons.length) {
    box.innerHTML = `<div class="p-4 text-xs text-center text-slate-400">Belum ada modul atau materi.</div>`;
    return;
  }

  box.innerHTML = (course.modules || [])
    .map(mod => {
      const modLessons = lessons.filter(x => x.module_id === mod.id).sort(byOrder);

      return `
        <div class="py-3">
          <div class="px-2 flex items-center justify-between gap-2 mb-1.5">
            <div class="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 truncate">
              ${esc(mod.title)}
            </div>
            ${
              isAdmin()
                ? `<div class="flex items-center gap-1 shrink-0">
                     <button type="button" data-edit-module="${esc(mod.id)}" class="w-6 h-6 rounded bg-slate-100 dark:bg-dark-border text-slate-500 text-[10px]" title="Edit Modul">
                       <i class="fa-solid fa-pen"></i>
                     </button>
                     <button type="button" data-delete-module="${esc(mod.id)}" class="w-6 h-6 rounded bg-rose-50 dark:bg-rose-950/30 text-rose-600 text-[10px]" title="Hapus Modul">
                       <i class="fa-solid fa-trash"></i>
                     </button>
                   </div>`
                : ''
            }
          </div>

          <div class="space-y-1">
            ${
              modLessons.length
                ? modLessons
                    .map(ls => {
                      const accessible = canAccessLesson(course, ls);
                      const completed = isLoggedIn() && state.myProgressIds.has(ls.id);
                      const isActive = state.activeLessonId === ls.id;
                      const draftMark = isAdmin() && ls.is_published === false ? ' [Draft]' : '';

                      return `
                        <div class="flex items-center gap-1">
                          <button type="button" data-load-lesson="${esc(ls.id)}" id="lessonBtn-${esc(ls.id)}"
                            class="flex-1 min-w-0 text-left px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 text-xs transition ${
                              isActive
                                ? 'bg-brand-50 text-brand-600 dark:bg-brand-900/40 dark:text-sky-300 font-bold'
                                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-dark-hover'
                            }">
                            <span class="truncate">${esc(ls.title)}${esc(draftMark)}</span>
                            <span class="flex items-center gap-1.5 shrink-0">
                              ${ls.is_new ? `<span class="px-1.5 py-0.5 rounded bg-rose-500 text-white text-[9px] font-extrabold uppercase">Baru</span>` : ''}
                              ${ls.is_preview ? `<span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 text-[9px] font-extrabold">Preview</span>` : ''}
                              ${
                                completed
                                  ? `<i class="fa-solid fa-circle-check text-emerald-500 text-xs"></i>`
                                  : accessible
                                    ? `<i class="fa-solid fa-play text-[9px] opacity-50"></i>`
                                    : `<i class="fa-solid fa-lock text-[10px] text-amber-500"></i>`
                              }
                            </span>
                          </button>

                          ${
                            isAdmin()
                              ? `<button type="button" data-edit-lesson="${esc(ls.id)}" class="w-8 h-8 shrink-0 rounded-lg bg-slate-100 dark:bg-dark-border text-slate-500" title="Edit Materi">
                                   <i class="fa-solid fa-pen text-[10px]"></i>
                                 </button>
                                 <button type="button" data-delete-lesson="${esc(ls.id)}" class="w-8 h-8 shrink-0 rounded-lg bg-rose-50 dark:bg-rose-950/30 text-rose-600" title="Hapus Materi">
                                   <i class="fa-solid fa-trash text-[10px]"></i>
                                 </button>`
                              : ''
                          }
                        </div>
                      `;
                    })
                    .join('')
                : `<div class="px-3 py-2 text-[11px] text-slate-400 italic">Modul ini belum memiliki materi.</div>`
            }
          </div>
        </div>
      `;
    })
    .join('');
}

function updateCourseProgressUI(course) {
  const lessons = (course.lessons || []).filter(ls => ls.is_published !== false);
  const total = lessons.length;
  const done = isLoggedIn() ? lessons.filter(ls => state.myProgressIds.has(ls.id)).length : 0;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  const pctEl = document.getElementById('playerProgressPct');
  const barEl = document.getElementById('playerProgressBar');
  const detailEl = document.getElementById('playerProgressDetail');
  const certBtn = document.getElementById('openCertificateBtn');

  if (pctEl) pctEl.textContent = `${pct}%`;
  if (barEl) barEl.style.width = `${pct}%`;
  if (detailEl) detailEl.textContent = `${done} dari ${total} materi selesai`;

  const eligibleForCert =
    pct === 100 && total > 0 && isLoggedIn() && (course.is_free || isApprovedMember());
  certBtn?.classList.toggle('hidden', !eligibleForCert);
}

export function loadLesson(lessonId) {
  const course = getActiveCourse();
  const lesson = course?.lessons?.find(x => x.id === lessonId);
  if (!course || !lesson) return;

  state.activeLessonId = lessonId;

  const accessible = canAccessLesson(course, lesson) && (lesson.hasAccess || isAdmin());
  const iframe = document.getElementById('youtubeIframe');
  const lockOverlay = document.getElementById('playerLockOverlay');
  const lockTitle = document.getElementById('playerLockTitle');
  const lockDesc = document.getElementById('playerLockDesc');
  const lockCta = document.getElementById('playerLockCtaBtn');

  if (accessible) {
    if (iframe) iframe.src = youtubeEmbed(lesson.youtube_url);
    lockOverlay?.classList.add('hidden');
    if (isLoggedIn()) touchLastActive();
  } else {
    if (iframe) iframe.src = '';
    lockOverlay?.classList.remove('hidden');

    if (!isLoggedIn()) {
      if (lockTitle) lockTitle.textContent = course.is_free ? 'Masuk untuk Akses Kelas Gratis' : 'Materi Khusus Member Aktif';
      if (lockDesc) {
        lockDesc.textContent = course.is_free
          ? 'Masuk dengan akun Google Anda secara gratis untuk menonton materi dan mencatat progres belajar.'
          : 'Silakan masuk dengan Google atau hubungi Admin WhatsApp untuk mengaktifkan akses kelas ini.';
      }
      if (lockCta) lockCta.textContent = 'Masuk dengan Google';
    } else {
      if (lockTitle) lockTitle.textContent = 'Materi Khusus Member Aktif';
      if (lockDesc) {
        lockDesc.textContent = 'Akun Anda berstatus Free. Aktifkan status Member via Admin WhatsApp untuk membuka materi ini.';
      }
      if (lockCta) lockCta.textContent = 'Aktifkan Akses via WhatsApp';
    }
  }

  document.getElementById('currentLessonModule').textContent = lesson.module || 'Materi';
  document.getElementById('currentLessonTitle').textContent = lesson.title;
  document.getElementById('currentLessonNotes').textContent = accessible
    ? lesson.notes || 'Tidak ada catatan tambahan.'
    : 'Catatan dan resource materi hanya tersedia setelah Anda memiliki akses ke materi ini.';

  const badge = document.getElementById('currentLessonBadge');
  if (badge) {
    const pills = [];
    if (lesson.is_new) {
      pills.push('<span class="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-rose-500 text-white">Baru</span>');
    }
    if (lesson.is_preview) {
      pills.push('<span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">Preview Gratis</span>');
    } else if (!accessible) {
      pills.push('<span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-700">Terkunci</span>');
    }
    if (pills.length) {
      badge.innerHTML = pills.join(' ');
      badge.className = 'flex items-center gap-1.5 shrink-0';
    } else {
      badge.innerHTML = '';
      badge.className = 'hidden';
    }
  }

  renderLessonResources(accessible ? lesson.resources || [] : []);
  updateStepButtons(course, lesson);
  updateCompleteButton(course, lesson);
  renderModules(course);
}

function updateStepButtons(course, lesson) {
  const idx = (course.lessons || []).findIndex(l => l.id === lesson.id);
  const prevBtn = document.getElementById('prevLessonBtn');
  const nextBtn = document.getElementById('nextLessonBtn');
  if (prevBtn) prevBtn.disabled = idx <= 0;
  if (nextBtn) nextBtn.disabled = idx < 0 || idx >= course.lessons.length - 1;
}

function stepLesson(delta) {
  const course = getActiveCourse();
  if (!course?.lessons?.length) return;
  const idx = course.lessons.findIndex(l => l.id === state.activeLessonId);
  const target = course.lessons[idx + delta];
  if (target) loadLesson(target.id);
}

function updateCompleteButton(course, lesson) {
  const btn = document.getElementById('toggleLessonCompleteBtn');
  if (!btn) return;
  const canTrack = isLoggedIn() && (course.is_free || isApprovedMember());
  btn.classList.toggle('hidden', !canTrack);
  if (!canTrack) return;

  const done = state.myProgressIds.has(lesson.id);
  btn.className = done
    ? 'px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition'
    : 'px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold transition';
  btn.innerHTML = done
    ? '<i class="fa-solid fa-circle-check mr-1.5"></i>Selesai'
    : '<i class="fa-regular fa-circle-check mr-1.5"></i>Tandai Selesai';
}

function renderLessonResources(resources) {
  const container = document.getElementById('currentLessonResources');
  if (!container) return;

  if (!resources.length) {
    container.innerHTML = `<span class="text-xs text-slate-400 italic">Tidak ada resource.</span>`;
    return;
  }

  container.innerHTML = resources
    .map((x, i) => {
      const title = x.title || `Resource ${i + 1}`;
      const safeUrl = sanitizeSafeUrl(x.url);
      if (!safeUrl) return '';
      return `
        <div class="border border-slate-200 dark:border-dark-border rounded-2xl p-3 bg-slate-50 dark:bg-dark-border/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-9 h-9 shrink-0 rounded-xl bg-brand-50 dark:bg-brand-900/30 text-brand-600 dark:text-sky-400 flex items-center justify-center">
              <i class="fa-solid fa-link text-xs"></i>
            </div>
            <div class="min-w-0 flex-1">
              <div class="text-xs font-bold truncate">${esc(title)}</div>
              <div class="text-[10px] text-slate-400 truncate mt-0.5">${esc(safeUrl)}</div>
            </div>
          </div>
          <div class="grid grid-cols-2 sm:flex gap-2 shrink-0">
            <button type="button" data-url="${esc(safeUrl)}"
              class="copy-resource-btn px-3.5 py-2 rounded-xl bg-white dark:bg-dark-card border border-slate-200 dark:border-dark-border text-xs font-bold hover:bg-slate-100">
              <i class="fa-solid fa-copy mr-1"></i>Salin
            </button>
            <button type="button" data-url="${esc(safeUrl)}"
              class="open-resource-btn px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold">
              <i class="fa-solid fa-arrow-up-right-from-square mr-1"></i>Buka
            </button>
          </div>
        </div>
      `;
    })
    .join('');
}

function clearLesson() {
  const iframe = document.getElementById('youtubeIframe');
  if (iframe) iframe.src = '';
  document.getElementById('playerLockOverlay')?.classList.add('hidden');
  document.getElementById('currentLessonModule').textContent = '';
  document.getElementById('currentLessonTitle').textContent = 'Belum Ada Materi';
  document.getElementById('currentLessonNotes').textContent = 'Admin belum menambahkan materi pada kelas ini.';
  document.getElementById('currentLessonResources').innerHTML =
    `<span class="text-xs text-slate-400 italic">Tidak ada resource.</span>`;
  document.getElementById('toggleLessonCompleteBtn')?.classList.add('hidden');
}

function openCertificateModal(course) {
  const modal = document.getElementById('certificateModal');
  if (!modal) return;
  const name = state.profile?.display_name || state.profile?.email || 'Member Setyadigital';
  const uidPart = (state.session?.user?.id || '0000').slice(0, 6).toUpperCase();
  const cidPart = (course.id || '0000').slice(0, 6).toUpperCase();

  document.getElementById('certMemberName').textContent = name;
  document.getElementById('certCourseTitle').textContent = course.title;
  document.getElementById('certDate').textContent = formatDate(new Date().toISOString());
  document.getElementById('certCode').textContent = `SD-${uidPart}-${cidPart}`;

  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

/* ============================================================
   ADMIN: MODUL & MATERI
   ============================================================ */

function openModuleModal(id = '') {
  if (!isAdmin() || !state.activeCourseId) return;
  const course = getActiveCourse();
  const mod = course?.modules?.find(m => m.id === id) || {};

  openModal(
    id ? 'Edit Modul' : 'Tambah Modul',
    [
      field('title', 'Nama Modul', mod.title || ''),
      field('sort_order', 'Urutan', mod.sort_order ?? (course?.modules?.length || 0) + 1, 'number')
    ],
    async values => {
      const payload = {
        course_id: state.activeCourseId,
        title: validateText(values.title, { label: 'Nama Modul', required: true, maxLen: 120 }),
        sort_order: Number(values.sort_order) || 0
      };
      await saveRow('modules', payload, id);
      await loadAllData({ silent: true });
      closeModal();
      const updated = getActiveCourse();
      if (updated) renderModules(updated);
      toast(id ? 'Modul diperbarui.' : 'Modul ditambahkan.', 'success');
    }
  );
}

async function deleteModule(id) {
  if (!isAdmin()) return;
  const ok = await confirmDialog({
    title: 'Hapus Modul?',
    message: 'Seluruh materi di dalam modul ini juga akan terhapus.',
    okText: 'Hapus Modul'
  });
  if (!ok) return;

  try {
    await deleteRowById('modules', id);
    await loadAllData();
    const updated = getActiveCourse();
    if (updated) {
      renderModules(updated);
      if (!updated.lessons.some(l => l.id === state.activeLessonId)) {
        updated.lessons.length ? loadLesson(updated.lessons[0].id) : clearLesson();
      }
    }
    toast('Modul dihapus.', 'success');
  } catch (err) {
    toast(err.message || 'Gagal menghapus modul.', 'error');
  }
}

function openLessonModal(id = '') {
  if (!isAdmin() || !state.activeCourseId) return;
  const course = getActiveCourse();
  const lesson = course?.lessons?.find(x => x.id === id) || {};
  const mods = course?.modules || [];
  const existingLinks = (lesson.resources || []).map(x => x.url).filter(Boolean).join('\n');

  openModal(
    id ? 'Edit Materi' : 'Tambah Materi',
    [
      selectField(
        'module_id',
        'Modul',
        lesson.module_id || mods[0]?.id || '',
        mods.map(m => [m.id, m.title])
      ),
      field('new_module', 'Atau Buat Modul Baru (opsional)', ''),
      field('title', 'Judul Materi', lesson.title || ''),
      field('youtube_url', 'URL YouTube', lesson.youtube_url || '', 'url', 'https://youtu.be/...'),
      field('notes', 'Catatan Materi', lesson.notes || '', 'textarea'),
      `
        <div>
          <label for="field-resources" class="block text-xs font-bold mb-1.5">Link Resource (satu URL per baris)</label>
          <textarea id="field-resources" name="resources" rows="4" placeholder="https://docs.google.com/..."
            class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-dark-border bg-slate-50 dark:bg-dark-hover text-xs outline-none focus:ring-2 focus:ring-brand-500">${esc(existingLinks)}</textarea>
        </div>
      `,
      field('sort_order', 'Urutan', lesson.sort_order ?? 0, 'number'),
      checkboxField('is_new', 'Tampilkan Stempel BARU', id ? Boolean(lesson.is_new) : true),
      checkboxField('is_preview', 'Jadikan Video Preview Gratis (Bisa ditonton Guest)', Boolean(lesson.is_preview)),
      checkboxField('is_published', 'Published', lesson.is_published !== false)
    ],
    async values => {
      const title = validateText(values.title, { label: 'Judul Materi', required: true, maxLen: 150 });
      const ytUrl = validateText(values.youtube_url, { label: 'URL YouTube', isUrl: true, maxLen: 400 });

      // Validasi URL YouTube SEBELUM menulis ke database
      if (ytUrl && !youtubeId(ytUrl)) {
        throw new Error('URL YouTube tidak valid. Gunakan link youtube.com atau youtu.be.');
      }

      const resources = parseAndValidateResources(values.resources);
      let moduleId = values.module_id;

      if (values.new_module?.trim()) {
        const modTitle = validateText(values.new_module, { label: 'Nama Modul Baru', required: true, maxLen: 120 });
        const { data: modData, error: modErr } = await (await import('../config.js')).sb
          .from('modules')
          .insert({
            course_id: state.activeCourseId,
            title: modTitle,
            sort_order: (course?.modules?.length || 0) + 1
          })
          .select()
          .single();
        if (modErr) throw modErr;
        moduleId = modData.id;
      }

      if (!moduleId) {
        throw new Error('Pilih atau buat modul terlebih dahulu.');
      }

      const payload = {
        module_id: moduleId,
        title,
        youtube_url: ytUrl,
        notes: validateText(values.notes, { label: 'Catatan Materi', maxLen: 10000 }),
        sort_order: Number(values.sort_order) || 0,
        is_new: Boolean(values.is_new),
        is_preview: Boolean(values.is_preview),
        is_published: Boolean(values.is_published)
      };

      let savedId = id;
      if (id) {
        await saveRow('lessons', payload, id);
        await replaceLessonResources(id, resources);
      } else {
        const created = await insertLessonWithResources(payload, resources);
        savedId = created.id;
      }

      await loadAllData({ silent: true });
      closeModal();

      const updatedCourse = getActiveCourse();
      if (updatedCourse) {
        renderModules(updatedCourse);
        if (state.activeLessonId === savedId || !state.activeLessonId) {
          loadLesson(savedId);
        }
      }

      toast(id ? 'Materi diperbarui.' : 'Materi ditambahkan.', 'success');
    }
  );
}

function parseAndValidateResources(rawText) {
  if (!rawText) return [];
  const lines = String(rawText)
    .split(/\r?\n/)
    .map(x => x.trim())
    .filter(Boolean);

  return lines.map((line, i) => {
    const safe = sanitizeSafeUrl(line);
    if (!safe) {
      throw new Error(`Link resource baris ke-${i + 1} tidak valid. Harus diawali http:// atau https://.`);
    }
    return {
      title: `Resource ${i + 1}`,
      url: safe,
      resource_type: 'link',
      sort_order: i
    };
  });
}

async function deleteLesson(id) {
  if (!isAdmin()) return;
  const ok = await confirmDialog({
    title: 'Hapus Materi?',
    message: 'Materi dan seluruh resource di dalamnya akan terhapus permanen.',
    okText: 'Hapus Materi'
  });
  if (!ok) return;

  try {
    await deleteRowById('lessons', id);
    if (state.activeLessonId === id) {
      state.activeLessonId = null;
      clearLesson();
    }
    await loadAllData();
    const updated = getActiveCourse();
    if (updated) renderModules(updated);
    toast('Materi dihapus.', 'success');
  } catch (err) {
    toast(err.message || 'Gagal menghapus materi.', 'error');
  }
}
