import { DEFAULT_WA_ADMIN_NUMBER, DEFAULT_WA_GROUP_URL } from './config.js';

/**
 * State terpusat aplikasi LMS v2.0.
 */
export const state = {
  session: null,
  profile: null,
  currentView: 'catalog',

  courses: [],
  templates: [],
  tools: [],
  products: [],
  testimonials: [],
  showcases: [],
  settings: {},

  // Progres belajar user saat ini (Set of lesson_id)
  myProgressIds: new Set(),

  // Data monitoring admin
  members: [],
  allProgress: [],

  // Filter & pencarian aktif
  filters: {
    courseSearch: '',
    courseCategory: 'Semua',
    templateSearch: '',
    templateCategory: 'Semua',
    toolSearch: '',
    toolCategory: 'Semua',
    memberSearch: '',
    memberStatus: 'all'
  },

  // Player aktif
  activeCourseId: null,
  activeLessonId: null
};

export function isLoggedIn() {
  return Boolean(state.session?.user?.id);
}

export function isAdmin() {
  return state.profile?.role === 'admin';
}

export function isApprovedMember() {
  return Boolean(state.profile && (state.profile.is_approved === true || state.profile.role === 'admin'));
}

export function getUserRoleLabel() {
  if (!isLoggedIn()) return 'Guest';
  if (isAdmin()) return 'Admin';
  return isApprovedMember() ? 'Member' : 'Free';
}

export function canAccessLesson(course, lesson) {
  if (isAdmin()) return true;
  if (isApprovedMember()) return true;
  if (lesson?.is_preview) return true;
  if (isLoggedIn() && course?.is_free) return true;
  return false;
}

export function getSetting(key, fallback = '') {
  return state.settings?.[key] || fallback;
}

export function getWaGroupUrl() {
  return getSetting('wa_group_url', DEFAULT_WA_GROUP_URL);
}

export function getWaAdminUrl(customMessage = '') {
  const raw = getSetting('wa_admin_number', DEFAULT_WA_ADMIN_NUMBER);
  const num = String(raw).replace(/\D/g, '');
  const base = num ? `https://wa.me/${num}` : getWaGroupUrl();
  if (!num || !customMessage) return base;
  return `${base}?text=${encodeURIComponent(customMessage)}`;
}
