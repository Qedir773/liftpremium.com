import crypto from 'node:crypto';
import { q } from './db.js';

const N = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const scrypt = (p, s) => new Promise((ok, no) => crypto.scrypt(p.normalize('NFKC'), s, 32, N, (e, k) => e ? no(e) : ok(k)));
export async function hash(p) { const s = crypto.randomBytes(16); return `${s.toString('hex')}:${(await scrypt(p, s)).toString('hex')}`; }
export async function verify(p, h) { const [s, k] = (h || '00:' + '0'.repeat(64)).split(':'); const a = await scrypt(p, Buffer.from(s, 'hex')); return crypto.timingSafeEqual(a, Buffer.from(k, 'hex')) && !!h; }

const DAYS = 7, sha = t => crypto.createHash('sha256').update(t).digest('hex');
export const COOKIE = 'pre_admin';
export function start(res, user) {
  const t = crypto.randomBytes(32).toString('base64url');
  q('DELETE FROM sessions WHERE expires < ?').run(Date.now());
  q('INSERT INTO sessions(token, user_id, expires) VALUES(?, ?, ?)').run(sha(t), user.id, Date.now() + DAYS * 864e5);
  res.cookie(COOKIE, t, { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', maxAge: DAYS * 864e5, path: '/admin' });
}
const read = req => (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
export function current(req) { const t = read(req); return t ? q('SELECT u.id, u.name, u.login, u.role FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires > ?').get(sha(t), Date.now()) : null; }
export function end(req, res) { const t = read(req); if (t) q('DELETE FROM sessions WHERE token = ?').run(sha(t)); res.clearCookie(COOKIE, { path: '/admin' }); }
export const hasUsers = () => !!q('SELECT 1 FROM users LIMIT 1').get();
