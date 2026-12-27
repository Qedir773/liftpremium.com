export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const MAP = { ə: 'e', ı: 'i', ö: 'o', ü: 'u', ç: 'c', ş: 's', ğ: 'g' };
export const slugify = s => String(s || '').toLocaleLowerCase('az').replace(/[əıöüçşğ]/g, c => MAP[c]).normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'sehife';

// Admin mətnləri: boş sətir yeni abzas, "- " siyahı, "## " alt başlıq, **qalın**. HTML qəbul edilmir.
export function rich(text) {
  const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  return String(text || '').replace(/\r/g, '').split(/\n{2,}/).map(b => b.trim()).filter(Boolean).map(b => {
    const l = b.split('\n');
    if (l.every(x => x.startsWith('- '))) return `<ul>${l.map(x => `<li>${inline(x.slice(2))}</li>`).join('')}</ul>`;
    if (b.startsWith('## ')) return `<h2>${inline(l[0].slice(3))}</h2>${l.length > 1 ? `<p>${l.slice(1).map(inline).join('<br>')}</p>` : ''}`;
    return `<p>${l.map(inline).join('<br>')}</p>`;
  }).join('');
}

export const digits = s => String(s || '').replace(/\D/g, '').replace(/^0(?=\d{9}$)/, '994');
export function ytId(url) { const m = String(url || '').match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/))([\w-]{11})/); return m && m[1]; }
export const safeUrl = u => /^https?:\/\/[^\s"'<>]+$/i.test(u || '') ? u : '';
// Yalnız testlərdə: bu kompüterin öz sınaq poçt serveri şifrələnmə və giriş tələb etmir
export const lab = h => h === '127.0.0.1' && process.env.NODE_ENV !== 'production';
export const money = (n, cur) => n === null || n === undefined || n === '' ? '' : `${Number(n).toLocaleString('de-DE', { maximumFractionDigits: 2 })} ${cur}`;

// Sadə yaddaşdaxili limit: eyni IP-dən həddən çox sorğunun qarşısını alır
export function limiter(max, ms) {
  const hits = new Map();
  setInterval(() => { const t = Date.now(); for (const [k, v] of hits) if (v.until < t) hits.delete(k); }, ms).unref();
  return { over(k) { const h = hits.get(k); return !!h && h.until > Date.now() && h.n >= max; }, hit(k) { const h = hits.get(k); if (!h || h.until < Date.now()) hits.set(k, { n: 1, until: Date.now() + ms }); else h.n++; }, clear(k) { hits.delete(k); } };
}
