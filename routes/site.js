import express from 'express';
import { items, categories, settings, photo } from '../lib/db.js';
import { translator, pick, LANGS } from '../lib/i18n.js';
import { rich, money, digits, ytId, safeUrl, limiter, esc } from '../lib/util.js';
import { OPTIONS, SWATCH } from '../lib/cabin.js';
import * as orders from '../lib/orders.js';
import { icon, logo, pic } from '../lib/html.js';

const r = express.Router();
export default r;
const PATHS = ['/', '/liftler', '/kabine', '/ehtiyat-hisseleri', '/texniki-destek', '/gorulen-isler', '/haqqimizda', '/elaqe'];
const origin = req => (process.env.SITE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');

// Dil: / (AZ), /ru/..., /en/...
r.use((req, res, next) => {
  const s = settings(), m = req.path.match(/^\/(ru|en)(?=\/|$)/); let lang = 'az';
  if (m && s.langs.includes(m[1])) { lang = m[1]; req.url = req.url.slice(3) || '/'; if (req.url[0] !== '/') req.url = '/' + req.url; }
  const t = translator(lang, s), url = (p, l = lang) => (l === 'az' ? '' : '/' + l) + (p === '/' && l !== 'az' ? '' : p);
  Object.assign(res.locals, { s, lang, t, url, ic: icon, ph: k => photo(s, k), logo: logo(s), pic, L: o => pick(o, lang), rich, money, digits, ytId, safeUrl, LANGS, OPTIONS, SWATCH, path: req.path, origin: origin(req), wa: m => orders.waLink(s.whatsapp, m), ld: o => JSON.stringify(o).replace(/</g, '\\u003c'), noindex: false, page: '', desc: '', image: photo(s, 'hero'), type: '' });
  next();
});
const seo = (res, key, title, desc) => { const x = res.locals.s.seo?.[key] || {}, { L } = res.locals; return { page: L(x.title) || title, desc: L(x.desc) || desc }; };

r.get('/', (req, res) => { const { t, s } = res.locals; const lifts = items.list('lift'); res.render('site/home', { ...seo(res, 'home', `${s.brand} – ${t('home.title')}`, t('home.about_text')), type: 'home', lifts, parts: items.list('part').filter(p => p.featured).slice(0, 4), works: items.list('project').filter(p => p.featured).slice(0, 3) }); });
r.get('/liftler', (req, res) => { const { t } = res.locals; res.render('site/lifts', { ...seo(res, 'lifts', t('lifts.title'), t('lifts.intro')), list: items.list('lift') }); });
r.get('/kabine', (req, res) => { const { t, s } = res.locals; const look = {}; for (const k in OPTIONS) look[k] = OPTIONS[k].includes(req.query[k]) ? req.query[k] : s.cabin[k]; res.render('site/cabin', { ...seo(res, 'cabin', t('cabin.title'), t('cabin.intro')), look }); });
r.get('/ehtiyat-hisseleri', (req, res) => { const { t } = res.locals; res.render('site/parts', { ...seo(res, 'parts', t('parts.title'), t('parts.intro')), list: items.list('part'), cats: categories() }); });
r.get('/texniki-destek', (req, res) => { const { t } = res.locals; res.render('site/support', { ...seo(res, 'support', t('support.title'), t('support.intro')), list: items.list('service'), form: { kind: 'support' } }); });
r.get('/gorulen-isler', (req, res) => { const { t } = res.locals; res.render('site/works', { ...seo(res, 'works', t('works.title'), t('works.intro')), list: items.list('project') }); });
r.get('/haqqimizda', (req, res) => { const { t } = res.locals; res.render('site/about', { ...seo(res, 'about', t('about.title'), t('home.about_text')) }); });
r.get('/elaqe', (req, res) => { const { t } = res.locals; res.render('site/contact', { ...seo(res, 'contact', t('contact.title'), t('contact.intro')) }); });
for (const [p, type] of [['/liftler', 'lift'], ['/ehtiyat-hisseleri', 'part'], ['/gorulen-isler', 'project']])
  r.get(p + '/:slug', (req, res, next) => { const it = items.bySlug(type, req.params.slug); if (!it) return next(); const { L } = res.locals; res.render('site/item', { page: L(it.seo_title) || L(it.title), desc: L(it.seo_desc) || L(it.summary), image: it.images[0] || '/assets/img/hero.webp', it, type, back: p, other: items.list(type).filter(x => x.id !== it.id).slice(0, 4) }); });

r.get('/sifaris', (req, res) => { const { t } = res.locals; const it = items.get(+req.query.id || 0); res.render('site/order', { page: t('order.title'), desc: t('order.intro'), noindex: true, form: { kind: orders.KINDS.includes(req.query.nov) ? req.query.nov : it?.type === 'part' ? 'part' : 'lift', item: it?.published && ['lift', 'part'].includes(it.type) ? it : null, cabin: orders.cabinOf(req.query), full: true } }); });
const lim = limiter(8, 10 * 60e3);
r.post('/sifaris', (req, res) => {
  const { t, s, lang } = res.locals, json = req.accepts(['html', 'json']) === 'json', b = req.body || {};
  const fail = (code, errors) => json ? res.status(code).json({ errors: Object.fromEntries(Object.entries(errors).map(([k, v]) => [k, t(v)])) }) : res.status(code).render('site/order', { page: t('order.title'), desc: '', noindex: true, form: { ...b, errors, full: true, cabin: orders.cabinOf(b.cabin), item: null } });
  if (b.website) return json ? res.json({ ok: true, title: t('order.done'), text: '' }) : res.redirect(303, res.locals.url('/'));   // bot tələsi
  if (lim.over(req.ip)) return fail(429, { form: 'order.e_many' });
  const { order, errors } = orders.parse(b, lang);
  if (Object.keys(errors).length) return fail(422, errors);
  lim.hit(req.ip);
  const id = orders.create(order), msg = orders.text(order, id, lang); orders.notify(order, id);
  const d = { ok: true, id, title: t('order.done'), text: t('order.done_text', { n: id }) };
  if (order.channel === 'whatsapp' && s.whatsapp) Object.assign(d, { link: orders.waLink(s.whatsapp, msg), label: t('order.open_wa'), hint: t('order.done_wa'), go: true });
  // Server mail göndərməyə qoşulmayıbsa, müştərinin öz mail proqramı açılır
  else if (order.channel === 'mail' && s.email && !orders.smtpReady(s)) Object.assign(d, { link: orders.mailLink(s.email, `${t('order.title')} №${id}`, msg), label: t('order.open_mail'), go: true });
  json ? res.json(d) : res.render('site/done', { page: d.title, desc: '', noindex: true, d });
});

r.get('/robots.txt', (req, res) => res.type('text').send(`User-agent: *\nDisallow: /admin\nDisallow: /sifaris\nSitemap: ${origin(req)}/sitemap.xml\n`));
r.get('/sitemap.xml', (req, res) => {
  const { s } = res.locals, u = (p, l) => esc(origin(req) + (l === 'az' ? p : `/${l}${p === '/' ? '' : p}`));
  const all = [...PATHS, ...items.list('lift').map(i => '/liftler/' + i.slug), ...items.list('part').map(i => '/ehtiyat-hisseleri/' + i.slug), ...items.list('project').map(i => '/gorulen-isler/' + i.slug)];
  res.type('xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${all.flatMap(p => s.langs.map(l => `<url><loc>${u(p, l)}</loc>${s.langs.map(a => `<xhtml:link rel="alternate" hreflang="${a}" href="${u(p, a)}"/>`).join('')}</url>`)).join('')}</urlset>`);
});
r.use((req, res) => { const { t } = res.locals; res.status(404).render('site/404', { page: t('ui.nf'), desc: '', noindex: true }); });
