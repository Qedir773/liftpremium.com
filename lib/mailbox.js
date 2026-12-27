// Admin paneldəki "Poçt" bölməsi: IMAP ilə oxuyur, SMTP ilə göndərir. Məktublar poçt serverində qalır, bazaya yazılmır.
import { ImapFlow } from 'imapflow';
import nodemailer from 'nodemailer';
import MailComposer from 'nodemailer/lib/mail-composer';
import addressparser from 'nodemailer/lib/addressparser';
import { settings } from './db.js';
import { esc, lab } from './util.js';

export const PER = 30, MAX_FILES = 20 * 1024 * 1024;
export const boxReady = s => !!(s.box.user && s.box.pass && s.box.host);
const fail = (m, status = 502) => Object.assign(new Error(m), { status, shown: true });
export function why(e) {
  if (e.shown) return e.message;
  if (e.authenticationFailed || e.code === 'EAUTH') return 'Poçt ünvanı və ya şifrə səhvdir.';
  if (e.serverResponseCode === 'NONEXISTENT' || e.mailboxMissing) return 'Bu qovluq tapılmadı.';
  if (['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ESOCKET', 'ECONNECTION', 'EDNS', 'CONNECT_TIMEOUT', 'GREETING_TIMEOUT', 'UPGRADE_TIMEOUT', 'NoConnection', 'EConnectionClosed', 'ClosedAfterConnectText', 'ClosedAfterConnectTLS'].includes(e.code)) return 'Poçt serveri ilə əlaqə alınmadı. Bir az sonra yenidən yoxlayın.';
  return `Poçt serveri sorğunu yerinə yetirmədi: ${String(e.responseText || e.response || e.message).slice(0, 200)}`;
}
const within = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(fail('Poçt serveri vaxtında cavab vermədi. Yenidən yoxlayın.')), ms); })]).finally(() => clearTimeout(t)); };

async function open(b) {
  const c = new ImapFlow({ host: b.host, port: b.port, secure: b.port === 993, ...(b.port === 993 ? {} : { doSTARTTLS: !lab(b.host) }), auth: { user: b.user, pass: b.pass }, logger: false, connectionTimeout: 10000, greetingTimeout: 8000, socketTimeout: 60000 });
  c.on('error', () => {}); // bağlantı kəsiləndə sayt dayanmasın
  try { await within(c.connect(), 20000); return c; } catch (e) { c.close(); throw e; }
}
let cur = null, opening = null, idle, denied = null;
export function reset() { clearTimeout(idle); cur?.close(); cur = opening = denied = null; }
async function client() {
  const { box } = settings(), key = JSON.stringify(box);
  if (denied?.key === key && denied.until > Date.now()) throw fail('Poçt ünvanı və ya şifrə səhvdir.'); // səhv şifrə ilə hesab bloklanmasın
  if (cur?.usable) try { await within(cur.noop(), 5000); return cur; } catch { cur?.close(); cur = null; }
  return opening ||= open(box).then(c => { cur = c; c.on('close', () => { if (cur === c) cur = null; }); return c; }, e => { if (e.authenticationFailed) denied = { key, until: Date.now() + 120e3 }; throw e; }).finally(() => { opening = null; });
}
async function use(fn, ms = 30000) {
  const c = await client(); clearTimeout(idle);
  try { return await within(fn(c), ms); } catch (e) { if (e.shown && e.status === 502) c.close(); throw e; }
  finally { clearTimeout(idle); idle = setTimeout(() => { cur?.logout().catch(() => {}); cur = null; }, 90e3); idle.unref(); }
}
const inBox = (f, fn, ms) => use(async c => { const l = await c.getMailboxLock(f); try { return await fn(c); } finally { l.release(); } }, ms);
export async function check(b) { const c = await open(b); await c.logout().catch(() => c.close()); }

const USE = { '\\Inbox': ['inbox', 'Gələnlər'], '\\Sent': ['sent', 'Göndərilənlər'], '\\Drafts': ['drafts', 'Qaralamalar'], '\\Junk': ['junk', 'Spam'], '\\Trash': ['trash', 'Səbət'], '\\Archive': ['archive', 'Arxiv'] }, ORDER = ['inbox', 'sent', 'drafts', 'junk', 'trash', 'archive', ''];
const mapDirs = l => l.filter(x => !x.flags?.has('\\Noselect') && !x.flags?.has('\\NonExistent')).map(x => { const [kind, name] = USE[x.specialUse] || (x.path === 'INBOX' ? USE['\\Inbox'] : ['', x.name]); return { path: x.path, kind, name, unseen: x.status?.unseen || 0 }; }).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.name.localeCompare(b.name, 'az'));
export const dirs = () => use(async c => mapDirs(await c.list({ statusQuery: { unseen: true } })));
async function dirOf(c, kind) {
  const d = mapDirs(await c.list()).find(x => x.kind === kind); if (d) return d.path;
  return (await c.mailboxCreate([{ sent: 'Sent', junk: 'Junk', trash: 'Trash' }[kind]])).path;
}
export const unseen = () => use(async c => (await c.status('INBOX', { unseen: true })).unseen || 0);

const who = l => (l || []).filter(a => a.address || a.name).map(a => ({ name: a.name || '', address: a.address || '' }));
const isFile = n => n.disposition === 'attachment' || !!(n.dispositionParameters?.filename || n.parameters?.name) || !/^(text\/(plain|html)|multipart\/)/i.test(n.type || 'text/plain');
// Məktubun hissələri: göstəriləcək mətn, HTML, daxili şəkillər və qoşulmuş fayllar
export function parts(root) {
  const out = { text: [], html: [], files: [] };
  const walk = (n, alt) => {
    if (!n) return;
    if (n.childNodes?.length && /^multipart\//i.test(n.type)) return n.childNodes.forEach(x => walk(x, alt || /alternative$/i.test(n.type)));
    const p = { part: n.part || '1', type: (n.type || 'text/plain').toLowerCase(), size: n.size || 0, cid: String(n.id || '').replace(/^<|>$/g, ''), alt };
    if (isFile(n)) out.files.push({ ...p, inline: n.disposition !== 'attachment' && !!p.cid && /^image\/(png|jpe?g|gif|webp)$/.test(p.type), name: n.dispositionParameters?.filename || n.parameters?.name || (p.type === 'message/rfc822' ? 'mektub.eml' : 'fayl') });
    else out[p.type === 'text/html' ? 'html' : 'text'].push(p);
  };
  walk(root, false); return out;
}
const brief = m => ({ uid: m.uid, from: who(m.envelope?.from), to: who(m.envelope?.to), subject: m.envelope?.subject || '', date: m.envelope?.date || m.internalDate || null, seen: m.flags?.has('\\Seen'), answered: m.flags?.has('\\Answered'), files: parts(m.bodyStructure).files.some(f => !f.inline) });
export const list = (f, page, find) => inBox(f, async c => {
  const Q = { uid: true, envelope: true, flags: true, bodyStructure: true, internalDate: true }; let total = c.mailbox.exists, rows = [];
  const cut = n => { const pages = Math.max(1, Math.ceil(n / PER)); page = Math.min(Math.max(1, page), pages); return pages; };
  let pages;
  if (find) {
    const ids = (await c.search({ or: [{ from: find }, { to: find }, { subject: find }, { body: find }] }, { uid: true }) || []).sort((a, b) => b - a); total = ids.length; pages = cut(total);
    const pageIds = ids.slice((page - 1) * PER, page * PER); if (pageIds.length) rows = await c.fetchAll(pageIds.join(','), Q, { uid: true });
  } else { pages = cut(total); if (total) { const hi = total - (page - 1) * PER; rows = await c.fetchAll(`${Math.max(1, hi - PER + 1)}:${hi}`, Q); } }
  return { rows: rows.map(brief).sort((a, b) => b.uid - a.uid), total, page, pages };
});

const slurp = async (stream, max) => { const l = []; let n = 0; for await (const d of stream) { n += d.length; if (n > max) { stream.destroy(); throw fail('Fayl çox böyükdür, burada açılmır.', 413); } l.push(d); } return Buffer.concat(l); };
const part = async (c, uid, p, max) => { const d = await c.download(String(uid), p, { uid: true }); if (!d?.content) throw fail('Məktub tapılmadı. Silinmiş və ya köçürülmüş ola bilər.', 404); return { meta: d.meta, data: await slurp(d.content, max) }; };
const kept = new Map(); // açılan məktubun mətni: həm səhifə, həm də HTML çərçivəsi istifadə edir
export const read = (f, uid, mark = false) => inBox(f, async c => {
  const m = await c.fetchOne(String(uid), { uid: true, envelope: true, flags: true, bodyStructure: true, internalDate: true, headers: ['references'] }, { uid: true });
  if (!m) throw fail('Məktub tapılmadı. Silinmiş və ya köçürülmüş ola bilər.', 404);
  const p = parts(m.bodyStructure), key = [settings().box.user, f, c.mailbox.uidValidity, uid].join('\n'); let b = kept.get(key);
  if (!b) {
    const get = async l => { let s = ''; for (const x of l) s += (s ? '\n' : '') + (await part(c, uid, x.part, 5e6)).data.toString('utf8'); return s; };
    b = { html: await get(p.html), text: await get(p.html.length ? p.text.filter(x => x.alt) : p.text), cids: {} }; let room = 8e6;
    for (const i of p.files.filter(x => x.inline && b.html.includes('cid:' + x.cid))) if ((room -= i.size) > 0) b.cids[i.cid] = `data:${i.type};base64,${(await part(c, uid, i.part, 8e6)).data.toString('base64')}`;
    kept.set(key, b); if (kept.size > 8) kept.delete(kept.keys().next().value);
  }
  if (mark && !m.flags.has('\\Seen')) await c.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true });
  return { ...brief(m), ...b, cc: who(m.envelope.cc), replyTo: who(m.envelope.replyTo), messageId: m.envelope.messageId || '', references: String(m.headers || '').replace(/^references:/i, '').replace(/\s+/g, ' ').trim(), files: p.files.filter(x => !(x.inline && b.cids[x.cid])) };
}, 60000);
export const file = (f, uid, p) => inBox(f, c => part(c, uid, p, 60e6), 120000);

export const act = (f, uids, what) => inBox(f, async c => {
  const r = uids.join(','), o = { uid: true };
  if (what === 'read') return c.messageFlagsAdd(r, ['\\Seen'], o);
  if (what === 'unread') return c.messageFlagsRemove(r, ['\\Seen'], o);
  if (what === 'delete') { if (![await dirOf(c, 'trash'), await dirOf(c, 'junk')].includes(f)) throw fail('Birdəfəlik silmək yalnız Səbət və Spam qovluğunda olur.', 409); return c.messageDelete(r, o); }
  const to = what === 'inbox' ? 'INBOX' : await dirOf(c, what); if (to !== f && !await c.messageMove(r, to, o)) throw fail('Məktub köçürülmədi. Səhifəni yeniləyib yenidən yoxlayın.', 409);
}, 60000);

/* ---- göstərmə ---- */
export const hasRemote = h => /(?:src|background|srcset)\s*=\s*["']?\s*(?:https?:)?\/\/|url\(\s*["']?\s*(?:https?:)?\/\//i.test(h);
export const frame = m => `<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><style>body{margin:0;font:16px/1.55 Arial,sans-serif;color:#17140f;background:#fff;overflow-wrap:anywhere}img{max-width:100%;height:auto}</style></head><body>${m.html.replace(/<script\b[\s\S]*?(?:<\/script\s*>|$)/gi, '').replace(/<\/?(?:meta|base|link|iframe|frame|object|embed)\b[^>]*>/gi, '').replace(/cid:([^"'\s)>]+)/gi, (a, id) => { let k = id; try { k = decodeURIComponent(id); } catch {} return m.cids[k] || m.cids[id] || a; })}</body></html>`;
// Məktubun içində skript, forma və izləmə şəkli işləmir. Şəkillər yalnız istifadəçi istəyəndə yüklənir
export const frameCsp = img => `sandbox allow-same-origin allow-popups allow-popups-to-escape-sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:${img ? ' https:' : ''}; form-action 'none'; base-uri 'none'; frame-ancestors 'self'`;
export const linkify = t => esc(t).replace(/\bhttps?:\/\/(?:(?!&quot;|&#39;|&lt;|&gt;)[^\s])+/g, u => { const tail = u.match(/[.,;:!?)\]]+$/)?.[0] || '', l = tail ? u.slice(0, -tail.length) : u; return `<a href="${l}" target="_blank" rel="noopener noreferrer">${l}</a>${tail}`; });
const ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export const plain = m => (m.text || m.html.replace(/<(style|script|title)\b[\s\S]*?<\/\1\s*>/gi, '').replace(/\s+/g, ' ').replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&(#x?[\da-f]+|\w+);/gi, (a, e) => { if (e[0] !== '#') return ENT[e.toLowerCase()] ?? a; const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1)); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; })).replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

/* ---- göndərmə ---- */
export function people(v) {
  const l = addressparser(String(v || '').replace(/[\r\n;]+/g, ','), { flatten: true }).filter(a => a.address || a.name);
  if (l.some(a => !/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(a.address))) throw fail('Mail ünvanlarını yoxlayın. Bir neçə ünvanı vergüllə ayırın.', 422);
  return l.map(a => ({ name: a.name || '', address: a.address }));
}
export async function send({ to, cc, subject, text, attachments, inReplyTo, references }) {
  const s = settings(), b = s.box, from = { name: s.brand, address: b.user };
  const raw = await new MailComposer({ from, to, cc, subject, text, attachments, inReplyTo: inReplyTo || undefined, references: references || undefined, disableFileAccess: true, disableUrlAccess: true }).compile().build();
  const t = nodemailer.createTransport({ host: b.smtp_host, port: b.smtp_port, secure: b.smtp_port === 465, requireTLS: b.smtp_port !== 465 && !lab(b.smtp_host), auth: lab(b.smtp_host) ? undefined : { user: b.user, pass: b.pass }, connectionTimeout: 10000, greetingTimeout: 8000, socketTimeout: 60000 });
  await t.sendMail({ envelope: { from: b.user, to: [...to, ...cc].map(a => a.address) }, raw });
  try { await use(async c => c.append(await dirOf(c, 'sent'), raw, ['\\Seen']), 60000); return true; } catch (e) { console.error('Göndərilən məktubun surəti saxlanılmadı:', e.message); return false; }
}
export const answered = (f, uid) => inBox(f, c => c.messageFlagsAdd(String(uid), ['\\Answered'], { uid: true })).catch(() => {});
