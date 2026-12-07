import { esc, loading, toast } from '../utils.js';

/**
 * Membuka form modal generik dengan proteksi double-submit.
 */
export function openModal(title, fields, onSubmit) {
  const modal = document.getElementById('modal');
  const titleEl = document.getElementById('modalTitle');
  const formEl = document.getElementById('modalForm');
  if (!modal || !titleEl || !formEl) return;

  titleEl.textContent = title;
  formEl.innerHTML = `
    ${fields.join('')}
    <div class="pt-4 border-t border-slate-100 dark:border-dark-border flex justify-end gap-2">
      <button type="button" id="modalCancelBtn" class="px-4 py-2.5 text-xs font-bold text-slate-500 hover:text-slate-800">
        Batal
      </button>
      <button id="modalSubmitBtn" type="submit" class="px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-xs font-bold disabled:opacity-60">
        Simpan
      </button>
    </div>
  `;

  document.getElementById('modalCancelBtn')?.addEventListener('click', closeModal);

  let submitting = false;
  formEl.onsubmit = async e => {
    e.preventDefault();
    if (submitting) return;
    submitting = true;

    const submitBtn = document.getElementById('modalSubmitBtn');
    if (submitBtn) submitBtn.disabled = true;

    try {
      loading(true, 'Menyimpan...');
      const values = Object.fromEntries(new FormData(formEl).entries());

      formEl.querySelectorAll('input[type="checkbox"]').forEach(cb => {
        values[cb.name] = cb.checked;
      });

      await onSubmit(values);
    } catch (err) {
      console.error(err);
      toast(err.message || 'Gagal menyimpan data.', 'error');
    } finally {
      submitting = false;
      if (submitBtn) submitBtn.disabled = false;
      loading(false);
    }
  };

  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

export function closeModal() {
  const modal = document.getElementById('modal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

/**
 * Dialog konfirmasi kustom sebagai pengganti window.confirm().
 */
export function confirmDialog({ title = 'Konfirmasi', message = 'Lanjutkan tindakan ini?', okText = 'Ya, Lanjutkan' }) {
  return new Promise(resolve => {
    const modal = document.getElementById('confirmModal');
    const titleEl = document.getElementById('confirmTitle');
    const msgEl = document.getElementById('confirmMessage');
    const okBtn = document.getElementById('confirmOkBtn');
    const cancelBtn = document.getElementById('confirmCancelBtn');

    if (!modal || !okBtn || !cancelBtn) {
      resolve(false);
      return;
    }

    titleEl.textContent = title;
    msgEl.textContent = message;
    okBtn.textContent = okText;

    const cleanup = result => {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
      okBtn.onclick = null;
      cancelBtn.onclick = null;
      resolve(result);
    };

    okBtn.onclick = () => cleanup(true);
    cancelBtn.onclick = () => cleanup(false);

    modal.classList.remove('hidden');
    modal.classList.add('flex');
  });
}

export function field(name, label, value = '', type = 'text', placeholder = '') {
  const fieldId = `field-${name}`;
  const inputHtml =
    type === 'textarea'
      ? `<textarea id="${esc(fieldId)}" name="${esc(name)}" rows="4" placeholder="${esc(placeholder)}"
           class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-dark-border bg-slate-50 dark:bg-dark-hover text-xs outline-none focus:ring-2 focus:ring-brand-500">${esc(value)}</textarea>`
      : `<input id="${esc(fieldId)}" name="${esc(name)}" type="${esc(type)}" value="${esc(value)}" placeholder="${esc(placeholder)}"
           class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-dark-border bg-slate-50 dark:bg-dark-hover text-xs outline-none focus:ring-2 focus:ring-brand-500">`;

  return `
    <div>
      <label for="${esc(fieldId)}" class="block text-xs font-bold mb-1.5">${esc(label)}</label>
      ${inputHtml}
    </div>
  `;
}

export function selectField(name, label, value, options) {
  const fieldId = `field-${name}`;
  return `
    <div>
      <label for="${esc(fieldId)}" class="block text-xs font-bold mb-1.5">${esc(label)}</label>
      <select id="${esc(fieldId)}" name="${esc(name)}"
        class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-dark-border bg-slate-50 dark:bg-dark-hover text-xs outline-none focus:ring-2 focus:ring-brand-500">
        ${options
          .map(
            opt => `<option value="${esc(opt[0])}" ${String(opt[0]) === String(value) ? 'selected' : ''}>${esc(opt[1])}</option>`
          )
          .join('')}
      </select>
    </div>
  `;
}

export function checkboxField(name, label, checked) {
  return `
    <label class="flex items-center gap-2.5 text-xs font-bold cursor-pointer select-none">
      <input name="${esc(name)}" type="checkbox" ${checked ? 'checked' : ''} class="w-4 h-4 rounded accent-brand-600">
      <span>${esc(label)}</span>
    </label>
  `;
}
