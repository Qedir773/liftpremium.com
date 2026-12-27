import nodemailer from 'nodemailer';
import { q, items, settings } from './db.js';
import { digits, money, lab } from './util.js';
import { base, pick, translator } from './i18n.js';
import { OPTIONS } from './cabin.js';
import { waReady, waSend } from './whatsapp.js';

const line = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n);
export const KINDS = ['lift', 'part', 'support', 'other'];

export function cabinOf(v) {
  try { const o = typeof v === 'string' ? JSON.parse(v) : v; const r = {}; for (const k in OPTIONS) { if (!OPTIONS[k].includes(o?.[k])) return null; r[k] = o[k]; } return r; } catch { return null; }
}
export function parse(b, lang) {
  const o = { name: line(b.name, 100), phone: line(b.phone, 40), email: line(b.email, 150), kind: KINDS.includes(b.kind) ? b.kind : 'other', channel: ['whatsapp', 'mail'].includes(b.channel) ? b.channel : 'site', message: String(b.message ?? '').replace(/\r/g, '').trim().slice(0, 3000), lang, cabin: b.cabin ? cabinOf(b.cabin) : null };
  const errors = {};
  if (o.name.length < 2) errors.name = 'order.e_name';
  if (digits(o.phone).length < 9 || digits(o.phone).length > 15) errors.phone = 'order.e_phone';
  if (o.email && !/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(o.email)) errors.email = 'order.e_email';
  let list = []; try { list = JSON.parse(b.items || '[]'); } catch {}
  // Ad və qiymət brauzerdən yox, bazadan götürülür
  o.items = (Array.isArray(list) ? list : []).slice(0, 50).flatMap(x => { const it = Number.isInteger(+x?.id) && items.get(+x.id); if (!it || !it.published || !['lift', 'part'].includes(it.type)) return []; return [{ id: it.id, type: it.type, title: pick(it.title, 'az'), title_l: pick(it.title, lang), code: it.code || '', qty: Math.min(999, Math.max(1, parseInt(x.qty) || 1)), price: it.show_price && it.price != null ? it.price : null }]; });
  return { order: o, errors };
}
export function create(o) {
  return Number(q('INSERT INTO orders(name, phone, email, kind, channel, items, cabin, message, lang) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(o.name, o.phone, o.email, o.kind, o.channel, JSON.stringify(o.items), o.cabin && JSON.stringify(o.cabin), o.message, o.lang).lastInsertRowid);
}
export function text(o, id, lang = 'az') {
  const s = settings(), t = translator(lang, s), l = [`${s.brand} – ${t('order.title')} №${id}`, `${t('order.name')}: ${o.name}`, `${t('order.phone')}: ${o.phone}`];
  if (o.email) l.push(`Mail: ${o.email}`);
  l.push(`${t('order.kind')}: ${t('order.k_' + o.kind)}`);
  for (const i of o.items) l.push(`• ${lang === 'az' ? i.title : i.title_l || i.title}${i.code ? ` (${i.code})` : ''} × ${i.qty}${i.price != null ? ` – ${money(i.price * i.qty, s.currency)}` : ''}`);
  if (o.cabin) l.push(`${t('order.cabin')}: ` + Object.keys(OPTIONS).map(k => `${t('cabin.' + k)} – ${t('cabin.' + o.cabin[k])}`).join(', '));
  if (o.message) l.push(`${t('order.message')}: ${o.message}`);
  return l.join('\n');
}
export const waLink = (num, msg) => digits(num) ? `https://wa.me/${digits(num)}${msg ? `?text=${encodeURIComponent(msg.slice(0, 1500))}` : ''}` : '';
export const mailLink = (to, subject, body) => to ? `mailto:${encodeURIComponent(to).replace('%40', '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.slice(0, 1500))}` : '';

export const smtpReady = s => !!(s.smtp.host && (s.smtp.to || s.email));
export function transport(s) { return nodemailer.createTransport({ host: s.smtp.host, port: +s.smtp.port || 465, secure: +s.smtp.port === 465 || !s.smtp.port, requireTLS: !!s.smtp.user && +s.smtp.port !== 465 && !lab(s.smtp.host), auth: s.smtp.user && !lab(s.smtp.host) ? { user: s.smtp.user, pass: s.smtp.pass } : undefined, connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 12000 }); }
// Mail və WhatsApp bir-birindən asılı deyil: biri alınmasa, o biri yenə gedir. Sifariş onsuz da bazadadır.
export const notify = (o, id) => Promise.all([notifyMail(o, id), notifyWa(o, id)]);
export const details = o => [base('order.k_' + o.kind, 'az'), ...o.items.map(i => `${i.title}${i.code ? ` (${i.code})` : ''} × ${i.qty}`), o.cabin && 'Kabinə: ' + Object.keys(OPTIONS).map(k => base('cabin.' + o.cabin[k], 'az')).join(', '), o.email && `Mail: ${o.email}`, o.message && `Mesaj: ${o.message}`].filter(Boolean).join('; ');
async function notifyWa(o, id) {
  const s = settings(); if (!waReady(s)) return 'off'; let st = 'sent';
  try { await waSend(s, [id, o.name, o.phone, details(o)]); } catch (e) { st = 'failed'; console.error('WhatsApp göndərilmədi:', e.message); }
  q('UPDATE orders SET wa_state = ? WHERE id = ?').run(st, id); return st;
}
async function notifyMail(o, id) {
  const s = settings(); if (!smtpReady(s)) return 'off';
  try {
    await transport(s).sendMail({ from: { name: s.brand, address: s.smtp.user.includes('@') ? s.smtp.user : s.email }, to: s.smtp.to || s.email, replyTo: o.email || undefined, subject: `Yeni sifariş №${id}: ${base('order.k_' + o.kind, 'az')}`, text: text(o, id) });
    q('UPDATE orders SET mail_state = ? WHERE id = ?').run('sent', id); return 'sent';
  } catch (e) { console.error('Mail göndərilmədi:', e.message); q('UPDATE orders SET mail_state = ? WHERE id = ?').run('failed', id); return 'failed'; }
}
