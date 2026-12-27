// Verilənlər bazası: Node.js-in daxili SQLite modulu, ayrıca server tələb etmir.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export const ROOT = path.resolve(import.meta.dirname, '..');
// Baza və yüklənən fayllar heç vaxt Hostinger-in "hbuilds" qovluğunda saxlanılmır: o, hər yerləşdirmədə silinir.
export function dataDir(root, env) {
  const d = path.resolve(root, env || 'data').replaceAll('\\', '/'), home = d.match(/^(.*?\/home\/[^/]+)\/.*\/hbuilds\//);
  return home ? path.resolve(home[1], 'lift-data') : path.resolve(root, env || 'data');
}
export const DATA = dataDir(ROOT, process.env.DATA_DIR);
export const UPLOADS = path.join(DATA, 'uploads');
fs.mkdirSync(UPLOADS, { recursive: true });

export const db = new DatabaseSync(path.join(DATA, 'sayt.db'));
db.exec(`
PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 4000;
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY, type TEXT NOT NULL, slug TEXT NOT NULL, category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  sort INTEGER NOT NULL DEFAULT 0, published INTEGER NOT NULL DEFAULT 1, featured INTEGER NOT NULL DEFAULT 0, sample INTEGER NOT NULL DEFAULT 0,
  data TEXT NOT NULL DEFAULT '{}', created TEXT NOT NULL DEFAULT (datetime('now')), updated TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(type, slug));
CREATE INDEX IF NOT EXISTS items_type ON items(type, sort);
CREATE TABLE IF NOT EXISTS categories (id INTEGER PRIMARY KEY, name TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS media (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL, url TEXT NOT NULL UNIQUE, thumb TEXT, name TEXT NOT NULL, w INTEGER, h INTEGER, size INTEGER,
  builtin INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY, created TEXT NOT NULL DEFAULT (datetime('now')), name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT, kind TEXT NOT NULL,
  channel TEXT NOT NULL, items TEXT NOT NULL DEFAULT '[]', cabin TEXT, message TEXT, lang TEXT, status TEXT NOT NULL DEFAULT 'new', note TEXT NOT NULL DEFAULT '', mail_state TEXT);
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, login TEXT NOT NULL UNIQUE COLLATE NOCASE, pass TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'editor', created TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
`);

// Köhnə bazaya yeni sütun
if (!db.prepare('PRAGMA table_info(orders)').all().some(c => c.name === 'wa_state')) db.exec('ALTER TABLE orders ADD COLUMN wa_state TEXT');

const cache = new Map();
export const q = sql => { let s = cache.get(sql); if (!s) cache.set(sql, s = db.prepare(sql)); return s; };
export function tx(fn) { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } }

/* parametrlər */
export const DEFAULTS = {
  brand: 'PREMİUM R.E', company: '“PREMİUM R.E” MMC', whatsapp: '', phone: '', emergency: '', email: '', address: { az: '', ru: '', en: '' }, hours: { az: '', ru: '', en: '' }, map: '',
  instagram: '', facebook: '', tiktok: '', youtube: '', linkedin: '', logo: '', accent: '#d6aa5c', langs: ['az', 'ru', 'en'], currency: '₼',
  hero3d: true, photos: {}, cabin: { wall: 'walnut', floor: 'blackMarble', metal: 'gold', light: 'warm' },
  smtp: { host: '', port: 465, user: '', pass: '', to: '' }, wa: { token: '', phone_id: '', to: '', template: 'yeni_sifaris', lang: 'az' }, box: { user: '', pass: '', host: 'imap.hostinger.com', port: 993, smtp_host: 'smtp.hostinger.com', smtp_port: 465 }, seo: {}, texts: {},
};
export function settings() {
  const s = structuredClone(DEFAULTS);
  for (const r of q('SELECT key, value FROM settings').all()) s[r.key] = JSON.parse(r.value);
  return s;
}
export const setSetting = (k, v) => q('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(k, JSON.stringify(v));

// Səhifələrdəki sabit şəkillər: [ad, ilkin şəkil]. Admin panel > Səhifə şəkilləri
export const PHOTOS = {
  hero: ['Ana səhifə, böyük şəkil (kompüter)', 'hero'], hero_m: ['Ana səhifə, böyük şəkil (telefon)', 'hero-m'], home_about: ['Ana səhifə, şirkət haqqında', 'ic'], card_support: ['Ana səhifə, texniki dəstək kartı', 'qapi'], promo: ['Liftlər səhifəsi, 3D bölməsi', 'x-kabine'],
  t_lifts: ['Başlıq fonu: Liftlər', 'qapi'], t_parts: ['Başlıq fonu: Ehtiyat hissələri', 'p-gosterici'], t_support: ['Başlıq fonu: Texniki dəstək', 'p-qapi'], t_works: ['Başlıq fonu: Görülən işlər', 'x-kabine'], t_about: ['Başlıq fonu: Haqqımızda', 'hero'], t_contact: ['Başlıq fonu: Əlaqə', 'p-cagiris'],
  about1: ['Haqqımızda, 1-ci şəkil', 'l-sernisin'], about2: ['Haqqımızda, 2-ci şəkil', 'p-tavan'], contact: ['Əlaqə səhifəsi', 'qapi'],
};
export const photo = (s, k) => s.photos?.[k] || `/assets/img/${PHOTOS[k][1]}.webp`;

/* məzmun */
const row = r => r && { ...JSON.parse(r.data), id: r.id, type: r.type, slug: r.slug, category_id: r.category_id, sort: r.sort, published: !!r.published, featured: !!r.featured, sample: !!r.sample, created: r.created, updated: r.updated };
export const items = {
  list: (type, all = false) => q(`SELECT * FROM items WHERE type = ? AND (published = 1 OR ?) ORDER BY sort, id`).all(type, all ? 1 : 0).map(row),
  get: id => row(q('SELECT * FROM items WHERE id = ?').get(id)),
  bySlug: (type, slug) => row(q('SELECT * FROM items WHERE type = ? AND slug = ? AND published = 1').get(type, slug)),
  save(o) {
    const { id, type, slug, category_id = null, published, featured, sample = false, sort, created, updated, ...data } = o; let s = slug, n = 2;
    while (q('SELECT 1 FROM items WHERE type = ? AND slug = ? AND id <> ?').get(type, s, id || 0)) s = `${slug}-${n++}`;
    if (id) { q(`UPDATE items SET slug = ?, category_id = ?, published = ?, featured = ?, sample = ?, data = ?, updated = datetime('now') WHERE id = ?`).run(s, category_id, +!!published, +!!featured, +!!sample, JSON.stringify(data), id); return id; }
    const next = q('SELECT coalesce(max(sort), 0) + 1 AS n FROM items WHERE type = ?').get(type).n;
    return Number(q('INSERT INTO items(type, slug, category_id, sort, published, featured, sample, data) VALUES(?,?,?,?,?,?,?,?)').run(type, s, category_id, next, +!!published, +!!featured, +!!sample, JSON.stringify(data)).lastInsertRowid);
  },
};
export const categories = () => q('SELECT * FROM categories ORDER BY sort, id').all().map(c => ({ ...c, name: JSON.parse(c.name) }));
