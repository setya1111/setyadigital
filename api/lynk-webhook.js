const crypto = require('node:crypto');

/**
 * Vercel Serverless Function: Penerima Webhook Lynk.id (payment.received)
 * - Verifikasi header X-Lynk-Signature sesuai dokumentasi resmi Lynk.id:
 *   SHA256(String(grandTotal) + String(refId) + String(message_id) + LYNK_MERCHANT_KEY)
 * - Simpan order ke tabel public.lynk_orders
 * - Otomatis aktifkan is_approved = true pada public.profiles untuk email yang sama
 */

function normalizePhone(raw) {
  let digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) digits = '62' + digits.slice(1);
  else if (digits.startsWith('8')) digits = '62' + digits;
  return digits;
}

function verifyLynkSignature({ grandTotal, refId, messageId, receivedSignature, secretKey }) {
  if (!receivedSignature || !secretKey) return false;
  const signatureString = `${String(grandTotal ?? '')}${String(refId ?? '')}${String(messageId ?? '')}${secretKey}`;
  const expected = crypto.createHash('sha256').update(signatureString, 'utf8').digest('hex').toLowerCase();
  const received = String(receivedSignature).trim().toLowerCase();

  if (expected.length !== received.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(received, 'utf8'));
}

function matchesProductKeyword(items, keywordConfig) {
  const raw = String(keywordConfig || '').trim();
  if (!raw) return true; // Jika kosong, semua produk Lynk.id otomatis membuka akses Member

  const keywords = raw
    .split(',')
    .map(k => k.trim().toLowerCase())
    .filter(Boolean);

  if (!keywords.length) return true;

  return (items || []).some(item => {
    const title = String(item?.title || '').toLowerCase();
    return keywords.some(kw => title.includes(kw));
  });
}

async function supabaseRequest(path, { method = 'GET', body, headers = {} } = {}) {
  const rawUrl = (process.env.SUPABASE_URL || '').trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!rawUrl || !serviceRoleKey) {
    throw new Error('SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY belum diatur di Vercel.');
  }

  const baseUrl = rawUrl.replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
  const authHeaders = {
    apikey: serviceRoleKey,
    'Content-Type': 'application/json',
    ...headers
  };

  // Format key baru Supabase (sb_secret_...) bukan JWT sehingga TIDAK boleh dikirim di Authorization: Bearer
  if (serviceRoleKey.startsWith('eyJ')) {
    authHeaders.Authorization = `Bearer ${serviceRoleKey}`;
  }

  const res = await fetch(`${baseUrl}/rest/v1/${path}`, {
    method,
    headers: authHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase error (${res.status}): ${text}`);
  }
  return res;
}

module.exports = async function handler(req, res) {
  if (req.method === 'GET' || req.method === 'HEAD') {
    return res.status(200).json({ ok: true, service: 'setyadigital-lynk-webhook' });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const merchantKey = (process.env.LYNK_MERCHANT_KEY || '').trim();
  if (!merchantKey) {
    console.error('LYNK_MERCHANT_KEY missing');
    return res.status(503).json({ error: 'LYNK_MERCHANT_KEY belum diatur di Environment Variables Vercel.' });
  }

  let payload = req.body;
  if (typeof payload === 'string') {
    try {
      payload = JSON.parse(payload);
    } catch (_) {
      return res.status(400).json({ error: 'Invalid JSON payload' });
    }
  }

  const event = payload?.event || '';
  const data = payload?.data || {};
  const msgData = data?.message_data || {};
  const refId = msgData?.refId || '';
  const messageId = data?.message_id || '';
  const grandTotal = msgData?.totals?.grandTotal;
  const receivedSignature = req.headers['x-lynk-signature'] || '';

  if (!verifyLynkSignature({ grandTotal, refId, messageId, receivedSignature, secretKey: merchantKey })) {
    console.warn('Lynk webhook invalid signature', { event, refId, hasSig: Boolean(receivedSignature) });
    return res.status(401).json({ error: 'Invalid X-Lynk-Signature' });
  }

  // Hanya proses transaksi sukses payment.received
  if (event !== 'payment.received' || data?.message_action !== 'SUCCESS') {
    console.log('Lynk webhook ignored event', { event, action: data?.message_action });
    return res.status(200).json({ ok: true, ignored: true, event });
  }

  const customerEmail = String(msgData?.customer?.email || '').trim().toLowerCase();
  if (!customerEmail || !refId) {
    console.warn('Lynk webhook missing email or refId', { refId, hasEmail: Boolean(customerEmail) });
    return res.status(400).json({ error: 'Customer email atau refId kosong.' });
  }

  const items = Array.isArray(msgData?.items) ? msgData.items : [];
  if (!matchesProductKeyword(items, process.env.LYNK_PRODUCT_KEYWORD)) {
    console.log('Lynk webhook product mismatch', { titles: items.map(i => i?.title) });
    return res.status(200).json({ ok: true, ignored: true, reason: 'product_filter_mismatch' });
  }

  const customerName = String(msgData?.customer?.name || '').trim();
  const customerPhone = normalizePhone(msgData?.customer?.phone || '');
  const productTitle = items.map(i => i?.title).filter(Boolean).join(', ') || 'Produk Lynk.id';
  const amountNum = Math.max(0, Number(grandTotal) || 0);

  try {
    // 1. Catat transaksi ke lynk_orders (idempoten via on_conflict=ref_id)
    await supabaseRequest('lynk_orders?on_conflict=ref_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: {
        ref_id: String(refId),
        message_id: String(messageId),
        customer_email: customerEmail,
        customer_name: customerName,
        customer_phone: customerPhone,
        product_title: productTitle,
        grand_total: amountNum,
        raw_event: event
      }
    });

    // 2. Jika akun dengan email sama sudah terdaftar sebagai User Free, langsung aktifkan
    await supabaseRequest('rpc/approve_lynk_buyer', {
      method: 'POST',
      body: {
        p_email: customerEmail,
        p_phone: customerPhone
      }
    });

    return res.status(200).json({ ok: true, approved_email: customerEmail, ref_id: refId });
  } catch (err) {
    console.error('Lynk webhook error:', err);
    return res.status(500).json({ error: 'Internal processing error' });
  }
}
