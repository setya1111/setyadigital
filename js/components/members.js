import { loadAllData, updateMemberApproval, updateMemberNote, upsertSettings } from '../api.js';
import { isAdmin, state } from '../state.js';
import {
  esc,
  formatDate,
  normalizeWhatsapp,
  sanitizeCsvCell,
  sanitizeSafeUrl,
  timeAgo,
  toast,
  validateText
} from '../utils.js';
import { closeModal, field, openModal } from './modal.js';

let listenersBound = false;

function bindListeners() {
  if (listenersBound) return;
  listenersBound = true;

  document.getElementById('openSettingsBtn')?.addEventListener('click', openSettingsModal);
  document.getElementById('exportMembersCsvBtn')?.addEventListener('click', exportMembersCsv);

  document.getElementById('memberSearchInput')?.addEventListener('input', e => {
    state.filters.memberSearch = e.target.value.trim().toLowerCase();
    renderMembersListOnly();
  });

  document.getElementById('memberStatusFilter')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-member-filter]');
    if (!btn) return;
    state.filters.memberStatus = btn.dataset.memberFilter || 'all';
    document.querySelectorAll('#memberStatusFilter [data-member-filter]').forEach(el => {
      el.classList.toggle('active', el === btn);
    });
    renderMembersListOnly();
  });

  document.getElementById('membersContainer')?.addEventListener('click', async e => {
    const toggleBtn = e.target.closest('[data-toggle-approve]');
    if (toggleBtn) {
      const id = toggleBtn.dataset.toggleApprove;
      const nextVal = toggleBtn.dataset.nextVal === 'true';
      try {
        await updateMemberApproval(id, nextVal);
        await loadAllData({ silent: true });
        renderMembers();
        toast(nextVal ? 'Member berhasil di-ACC!' : 'Akses member dinonaktifkan.', 'success');
      } catch (err) {
        toast(err.message || 'Gagal mengubah status member.', 'error');
      }
      return;
    }

    const detailBtn = e.target.closest('[data-member-detail]');
    if (detailBtn) {
      openMemberDetailModal(detailBtn.dataset.memberDetail);
    }
  });
}

function getPublishedLessonIds() {
  const ids = new Set();
  state.courses
    .filter(c => c.status === 'published')
    .forEach(c => {
      (c.lessons || [])
        .filter(ls => ls.is_published !== false)
        .forEach(ls => ids.add(ls.id));
    });
  return ids;
}

function computeMemberProgress(memberId, publishedLessonIds) {
  const total = publishedLessonIds.size;
  const completedSet = new Set(
    state.allProgress
      .filter(p => p.user_id === memberId && publishedLessonIds.has(p.lesson_id))
      .map(p => p.lesson_id)
  );
  const done = completedSet.size;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return { done, total, pct, completedSet };
}

export function renderMembers() {
  if (!isAdmin()) return;
  bindListeners();
  renderMemberStats();
  renderMembersListOnly();
}

function renderMemberStats() {
  const box = document.getElementById('memberStatsCards');
  if (!box) return;

  const students = state.members.filter(m => m.role !== 'admin');
  const approved = students.filter(m => m.is_approved).length;
  const pending = students.filter(m => !m.is_approved).length;

  const publishedIds = getPublishedLessonIds();
  const avgPct = students.length
    ? Math.round(
        students.reduce((sum, m) => sum + computeMemberProgress(m.id, publishedIds).pct, 0) / students.length
      )
    : 0;

  box.innerHTML = `
    <div class="bg-white dark:bg-dark-card rounded-2xl border border-slate-100 dark:border-dark-border p-4 shadow-sm">
      <div class="text-[11px] font-bold text-slate-400">Total Pendaftar</div>
      <div class="text-2xl font-black mt-1">${students.length}</div>
    </div>
    <div class="bg-white dark:bg-dark-card rounded-2xl border border-slate-100 dark:border-dark-border p-4 shadow-sm">
      <div class="text-[11px] font-bold text-emerald-600">Member Aktif</div>
      <div class="text-2xl font-black mt-1 text-emerald-600">${approved}</div>
    </div>
    <div class="bg-white dark:bg-dark-card rounded-2xl border border-slate-100 dark:border-dark-border p-4 shadow-sm">
      <div class="text-[11px] font-bold text-amber-600">Menunggu ACC</div>
      <div class="text-2xl font-black mt-1 text-amber-600">${pending}</div>
    </div>
    <div class="bg-white dark:bg-dark-card rounded-2xl border border-slate-100 dark:border-dark-border p-4 shadow-sm">
      <div class="text-[11px] font-bold text-brand-600">Rata-rata Progres</div>
      <div class="text-2xl font-black mt-1 text-brand-600">${avgPct}%</div>
    </div>
  `;
}

function getFilteredMembers() {
  const q = state.filters.memberSearch;
  const statusFilter = state.filters.memberStatus;

  return state.members.filter(m => {
    if (statusFilter === 'pending' && (m.is_approved || m.role === 'admin')) return false;
    if (statusFilter === 'approved' && (!m.is_approved || m.role === 'admin')) return false;
    if (statusFilter === 'admin' && m.role !== 'admin') return false;

    if (q) {
      const hay = `${m.display_name || ''} ${m.email || ''} ${m.whatsapp || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function renderMembersListOnly() {
  const container = document.getElementById('membersContainer');
  if (!container) return;

  const list = getFilteredMembers();
  const publishedIds = getPublishedLessonIds();

  if (!list.length) {
    container.innerHTML = `
      <div class="py-12 text-center text-xs sm:text-sm text-slate-400 bg-white dark:bg-dark-card rounded-3xl border border-slate-100 dark:border-dark-border">
        Tidak ada data member yang sesuai.
      </div>
    `;
    return;
  }

  // Desktop Table + Mobile Cards
  const tableRows = list
    .map(m => {
      const prog = computeMemberProgress(m.id, publishedIds);
      const waDigits = normalizeWhatsapp(m.whatsapp);
      const waLink = waDigits ? `https://wa.me/${waDigits}` : '';
      const statusBadge =
        m.role === 'admin'
          ? `<span class="px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-extrabold">Admin</span>`
          : m.is_approved
            ? `<span class="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-extrabold">Member Aktif</span>`
            : `<span class="px-2.5 py-1 rounded-full bg-amber-100 text-amber-700 text-[10px] font-extrabold">Free / Pending</span>`;

      const avatar = sanitizeSafeUrl(m.avatar_url);
      const name = m.display_name || m.email?.split('@')[0] || 'User';

      return `
        <tr class="border-t border-slate-100 dark:border-dark-border hover:bg-slate-50/70 dark:hover:bg-dark-hover/40">
          <td class="px-4 py-3.5">
            <div class="flex items-center gap-3">
              ${
                avatar
                  ? `<img src="${esc(avatar)}" alt="${esc(name)}" class="w-9 h-9 rounded-full object-cover shrink-0">`
                  : `<div class="w-9 h-9 rounded-full bg-brand-100 text-brand-700 font-extrabold text-xs flex items-center justify-center shrink-0">${esc(name.charAt(0).toUpperCase())}</div>`
              }
              <div class="min-w-0">
                <div class="text-xs font-extrabold truncate max-w-[180px]">${esc(name)}</div>
                <div class="text-[11px] text-slate-400 truncate max-w-[180px]">${esc(m.email || '-')}</div>
              </div>
            </div>
          </td>
          <td class="px-4 py-3.5 text-xs">
            ${
              waLink
                ? `<a href="${esc(waLink)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 text-emerald-600 font-bold hover:underline">
                     <i class="fa-brands fa-whatsapp"></i>${esc(waDigits)}
                   </a>`
                : `<span class="text-slate-400 italic">Belum diisi</span>`
            }
          </td>
          <td class="px-4 py-3.5">${statusBadge}</td>
          <td class="px-4 py-3.5 min-w-[150px]">
            <div class="flex justify-between text-[11px] font-bold mb-1">
              <span>${prog.done}/${prog.total} materi</span>
              <span class="text-brand-600">${prog.pct}%</span>
            </div>
            <div class="h-1.5 bg-slate-200 dark:bg-dark-border rounded-full overflow-hidden">
              <div class="h-full bg-brand-600 rounded-full" style="width:${prog.pct}%"></div>
            </div>
          </td>
          <td class="px-4 py-3.5 text-[11px] text-slate-500">
            <div>${esc(timeAgo(m.last_active_at))}</div>
            <div class="text-[10px] text-slate-400">Gabung ${esc(formatDate(m.created_at))}</div>
          </td>
          <td class="px-4 py-3.5 text-right">
            <div class="inline-flex items-center gap-1.5">
              ${
                m.role !== 'admin'
                  ? `<button type="button" data-toggle-approve="${esc(m.id)}" data-next-val="${!m.is_approved}"
                       class="px-3 py-1.5 rounded-lg text-[11px] font-bold ${
                         m.is_approved
                           ? 'bg-rose-50 text-rose-600 hover:bg-rose-100'
                           : 'bg-emerald-600 text-white hover:bg-emerald-700'
                       }">
                       ${m.is_approved ? 'Nonaktifkan' : 'ACC Member'}
                     </button>`
                  : ''
              }
              <button type="button" data-member-detail="${esc(m.id)}"
                class="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-dark-border hover:bg-slate-200 text-[11px] font-bold">
                Detail
              </button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  const mobileCards = list
    .map(m => {
      const prog = computeMemberProgress(m.id, publishedIds);
      const waDigits = normalizeWhatsapp(m.whatsapp);
      const waLink = waDigits ? `https://wa.me/${waDigits}` : '';
      const name = m.display_name || m.email?.split('@')[0] || 'User';

      return `
        <div class="bg-white dark:bg-dark-card rounded-2xl border border-slate-100 dark:border-dark-border p-4 shadow-sm space-y-3">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="text-sm font-extrabold truncate">${esc(name)}</div>
              <div class="text-[11px] text-slate-400 truncate">${esc(m.email || '-')}</div>
            </div>
            <span class="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
              m.role === 'admin'
                ? 'bg-indigo-100 text-indigo-700'
                : m.is_approved
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-amber-100 text-amber-700'
            }">
              ${m.role === 'admin' ? 'Admin' : m.is_approved ? 'Member' : 'Free'}
            </span>
          </div>

          <div>
            <div class="flex justify-between text-[11px] font-bold mb-1">
              <span>Progres Belajar (${prog.done}/${prog.total})</span>
              <span class="text-brand-600">${prog.pct}%</span>
            </div>
            <div class="h-2 bg-slate-100 dark:bg-dark-border rounded-full overflow-hidden">
              <div class="h-full bg-brand-600 rounded-full" style="width:${prog.pct}%"></div>
            </div>
          </div>

          <div class="flex items-center justify-between text-[10px] text-slate-400">
            <span>Aktif: ${esc(timeAgo(m.last_active_at))}</span>
            <span>Gabung: ${esc(formatDate(m.created_at))}</span>
          </div>

          <div class="grid grid-cols-3 gap-2 pt-1">
            ${
              waLink
                ? `<a href="${esc(waLink)}" target="_blank" rel="noopener noreferrer"
                     class="py-2 rounded-xl bg-emerald-50 text-emerald-700 text-[11px] font-bold flex items-center justify-center">
                     <i class="fa-brands fa-whatsapp mr-1"></i>Chat WA
                   </a>`
                : `<span class="py-2 rounded-xl bg-slate-50 dark:bg-dark-border text-slate-400 text-[10px] font-semibold flex items-center justify-center">Tanpa WA</span>`
            }
            ${
              m.role !== 'admin'
                ? `<button type="button" data-toggle-approve="${esc(m.id)}" data-next-val="${!m.is_approved}"
                     class="py-2 rounded-xl text-[11px] font-bold ${
                       m.is_approved ? 'bg-rose-50 text-rose-600' : 'bg-brand-600 text-white'
                     }">
                     ${m.is_approved ? 'Cabut ACC' : 'ACC'}
                   </button>`
                : `<span></span>`
            }
            <button type="button" data-member-detail="${esc(m.id)}"
              class="py-2 rounded-xl bg-slate-100 dark:bg-dark-border text-[11px] font-bold">
              Detail
            </button>
          </div>
        </div>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="hidden md:block bg-white dark:bg-dark-card rounded-3xl border border-slate-100 dark:border-dark-border overflow-x-auto shadow-sm">
      <table class="w-full text-left border-collapse">
        <thead>
          <tr class="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 bg-slate-50 dark:bg-dark-border/40">
            <th class="px-4 py-3">Member</th>
            <th class="px-4 py-3">WhatsApp</th>
            <th class="px-4 py-3">Status</th>
            <th class="px-4 py-3">Progres Belajar</th>
            <th class="px-4 py-3">Aktivitas</th>
            <th class="px-4 py-3 text-right">Aksi</th>
          </tr>
        </thead>
        <tbody>${tableRows}</tbody>
      </table>
    </div>
    <div class="md:hidden space-y-3">${mobileCards}</div>
  `;
}

function openMemberDetailModal(memberId) {
  const member = state.members.find(m => m.id === memberId);
  if (!member) return;

  const userDoneIds = new Set(
    state.allProgress.filter(p => p.user_id === memberId).map(p => p.lesson_id)
  );

  const courseBreakdown = state.courses
    .filter(c => c.status === 'published')
    .map(c => {
      const total = (c.lessons || []).filter(ls => ls.is_published !== false).length;
      const done = (c.lessons || []).filter(ls => ls.is_published !== false && userDoneIds.has(ls.id)).length;
      const pct = total > 0 ? Math.round((done / total) * 100) : 0;

      return `
        <div class="p-3 rounded-xl bg-slate-50 dark:bg-dark-border/40">
          <div class="flex justify-between text-xs font-bold mb-1">
            <span class="truncate pr-2">${esc(c.title)}</span>
            <span class="text-brand-600 shrink-0">${done}/${total} (${pct}%)</span>
          </div>
          <div class="h-1.5 bg-slate-200 dark:bg-dark-border rounded-full overflow-hidden">
            <div class="h-full bg-brand-600 rounded-full" style="width:${pct}%"></div>
          </div>
        </div>
      `;
    })
    .join('');

  openModal(
    `Detail Member: ${member.display_name || member.email || 'User'}`,
    [
      `
        <div class="space-y-2">
          <div class="text-xs font-extrabold uppercase tracking-wider text-slate-400">Rincian Progres per Kelas</div>
          <div class="space-y-2 max-h-60 overflow-y-auto custom-scrollbar">
            ${courseBreakdown || '<p class="text-xs text-slate-400">Belum ada kelas published.</p>'}
          </div>
        </div>
      `,
      field('admin_note', 'Catatan Admin (internal)', member.admin_note || '', 'textarea', 'Misal: Transfer batch 1, perlu follow-up...')
    ],
    async values => {
      const note = validateText(values.admin_note, { label: 'Catatan Admin', maxLen: 1000 });
      await updateMemberNote(memberId, note);
      await loadAllData({ silent: true });
      closeModal();
      renderMembers();
      toast('Catatan member disimpan.', 'success');
    }
  );
}

function openSettingsModal() {
  if (!isAdmin()) return;
  openModal(
    'Pengaturan Portal & WhatsApp',
    [
      field('wa_admin_number', 'Nomor WhatsApp Admin (format 62...)', state.settings.wa_admin_number || '', 'text', '6281234567890'),
      field('wa_group_url', 'Link Grup WhatsApp Komunitas', state.settings.wa_group_url || '', 'url', 'https://chat.whatsapp.com/...'),
      field('site_tagline', 'Judul Hero Banner Utama', state.settings.site_tagline || '', 'text'),
      field('support_email', 'Email Bantuan Footer', state.settings.support_email || '', 'email')
    ],
    async values => {
      const wa_admin_number = normalizeWhatsapp(values.wa_admin_number);
      const wa_group_url = validateText(values.wa_group_url, { label: 'Link Grup WA', isUrl: true, maxLen: 500 });
      const site_tagline = validateText(values.site_tagline, { label: 'Judul Banner', required: true, maxLen: 160 });
      const support_email = validateText(values.support_email, { label: 'Email Bantuan', maxLen: 120 });

      await upsertSettings({ wa_admin_number, wa_group_url, site_tagline, support_email });
      const { bindPortalLinks } = await import('../auth.js');
      bindPortalLinks();
      closeModal();
      toast('Pengaturan portal berhasil disimpan.', 'success');
    }
  );
}

function exportMembersCsv() {
  if (!isAdmin()) return;
  const publishedIds = getPublishedLessonIds();
  const rows = getFilteredMembers();

  const header = ['Nama', 'Email', 'WhatsApp', 'Role', 'Status ACC', 'Materi Selesai', 'Total Materi', 'Progres %', 'Aktivitas Terakhir', 'Tanggal Gabung'];
  const csvLines = [header.map(sanitizeCsvCell).join(',')];

  rows.forEach(m => {
    const prog = computeMemberProgress(m.id, publishedIds);
    csvLines.push(
      [
        m.display_name || '',
        m.email || '',
        m.whatsapp || '',
        m.role || 'student',
        m.is_approved ? 'Aktif' : 'Pending/Free',
        prog.done,
        prog.total,
        `${prog.pct}%`,
        m.last_active_at || '',
        m.created_at || ''
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );
  });

  const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `setyadigital-members-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  toast('Data member berhasil diekspor ke CSV.', 'success');
}
