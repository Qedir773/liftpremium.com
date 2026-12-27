import express from 'express';
import multer from 'multer';
import * as box from '../lib/mailbox.js';
import { settings, setSetting, tx } from '../lib/db.js';

const r = express.Router(); export default r;
const str = (v, n = 300) => typeof v === 'string' ? v.replace(/\r/g, '').trim().slice(0, n) : '', one = (v, n) => str(v, n).replace(/\s+/g, ' ');
const arr = v => (Array.isArray(v) ? v : v ? [v] : []).filter(x => typeof x === 'string');
const dir = v => str(v, 250).replace(/[\u0000-\u001f]/g, '') || 'INBOX', num = v => /^\d{1,10}$/.test(v || '') ? +v : 0;
const DAY = { timeZone: 'Asia/Baku', day: '2-digit', month: '2-digit', year: 'numeric' }, HM = { timeZone: 'Asia/Baku', hour: '2-digit', minute: '2-digit' };
const at = (d, full) => { d = d && new Date(d); if (!d || isNaN(d)) return ''; const day = x => x.toLocaleDateString('az', DAY); return full ? `${day(d)}, ${d.toLocaleTimeString('az', HM)}` : day(d) === day(new Date()) ? d.toLocaleTimeString('az', HM) : day(d); };
const size = n => n > 1048576 ? `${(n / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
const url = (p, o) => `/admin/poct${p}?${new URLSearchParams(Object.entries(o).filter(([, v]) => v))}`;
r.use((req, res, next) => { Object.assign(res.locals, { nav: 'poct', at, size, purl: url, person: a => a ? a.name || a.address : '', MAX: box.MAX_FILES }); next(); });

/* ---- qoşmaq ---- */
const setup = (res, v = {}, err = '') => { const { s } = res.locals; res.render('admin/poct-qos', { v: { ...s.box, orders: !s.smtp.host, ...v }, err }); };
r.get('/qos', (req, res) => setup(res));
r.post('/qos', async (req, res) => {
  const b = req.body, s = settings(), port = v => { const n = num(v); return n > 0 && n < 65536 ? n : 0; };
  const v = { user: one(b.user, 150), host: one(b.host, 150), port: port(b.port) || 993, smtp_host: one(b.smtp_host, 150), smtp_port: port(b.smtp_port) || 465 }, pass = b.pass ? String(b.pass).slice(0, 300) : v.user === s.box.user && v.host === s.box.host && v.smtp_host === s.box.smtp_host ? s.box.pass : '';
  const bad = m => setup(res.status(422), { ...v, orders: !!b.orders }, m);
  if (!/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(v.user)) return bad('Poçt ünvanını yoxlayın.'); if (!pass) return bad('Poçtun şifrəsini yazın.'); if (![v.host, v.smtp_host].every(h => /^[\w.-]+$/.test(h))) return bad('Server ünvanlarını yoxlayın.');
  try { await box.check({ ...v, pass }); } catch (e) { return bad(box.why(e)); }
  tx(() => { setSetting('box', { ...v, pass }); if (b.orders) setSetting('smtp', { host: v.smtp_host, port: v.smtp_port, user: v.user, pass, to: s.smtp.to || v.user }); });
  box.reset(); res.redirect(303, '/admin/poct?ok=boxon');
});
r.post('/ayir', (req, res) => { setSetting('box', { ...settings().box, user: '', pass: '' }); box.reset(); res.redirect(303, '/admin/poct/qos?ok=boxoff'); });
r.get('/say.json', async (req, res) => { if (!box.boxReady(res.locals.s)) return res.json({ off: true }); try { res.json({ n: await box.unseen() }); } catch (e) { res.status(502).json({ error: box.why(e) }); } });
r.use((req, res, next) => box.boxReady(res.locals.s) ? next() : res.redirect(303, '/admin/poct/qos'));

/* ---- siyahı və oxumaq ---- */
r.get('/', async (req, res) => {
  const f = dir(req.query.f), find = one(req.query.q, 80), page = num(req.query.p) || 1;
  try { const l = await box.list(f, page, find), dirs = await box.dirs(); res.render('admin/poct', { f, find, dirs, dir: dirs.find(d => d.path === f) || { kind: '', name: f }, ...l }); }
  catch (e) { res.status(e.status || 502).render('admin/poct', { f, find, dirs: [], dir: { kind: '', name: 'Poçt' }, rows: [], total: 0, page: 1, pages: 1, err: box.why(e) }); }
});
const oops = (res, e) => res.status(e.status || 502).render('admin/poct-xeta', { err: box.why(e) });
r.get('/oxu', async (req, res) => {
  const f = dir(req.query.f), uid = num(req.query.uid), img = req.query.img === '1';
  try {
    const m = await box.read(f, uid, true), dirs = await box.dirs();
    res.set('Content-Security-Policy', res.get('Content-Security-Policy').replace(/frame-src [^;]+/, "frame-src 'self'"));
    res.render('admin/poct-oxu', { f, m, img, dirs, dir: dirs.find(d => d.path === f) || { kind: '', name: f }, remote: !!m.html && !img && box.hasRemote(m.html), body: m.html ? '' : box.linkify(box.plain(m)) });
  } catch (e) { oops(res, e); }
});
r.get('/html', async (req, res) => {
  const img = req.query.img === '1'; res.set({ 'Content-Security-Policy': box.frameCsp(img), 'Referrer-Policy': 'no-referrer' });
  try { res.type('html').send(box.frame(await box.read(dir(req.query.f), num(req.query.uid)))); } catch (e) { res.status(e.status || 502).type('text').send(box.why(e)); }
});
r.get('/fayl', async (req, res) => {
  if (!/^\d{1,3}(\.\d{1,3}){0,8}$/.test(req.query.part || '')) return res.sendStatus(400);
  try { const { meta, data } = await box.file(dir(req.query.f), num(req.query.uid), req.query.part); res.attachment(one(req.query.ad, 150).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_') || meta.filename || 'fayl').type('application/octet-stream').set('Content-Security-Policy', "sandbox; default-src 'none'").send(data); } catch (e) { oops(res, e); }
});
const DO = ['read', 'unread', 'junk', 'inbox', 'trash', 'delete'];
r.post('/emel', async (req, res) => {
  const f = dir(req.body.f), ids = arr(req.body.ids).map(num).filter(Boolean).slice(0, 200), what = req.body.do; if (!DO.includes(what)) return res.sendStatus(400);
  const back = o => url('', { f, q: one(req.body.q, 80), p: num(req.body.p) > 1 ? req.body.p : '', ...o }); if (!ids.length) return res.redirect(303, back({ ok: 'none' }));
  try { await box.act(f, ids, what); res.redirect(303, back({ ok: { read: '', unread: '', delete: 'deleted' }[what] ?? 'moved' })); } catch (e) { oops(res, e); }
});

/* ---- yazmaq ---- */
const line = l => l.map(a => a.name && !/[",;<>@]/.test(a.name) ? `${a.name} <${a.address}>` : a.address).join(', ');
const write = (res, v, err = '') => res.render('admin/poct-yaz', { v: { to: '', cc: '', subject: '', text: '', f: '', re: '', fwd: '', files: [], ...v }, err });
r.get('/yaz', async (req, res) => {
  const uid = num(req.query.uid), f = dir(req.query.f), mode = req.query.nov, me = res.locals.s.box.user.toLowerCase(); if (!uid) return write(res, { to: one(req.query.to, 300), subject: one(req.query.movzu, 200) });
  try {
    const m = await box.read(f, uid), q = box.plain(m), pre = (p, t) => new RegExp(`^${p}:`, 'i').test(t) ? t : `${p}: ${t}`, head = `${at(m.date, true)}, ${line(m.from)}`;
    if (mode === 'yonlendir') return write(res, { subject: pre('Fwd', m.subject), f, fwd: uid, files: m.files, text: `\n\n---------- Yönləndirilən məktub ----------\nKimdən: ${line(m.from)}\nTarix: ${at(m.date, true)}\nMövzu: ${m.subject}\nKimə: ${line(m.to)}\n\n${q}` });
    const mine = m.from[0]?.address.toLowerCase() === me, to = mine ? m.to : m.replyTo.length ? m.replyTo : m.from, used = new Set([me, ...to.map(a => a.address.toLowerCase())]);
    write(res, { to: line(to), cc: mode === 'hami' ? line([...m.to, ...m.cc].filter(a => a.address && !used.has(a.address.toLowerCase()) && used.add(a.address.toLowerCase()))) : '', subject: pre('Re', m.subject), f, re: uid, text: `\n\n${head} yazdı:\n${q.split('\n').map(x => '> ' + x).join('\n')}` });
  } catch (e) { oops(res, e); }
});
const up = multer({ storage: multer.memoryStorage(), defParamCharset: 'utf8', limits: { fileSize: box.MAX_FILES, files: 10 } });
r.post('/yaz', (req, res) => up.array('files', 10)(req, res, async e => {
  const b = req.body || {}, v = { to: str(b.to, 3000), cc: str(b.cc, 3000), subject: one(b.subject, 300), text: typeof b.text === 'string' ? b.text.replace(/\r/g, '').slice(0, 200000) : '', f: str(b.f, 250), re: num(b.re), fwd: num(b.fwd), files: [] }, picked = arr(b.keep).filter(x => /^\d{1,3}(\.\d{1,3}){0,8}$/.test(x)).slice(0, 20);
  const bad = async (m, code = 422) => { if (v.fwd) v.files = await box.read(dir(v.f), v.fwd).then(x => x.files, () => []); write(res.status(code), v, m + (req.files?.length ? ' Məktub göndərilmədi, faylları yenidən seçin.' : ' Məktub göndərilmədi.')); };
  if (e) return bad(e.code === 'LIMIT_FILE_SIZE' ? 'Fayllar birlikdə 20 MB-dan böyük olmamalıdır.' : e.code === 'LIMIT_UNEXPECTED_FILE' || e.code === 'LIMIT_FILE_COUNT' ? 'Bir məktuba ən çox 10 fayl qoşun.' : 'Fayl yüklənmədi.', 400);
  try {
    const to = box.people(v.to), cc = box.people(v.cc); if (!to.length) return bad('Məktubun kimə gedəcəyini yazın.'); if (to.length + cc.length > 50) return bad('Bir məktub ən çox 50 ünvana gedə bilər.'); if (!v.text.trim() && !req.files?.length && !picked.length) return bad('Məktubun mətnini yazın.');
    const attachments = (req.files || []).map(x => ({ filename: x.originalname, content: x.buffer })); let ref = {};
    if (v.fwd && picked.length) { const m = await box.read(dir(v.f), v.fwd); for (const x of m.files.filter(x => picked.includes(x.part))) attachments.push({ filename: x.name, content: (await box.file(dir(v.f), v.fwd, x.part)).data }); }
    if (attachments.reduce((n, x) => n + x.content.length, 0) > box.MAX_FILES) return bad('Fayllar birlikdə 20 MB-dan böyük olmamalıdır.');
    if (v.re) { const m = await box.read(dir(v.f), v.re); if (m.messageId) ref = { inReplyTo: m.messageId, references: `${m.references} ${m.messageId}`.trim() }; }
    const saved = await box.send({ to, cc, subject: v.subject, text: v.text, attachments, ...ref }); if (v.re) await box.answered(dir(v.f), v.re);
    res.redirect(303, `/admin/poct?ok=${saved ? 'mailsent' : 'mailnocopy'}`);
  } catch (x) { bad(box.why(x), x.status || 502); }
}));
