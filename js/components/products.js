import { deleteRowById, loadAllData, saveRow } from '../api.js';
import { isAdmin, state } from '../state.js';
import { esc, formatRupiah, sanitizeSafeUrl, toast, validateText } from '../utils.js';
import { checkboxField, closeModal, confirmDialog, field, openModal } from './modal.js';

let listenersBound = false;

function bindListeners() {
  if (listenersBound) return;
  listenersBound = true;

  document.getElementById('addProductBtn')?.addEventListener('click', () => openProductModal());

  document.getElementById('productsGrid')?.addEventListener('click', e => {
    const editBtn = e.target.closest('[data-edit-product]');
    if (editBtn) {
      openProductModal(editBtn.dataset.editProduct);
      return;
    }
    const delBtn = e.target.closest('[data-delete-product]');
    if (delBtn) {
      deleteProduct(delBtn.dataset.deleteProduct);
    }
  });
}

export function renderProducts() {
  bindListeners();

  const grid = document.getElementById('productsGrid');
  if (!grid) return;

  const list = state.products.filter(x => x.is_published || isAdmin());

  if (!list.length) {
    grid.innerHTML = `
      <div class="col-span-full py-12 text-center text-xs sm:text-sm text-slate-400 bg-white dark:bg-dark-card rounded-3xl border border-slate-100 dark:border-dark-border">
        Belum ada produk digital yang tersedia.
      </div>
    `;
    return;
  }

  grid.innerHTML = list
    .map(p => {
      const imgUrl = sanitizeSafeUrl(p.image_url);
      const checkoutUrl = sanitizeSafeUrl(p.checkout_url);
      const isFree = Number(p.price) <= 0;
      const priceText = formatRupiah(p.price);

      return `
        <article class="bg-white dark:bg-dark-card rounded-3xl border border-slate-100 dark:border-dark-border overflow-hidden shadow-sm hover:shadow-xl transition flex flex-col">
          <!-- Rasio proporsional 1:1 (object-contain) agar poster tidak terpotong di bagian atas -->
          <div class="aspect-square bg-slate-100 dark:bg-dark-border/60 relative flex items-center justify-center overflow-hidden">
            ${
              imgUrl
                ? `<img src="${esc(imgUrl)}" alt="${esc(p.title)}" class="w-full h-full object-contain p-2">`
                : `<div class="text-slate-400"><i class="fa-solid fa-bag-shopping text-5xl"></i></div>`
            }
            <span class="absolute top-3 right-3 px-3 py-1 rounded-full text-xs font-extrabold shadow-sm ${
              isFree ? 'bg-emerald-500 text-white' : 'bg-amber-500 text-white'
            }">
              ${esc(priceText)}
            </span>
          </div>

          <div class="p-5 sm:p-6 flex-1 flex flex-col">
            <h3 class="text-base font-extrabold">${esc(p.title)}</h3>
            <p class="mt-2 text-xs text-slate-500 dark:text-slate-400 line-clamp-3 leading-relaxed">
              ${esc(p.description || '')}
            </p>

            <div class="mt-auto pt-5 space-y-2">
              ${
                checkoutUrl
                  ? `<a href="${esc(checkoutUrl)}" target="_blank" rel="noopener noreferrer"
                       class="w-full py-3 ${isFree ? 'bg-emerald-500 hover:bg-emerald-600' : 'bg-amber-500 hover:bg-amber-600'} text-white font-extrabold text-xs rounded-xl flex justify-center items-center transition">
                       <i class="fa-solid ${isFree ? 'fa-download' : 'fa-cart-shopping'} mr-1.5"></i>
                       ${isFree ? 'Ambil Gratis' : 'Beli / Checkout'}
                     </a>`
                  : ''
              }
              ${
                isAdmin()
                  ? `<div class="grid grid-cols-2 gap-2">
                       <button type="button" data-edit-product="${esc(p.id)}" class="py-2 bg-slate-100 dark:bg-dark-border rounded-xl text-xs font-bold">Edit</button>
                       <button type="button" data-delete-product="${esc(p.id)}" class="py-2 bg-rose-50 dark:bg-rose-950/30 text-rose-600 rounded-xl text-xs font-bold">Hapus</button>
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

export function openProductModal(id = '') {
  if (!isAdmin()) return;
  const x = state.products.find(a => a.id === id) || {};

  openModal(
    id ? 'Edit Produk' : 'Tambah Produk',
    [
      field('title', 'Nama Produk', x.title || ''),
      field('price', 'Harga (isi 0 jika Gratis)', x.price ?? 0, 'number'),
      field('description', 'Deskripsi', x.description || '', 'textarea'),
      field('image_url', 'URL Gambar / Poster', x.image_url || '', 'url', 'https://...'),
      field('checkout_url', 'URL Checkout / Download', x.checkout_url || '', 'url', 'https://...'),
      field('sort_order', 'Urutan', x.sort_order ?? 0, 'number'),
      checkboxField('is_published', 'Published', x.is_published !== false)
    ],
    async values => {
      const price = Math.max(0, Number(values.price) || 0);
      const payload = {
        title: validateText(values.title, { label: 'Nama Produk', required: true, maxLen: 150 }),
        price,
        description: validateText(values.description, { label: 'Deskripsi', maxLen: 1500 }),
        image_url: validateText(values.image_url, { label: 'URL Gambar', isUrl: true, maxLen: 500 }),
        checkout_url: validateText(values.checkout_url, { label: 'URL Checkout', isUrl: true, maxLen: 500 }),
        sort_order: Number(values.sort_order) || 0,
        is_published: Boolean(values.is_published)
      };

      await saveRow('products', payload, id);
      await loadAllData({ silent: true });
      closeModal();
      renderProducts();
      toast('Produk tersimpan.', 'success');
    }
  );
}

async function deleteProduct(id) {
  if (!isAdmin()) return;
  const ok = await confirmDialog({
    title: 'Hapus Produk?',
    message: 'Produk ini akan dihapus permanen.',
    okText: 'Hapus'
  });
  if (!ok) return;

  try {
    await deleteRowById('products', id);
    await loadAllData();
    renderProducts();
    toast('Produk dihapus.', 'success');
  } catch (err) {
    toast(err.message || 'Gagal menghapus produk.', 'error');
  }
}
