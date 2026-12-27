const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* menyu və pəncərələr */
const menu = $('#menu'), burger = $('#burger');
burger.onclick = () => { menu.showModal(); burger.setAttribute('aria-expanded', 'true'); };
menu.addEventListener('close', () => burger.setAttribute('aria-expanded', 'false'));
$$('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-close]')) d.close(); }));

/* hissələr siyahısı bu cihazın brauzerində saxlanılır */
const KEY = 'pre-siyahi';
const load = () => { try { const l = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(l) ? l : []; } catch { return []; } };
const save = l => { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch {} badge(l); };
function badge(l = load()) { const n = l.reduce((a, i) => a + (+i.qty || 1), 0), b = $('#cartn'); b.textContent = n; b.hidden = !n; }
function add(i) { const l = load(), x = l.find(a => a.id === i.id); if (x) x.qty = Math.min(999, x.qty + 1); else l.push({ ...i, qty: 1 }); save(l); }
badge();
$$('[data-add]').forEach(b => { const t = b.textContent; let k; b.onclick = () => { add({ id: +b.dataset.add, title: b.dataset.title, img: b.dataset.img }); b.textContent = b.dataset.ok; clearTimeout(k); k = setTimeout(() => b.textContent = t, 1600); }; });

/* hissə axtarışı */
if ($('#find')) {
  const cards = $$('#parts .part');
  const run = () => { const q = $('#find').value.trim().toLocaleLowerCase('az'), c = $('#parts [name=cat]:checked').value; let n = 0; cards.forEach(p => { const ok = (!c || p.dataset.cat === c) && q.split(/\s+/).every(w => p.dataset.find.includes(w)); p.hidden = !ok; n += ok; }); $('#none').hidden = n > 0; };
  $('#parts').addEventListener('input', run);
}

/* sifariş formaları */
$$('.oform').forEach(f => {
  const list = $('#olist', f), full = 'full' in f.dataset; let l = [];
  if (full && list) {
    const one = JSON.parse(list.dataset.item || '[]')[0]; l = load(); if (one && !l.some(i => i.id === one.id)) l.unshift({ ...one, own: 1 });
    if (!one && l.length && !/[?&](nov|wall)=/.test(location.search)) { const k = $('[name=kind][value=part]', f); if (k) k.checked = true; }
    const sync = () => { f.elements.items.value = JSON.stringify(l.map(i => ({ id: i.id, qty: i.qty }))); save(l.filter(i => !i.own)); };
    const draw = () => {
      list.replaceChildren(); if (l.length) list.append(Object.assign(document.createElement('h2'), { textContent: list.dataset.title }));
      l.forEach(i => { const a = document.createElement('article'), im = new Image(), b = document.createElement('b'), n = document.createElement('input'), x = document.createElement('button');
        im.alt = ''; if (/^\/(assets|uploads)\//.test(i.img)) im.src = i.img; b.textContent = i.title; Object.assign(n, { type: 'number', min: 1, max: 999, value: i.qty }); n.setAttribute('aria-label', `${list.dataset.qty}: ${i.title}`); n.onchange = () => { i.qty = n.value = Math.min(999, Math.max(1, parseInt(n.value) || 1)); sync(); };
        x.type = 'button'; x.textContent = list.dataset.rm; x.setAttribute('aria-label', `${list.dataset.rm}: ${i.title}`); x.onclick = () => { l = l.filter(z => z !== i); draw(); sync(); }; a.append(im, b, n, x); list.append(a); });
    };
    draw(); sync();
  }
  const err = (n, t = '') => { const i = f.elements[n], e = $('#e-' + n, f); if (e) { e.textContent = t; i.toggleAttribute('aria-invalid', !!t); if (t) i.setAttribute('aria-invalid', 'true'); } };
  ['name', 'phone', 'email'].forEach(n => f.elements[n].addEventListener('input', () => err(n)));
  f.addEventListener('submit', async e => {
    e.preventDefault(); if (f.getAttribute('aria-busy') === 'true') return;
    const big = $('.err.big', f); big.textContent = ''; ['name', 'phone', 'email'].forEach(n => err(n));
    const d = new URLSearchParams(new FormData(f)); d.set('channel', e.submitter?.value || 'site'); f.setAttribute('aria-busy', 'true');
    try {
      const r = await fetch(f.action, { method: 'POST', body: d, headers: { Accept: 'application/json' } }), j = await r.json();
      if (!j.ok) { for (const [k, v] of Object.entries(j.errors || {})) k === 'form' ? big.textContent = v : err(k, v); if (!j.errors) big.textContent = f.dataset.net; $('[aria-invalid=true]', f)?.focus(); return; }
      if (full) save([]);
      const o = document.createElement('div'); o.className = 'okbox'; o.tabIndex = -1; const p = t => Object.assign(document.createElement('p'), { textContent: t });
      o.append(Object.assign(document.createElement('h2'), { textContent: j.title }), p(j.text)); if (j.hint) o.append(p(j.hint));
      if (j.link) o.append(Object.assign(document.createElement('a'), { className: 'btn', href: j.link, textContent: j.label }));
      f.replaceWith(o); o.focus({ preventScroll: true }); o.scrollIntoView({ block: 'center' }); if (j.go) location.href = j.link;
    } catch { big.textContent = f.dataset.net; } finally { f.removeAttribute('aria-busy'); }
  });
});

/* şəkil qalereyası */
const lb = $('#lb');
$$('[data-gal]').forEach(g => {
  const a = $$('a', g); let n = 0; const show = i => { n = (i + a.length) % a.length; $('img', lb).src = a[n].href; };
  a.forEach((x, i) => x.onclick = e => { e.preventDefault(); show(i); $$('[data-step]', lb).forEach(b => b.hidden = a.length < 2); lb.showModal(); });
  $$('[data-step]', lb).forEach(b => b.onclick = () => show(n + +b.dataset.step));
  lb.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') show(n - 1); if (e.key === 'ArrowRight') show(n + 1); });
});
$$('[data-yt]').forEach(b => b.onclick = () => { const i = document.createElement('iframe'); i.src = `https://www.youtube-nocookie.com/embed/${b.dataset.yt}?autoplay=1`; i.allow = 'autoplay; fullscreen'; i.title = 'Video'; b.replaceWith(i); });

/* 3D */
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const can3d = () => { try { const g = document.createElement('canvas').getContext('webgl2'); if (!g) return false; g.getExtension('WEBGL_lose_context')?.loseContext(); return true; } catch { return false; } };
const fonts = () => Promise.race([document.fonts.load("600 40px 'Montserrat Variable'", 'PREMİUM'), new Promise(r => setTimeout(r, 2500))]).catch(() => {});

const hero = $('#hero');
if (hero && '3d' in hero.dataset && !calm && !navigator.connection?.saveData && (navigator.deviceMemory || 4) > 2 && can3d()) {
  const start = async () => {
    try {
      await fonts(); const { createLift } = await import('./lift3d.js');
      const lift = await createLift($('#gl'), { mode: 'hero', look: JSON.parse(hero.dataset.look) });
      const h1 = $('#h1'), h2 = $('#h2'), st = $('.stick'); if (scrollY < 40) hero.classList.add('on');
      const on = () => { if (!hero.classList.contains('on')) { if (scrollY < 40) hero.classList.add('on'); else return; }
        const r = hero.getBoundingClientRect(), p = Math.min(1, Math.max(0, (st.getBoundingClientRect().top - r.top) / (r.height - st.offsetHeight))); lift.setProgress(p);
        const a = Math.max(0, 1 - p * 5), b = Math.min(1, Math.max(0, (p - .74) * 6)); h1.style.opacity = a; h1.style.visibility = a ? '' : 'hidden'; h2.style.opacity = b; h2.style.visibility = b ? 'visible' : 'hidden'; st.style.setProperty('--sh', Math.max(a, b)); };
      addEventListener('scroll', on, { passive: true }); addEventListener('resize', on); on(); hero.classList.add('ready');
    } catch (e) { console.warn('3D açılmadı', e); }
  };
  document.readyState === 'complete' ? start() : addEventListener('load', () => (window.requestIdleCallback || setTimeout)(start, { timeout: 1500 }));
}

const studio = $('#studio');
if (studio) {
  const form = $('.opts', studio), view = $('.view', studio), door = $('#door'), q = o => new URLSearchParams(o).toString();
  const look = () => Object.fromEntries(new FormData(form)); let lift, open = true;
  form.addEventListener('change', () => { history.replaceState(null, '', '?' + q(look())); lift?.load(look()); });
  if (can3d()) (async () => {
    try {
      await fonts(); const { createLift } = await import('./lift3d.js');
      lift = await createLift($('#gl'), { mode: 'studio', look: { ...JSON.parse(studio.dataset.look), ...look() }, onStep: k => $('#load b').style.width = k * 100 + '%' });
      view.classList.add('ready'); $('#load').hidden = true;
      $$('[data-v]', studio).forEach(b => b.onclick = () => { lift.go(b.dataset.v); open = true; door.textContent = door.dataset.c; $$('[data-v]', studio).forEach(x => x.setAttribute('aria-pressed', x === b)); });
      door.onclick = () => { open = !!lift.toggle(); door.textContent = open ? door.dataset.c : door.dataset.o; };
    } catch (e) { console.warn(e); fail(); }
  })(); else fail();
  function fail() { $('#load').hidden = true; $('#fail').hidden = false; $('.cams', studio).hidden = true; $('.view>img', studio).style.opacity = 1; }
}

/* telefonda üzən düymələr əsas ekranı və formanı örtməsin */
const fl = $('.float'), seen = new Map();
if (fl) { const io = new IntersectionObserver(es => { es.forEach(e => seen.set(e.target, e.isIntersecting)); fl.classList.toggle('off', [...seen.values()].includes(true)); }, { rootMargin: '-60% 0px 0px 0px' }); $$('.hero, .studio, .oform').forEach(x => io.observe(x)); }
