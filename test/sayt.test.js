// İşə salmaq: npm test   (müvəqqəti baza ilə işləyir, real məlumatlara toxunmur)
import test from 'node:test'; import net from 'node:net'; import http from 'node:http'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process'; import sharp from 'sharp';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lift-')), P = 3199, U = `http://127.0.0.1:${P}`, root = path.resolve(import.meta.dirname, '..'); let srv, cookie = '', log = '', waReply; const waGot = [];
const wa = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d); q.on('end', () => { waGot.push({ url: q.url, auth: q.headers.authorization, body: JSON.parse(b) }); r.writeHead(waReply ? 400 : 200, { 'content-type': 'application/json' }); r.end(JSON.stringify(waReply || { messages: [{ id: 'wamid.1' }] })); }); });
const get = (p, h = {}) => fetch(U + p, { redirect: 'manual', headers: { cookie, ...h } });
const post = (p, b, h = {}) => fetch(U + p, { method: 'POST', redirect: 'manual', headers: { cookie, origin: U, ...h }, body: b instanceof FormData ? b : new URLSearchParams(b) });
const J = { accept: 'application/json' }, order = { name: 'Sınaq Müştəri', phone: '050 123 45 67', kind: 'part', channel: 'whatsapp' };
const login = r => { cookie = r.headers.get('set-cookie').split(';')[0]; };
const settings = { brand: 'PREMİUM R.E', company: '“PREMİUM R.E” MMC', whatsapp: '050 000 00 00', email: 'test@example.com', 'langs[0]': 'ru', 'langs[1]': 'en', accent: '#d6aa5c' };

test.before(async () => { await new Promise(r => wa.listen(0, '127.0.0.1', r)); srv = spawn(process.execPath, ['server.js'], { cwd: root, env: { ...process.env, DATA_DIR: dir, PORT: P, NODE_ENV: '', WA_API: `http://127.0.0.1:${wa.address().port}` } }); srv.stdout.on('data', d => log += d); srv.stderr.on('data', d => log += d); for (let i = 0; i < 80; i++) { try { await fetch(U + '/robots.txt'); return; } catch { await new Promise(r => setTimeout(r, 100)); } } throw new Error('Server açılmadı: ' + log); });
test.after(async () => { wa.closeAllConnections(); wa.close(); srv.kill(); await new Promise(r => srv.once('exit', r)); fs.rmSync(dir, { recursive: true, force: true }); });

test('bütün səhifələr üç dildə açılır', async () => {
  const xml = await (await get('/sitemap.xml')).text(), l = [...xml.matchAll(/<loc>http:\/\/[^/]+([^<]*)<\/loc>/g)].map(m => m[1] || '/'); assert.ok(l.length > 50);
  for (const p of [...l, '/sifaris', '/ru/sifaris?id=1', '/en/kabine?wall=glass']) { const r = await get(p), h = await r.text(); assert.equal(r.status, 200, p); assert.doesNotMatch(h, /undefined|\[object|NaN/, p); assert.match(h, /PREMİUM/); }
  assert.equal((await get('/yoxdur')).status, 404); assert.equal((await get('/liftler/yoxdur')).status, 404);
});
test('səhifədəki bütün daxili linklər və şəkillər mövcuddur', async () => {
  const seen = new Set(); for (const p of ['/', '/liftler', '/liftler/sernisin-lifti', '/ehtiyat-hisseleri', '/kabine', '/elaqe', '/haqqimizda', '/texniki-destek', '/gorulen-isler', '/ru', '/en']) for (const m of (await (await get(p)).text()).matchAll(/(?:href|src)="(\/[^"]*)"/g)) seen.add(m[1].replace(/&amp;/g, '&'));
  for (const u of seen) assert.ok((await get(u)).status < 400, u);
  for (const f of ['fonts.css']) for (const m of (await (await get('/css/' + f)).text()).matchAll(/url\((\/[^)]+)\)/g)) assert.equal((await get(m[1])).status, 200, m[1]);
});
test('sifariş: yoxlama, saxlama, qiymətin bazadan götürülməsi', async () => {
  let r = await post('/sifaris', { name: '', phone: '12', email: 'x' }, J), j = await r.json(); assert.equal(r.status, 422); assert.deepEqual(Object.keys(j.errors), ['name', 'phone', 'email']);
  r = await post('/sifaris', { ...order, items: JSON.stringify([{ id: 5, qty: 2, price: 1, title: 'saxta' }, { id: 9999 }]), cabin: '{"wall":"yox"}' }, J); j = await r.json(); assert.equal(j.ok, true); assert.equal(j.id, 1); assert.equal(j.link, undefined);
  r = await post('/sifaris', order); assert.equal(r.status, 200); assert.match(await r.text(), /qeydə alındı/);
  assert.equal((await post('/sifaris', { ...order, website: 'bot' }, J)).status, 200);
  assert.equal((await post('/sifaris', order, { origin: 'https://evil.example' })).status, 403);
});
test('admin: giriş olmadan heç nə açılmır', async () => { for (const p of ['/admin', '/admin/sifarisler', '/admin/parametrler', '/admin/nusxe', '/admin/sifarisler/export']) { const r = await get(p); assert.ok([302, 303].includes(r.status), p); } assert.equal((await post('/admin/c/lift/1/sil', {})).status, 401); assert.equal((await get('/admin/media.json', J)).status, 401); });
test('admin: ilk hesab, giriş, səhv şifrə', async () => {
  assert.equal((await post('/admin/qurasdirma', { name: 'A', login: 'admin', pass: 'qisa', pass2: 'qisa' })).status, 422);
  let r = await post('/admin/qurasdirma', { name: 'Sınaq', login: 'admin', pass: 'sinaq-sifre-1', pass2: 'sinaq-sifre-1' }); assert.equal(r.status, 303); assert.match(r.headers.get('set-cookie'), /HttpOnly.*SameSite=Strict/); login(r);
  assert.equal((await get('/admin/qurasdirma')).status, 302); r = await post('/admin/qurasdirma', { name: 'B', login: 'hacker', pass: '1234567890', pass2: '1234567890' }); assert.equal(r.headers.get('location'), '/admin');
  assert.equal((await post('/admin/giris', { login: 'admin', pass: 'sehv' })).status, 401); assert.equal((await post('/admin/giris', { login: 'yoxdur', pass: 'sehv' })).status, 401);
  for (const p of ['', '/sifarisler', '/sifarisler/1', '/c/lift', '/c/part', '/c/service', '/c/project', '/c/lift/yeni', '/c/part/5', '/c/project/yeni', '/c/service/yeni', '/kateqoriyalar', '/media', '/sekiller', '/parametrler', '/istifadeciler', '/sifre', ...['home', 'about', 'cabin', 'ui'].map(b => '/metnler?b=' + b)]) { const r = await get('/admin' + p), h = await r.text(); assert.equal(r.status, 200, p); assert.doesNotMatch(h, /undefined|\[object|NaN/, p); }
  assert.match(await (await get('/admin/sifarisler/1')).text(), /Düymə paneli/);
});
test('admin: parametrlər saytda görünür, WhatsApp və mail linkləri düzgündür', async () => {
  assert.doesNotMatch(await (await get('/')).text(), /wa\.me/); assert.equal((await post('/admin/parametrler', { ...settings, whatsapp: '12' })).status, 422); assert.equal((await post('/admin/parametrler', { ...settings, map: 'javascript:alert(1)' })).status, 422);
  assert.equal((await post('/admin/parametrler', settings)).status, 303); assert.match(await (await get('/')).text(), /wa\.me\/994500000000/);
  let j = await (await post('/ru/sifaris', { ...order, message: 'Salam & sağ ol', cabin: JSON.stringify({ wall: 'walnut', floor: 'blackMarble', metal: 'gold', light: 'warm' }) }, J)).json(); assert.match(j.link, /^https:\/\/wa\.me\/994500000000\?text=/); const t = new URL(j.link).searchParams.get('text'); assert.match(t, /Salam & sağ ol/); assert.match(t, /Орех/);
  j = await (await post('/sifaris', { ...order, channel: 'mail' }, J)).json(); assert.match(j.link, /^mailto:test@example\.com\?subject=/);
});
test('admin: məhsul yaratma, HTML zərərsizləşdirmə, gizlətmə, surət, silmə', async () => {
  const x = '<script>alert(1)</script>'; let r = await post('/admin/c/part/yeni', { 'title[az]': 'Şaxta Düyməsi ' + x, 'body[az]': '## Başlıq\n\n- bir\n- iki\n\n**qalın** ' + x, 'specs[az]': 'Yük: 630 kq', price: '120,50', show_price: 'on', published: 'on', stock: 'in' }); assert.equal(r.status, 303); const id = r.headers.get('location').match(/(\d+)\?/)[1], u = '/ehtiyat-hisseleri/saxta-duymesi-script-alert-1-script';
  let h = await (await get(u)).text(); assert.match(h, /120,5 ₼/); assert.match(h, /<ul><li>bir<\/li>/); assert.doesNotMatch(h, /<script>alert/); assert.match(h, /Stokda var/);
  assert.equal((await post('/admin/c/part/yeni', { 'title[az]': 'a', price: 'abc' })).status, 422);
  await post(`/admin/c/part/${id}/goster`, {}, J); assert.equal((await get(u)).status, 404); r = await post(`/admin/c/part/${id}/suret`, {}); assert.equal(r.status, 303); assert.ok((await (await get('/admin/c/part')).text()).includes(`action="/admin/c/part/${id}/sil"`)); assert.match(await (await get('/admin/c/lift')).text(), /action="\/admin\/c\/lift\/\d+\/sil" data-confirm=/); r = await post(`/admin/c/part/${id}/sil`, {}); assert.equal(r.headers.get('location'), '/admin/c/part?ok=deleted'); assert.equal((await get('/admin/c/part/' + id)).status, 404); assert.ok(!(await (await get('/admin/c/part')).text()).includes(`/admin/c/part/${id}/sil`));
  r = await fetch(U + '/admin/c/lift/sira', { method: 'POST', headers: { cookie, origin: U, 'content-type': 'application/json' }, body: '{"ids":["3","1","2","4"]}' }); assert.equal(r.status, 200); h = await (await get('/liftler')).text(); assert.ok(h.indexOf('/liftler/yuk-lifti') < h.indexOf('/liftler/sernisin-lifti'));
});
test('admin: fayl yükləmə və istifadə olunan şəklin qorunması', async () => {
  const f = new FormData(); f.append('files', new Blob([await sharp({ create: { width: 3000, height: 1500, channels: 3, background: '#a80' } }).jpeg().toBuffer()]), 'şəkil.jpg'); f.append('files', new Blob(['<script>alert(1)</script>']), 'pis.jpg'); f.append('files', new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>']), 'a.svg');
  const j = await (await post('/admin/media', f, J)).json(); assert.equal(j.files.length, 1); assert.equal(j.files[0].w, 2400); assert.equal(j.files[0].name, 'şəkil.jpg'); assert.match(j.error, /pis\.jpg/); assert.match(j.error, /a\.svg/); const m = j.files[0]; assert.equal((await get(m.url)).status, 200);
  const r = await post('/admin/c/project/yeni', { 'title[az]': 'İş', images: m.url, videos: 'https://youtu.be/dQw4w9WgXcQ\njavascript:alert(1)', published: 'on' }); const id = r.headers.get('location').match(/(\d+)\?/)[1]; const h = await (await get('/gorulen-isler/is')).text(); assert.match(h, /data-yt="dQw4w9WgXcQ"/); assert.doesNotMatch(h, /javascript:alert/);
  assert.equal((await post(`/admin/media/${m.id}/sil`, {}, J)).status, 409); await post(`/admin/c/project/${id}/sil`, {}); assert.equal((await post(`/admin/media/${m.id}/sil`, {}, J)).status, 200); await new Promise(r => setTimeout(r, 100)); assert.equal((await get(m.url)).status, 404); assert.equal(fs.readdirSync(path.join(dir, 'tmp')).length, 0);
});
test('admin: mətnlər, şəkillər, sifariş statusu, Excel, nüsxə', async () => {
  await post('/admin/metnler?b=home', { 't[home_title][az]': 'Yeni başlıq' }); assert.match(await (await get('/')).text(), /<h1>Yeni başlıq<\/h1>/); await post('/admin/metnler?b=home', { 't[home_title][az]': '' }); assert.match(await (await get('/')).text(), /<h1>Premium liftlər<\/h1>/);
  await post('/admin/sekiller', { 'p[home_about]': '/assets/img/l-villa.webp' }); let h = await (await get('/')).text(); assert.match(h, /l-villa\.webp/); assert.doesNotMatch(h, /data-3d/);
  await post('/admin/sifarisler/1', { status: 'work', note: '=1+1' }); h = await (await get('/admin/sifarisler/export?status=work')).text(); assert.match(h, /"İşlənir"/); assert.match(h, /"'=1\+1"/);
  const r = await get('/admin/nusxe'); assert.equal(r.status, 200); assert.equal(Buffer.from(await r.arrayBuffer()).toString('latin1', 0, 15), 'SQLite format 3');
});
test('yeni sifariş haqqında mail SMTP ilə gedir, server cavab verməsə sifariş itmir', async () => {
  let mail = ''; const smtp = net.createServer(c => { let data = false; c.write('220 test\r\n'); c.on('data', d => { const t = d.toString(); if (data) { mail += t; if (mail.includes('\r\n.\r\n')) { data = false; c.write('250 ok\r\n'); } } else if (/^DATA/i.test(t)) { data = true; c.write('354 go\r\n'); } else if (/^QUIT/i.test(t)) c.end('221 bye\r\n'); else c.write('250 ok\r\n'); }); c.on('error', () => {}); });
  await new Promise(r => smtp.listen(0, '127.0.0.1', r)); const S = { ...settings, 'smtp[host]': '127.0.0.1', 'smtp[port]': smtp.address().port, 'smtp[to]': 'sifaris@example.com' }; await post('/admin/parametrler', S);
  const j = await (await post('/sifaris', { ...order, channel: 'mail', email: 'musteri@example.com' }, J)).json(); assert.equal(j.link, undefined); for (let i = 0; i < 40 && !mail.includes('\r\n.\r\n'); i++) await new Promise(r => setTimeout(r, 50));
  assert.match(mail, /To: sifaris@example\.com/i); assert.match(mail, /Reply-To: musteri@example\.com/i); assert.equal((await post('/admin/mail-sinaq', {})).status, 200); await new Promise(r => smtp.close(r));
  const k = await (await post('/sifaris', { ...order, channel: 'mail' }, J)).json(); assert.equal(k.ok, true); await new Promise(r => setTimeout(r, 400)); assert.match(await (await get('/admin/sifarisler/' + k.id)).text(), /Mail bildirişi göndərilmədi/); log = ''; await post('/admin/parametrler', settings);
});
test('yeni sifariş haqqında WhatsApp mesajı gedir, xəta olsa sifariş itmir, token görünmür', async () => {
  const until = async f => { for (let i = 0; i < 60; i++) { if (await f()) return true; await new Promise(r => setTimeout(r, 50)); } return false; };
  // Əvvəlki testlərdə WhatsApp qoşulmamışdı, ona görə heç nə getməməlidir
  assert.equal(waGot.length, 0); assert.equal((await post('/admin/whatsapp-sinaq', {})).status, 422);
  const W = { ...settings, 'wa[phone_id]': '106540352242922', 'wa[token]': 'EAAGizli123', 'wa[to]': '055 111 22 33' }; assert.equal((await post('/admin/parametrler', { ...W, 'wa[phone_id]': '../../x' })).status, 422); assert.equal((await post('/admin/parametrler', W)).status, 303);
  const page = await (await get('/admin/parametrler')).text(); assert.doesNotMatch(page, /EAAGizli123/); assert.match(page, /106540352242922/); assert.equal((await post('/admin/parametrler', { ...W, 'wa[token]': '' })).status, 303);
  const j = await (await post('/sifaris', { ...order, items: JSON.stringify([{ id: 5, qty: 2 }]), message: 'Salam\n\n   sətir\t' + 'ə'.repeat(900) }, J)).json(); assert.equal(j.ok, true); assert.ok(await until(() => waGot.length === 1));
  const g = waGot[0], p = g.body.template.components[0].parameters.map(x => x.text); assert.equal(g.url, '/106540352242922/messages'); assert.equal(g.auth, 'Bearer EAAGizli123'); assert.equal(g.body.to, '994551112233'); assert.deepEqual([g.body.template.name, g.body.template.language.code], ['yeni_sifaris', 'az']);
  assert.equal(p.length, 4); assert.deepEqual(p.slice(0, 3), [String(j.id), 'Sınaq Müştəri', '050 123 45 67']); assert.match(p[3], /× 2.*Mesaj: Salam sətir/); assert.ok([...p[3]].length <= 600); for (const x of p) assert.doesNotMatch(x, /[\n\t]| {2}|undefined/);
  let w = await (await post('/admin/whatsapp-sinaq', {})).json(); assert.match(w.text, /\+994551112233\.$/); w = await (await post('/admin/whatsapp-sinaq', { 'wa[phone_id]': '106540352242922', 'wa[token]': '', 'wa[to]': '070 999 88 77' })).json(); assert.equal(waGot.at(-1).body.to, '994709998877'); assert.match(w.text, /994709998877.*Yadda saxla/);
  waReply = { error: { code: 190, message: 'expired' } }; const e = await post('/admin/whatsapp-sinaq', {}); assert.equal(e.status, 422); assert.match(await e.text(), /vaxtı bitib/);
  const kr = await post('/sifaris', order, J), k = await kr.json(); assert.equal(kr.status, 200); assert.ok(await until(async () => /WhatsApp bildirişi göndərilmədi/.test(await (await get('/admin/sifarisler/' + k.id)).text()))); assert.doesNotMatch(log, /EAAGizli123/);
  waReply = null; log = ''; await post('/admin/parametrler', settings);
});
test('köhnə bazaya WhatsApp sütunu əlavə olunur, sifarişlər qalır', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'lift-m-')), { DatabaseSync } = await import('node:sqlite'), run = () => new Promise(r => spawn(process.execPath, ['--input-type=module', '-e', "const m = await import('./lib/db.js'); m.db.close()"], { cwd: root, env: { ...process.env, DATA_DIR: d } }).once('exit', r));
  assert.equal(await run(), 0); let b = new DatabaseSync(path.join(d, 'sayt.db')); b.exec("ALTER TABLE orders DROP COLUMN wa_state; INSERT INTO orders(name, phone, kind, channel) VALUES('Köhnə', '1', 'lift', 'site')"); b.close();
  assert.equal(await run(), 0); assert.equal(await run(), 0); b = new DatabaseSync(path.join(d, 'sayt.db')); assert.deepEqual({ ...b.prepare('SELECT name, wa_state FROM orders').get() }, { name: 'Köhnə', wa_state: null }); b.close(); fs.rmSync(d, { recursive: true, force: true });
});
test('admin: redaktor parametrlərə girə bilmir, çıxışdan sonra sessiya bağlanır', async () => {
  await post('/admin/istifadeciler', { name: 'Redaktor', login: 'redaktor', pass: 'sinaq-sifre-2', role: 'editor' }); const old = cookie; login(await post('/admin/giris', { login: 'redaktor', pass: 'sinaq-sifre-2' })); assert.equal((await get('/admin/c/lift')).status, 200); for (const p of ['parametrler', 'istifadeciler', 'nusxe']) assert.equal((await get('/admin/' + p)).status, 403, p); assert.equal((await post('/admin/parametrler', settings)).status, 403);
  cookie = old; await post('/admin/cixis', {}); assert.equal((await get('/admin')).status, 302);
});
test('çox sayda sifariş və giriş cəhdi dayandırılır', async () => { let s; for (let i = 0; i < 9; i++) s = (await post('/sifaris', order, J)).status; assert.equal(s, 429); for (let i = 0; i < 9; i++) s = (await post('/admin/giris', { login: 'admin', pass: 'x' })).status; assert.equal(s, 429); assert.doesNotMatch(log, /Error|xəta/i); });

test('sayt require() ilə də açılır (Hostinger belə işə salır)', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'lift-r-')), p = spawn(process.execPath, ['-e', 'require(process.argv[1])', path.join(root, 'server.js')], { cwd: d, env: { ...process.env, DATA_DIR: path.join(d, 'data'), PORT: 3198, NODE_ENV: 'production', HOST: '127.0.0.1' } }); let out = '', st = 0; p.stderr.on('data', x => out += x); p.stdout.resume();
  for (let i = 0; i < 80 && !st && p.exitCode === null; i++) { try { st = (await fetch('http://127.0.0.1:3198/')).status; } catch { await new Promise(r => setTimeout(r, 100)); } }
  if (p.exitCode === null) { p.kill(); await new Promise(r => p.once('exit', r)); } fs.rmSync(d, { recursive: true, force: true }); assert.equal(st, 200, out);
});

test('yüklənən şəkil məhsul silinəndə və sayt yenidən başlayanda qalır, yalnız paneldən silinir', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'lift-s-')), V = 'http://127.0.0.1:3197'; let p, c = '';
  const start = async () => { p = spawn(process.execPath, ['server.js'], { cwd: root, env: { ...process.env, DATA_DIR: d, PORT: 3197, NODE_ENV: '' }, stdio: 'ignore' }); for (let i = 0; i < 80; i++) { try { await fetch(V + '/robots.txt'); return; } catch { await new Promise(r => setTimeout(r, 100)); } } throw new Error('açılmadı'); };
  const stop = async () => { if (p.exitCode === null && p.signalCode === null) { p.kill(); await new Promise(r => p.once('exit', r)); } };
  const go = (u, b) => fetch(V + u, { method: 'POST', redirect: 'manual', headers: { cookie: c, origin: V, accept: 'application/json' }, body: b instanceof FormData ? b : new URLSearchParams(b) }), img = async u => (await fetch(V + u)).status;
  try {
    await start(); c = (await go('/admin/qurasdirma', { name: 'S', login: 'sinaq', pass: 'sinaq-sifre-1', pass2: 'sinaq-sifre-1' })).headers.get('set-cookie').split(';')[0];
    const f = new FormData(); f.append('files', new Blob([await sharp({ create: { width: 90, height: 60, channels: 3, background: '#a80' } }).jpeg().toBuffer()]), 'a.jpg'); const m = (await (await go('/admin/media', f)).json()).files[0];
    const id = (await go('/admin/c/lift/yeni', { 'title[az]': 'Şəkilli lift', images: m.url, published: 'on' })).headers.get('location').match(/(\d+)\?/)[1];
    await go('/admin/c/lift/' + id + '/sil', {}); await go('/admin/numuneler/sil', {}); assert.equal(await img(m.url), 200); assert.equal(await img(m.thumb), 200);
    await stop(); await start(); assert.equal(await img(m.url), 200); assert.equal(await img(m.thumb), 200);
    const list = await (await fetch(V + '/admin/media.json', { headers: { cookie: c, accept: 'application/json' } })).json(); assert.ok(list.some(x => x.url === m.url));
    assert.equal((await go('/admin/media/' + m.id + '/sil', {})).status, 200); await new Promise(r => setTimeout(r, 100)); assert.equal(await img(m.url), 404);
  } finally { await stop(); fs.rmSync(d, { recursive: true, force: true }); }
});
test('məlumat qovluğu Hostinger-in silinən hbuilds qovluğuna düşmür', async () => {
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'lift-d-')); const { dataDir, db } = await import('../lib/db.js'), n = x => x.replaceAll('\\', '/').replace(/^[A-Za-z]:/, ''), R = '/home/u1/domains/x.com/hbuilds/versions/9/nodejs';
  assert.equal(n(dataDir(R, '')), '/home/u1/lift-data'); assert.equal(n(dataDir(R, '/home/u1/lift-data')), '/home/u1/lift-data'); assert.equal(n(dataDir('/srv/sayt', '')), '/srv/sayt/data'); db.close(); fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
});
