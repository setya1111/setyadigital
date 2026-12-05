import { sb } from './config.js';
import { isAdmin, isApprovedMember, isLoggedIn, state } from './state.js';
import { byOrder, loading, toast } from './utils.js';

/**
 * Memuat seluruh data dari Supabase sesuai hak akses role saat ini.
 */
export async function loadAllData({ silent = false } = {}) {
  if (!silent) loading(true, 'Memuat data portal...');

  try {
    const queries = [
      sb.from('courses').select('*').order('sort_order', { ascending: true }),
      sb.from('modules').select('*').order('sort_order', { ascending: true }),
      sb.rpc('get_public_syllabus'),
      sb.from('lessons').select('*').order('sort_order', { ascending: true }),
      sb.from('lesson_resources').select('*').order('sort_order', { ascending: true }),
      sb.from('products').select('*').order('sort_order', { ascending: true }),
      sb.from('testimonials').select('*').order('sort_order', { ascending: true }),
      sb.from('member_showcases').select('*').order('sort_order', { ascending: true }).order('created_at', { ascending: false }),
      sb.from('settings').select('*')
    ];

    const [
      cRes,
      mRes,
      sylRes,
      lRes,
      rRes,
      pRes,
      testRes,
      showRes,
      setRes
    ] = await Promise.all(queries);

    for (const res of [cRes, mRes, sylRes, lRes, rRes, pRes, testRes, showRes, setRes]) {
      if (res.error) console.warn('Query warning:', res.error.message);
    }

    // Template & Tools hanya dimuat untuk Member Aktif / Admin
    if (isApprovedMember()) {
      const [tplRes, toolRes] = await Promise.all([
        sb.from('templates').select('*').order('sort_order', { ascending: true }),
        sb.from('tools').select('*').order('sort_order', { ascending: true })
      ]);
      state.templates = tplRes.data || [];
      state.tools = toolRes.data || [];
    } else {
      state.templates = [];
      state.tools = [];
    }

    // Progres belajar user & monitoring admin
    if (isLoggedIn()) {
      const myProgRes = await sb
        .from('lesson_progress')
        .select('lesson_id')
        .eq('user_id', state.session.user.id);
      state.myProgressIds = new Set((myProgRes.data || []).map(x => x.lesson_id));
    } else {
      state.myProgressIds = new Set();
    }

    if (isAdmin()) {
      const [memRes, allProgRes] = await Promise.all([
        sb.from('profiles').select('*').order('created_at', { ascending: false }),
        sb.from('lesson_progress').select('user_id,course_id,lesson_id,completed_at')
      ]);
      state.members = memRes.data || [];
      state.allProgress = allProgRes.data || [];
    } else {
      state.members = [];
      state.allProgress = [];
    }

    // Map settings ke dictionary key -> value
    const settingsMap = {};
    (setRes.data || []).forEach(row => {
      settingsMap[row.key] = row.value;
    });
    state.settings = settingsMap;

    // Gabungkan lesson penuh (berdasarkan RLS) dengan syllabus publik (untuk preview judul locked)
    const fullLessonById = new Map((lRes.data || []).map(ls => [ls.id, ls]));
    const syllabusRows = sylRes.data || [];
    const resourcesByLesson = new Map();
    (rRes.data || []).forEach(res => {
      if (!resourcesByLesson.has(res.lesson_id)) resourcesByLesson.set(res.lesson_id, []);
      resourcesByLesson.get(res.lesson_id).push(res);
    });

    state.courses = (cRes.data || []).map(course => {
      const mods = (mRes.data || [])
        .filter(m => m.course_id === course.id)
        .sort(byOrder);

      const lessons = mods.flatMap(mod => {
        // Admin melihat seluruh lesson dari tabel lessons (termasuk draft); non-admin memakai syllabus + fullLesson
        const rawList = isAdmin()
          ? (lRes.data || []).filter(ls => ls.module_id === mod.id)
          : syllabusRows.filter(s => s.module_id === mod.id);

        return rawList.sort(byOrder).map(item => {
          const full = fullLessonById.get(item.id);
          return {
            id: item.id,
            module_id: mod.id,
            module: mod.title,
            title: full?.title || item.title,
            youtube_url: full?.youtube_url || '',
            notes: full?.notes || '',
            sort_order: full?.sort_order ?? item.sort_order ?? 0,
            is_published: full ? full.is_published : true,
            is_preview: Boolean(full?.is_preview ?? item.is_preview),
            is_new: Boolean(full?.is_new ?? item.is_new),
            hasAccess: Boolean(full),
            resources: (resourcesByLesson.get(item.id) || []).sort(byOrder)
          };
        });
      });

      return { ...course, modules: mods, lessons };
    });

    state.products = pRes.data || [];
    state.testimonials = testRes.data || [];
    state.showcases = showRes.data || [];
  } catch (err) {
    console.error(err);
    toast('Gagal memuat data dari server.', 'error');
  } finally {
    if (!silent) loading(false);
  }
}

/**
 * Helper CRUD generic khusus Admin.
 */
export async function saveRow(table, payload, id = '') {
  if (!isAdmin()) {
    throw new Error('Akses admin diperlukan.');
  }
  const query = id
    ? sb.from(table).update(payload).eq('id', id)
    : sb.from(table).insert(payload);

  const { error } = await query;
  if (error) throw error;
}

export async function insertLessonWithResources(payload, resources) {
  if (!isAdmin()) throw new Error('Akses admin diperlukan.');
  const { data, error } = await sb.from('lessons').insert(payload).select().single();
  if (error) throw error;
  await replaceLessonResources(data.id, resources);
  return data;
}

export async function replaceLessonResources(lessonId, resources) {
  if (!isAdmin()) throw new Error('Akses admin diperlukan.');

  const { error: delErr } = await sb
    .from('lesson_resources')
    .delete()
    .eq('lesson_id', lessonId);
  if (delErr) throw delErr;

  const rows = (resources || [])
    .filter(x => x?.url)
    .map((x, i) => ({
      lesson_id: lessonId,
      title: String(x.title || `Resource ${i + 1}`),
      url: String(x.url),
      resource_type: x.resource_type || 'link',
      sort_order: i
    }));

  if (rows.length) {
    const { error } = await sb.from('lesson_resources').insert(rows);
    if (error) throw error;
  }
}

export async function deleteRowById(table, id) {
  if (!isAdmin()) throw new Error('Akses admin diperlukan.');
  const { error } = await sb.from(table).delete().eq('id', id);
  if (error) throw error;
}

export async function toggleLessonProgress(courseId, lessonId, completed) {
  if (!isLoggedIn()) throw new Error('Silakan masuk terlebih dahulu.');
  const userId = state.session.user.id;

  if (completed) {
    const { error } = await sb
      .from('lesson_progress')
      .upsert(
        { user_id: userId, course_id: courseId, lesson_id: lessonId },
        { onConflict: 'user_id,lesson_id' }
      );
    if (error) throw error;
    state.myProgressIds.add(lessonId);
  } else {
    const { error } = await sb
      .from('lesson_progress')
      .delete()
      .eq('user_id', userId)
      .eq('lesson_id', lessonId);
    if (error) throw error;
    state.myProgressIds.delete(lessonId);
  }

  await touchLastActive();
}

export async function touchLastActive() {
  if (!isLoggedIn()) return;
  const now = new Date().toISOString();
  await sb.from('profiles').update({ last_active_at: now }).eq('id', state.session.user.id);
  if (state.profile) state.profile.last_active_at = now;
}

export async function updateMyProfile({ display_name, whatsapp }) {
  if (!isLoggedIn()) throw new Error('Silakan masuk terlebih dahulu.');
  const { error } = await sb
    .from('profiles')
    .update({ display_name, whatsapp })
    .eq('id', state.session.user.id);
  if (error) throw error;
  if (state.profile) {
    state.profile.display_name = display_name;
    state.profile.whatsapp = whatsapp;
  }
}

export async function updateMemberApproval(memberId, isApproved) {
  if (!isAdmin()) throw new Error('Akses admin diperlukan.');
  const { error } = await sb
    .from('profiles')
    .update({ is_approved: isApproved })
    .eq('id', memberId);
  if (error) throw error;
}

export async function updateMemberNote(memberId, adminNote) {
  if (!isAdmin()) throw new Error('Akses admin diperlukan.');
  const { error } = await sb
    .from('profiles')
    .update({ admin_note: adminNote })
    .eq('id', memberId);
  if (error) throw error;
}

export async function upsertSettings(pairs) {
  if (!isAdmin()) throw new Error('Akses admin diperlukan.');
  const rows = Object.entries(pairs).map(([key, value]) => ({
    key,
    value: String(value ?? '').trim(),
    updated_at: new Date().toISOString()
  }));
  const { error } = await sb.from('settings').upsert(rows, { onConflict: 'key' });
  if (error) throw error;
  Object.assign(state.settings, pairs);
}
