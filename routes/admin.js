import express from 'express';
import multer from 'multer';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { backup } from 'node:sqlite';
import { db, q, tx, items, categories, settings, setSetting, DATA, UPLOADS, PHOTOS, photo } from '../lib/db.js';
import * as auth from '../lib/auth.js';
import { TEXT, GROUPS, LANGS, base, pick } from '../lib/i18n.js';
import { TEMPLATE, waReady, waSend, waTo } from '../lib/whatsapp.js';
import { slugify, limiter, money, digits, ytId, safeUrl } from '../lib/util.js';
import { OPTIONS } from '../lib/cabin.js';
import { icon, logo, ICONS } from '../lib/html.js';
import * as orders from '../lib/orders.js';
import poct from './poct.js';

sharp.cache(false); // Windows-da faylın kilidli qalmaması üçün
const r = express.Router(); export default r;
export const TYPES = {
  lift: { t: 'Liftlər', one: 'lift', path: '/liftler' }, part: { t: 'Ehtiyat hissələri', one: 'hissə', path: '/ehtiyat-hisseleri' }, service: { t: 'Xidmətlər', one: 'xidmət', path: '/texniki-destek' }, project: { t: 'Görülən işlər', one: 'iş', path: '/gorulen-isler' },
};
const STATUS = { new: 'Yeni', work: 'İşlənir', done: 'Tamamlandı', cancel: 'Ləğv edildi' }, CH = { whatsapp: 'WhatsApp', mail: 'Mail', site: 'Sayt' };
const MSG = { saved: 'Yadda saxlanıldı.', deleted: 'Silindi.', copied: 'Surəti yaradıldı. Yoxlayıb saytda göstərin.', added: 'Əlavə edildi.', boxon: 'Poçt qoşuldu.', boxoff: 'Poçt paneldən ayrıldı.', mailsent: 'Məktub göndərildi.', mailnocopy: 'Məktub göndərildi, amma surəti Göndərilənlər qovluğuna yazılmadı.', moved: 'Məktub köçürüldü.', none: 'Əvvəlcə məktub seçin.', samples: 'Nümunələr silindi.', pass: 'Şifrə dəyişdirildi.' };
const kind = k => base('order.k_' + k, 'az'), L = o => pick(o, 'az');
const when = d => new Date(d.replace(' ', 'T') + 'Z').toLocaleString('az', { timeZone: 'Asia/Baku', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const str = (v, n = 300) => typeof v === 'string' ? v.replace(/\r/g, '').trim().slice(0, n) : '';
const i18 = (v, n) => Object.fromEntries(Object.keys(LANGS).map(l => [l, str(v?.[l], n)]));
const arr = v => (Array.isArray(v) ? v : v ? [v] : []).filter(x => typeof x === 'string');
const okImg = u => /^\/(uploads|assets\/img)\/[\w.-]+$/.test(u) ? u : '';

r.use((req, res, next) => { const s = settings(); Object.assign(res.locals, { s, me: null, TYPES, STATUS, CH, kind, L, LANGS, OPTIONS, money, digits, ytId, ic: icon, logo: logo(s), when, cab: k => base('cabin.' + k, 'az'), msg: MSG[req.query.ok] || '', err: '', nav: '', fresh: 0, base }); res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }); next(); });

/* ---- giriş ---- */
const lim = limiter(8, 15 * 60e3);
const local = req => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) && process.env.NODE_ENV !== 'production';
const maySetup = req => local(req) || (!!process.env.SETUP_KEY && (req.body?.key || req.query.key) === process.env.SETUP_KEY);
r.get('/qurasdirma', (req, res) => auth.hasUsers() ? res.redirect('/admin') : maySetup(req) ? res.render('admin/login', { setup: true, key: req.query.key || '', v: {} }) : res.status(403).type('text').send('İlk quraşdırma üçün serverdə SETUP_KEY təyin edin və ünvana ?key=... əlavə edin.'));
r.post('/qurasdirma', async (req, res) => {
  if (auth.hasUsers()) return res.redirect(303, '/admin'); if (!maySetup(req)) return res.sendStatus(403);
  const v = { name: str(req.body.name, 80), login: str(req.body.login, 60) }, p = String(req.body.pass || '');
  const err = !v.name || !/^[\w.@-]{3,60}$/.test(v.login) ? 'Adınızı və ən azı 3 simvolluq giriş adını yazın (latın hərfləri, rəqəm, nöqtə).' : p.length < 10 ? 'Şifrə ən azı 10 simvol olmalıdır.' : p !== req.body.pass2 ? 'Şifrələr eyni deyil.' : '';
  if (err) return res.status(422).render('admin/login', { setup: true, key: req.body.key || '', v, err });
  const h = await auth.hash(p); if (auth.hasUsers()) return res.redirect(303, '/admin');
  const id = Number(q('INSERT INTO users(name, login, pass, role) VALUES(?,?,?,?)').run(v.name, v.login, h, 'admin').lastInsertRowid); auth.start(res, { id }); res.redirect(303, '/admin');
});
r.get('/giris', (req, res) => !auth.hasUsers() ? res.redirect('/admin/qurasdirma') : auth.current(req) ? res.redirect('/admin') : res.render('admin/login', { setup: false, v: {} }));
r.post('/giris', async (req, res) => {
  const login = str(req.body.login, 60), k = [req.ip, 'u:' + login.toLowerCase()];
  if (k.some(lim.over)) return res.status(429).render('admin/login', { setup: false, v: { login }, err: 'Çox sayda uğursuz cəhd. 15 dəqiqədən sonra yenidən yoxlayın.' });
  k.forEach(lim.hit); const u = q('SELECT * FROM users WHERE login = ?').get(login), ok = await auth.verify(String(req.body.pass || '').slice(0, 200), u?.pass);
  if (!ok) return res.status(401).render('admin/login', { setup: false, v: { login }, err: 'Giriş adı və ya şifrə səhvdir.' });
  k.forEach(lim.clear); auth.start(res, u); res.redirect(303, '/admin');
});
r.use((req, res, next) => { const me = auth.current(req); if (!me) return req.method === 'GET' && req.accepts(['html', 'json']) === 'html' ? res.redirect('/admin/giris') : res.status(401).json({ error: 'Yenidən daxil olun.' }); res.locals.me = me; res.locals.fresh = q("SELECT count(*) n FROM orders WHERE status = 'new'").get().n; next(); });
r.post('/cixis', (req, res) => { auth.end(req, res); res.redirect(303, '/admin/giris'); });
const boss = (req, res, next) => res.locals.me.role === 'admin' ? next() : res.status(403).type('text').send('Bu bölmə yalnız əsas admin üçündür.');
r.use('/poct', boss, poct);

/* ---- əsas səhifə ---- */
r.get('/', (req, res) => {
  const { s } = res.locals, n = t => q('SELECT count(*) n FROM items WHERE type = ?').get(t).n;
  const todo = [[s.whatsapp, 'WhatsApp nömrəsini yazın', '/admin/parametrler'], [s.email, 'Mail ünvanını yazın', '/admin/parametrler'], [s.phone, 'Telefon nömrəsini yazın', '/admin/parametrler'], [L(s.address), 'Şirkətin ünvanını yazın', '/admin/parametrler'], [s.box.pass || res.locals.me.role !== 'admin', 'Poçt qutunuzu panelə qoşun', '/admin/poct/qos'], [!q('SELECT 1 FROM items WHERE sample = 1').get(), 'Nümunə məhsul və işləri öz şəkillərinizlə əvəz edin', '/admin/c/lift']].filter(x => !x[0]);
  res.render('admin/home', { nav: 'home', counts: Object.keys(TYPES).map(t => [t, n(t)]), todo, last: q('SELECT * FROM orders ORDER BY id DESC LIMIT 6').all(), month: q("SELECT count(*) n FROM orders WHERE created >= datetime('now', '-30 days')").get().n, samples: q('SELECT count(*) n FROM items WHERE sample = 1').get().n });
});
r.post('/numuneler/sil', boss, (req, res) => { q('DELETE FROM items WHERE sample = 1').run(); res.redirect(303, '/admin?ok=samples'); });

/* ---- məzmun ---- */
r.param('type', (req, res, next, t) => Object.hasOwn(TYPES, t) ? next() : next('router'));
r.get('/c/:type', (req, res) => res.render('admin/list', { nav: req.params.type, type: req.params.type, list: items.list(req.params.type, true), cats: categories() }));
const form = (res, type, it, err = '') => res.render('admin/edit', { nav: type, type, it, cats: categories(), ICONS, err });
r.get('/c/:type/yeni', (req, res) => form(res, req.params.type, { title: {}, summary: {}, body: {}, specs: {}, images: [], videos: [], published: true, featured: true }));
r.get('/c/:type/:id', (req, res, next) => { const it = items.get(+req.params.id || 0); it?.type === req.params.type ? form(res, it.type, it) : next('router'); });
r.post('/c/:type/sira', (req, res) => { const ids = arr((req.body.ids || []).map(String)).map(Number); tx(() => ids.forEach((id, i) => q('UPDATE items SET sort = ? WHERE id = ? AND type = ?').run(i + 1, id, req.params.type))); res.json({ ok: true }); });
r.post(['/c/:type/yeni', '/c/:type/:id'], (req, res, next) => {
  const type = req.params.type, old = req.params.id ? items.get(+req.params.id || 0) : null, b = req.body; if (req.params.id && old?.type !== type) return next('router');
  const it = { ...(old || {}), type, title: i18(b.title, 160), summary: i18(b.summary, 500), body: i18(b.body, 20000), specs: i18(b.specs, 5000), seo_title: i18(b.seo_title, 120), seo_desc: i18(b.seo_desc, 300), images: arr(b.images).map(okImg).filter(Boolean).slice(0, 40), videos: str(b.videos, 5000).split('\n').map(x => x.trim()).filter(x => ytId(x) || /^\/uploads\/[\w.-]+\.(mp4|webm)$/.test(x)).slice(0, 20), published: !!b.published, featured: !!b.featured, sample: false };
  if (type === 'lift' || type === 'part') { const p = str(b.price, 20).replace(/\s/g, '').replace(',', '.'); it.price = p === '' ? null : Number(p); it.show_price = !!b.show_price; if (it.price !== null && !(it.price >= 0)) return form(res.status(422), type, it, 'Qiyməti rəqəmlə yazın, məsələn 120 və ya 120,50.'); }
  if (type === 'part') { it.code = str(b.code, 60); it.stock = b.stock === 'in' ? 'in' : 'order'; it.category_id = categories().some(c => c.id === +b.category_id) ? +b.category_id : null; }
  if (type === 'lift') it.cabin = b.has_cabin ? orders.cabinOf(b.cabin) : null;
  if (type === 'service') it.icon = ICONS.includes(b.icon) ? b.icon : 'check';
  if (type === 'project') { it.place = i18(b.place, 160); it.year = str(b.year, 20); }
  if (!it.title.az) return form(res.status(422), type, it, 'Azərbaycan dilində ad yazın.');
  it.slug = slugify(str(b.slug, 80) || it.title.az); if (it.slug === 'yeni') it.slug = 'yeni-1';
  const id = items.save(it); res.redirect(303, `/admin/c/${type}/${id}?ok=saved`);
});
r.post('/c/:type/:id/sil', (req, res) => { q('DELETE FROM items WHERE id = ? AND type = ?').run(+req.params.id || 0, req.params.type); res.redirect(303, `/admin/c/${req.params.type}?ok=deleted`); });
r.post('/c/:type/:id/suret', (req, res, next) => { const o = items.get(+req.params.id || 0); if (o?.type !== req.params.type) return next('router'); const { id, ...c } = o; c.title = { ...c.title, az: c.title.az + ' (surət)' }; const n = items.save({ ...c, published: false, slug: c.slug + '-suret' }); res.redirect(303, `/admin/c/${o.type}/${n}?ok=copied`); });
r.post('/c/:type/:id/goster', (req, res) => { q('UPDATE items SET published = 1 - published WHERE id = ? AND type = ?').run(+req.params.id || 0, req.params.type); res.json({ ok: true, on: !!q('SELECT published p FROM items WHERE id = ?').get(+req.params.id || 0)?.p }); });

r.get('/kateqoriyalar', (req, res) => res.render('admin/cats', { nav: 'part', cats: categories().map(c => ({ ...c, n: q('SELECT count(*) n FROM items WHERE category_id = ?').get(c.id).n })) }));
r.post('/kateqoriyalar', (req, res) => { tx(() => { Object.entries(req.body.c || {}).forEach(([k, v]) => { const id = +k.slice(1), n = i18(v, 100); if (id && n.az) q('UPDATE categories SET name = ?, sort = ? WHERE id = ?').run(JSON.stringify(n), parseInt(v.sort) || 0, id); }); const n = i18(req.body.yeni, 100); if (n.az) q('INSERT INTO categories(name, sort) VALUES(?, (SELECT coalesce(max(sort), 0) + 1 FROM categories))').run(JSON.stringify(n)); }); res.redirect(303, '/admin/kateqoriyalar?ok=saved'); });
r.post('/kateqoriyalar/:id/sil', (req, res) => { q('DELETE FROM categories WHERE id = ?').run(+req.params.id || 0); res.redirect(303, '/admin/kateqoriyalar?ok=deleted'); });

/* ---- sifarişlər ---- */
const find = req => { const st = Object.hasOwn(STATUS, req.query.status || '') ? req.query.status : '', f = str(req.query.q, 80); return { st, f, rows: q("SELECT * FROM orders WHERE (? = '' OR status = ?) AND (? = '' OR instr(lower(name || ' ' || phone || ' ' || coalesce(email, '') || ' ' || id), lower(?)) > 0) ORDER BY id DESC LIMIT 1000").all(st, st, f, f) }; };
r.get('/sifarisler', (req, res) => res.render('admin/orders', { nav: 'orders', ...find(req) }));
r.get('/sifarisler/export', (req, res) => {
  // Düstur kimi oxunan xanaları zərərsizləşdir (= + - @)
  const c = v => { v = String(v ?? ''); if (/^[=+\-@\t]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; };
  const rows = find(req).rows.map(o => [o.id, when(o.created), STATUS[o.status], o.name, o.phone, o.email, kind(o.kind), CH[o.channel], JSON.parse(o.items).map(i => `${i.title} × ${i.qty}`).join('; '), o.cabin ? Object.values(JSON.parse(o.cabin)).map(k => base('cabin.' + k, 'az')).join(', ') : '', o.message, o.note]);
  res.type('text/csv').attachment('sifarisler.csv').send('\ufeff' + [['№', 'Tarix', 'Status', 'Ad', 'Telefon', 'Mail', 'Növ', 'Kanal', 'Hissələr', 'Kabinə', 'Qeyd', 'Daxili qeyd'], ...rows].map(l => l.map(c).join(';')).join('\r\n'));
});
r.get('/sifarisler/:id', (req, res, next) => { const o = q('SELECT * FROM orders WHERE id = ?').get(+req.params.id || 0); if (!o) return next('router'); o.items = JSON.parse(o.items); o.cabin = o.cabin && JSON.parse(o.cabin); res.render('admin/order', { nav: 'orders', o, waLink: orders.waLink(o.phone, `Salam, ${o.name}! ${res.locals.s.brand}, sifariş №${o.id}.`) }); });
r.post('/sifarisler/:id', (req, res) => { q('UPDATE orders SET status = ?, note = ? WHERE id = ?').run(Object.hasOwn(STATUS, req.body.status) ? req.body.status : 'new', str(req.body.note, 5000), +req.params.id || 0); res.redirect(303, `/admin/sifarisler/${+req.params.id}?ok=saved`); });
r.post('/sifarisler/:id/sil', (req, res) => { q('DELETE FROM orders WHERE id = ?').run(+req.params.id || 0); res.redirect(303, '/admin/sifarisler?ok=deleted'); });

/* ---- media ---- */
const TMP = path.join(DATA, 'tmp'); fs.mkdirSync(TMP, { recursive: true });
// Yalnız bir gündən köhnə yarımçıq yükləmələri təmizləyir, uploads qovluğuna toxunmur
for (const f of fs.readdirSync(TMP)) { const p = path.join(TMP, f); try { if (Date.now() - fs.statSync(p).mtimeMs > 864e5) fs.rmSync(p, { force: true }); } catch { /* başqa proses artıq silib */ } }
const up = multer({ dest: TMP, limits: { fileSize: 300 * 1024 * 1024, files: 30 } });
const mediaRow = m => ({ id: m.id, kind: m.kind, url: m.url, thumb: m.thumb || m.url, name: m.name, w: m.w, h: m.h, size: m.size });
export async function ingest(f) {
  const name = Buffer.from(f.originalname, 'latin1').toString('utf8').replace(/[\u0000-\u001f]/g, '').slice(0, 140), id = crypto.randomBytes(9).toString('hex');
  const fd = await fs.promises.open(f.path), h = Buffer.alloc(12); await fd.read(h, 0, 12, 0); await fd.close();
  const brand = h.toString('latin1', 8, 12), mp4 = h.toString('latin1', 4, 8) === 'ftyp' && !/^(avif|avis|heic|heix|mif1|msf1)/.test(brand), webm = h.readUInt32BE(0) === 0x1a45dfa3;
  if (mp4 || webm) { const u = id + (mp4 ? '.mp4' : '.webm'); await fs.promises.copyFile(f.path, path.join(UPLOADS, u)); return q('INSERT INTO media(kind, url, name, size) VALUES(?,?,?,?) RETURNING *').get('video', '/uploads/' + u, name, f.size); }
  let m; try { m = await sharp(f.path).metadata(); } catch { m = null; }
  if (!m || !['jpeg', 'png', 'webp', 'gif', 'heif'].includes(m.format)) throw new Error(`${name}: bu fayl növü qəbul edilmir. JPG, PNG, WebP, GIF, MP4 və ya WebM yükləyin.`);
  try {
    const o = await sharp(f.path, { limitInputPixels: 1e8 }).rotate().resize(2400, 2400, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 84 }).toFile(path.join(UPLOADS, id + '.webp'));
    await sharp(path.join(UPLOADS, id + '.webp')).resize(640, 640, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 78 }).toFile(path.join(UPLOADS, id + '-t.webp'));
    return q('INSERT INTO media(kind, url, thumb, name, w, h, size) VALUES(?,?,?,?,?,?,?) RETURNING *').get('image', `/uploads/${id}.webp`, `/uploads/${id}-t.webp`, name, o.width, o.height, o.size);
  } catch { throw new Error(`${name}: şəkil oxunmadı, fayl zədəli ola bilər.`); }
}
r.get('/media', (req, res) => res.render('admin/media', { nav: 'media', list: q('SELECT * FROM media ORDER BY builtin, id DESC').all() }));
r.get('/media.json', (req, res) => res.json(q('SELECT * FROM media WHERE kind = ? ORDER BY builtin, id DESC').all(req.query.kind === 'video' ? 'video' : 'image').map(mediaRow)));
r.post('/media', (req, res) => up.array('files', 30)(req, res, async e => {
  if (e) { (req.files || []).forEach(f => fs.rm(f.path, { force: true }, () => {})); return res.status(400).json({ error: e.code === 'LIMIT_FILE_SIZE' ? 'Fayl 300 MB-dan böyükdür.' : e.code === 'LIMIT_FILE_COUNT' ? 'Bir dəfəyə ən çox 30 fayl yükləyin.' : 'Yükləmə alınmadı.' }); }
  const ok = [], bad = []; for (const f of req.files || []) { try { ok.push(mediaRow(await ingest(f))); } catch (x) { bad.push(x.message); } finally { fs.rm(f.path, { force: true }, () => {}); } }
  res.status(ok.length ? 200 : 422).json({ files: ok, error: bad.join(' ') });
}));
const usage = u => [...q('SELECT type, data FROM items WHERE instr(data, ?) > 0').all(u).map(i => L(JSON.parse(i.data).title)), ...(q('SELECT 1 FROM settings WHERE instr(value, ?) > 0').get(u) ? ['Sayt parametrləri'] : [])];
r.post('/media/:id/sil', (req, res) => {
  const m = q('SELECT * FROM media WHERE id = ?').get(+req.params.id || 0); if (!m) return res.status(404).json({ error: 'Fayl tapılmadı.' }); if (m.builtin) return res.status(409).json({ error: 'Saytın ilkin şəkilləri silinmir.' });
  const use = usage(m.url); if (use.length) return res.status(409).json({ error: `Bu fayl istifadə olunur: ${use.slice(0, 5).join(', ')}. Əvvəlcə oradan çıxarın.` });
  q('DELETE FROM media WHERE id = ?').run(m.id); for (const u of [m.url, m.thumb]) if (u) fs.rm(path.join(UPLOADS, path.basename(u)), { force: true }, () => {}); res.json({ ok: true });
});

/* ---- mətnlər, şəkillər, parametrlər ---- */
r.get('/metnler', (req, res) => { const g = Object.hasOwn(GROUPS, req.query.b || '') ? req.query.b : 'home'; res.render('admin/texts', { nav: 'texts', g, GROUPS, keys: Object.keys(TEXT).filter(k => k.startsWith(g + '.')) }); });
r.post('/metnler', (req, res) => {
  const g = Object.hasOwn(GROUPS, req.query.b || '') ? req.query.b : 'home', t = settings().texts;
  Object.keys(TEXT).filter(k => k.startsWith(g + '.')).forEach(k => { const v = req.body.t?.[k.replace('.', '_')]; if (!v) return; const o = {}; for (const l in LANGS) { const x = str(v[l], 20000); if (x && x !== base(k, l)) o[l] = x; } if (Object.keys(o).length) t[k] = o; else delete t[k]; });
  setSetting('texts', t); res.redirect(303, `/admin/metnler?b=${g}&ok=saved`);
});
r.get('/sekiller', (req, res) => res.render('admin/photos', { nav: 'photos', PHOTOS, photo: k => photo(res.locals.s, k), own: k => !!res.locals.s.photos[k] }));
r.post('/sekiller', (req, res) => { const p = {}; for (const k in PHOTOS) { const u = okImg(str(req.body.p?.[k])); if (u && u !== photo({}, k)) p[k] = u; } setSetting('photos', p); setSetting('hero3d', !!req.body.hero3d); res.redirect(303, '/admin/sekiller?ok=saved'); });
const SEO = { home: 'Ana səhifə', lifts: 'Liftlər', cabin: 'Kabinəni 3D qur', parts: 'Ehtiyat hissələri', support: 'Texniki dəstək', works: 'Görülən işlər', about: 'Haqqımızda', contact: 'Əlaqə' };
const setPage = (res, err = '') => res.render('admin/settings', { nav: 'settings', SEO, err, TEMPLATE });
// Formada yazılan dəyərlər. Həm yadda saxlamaq, həm də sınaq üçün eyni yoxlamadan keçir
const MAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
function smtpOf(b, s, bad) {
  if (!b.smtp) return s.smtp; const v = { host: str(b.smtp.host, 150), port: parseInt(b.smtp.port) || 465, user: str(b.smtp.user, 150), to: str(b.smtp.to, 150), pass: b.smtp.pass ? String(b.smtp.pass).slice(0, 300) : s.smtp.pass };
  if (v.to && !MAIL.test(v.to)) bad.push('Sifarişlərin gələcəyi mail ünvanını yoxlayın'); return v;
}
function waOf(b, s, bad) {
  if (!b.wa) return s.wa; const v = { phone_id: str(b.wa.phone_id, 30).replace(/\s/g, ''), to: str(b.wa.to, 30), template: str(b.wa.template, 100) || 'yeni_sifaris', lang: str(b.wa.lang, 10) || 'az', token: b.wa.token ? String(b.wa.token).replace(/\s/g, '').slice(0, 1000) : s.wa.token };
  if (v.phone_id && !/^\d{5,25}$/.test(v.phone_id)) bad.push('Phone number ID yalnız rəqəmlərdən ibarətdir, telefon nömrəsi deyil');
  if (v.to && (digits(v.to).length < 9 || digits(v.to).length > 15)) bad.push('Sifarişlərin gələcəyi WhatsApp nömrəsini yoxlayın');
  if (!/^[a-z0-9_]+$/.test(v.template)) bad.push('Şablonun adında yalnız kiçik latın hərfi, rəqəm və _ ola bilər');
  if (!/^[a-z]{2,3}(_[A-Z]{2})?$/.test(v.lang)) bad.push('Şablonun dil kodunu yoxlayın, məsələn: az');
  if (/[^\x21-\x7e]/.test(v.token)) bad.push('WhatsApp tokenini yoxlayın'); return v;
}
r.get('/parametrler', boss, (req, res) => setPage(res));
r.post('/parametrler', boss, (req, res) => {
  const b = req.body, s = settings(), n = {}, bad = [];
  n.brand = str(b.brand, 60) || s.brand; n.company = str(b.company, 100) || s.company;
  for (const [k, t] of [['whatsapp', 'WhatsApp'], ['phone', 'Telefon'], ['emergency', 'Təcili zəng']]) { n[k] = str(b[k], 30); if (n[k] && (digits(n[k]).length < 9 || digits(n[k]).length > 15)) bad.push(`${t} nömrəsini yoxlayın`); }
  n.email = str(b.email, 150); if (n.email && !MAIL.test(n.email)) bad.push('Mail ünvanını yoxlayın');
  n.address = i18(b.address, 250); n.hours = i18(b.hours, 150);
  for (const k of ['map', 'instagram', 'facebook', 'tiktok', 'youtube', 'linkedin']) { n[k] = str(b[k], 400); if (n[k] && !safeUrl(n[k])) bad.push(`${k} linki https:// ilə başlamalıdır`); }
  n.logo = okImg(str(b.logo)); n.accent = /^#[0-9a-f]{6}$/i.test(b.accent || '') ? b.accent : s.accent; n.currency = str(b.currency, 5) || '₼'; n.langs = ['az', ...['ru', 'en'].filter(l => arr(b.langs).includes(l))]; n.cabin = orders.cabinOf(b.cabin) || s.cabin;
  n.smtp = smtpOf(b, s, bad); if (!n.smtp.host) n.smtp.pass = ''; n.wa = waOf(b, s, bad); if (!n.wa.phone_id) n.wa.token = '';
  n.seo = Object.fromEntries(Object.keys(SEO).map(k => [k, { title: i18(b.seo?.[k]?.title, 120), desc: i18(b.seo?.[k]?.desc, 300) }]));
  if (bad.length) { Object.assign(res.locals.s, n); return setPage(res.status(422), bad.join('. ') + '. Dəyişikliklər saxlanılmadı.'); }
  tx(() => { for (const k in n) setSetting(k, n[k]); }); res.redirect(303, '/admin/parametrler?ok=saved');
});
// Sınaq xanalarda hazırda yazılanla göndərilir, yadda saxlanılmış köhnə dəyərlə yox. Heç nə saxlamır
const trial = fn => async (req, res) => {
  const b = req.body || {}, saved = settings(), bad = [], s = { ...saved, smtp: smtpOf(b, saved, bad), wa: waOf(b, saved, bad) }; if (typeof b.email === 'string') s.email = str(b.email, 150); if (typeof b.whatsapp === 'string') s.whatsapp = str(b.whatsapp, 30);
  try { if (bad.length) return res.status(422).json({ error: bad.join('. ') + '.' }); const [code, text] = await fn(s, saved); res.status(code).json(code === 200 ? { ok: true, text } : { error: text }); } catch (e) { res.status(422).json({ error: 'Göndərilmədi. ' + e.message }); }
};
const hint = same => same ? '' : ' Yeni sifarişlər də belə gəlsin deyə aşağıda “Yadda saxla” basın.';
r.post('/whatsapp-sinaq', boss, trial(async (s, old) => {
  if (!waReady(s)) return [422, 'Phone number ID, token və nömrəni yazın.'];
  await waSend(s, ['0', 'Sınaq mesajı', s.phone || s.whatsapp || s.wa.to, 'WhatsApp bildirişləri işləyir']);
  return [200, 'WhatsApp sınaq mesajını qəbul etdi. Alan nömrə: +' + waTo(s) + '.' + hint(['phone_id', 'token', 'template', 'lang'].every(k => s.wa[k] === old.wa[k]) && waTo(s) === waTo(old))];
}));
r.post('/mail-sinaq', boss, trial(async (s, old) => {
  if (!orders.smtpReady(s)) return [422, 'Mail serverini və sifarişlərin gələcəyi ünvanı yazın.']; const to = s.smtp.to || s.email; if (!MAIL.test(to)) return [422, 'Mail ünvanını yoxlayın.'];
  await orders.transport(s).sendMail({ from: { name: s.brand, address: s.smtp.user.includes('@') ? s.smtp.user : s.email }, to, subject: s.brand + ': sınaq maili', text: 'Mail bildirişləri işləyir. Yeni sifarişlər bu ünvana gələcək.' });
  return [200, 'Sınaq maili ' + to + ' ünvanına göndərildi. Bir neçə dəqiqəyə gəlməsə, Spam qovluğuna baxın.' + hint(['host', 'port', 'user', 'pass'].every(k => String(s.smtp[k]) === String(old.smtp[k])) && to === (old.smtp.to || old.email))];
}));

/* ---- istifadəçilər və ehtiyat nüsxə ---- */
const users = (res, err = '') => res.render('admin/users', { nav: 'users', list: q('SELECT id, name, login, role, created FROM users ORDER BY id').all(), err });
r.get('/istifadeciler', boss, (req, res) => users(res));
r.post('/istifadeciler', boss, async (req, res) => { const n = str(req.body.name, 80), l = str(req.body.login, 60), p = String(req.body.pass || ''); if (!n || !/^[\w.@-]{3,60}$/.test(l)) return users(res.status(422), 'Ad və ən azı 3 simvolluq giriş adı yazın.'); if (p.length < 10) return users(res.status(422), 'Şifrə ən azı 10 simvol olmalıdır.'); const h = await auth.hash(p); try { q('INSERT INTO users(name, login, pass, role) VALUES(?,?,?,?)').run(n, l, h, req.body.role === 'admin' ? 'admin' : 'editor'); } catch { return users(res.status(422), 'Bu giriş adı artıq var.'); } res.redirect(303, '/admin/istifadeciler?ok=added'); });
r.post('/istifadeciler/:id/sil', boss, (req, res) => { const id = +req.params.id || 0; if (id === res.locals.me.id) return users(res.status(422), 'Öz hesabınızı silə bilməzsiniz.'); q('DELETE FROM users WHERE id = ?').run(id); res.redirect(303, '/admin/istifadeciler?ok=deleted'); });
r.get('/sifre', (req, res) => res.render('admin/pass', { nav: 'pass' }));
r.post('/sifre', async (req, res) => { const { me } = res.locals, k = 'p:' + me.id, bad = (c, err) => res.status(c).render('admin/pass', { nav: 'pass', err }); if (lim.over(k)) return bad(429, '15 dəqiqədən sonra yenidən yoxlayın.'); lim.hit(k); if (!await auth.verify(String(req.body.old || ''), q('SELECT pass FROM users WHERE id = ?').get(me.id).pass)) return bad(422, 'Hazırkı şifrə səhvdir.'); const p = String(req.body.pass || ''); if (p.length < 10) return bad(422, 'Yeni şifrə ən azı 10 simvol olmalıdır.'); if (p !== req.body.pass2) return bad(422, 'Yeni şifrələr eyni deyil.'); lim.clear(k); q('UPDATE users SET pass = ? WHERE id = ?').run(await auth.hash(p), me.id); q('DELETE FROM sessions WHERE user_id = ?').run(me.id); auth.start(res, me); res.redirect(303, '/admin/sifre?ok=pass'); });
r.get('/nusxe', boss, async (req, res, next) => { const f = path.join(TMP, crypto.randomUUID() + '.db'); try { await backup(db, f); res.download(f, `liftpremium-${new Date().toISOString().slice(0, 10)}.db`, () => fs.rm(f, { force: true }, () => {})); } catch (e) { next(e); } });
r.use((req, res) => res.status(404).render('admin/404', {}));
