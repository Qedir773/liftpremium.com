// Yeni sifariş haqqında avtomatik WhatsApp mesajı (Meta-nın rəsmi WhatsApp Cloud API-si).
// Şirkət bu nömrəyə son 24 saatda yazmayıbsa, WhatsApp yalnız təsdiqlənmiş şablonu qəbul edir, ona görə həmişə şablon göndərilir.
import { digits } from './util.js';

export const TEMPLATE = 'Saytdan yeni sifariş var. Sifariş №{{1}}\nMüştəri: {{2}}\nTelefon: {{3}}\nSifariş: {{4}}\nƏtraflı məlumat saytın admin panelindədir.';
const API = process.env.WA_API || 'https://graph.facebook.com/v27.0';
// Şablon dəyişənində yeni sətir və ardıcıl boşluq olmamalıdır, boş dəyər də qəbul edilmir
const val = (v, n) => { const c = [...String(v ?? '').replace(/\s+/g, ' ').trim()]; return (c.length > n ? c.slice(0, n - 1).join('') + '…' : c.join('')) || '-'; };
export const waTo = s => digits(s.wa.to || s.whatsapp);
export const waReady = s => !!(s.wa.token && s.wa.phone_id && s.wa.template && waTo(s));

const HELP = {
  190: 'Token səhvdir və ya vaxtı bitib. Meta-da yeni token yaradıb bura yazın.', 100: 'Phone number ID səhvdir və ya tokenin bu nömrəyə icazəsi yoxdur.', 10: 'Tokenin icazəsi çatmır: whatsapp_business_messaging icazəsi lazımdır.', 131005: 'Tokenin icazəsi çatmır: whatsapp_business_messaging icazəsi lazımdır.',
  131030: 'Bu, Meta-nın sınaq nömrəsidir. Mesajın gələcəyi nömrəni Meta-da "To" siyahısına əlavə edin.', 131042: 'Meta hesabında ödəniş üsulu ilə bağlı problem var.', 132000: 'Şablonda dəyişənlərin sayı fərqlidir. Aşağıdakı mətni olduğu kimi istifadə edin.', 132001: 'Bu adda və dildə təsdiqlənmiş şablon tapılmadı.', 132012: 'Şablonun dəyişənləri uyğun gəlmir. Aşağıdakı mətni olduğu kimi istifadə edin.', 132015: 'Meta şablonu müvəqqəti dayandırıb.', 132016: 'Meta şablonu bağlayıb. Yeni şablon yaradın.',
};
export async function waSend(s, vals) {
  let r, j;
  try {
    r = await fetch(`${API}/${s.wa.phone_id}/messages`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000), headers: { authorization: `Bearer ${s.wa.token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to: waTo(s), type: 'template', template: { name: s.wa.template, language: { code: s.wa.lang }, components: [{ type: 'body', parameters: vals.map((v, i) => ({ type: 'text', text: val(v, [20, 100, 40, 600][i]) })) }] } }),
    });
    j = await r.json().catch(() => ({}));
  } catch { throw new Error('WhatsApp serveri cavab vermədi.'); }
  if (!r.ok || !j.messages?.[0]?.id) { const e = j.error || {}; throw new Error(`${HELP[e.code] || String(e.message || 'Naməlum xəta').slice(0, 300)} (kod: ${e.code || r.status})`); }
  return j.messages[0].id;
}
