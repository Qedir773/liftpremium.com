const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
let tt; const toast = t => { const e = $('#toast'); e.textContent = t; e.hidden = false; clearTimeout(tt); tt = setTimeout(() => e.hidden = true, 5000); };
const post = async (u, b) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(b || {}) }), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Alınmadı. Səhifəni yeniləyib yenidən yoxlayın.'); return j; };

$('#mb').onclick = e => e.currentTarget.setAttribute('aria-expanded', $('#nav').classList.toggle('open'));
document.addEventListener('submit', e => { const f = e.target; if (f.dataset.confirm && !confirm(f.dataset.confirm)) e.preventDefault(); });

/* dil düymələri */
const lang = l => { document.body.dataset.l = l; $$('.lt [data-l]').forEach(b => b.setAttribute('aria-pressed', b.dataset.l === l)); };
$$('.lt [data-l]').forEach(b => b.onclick = () => lang(b.dataset.l));

/* saxlanılmamış dəyişiklik xəbərdarlığı */
let dirty = false; const mark = () => dirty = true;
$$('form[data-dirty]').forEach(f => { f.addEventListener('input', mark); f.addEventListener('submit', () => dirty = false); });
addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });

/* sürüşdürərək sıralama */
function sortable(box, sel, done) {
  let d; box.addEventListener('dragstart', e => { d = e.target.closest(sel); d?.classList.add('drag'); }); box.addEventListener('dragend', () => { if (d) { d.classList.remove('drag'); d = null; done(); } });
  box.addEventListener('dragover', e => { const o = e.target.closest(sel); if (!d || !o || o === d) return; e.preventDefault(); const a = [...box.children]; a.indexOf(d) < a.indexOf(o) ? o.after(d) : o.before(d); });
}
$$('[data-sort]').forEach(u => { const save = () => post(u.dataset.sort, { ids: $$('li', u).map(l => l.dataset.id) }).then(() => toast('Sıra yadda saxlanıldı.')).catch(e => toast(e.message)); sortable(u, 'li', save);
  u.addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; const l = b.closest('li'), up = b.dataset.m === '-1', o = up ? l.previousElementSibling : l.nextElementSibling; if (o) { up ? o.before(l) : o.after(l); b.focus(); save(); } }); });
$$('[data-pub]').forEach(b => b.onclick = () => post(b.dataset.pub).then(j => { b.setAttribute('aria-checked', j.on); toast(j.on ? 'Saytda görünür.' : 'Saytda gizlədildi.'); }).catch(e => toast(e.message)));

/* yükləmə */
function upload(files, prog) { return new Promise((ok, no) => { const d = new FormData(); [...files].forEach(f => d.append('files', f)); const x = new XMLHttpRequest(); x.open('POST', '/admin/media'); x.setRequestHeader('Accept', 'application/json'); x.responseType = 'json'; x.upload.onprogress = e => prog(e.loaded / e.total * 100); x.onload = () => x.response?.files ? ok(x.response) : no(new Error(x.response?.error || 'Yükləmə alınmadı.')); x.onerror = () => no(new Error('İnternet bağlantısı kəsildi.')); x.send(d); }); }
if ($('#drop')) {
  const z = $('#drop'), p = $('progress', z), m = $('#umsg'); const go = async f => { if (!f.length) return; p.hidden = false; m.textContent = 'Yüklənir...'; try { const j = await upload(f, v => { p.value = v; if (v >= 100) m.textContent = 'Fayllar emal olunur...'; }); if (j.error) { m.textContent = j.error; m.className = 'bad'; p.hidden = true; if (j.files.length) setTimeout(() => location.reload(), 4000); } else location.reload(); } catch (e) { m.textContent = e.message; m.className = 'bad'; p.hidden = true; } };
  $('#up').onchange = e => go(e.target.files); ['dragover', 'dragleave', 'drop'].forEach(t => z.addEventListener(t, e => { e.preventDefault(); z.classList.toggle('over', t === 'dragover'); if (t === 'drop') go(e.dataTransfer.files); }));
  $$('[data-del]').forEach(b => b.onclick = () => confirm('Fayl birdəfəlik silinsin?') && post(`/admin/media/${b.dataset.del}/sil`).then(() => b.closest('figure').remove()).catch(e => toast(e.message)));
}

/* fayl seçmə pəncərəsi */
const pick = $('#pick'), msg = $('.pmsg', pick), grid = $('.pg', pick), pup = $('#pup'); let cb, pk;
const cell = m => { const b = document.createElement('button'), v = document.createElement(m.kind === 'video' ? 'video' : 'img'); b.type = 'button'; v.src = m.kind === 'video' ? m.url : m.thumb; if (m.kind === 'image') { v.alt = ''; v.loading = 'lazy'; } b.append(v, m.name); b.onclick = () => { cb(m); mark(); pick.close(); }; return b; };
async function choose(kind, f) { cb = f; pk = kind; pup.accept = kind === 'video' ? 'video/mp4,video/webm' : 'image/*'; msg.textContent = 'Yüklənir...'; grid.replaceChildren(); pick.showModal(); try { const r = await fetch('/admin/media.json?kind=' + kind, { headers: { Accept: 'application/json' } }); const l = await r.json(); grid.append(...l.map(cell)); msg.textContent = l.length ? '' : 'Hələ fayl yoxdur. Yuxarıdan yükləyin.'; } catch { msg.textContent = 'Siyahı açılmadı. Səhifəni yeniləyin.'; } }
$('[data-x]', pick).onclick = () => pick.close();
pup.onchange = async () => { if (!pup.files.length) return; try { const j = await upload(pup.files, v => msg.textContent = v < 100 ? `Yüklənir: ${Math.round(v)}%` : 'Emal olunur...'); grid.prepend(...j.files.filter(m => m.kind === pk).map(cell)); msg.textContent = j.error || 'Yükləndi. Seçmək üçün üstünə klikləyin.'; } catch (e) { msg.textContent = e.message; } pup.value = ''; };

const imgs = $('[data-imgs]');
if (imgs) {
  sortable(imgs, 'figure', mark);
  imgs.addEventListener('click', e => { const f = e.target.closest('figure'); if (e.target.matches('[data-rm]')) { f.remove(); mark(); } if (e.target.matches('[data-first]')) { imgs.prepend(f); mark(); } });
  $('[data-pick=image]').onclick = () => choose('image', m => { const f = document.createElement('figure'); f.draggable = true; const i = new Image(), h = document.createElement('input'), c = document.createElement('figcaption'); i.src = m.thumb; i.alt = ''; h.type = 'hidden'; h.name = 'images'; h.value = m.url; for (const [k, t] of [['first', 'Əsas et'], ['rm', 'Çıxar']]) { const b = document.createElement('button'); b.type = 'button'; b.dataset[k] = ''; b.textContent = t; c.append(b); } f.append(i, h, c); imgs.append(f); });
  $('[data-pick=video]').onclick = () => choose('video', m => { const t = $('#videos'); t.value = (t.value.trim() + '\n' + m.url).trim(); });
}
$$('figure [data-one], .one [data-one]').forEach(b => { const w = b.closest('figure, .one'), i = $('img', w), h = $('input[type=hidden]', w), d = $('button[data-def]', w); b.onclick = () => choose('image', m => { i.src = m.thumb; h.value = m.url; d.hidden = false; }); d.onclick = () => { h.value = d.dataset.def; i.src = d.dataset.def || i.dataset.def; if (w.matches('figure')) d.hidden = true; mark(); }; });

/* poçt */
document.addEventListener('click', e => { const b = e.target.closest('button[data-ask]'); if (b && !confirm(b.dataset.ask)) e.preventDefault(); });
$$('form[data-once]').forEach(f => f.addEventListener('submit', () => { const b = $('button.p', f); setTimeout(() => { b.disabled = true; b.textContent = 'Göndərilir...'; }); }));
addEventListener('pageshow', e => { if (e.persisted && $('form[data-once]')) location.reload(); });
if ($('#ml')) { const all = $('#mall'), c = $$('[name=ids]'); const sync = () => { const n = c.filter(x => x.checked).length; all.checked = n === c.length; all.indeterminate = n > 0 && n < c.length; $$('#mact button').forEach(b => b.disabled = !n); }; all.onchange = () => { c.forEach(x => x.checked = all.checked); sync(); }; c.forEach(x => x.onchange = sync); sync(); addEventListener('pageshow', sync); }
const mf = $('#mf');
if (mf) { const fit = () => { const d = mf.contentDocument; if (d?.body) mf.style.height = Math.max(120, d.documentElement.offsetHeight + 40) + 'px'; }; const go = () => { fit(); if (mf.contentDocument?.body) new ResizeObserver(fit).observe(mf.contentDocument.body); }; mf.addEventListener('load', go); if (mf.contentDocument?.readyState === 'complete') go(); addEventListener('resize', fit); }
const mn = $('#mn');
if (mn) { let was = null; const look = async () => { if (document.hidden) return; try { const r = await fetch('/admin/poct/say.json', { headers: { Accept: 'application/json' } }); if (!r.ok) return; const { n } = await r.json(); mn.textContent = n; mn.hidden = !n; if (was !== null && n > was) toast('Yeni məktub gəldi.'); was = n; } catch { /* növbəti dəfə yenidən yoxlanılır */ } }; look(); setInterval(look, 60e3); }

/* sınaq mesajı: xanalarda hazırda yazılanla göndərilir, səhifə dəyişmir */
$$('[data-try]').forEach(b => b.onclick = async () => {
  const m = b.nextElementSibling, d = new URLSearchParams([...new FormData(b.form)].filter(([k, v]) => /^(smtp|wa)\[|^(email|whatsapp)$/.test(k) && typeof v === 'string')); b.disabled = true; m.hidden = false; m.className = 'trym note'; m.textContent = 'Göndərilir...';
  try { const r = await fetch(b.dataset.try, { method: 'POST', headers: { Accept: 'application/json' }, body: d }), j = await r.json().catch(() => ({})); m.className = 'trym ' + (r.ok ? 'ok' : 'bad'); m.textContent = r.ok ? j.text : j.error || 'Göndərilmədi. Səhifəni yeniləyib yenidən yoxlayın.'; } catch { m.className = 'trym bad'; m.textContent = 'İnternet bağlantısı kəsildi. Yenidən yoxlayın.'; }
  b.disabled = false;
});
