import express from 'express';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, UPLOADS, settings } from './lib/db.js';
import { seed } from './lib/seed.js';
import { hasUsers } from './lib/auth.js';
import site from './routes/site.js';
import admin from './routes/admin.js';

const app = express(), prod = process.env.NODE_ENV === 'production';
app.disable('x-powered-by'); app.set('trust proxy', process.env.TRUST_PROXY ? Number(process.env.TRUST_PROXY) : false);
app.set('view engine', 'ejs'); app.set('views', path.join(ROOT, 'views')); if (prod) app.set('view cache', true);

app.use((req, res, next) => {
  const nonce = res.locals.nonce = crypto.randomBytes(16).toString('base64');
  res.set({
    'Content-Security-Policy': `default-src 'self'; script-src 'self' 'nonce-${nonce}'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://i.ytimg.com; media-src 'self' blob:; font-src 'self'; connect-src 'self'; frame-src https://www.youtube-nocookie.com; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'`,
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'SAMEORIGIN', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  });
  if (prod && req.secure) res.set('Strict-Transport-Security', 'max-age=31536000');
  next();
});
const long = { maxAge: '30d', index: false }, st = (u, d, o) => app.use(u, express.static(path.join(ROOT, d), o));
st('/vendor/three', 'node_modules/three/build', long); st('/vendor/three-addons', 'node_modules/three/examples/jsm', long);
st('/fonts/montserrat', 'node_modules/@fontsource-variable/montserrat', long); st('/fonts/inter', 'node_modules/@fontsource-variable/inter', long);
st('/assets', 'public/assets', { maxAge: '7d', index: false });
app.use('/uploads', express.static(UPLOADS, { ...long, immutable: true }));
app.use(express.static(path.join(ROOT, 'public'), { maxAge: prod ? '1h' : 0, index: false }));

// Başqa saytdan göndərilən formaları rədd et (CSRF)
app.use((req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const o = req.get('origin'), f = req.get('sec-fetch-site'); let ok = !f || f === 'same-origin';
  if (o) try { const h = new URL(o).host; ok = h === req.get('host') || (!!process.env.SITE_URL && h === new URL(process.env.SITE_URL).host); } catch { ok = false; }
  ok ? next() : res.status(403).type('text').send('Sorğu rədd edildi.');
});
app.use(express.urlencoded({ extended: true, limit: '2mb', parameterLimit: 5000 })); app.use(express.json({ limit: '1mb' }));
app.use('/admin', admin); app.use(site);
app.use((err, req, res, next) => {
  const code = err.status || err.statusCode || 500; if (code >= 500) console.error(err); if (res.headersSent) return next(err);
  const msg = code >= 500 ? 'Serverdə xəta baş verdi. Bir az sonra yenidən yoxlayın.' : 'Sorğu qəbul edilmədi.';
  req.accepts(['html', 'json']) === 'json' ? res.status(code).json({ error: msg }) : res.status(code).type('text').send(msg);
});

const port = Number(process.env.PORT) || 3000, host = process.env.HOST || (prod ? '0.0.0.0' : '127.0.0.1');
// Üst səviyyədə await yazmayın: Hostinger bu faylı require() ilə açır və await olanda sayt işə düşmür.
seed().then(() => app.listen(port, host, e => {
  if (e) { console.error(e.code === 'EADDRINUSE' ? `${port} portu məşğuldur. Sayt artıq açıq ola bilər: http://localhost:${port}` : e); process.exit(1); }
  console.log(`\n  ${settings().brand} işləyir\n  Sayt:        http://localhost:${port}\n  Admin panel: http://localhost:${port}/admin${hasUsers() ? '' : '   (ilk giriş: şifrənizi özünüz təyin edin)'}\n`);
})).catch(e => { console.error(e); process.exit(1); });
