// Realistik 3D lift səhnəsi. Bütün teksturalar brauzerdə yaradılır, ölçülər metrlədir.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Reflector } from 'three/addons/objects/Reflector.js';

const small = Math.min(innerWidth, screen.width) < 700;
const S = small ? 512 : 1024;

/* ---------- səs-küy və teksturalar ---------- */
const P = new Uint8Array(512);
{ let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const a = [...Array(256).keys()]; for (let i = 255; i; i--) { const j = r() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; }
  for (let i = 0; i < 512; i++) P[i] = a[i & 255]; }
function noise(x, y) {
  const X = Math.floor(x), Y = Math.floor(y); x -= X; y -= Y;
  const u = x * x * (3 - 2 * x), v = y * y * (3 - 2 * y), a = X & 255, b = Y & 255;
  const h = (i, j) => P[P[(a + i) & 255] + ((b + j) & 255)] / 255;
  const p = h(0, 0), q = h(1, 0), r = h(0, 1), t = h(1, 1);
  return p + (q - p) * u + (r - p) * v + (p - q - r + t) * u * v;
}
function fbm(x, y, o = 5) { let s = 0, a = .5; for (let i = 0; i < o; i++) { s += a * noise(x, y); x = x * 2.03 + 11.3; y = y * 2.03 + 5.7; a *= .5; } return s / (1 - Math.pow(.5, o)); }
const mix = (a, b, t) => a + (b - a) * t, cl = t => t < 0 ? 0 : t > 1 ? 1 : t;
const hex = h => [h >> 16 & 255, h >> 8 & 255, h & 255];

function paint(fn, color = true) {
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), im = g.createImageData(S, S), d = im.data;
  for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i += 4) { const k = fn(x / S, y / S); d[i] = k[0]; d[i + 1] = k[1]; d[i + 2] = k[2]; d[i + 3] = 255; }
  g.putImageData(im, 0, 0); return tex(c, color);
}
function tex(c, color = true) {
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.anisotropy = 8;
  if (color) t.colorSpace = THREE.SRGBColorSpace; return t;
}
function marble(base, cloud, vein, amount, sharp, seed) {
  const B = hex(base), C = hex(cloud), V = hex(vein);
  return paint((u, v) => {
    const x = u * 3 + seed, y = v * 3 + seed * 1.7;
    const q = fbm(x, y), r = fbm(x + 5.2, y + 1.3);
    const n = fbm(x + 2.6 * q, y + 2.6 * r), m = fbm(x * 2.2 + 3 * r + 9, y * 2.2 + 3 * q, 4);
    const a = Math.pow(1 - Math.abs(2 * n - 1), sharp), b = Math.pow(1 - Math.abs(2 * m - 1), sharp * 1.8) * .45;
    const w = cl((a + b) * amount * (0.25 + 1.1 * q)), k = cl((r - .3) * 1.8);
    return [0, 1, 2].map(i => mix(mix(B[i], C[i], k), V[i], w));
  });
}
const make = {
  whiteMarble: () => marble(0xefece6, 0xd9d6d0, 0x77736f, .75, 13, 3),
  blackMarble: () => marble(0x121213, 0x1f1f21, 0xd8cdb8, .8, 26, 12),
  noir: () => marble(0x100f0f, 0x1b1918, 0xb79c6c, .5, 46, 21),
  beige: () => paint((u, v) => { const n = fbm(u * 2.5, v * 16 + fbm(u * 3, v * 3) * 2.4), p = noise(u * 130, v * 210); const k = cl(n * 1.35 - .2) - (p > .9 ? .22 : 0); return [mix(158, 217, k), mix(135, 199, k), mix(106, 172, k)]; }),
  granite: () => paint((u, v) => { const a = noise(u * 210, v * 210), b = noise(u * 95 + 7, v * 95), k = a > .8 ? 176 : b > .72 ? 48 : 88 + 34 * fbm(u * 50, v * 50, 3); return [k, k, k * 1.02]; }),
  walnut: () => paint((u, v) => {
    const w = fbm(u * 2.2, v * .55) * 3.2, ring = .5 + .5 * Math.sin((u * 5 + w) * 9.5);
    const fine = fbm(u * 85, v * 2.4, 3), pore = noise(u * 260, v * 7);
    const k = cl(.2 + .42 * ring * fbm(u * 6, v) * 1.5 + .5 * (fine - .4)) * (pore > .8 ? .72 : 1);
    return [mix(66, 164, k), mix(45, 121, k), mix(31, 83, k)]; }),
  brushed: () => paint((u, v) => { const k = 118 + 120 * (.6 * noise(u * 420, v * 5) + .4 * noise(u * 190 + 40, v * 2.2) - .32); return [k, k, k]; }, false),
  smudge: () => paint((u, v) => { const k = 70 + 130 * fbm(u * 5, v * 5); return [k, k, k]; }, false),
};
const cache = {}; const T = n => cache[n] ||= make[n]();

/* ---------- material təsvirləri ---------- */
const METAL = {
  steel: { color: 0xc9cbce, roughness: .5 }, gold: { color: 0xdcb878, roughness: .46 }, black: { color: 0x37353a, roughness: .52 },
};
const SURF = {
  walnut: () => ({ map: T('walnut'), color: 0xffffff, metalness: 0, roughness: .5, roughnessMap: null, bumpMap: T('walnut'), bumpScale: .6, clearcoat: .35, clearcoatRoughness: .28 }),
  whiteMarble: () => ({ map: T('whiteMarble'), color: 0xffffff, metalness: 0, roughness: .16, roughnessMap: null, bumpMap: null, bumpScale: 1, clearcoat: .5, clearcoatRoughness: .06 }),
  blackMarble: () => ({ map: T('blackMarble'), color: 0xffffff, metalness: 0, roughness: .13, roughnessMap: null, bumpMap: null, bumpScale: 1, clearcoat: .6, clearcoatRoughness: .04 }),
  noir: () => ({ map: T('noir'), color: 0xffffff, metalness: 0, roughness: .2, roughnessMap: null, bumpMap: null, bumpScale: 1, clearcoat: .15, clearcoatRoughness: .2 }),
  beige: () => ({ map: T('beige'), color: 0xffffff, metalness: 0, roughness: .42, roughnessMap: null, bumpMap: T('beige'), bumpScale: .5, clearcoat: 0, clearcoatRoughness: .3 }),
  granite: () => ({ map: T('granite'), color: 0xffffff, metalness: 0, roughness: .24, roughnessMap: null, bumpMap: null, bumpScale: 1, clearcoat: .4, clearcoatRoughness: .08 }),
  steel: () => ({ map: null, color: 0xc9cbce, metalness: 1, roughness: .55, roughnessMap: T('brushed'), bumpMap: T('brushed'), bumpScale: .25, clearcoat: 0, clearcoatRoughness: .3 }),
  glass: () => ({ map: null, color: 0x08090b, metalness: 0, roughness: .05, roughnessMap: null, bumpMap: null, bumpScale: 1, clearcoat: 1, clearcoatRoughness: .02 }),
};

export async function createLift(canvas, onStep = () => {}) {
  const tick = () => new Promise(r => setTimeout(r));
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0c0b0a);
  const cam = new THREE.PerspectiveCamera(38, 1, .03, 40); cam.layers.enable(1);

  const names = ['brushed', 'walnut', 'blackMarble', 'whiteMarble', 'noir'];
  for (let i = 0; i < names.length; i++) { onStep(i / (names.length + 2)); await tick(); T(names[i]); }
  onStep(.8); await tick();

  const phys = o => new THREE.MeshPhysicalMaterial(o);
  const metalOpt = { metalness: 1, roughnessMap: T('brushed'), bumpMap: T('brushed'), bumpScale: .25, ...METAL.gold };
  const zone = () => ({ metal: phys(metalOpt), trim: phys({ metalness: 1, roughness: .16, color: METAL.gold.color }), wall: phys(SURF.walnut()), floor: phys(SURF.blackMarble()), dark: phys({ color: 0x0b0b0c, roughness: .6 }), glass: phys(SURF.glass()) });
  const L = zone(), C = zone();
  L.wall = phys(SURF.beige()); L.floor.transparent = true; L.floor.opacity = .8;
  const paintMat = phys({ color: 0x3a332a, roughness: .8 });
  const ceil = phys({ color: 0xf3f1ec, roughness: .5 });
  const led = new THREE.MeshBasicMaterial({ color: 0xffffff }), ledLobby = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const ring = new THREE.MeshBasicMaterial({ color: 0xffffff });

  // UV-lər dünya koordinatından götürülür ki, damarlar və ağac lifləri real ölçüdə olsun
  function uv(geo, x, y, z, k) {
    const p = geo.attributes.position, n = geo.attributes.normal, t = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const a = Math.abs(n.getX(i)), b = Math.abs(n.getY(i)), c = Math.abs(n.getZ(i));
      const X = p.getX(i) + x, Y = p.getY(i) + y, Z = p.getZ(i) + z;
      if (a > b && a > c) t.setXY(i, Z / k, Y / k); else if (b > c) t.setXY(i, X / k, Z / k); else t.setXY(i, X / k, Y / k);
    }
  }
  function box(w, h, d, m, x, y, z, o = {}) {
    const g = o.r === 0 ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 3, Math.min(o.r || .004, w / 2.1, h / 2.1, d / 2.1));
    uv(g, x + (o.ox || 0), y + (o.oy || 0), z, o.k || 1.3);
    const q = new THREE.Mesh(g, m); q.position.set(x, y, z); q.castShadow = o.cast !== false; q.receiveShadow = true; (o.to || scene).add(q); return q;
  }
  function rod(a, b, r, m, to = scene) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const q = new THREE.Mesh(new THREE.CylinderGeometry(r, r, A.distanceTo(B), 28), m);
    q.position.copy(A).add(B).multiplyScalar(.5); q.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize()); q.castShadow = q.receiveShadow = true; to.add(q); return q;
  }
  function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h); const t = tex(c); t.redraw = f => { g.clearRect(0, 0, w, h); f(g, w, h); t.needsUpdate = true; }; return t; }
  function plane(w, h, m, x, y, z, ry = 0, rx = 0) { const q = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); q.position.set(x, y, z); q.rotation.set(rx, ry, 0); scene.add(q); return q; }

  // künclərdə yumşaq kölgə (ambient occlusion)
  const aoTex = canvasTex(256, 256, (g, w) => { const im = g.createImageData(w, w); for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const e = Math.min(x, y, w - 1 - x, w - 1 - y) / w; im.data[(y * w + x) * 4 + 3] = 150 * Math.exp(-e * 17); } g.putImageData(im, 0, 0); });
  const ao = new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, depthWrite: false });
  const edgeTex = canvasTex(8, 128, (g, w, h) => { const k = g.createLinearGradient(0, h, 0, 0); k.addColorStop(0, 'rgba(0,0,0,.6)'); k.addColorStop(.3, 'rgba(0,0,0,.2)'); k.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = k; g.fillRect(0, 0, w, h); });
  const edge = new THREE.MeshBasicMaterial({ map: edgeTex, transparent: true, depthWrite: false });

  /* ---------- foye ---------- */
  const DW = 1.1, DH = 2.15, H = 3.1;
  plane(9, 7, L.floor, 0, 0, 3.4, 0, -Math.PI / 2).receiveShadow = true;
  { const f = scene.children.at(-1).geometry; const t = f.attributes.uv; for (let i = 0; i < t.count; i++) t.setXY(i, t.getX(i) * 5, t.getY(i) * 4); }
  plane(9, 7, new THREE.MeshBasicMaterial({ color: 0x050505 }), 0, -.03, 3.4, 0, -Math.PI / 2);
  const pr = small ? .5 : 1;
  const mirror = (w, h, res) => { const m = new Reflector(new THREE.PlaneGeometry(w, h), { textureWidth: res * pr, textureHeight: res * pr * .75, color: 0x7f7f7f, multisample: 4 }); m.layers.set(1); scene.add(m); return m; };
  const fr = mirror(9, 7, 1400); fr.position.set(0, -.006, 3.4); fr.rotation.x = -Math.PI / 2;
  // döşəmədə metal zolaqlar
  for (const x of [-1.5, 1.5]) box(.012, .002, 7, L.metal, x, .001, 3.4, { cast: false, r: 0 });
  for (const z of [1.2, 2.7, 4.2]) box(9, .002, .012, L.metal, 0, .001, z, { cast: false, r: 0 });
  // ön divar: daş lövhələr
  const back = (w, h, x, y) => box(w, h, .1, L.dark, x, y, -.1, { r: 0 });
  back(3.9, H, -2.55 - .1, H / 2); back(3.9, H, 2.55 + .1, H / 2); back(1.5, H - DH - .1, 0, (H + DH + .1) / 2);
  const rows = [[0, .775], [.775, 1.55], [1.55, 2.325], [2.325, 3.1]], g = .003;
  rows.forEach(([a, b], r) => {
    const top = a >= 2.3, xs = top ? [-4.3, -3.1, -1.9, -.7, .7, 1.9, 3.1, 4.3] : [-4.3, -3.1, -1.9, -.7, null, .7, 1.9, 3.1, 4.3];
    for (let i = 0; i < xs.length - 1; i++) { const p = xs[i], q = xs[i + 1]; if (p === null || q === null) continue;
      box(q - p - 2 * g, b - a - 2 * g, .05, L.wall, (p + q) / 2, (a + b) / 2, -.025, { ox: r * 1.37 + i * .71, oy: i * .43, k: 2.6 }); }
  });
  // portal
  const F = .15;
  for (const s of [-1, 1]) box(F, DH + F, .22, L.metal, s * (DW / 2 + F / 2), (DH + F) / 2, -.07, { r: .006, k: .5 });
  box(DW + 2 * F, F + .02, .225, L.metal, 0, DH + F / 2, -.07, { r: .006, k: .5 });
  box(DW + .02, .02, .3, L.metal, 0, .001, -.12, { r: .002, k: .4 }); // astana
  for (const z of [-.2, -.16]) box(DW, .003, .008, L.dark, 0, .0125, z, { r: 0 });
  plane(3.2, .3, edge, -2.35, .15, .002); plane(3.2, .3, edge, 2.35, .15, .002);
  // digər divarlar və tavan (əksetmələr üçün)
  box(.1, H, 7, paintMat, -4.4, H / 2, 3.4, { r: 0 }); box(.1, H, 7, paintMat, 4.4, H / 2, 3.4, { r: 0 }); box(9, H, .1, paintMat, 0, H / 2, 6.9, { r: 0 });
  box(9, .1, 7, paintMat, 0, H + .05, 3.4, { r: 0, cast: false });
  for (const x of [-2.6, 0, 2.6]) box(.12, .02, 5.5, ledLobby, x, H - .01, 3.3, { r: 0, cast: false });
  for (const x of [-2.7, 0, 2.7]) box(1.5, 2.3, .02, L.dark, x, 1.5, 6.835, { r: 0, cast: false });
  { const sky = canvasTex(1024, 512, (g, w, h) => { const k = g.createLinearGradient(0, 0, 0, h); k.addColorStop(0, '#131f38'); k.addColorStop(.6, '#5a5670'); k.addColorStop(1, '#e0a266'); g.fillStyle = k; g.fillRect(0, 0, w, h);
      for (let l = 0; l < 2; l++) for (let x = -10; x < w;) { const b = 34 + noise(x * .13, l * 9) * 60, t = h * (l ? .5 : .28) + noise(x * .07, 3 + l * 5) * h * .42; g.fillStyle = l ? '#0c0f18' : '#252b40'; g.fillRect(x, t, b, h); for (let i = x + 6; i < x + b - 6; i += 8) for (let j = t + 8; j < h; j += 11) if (noise(i * 3.1, j * 2.7 + l) > .56) { g.fillStyle = noise(i, j) > .5 ? '#ffd48a' : '#c98f4c'; g.fillRect(i, j, 4, 5); } x += b + 3; } });
    for (const x of [-2.7, 0, 2.7]) { const q = plane(1.44, 2.24, new THREE.MeshBasicMaterial({ map: sky.clone(), color: new THREE.Color(1.5, 1.5, 1.5) }), x, 1.5, 6.82, Math.PI); q.material.map.repeat.set(.34, 1); q.material.map.offset.x = .33 - x / 2.7 * .33; } }
  // çağırış paneli
  box(.11, .32, .014, L.metal, 1.0, 1.12, .007, { r: .005, k: .4 });
  const btnTex = (t) => canvasTex(128, 128, g => { g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '600 74px Arial'; g.fillText(t, 64, 69); });
  const btn = (t, x, y, z, ry, Z, lit) => {
    const G = new THREE.Group(); G.position.set(x, y, z); G.rotation.y = ry; scene.add(G);
    const c = new THREE.Mesh(new THREE.CylinderGeometry(.019, .0195, .008, 40), Z.trim); c.rotation.x = Math.PI / 2; c.position.z = .004; G.add(c);
    const r = new THREE.Mesh(new THREE.TorusGeometry(.0212, .0016, 10, 48), lit ? ring : Z.dark); r.position.z = .004; G.add(r);
    const f = new THREE.Mesh(new THREE.PlaneGeometry(.024, .024), new THREE.MeshBasicMaterial({ map: btnTex(t), transparent: true, color: lit ? 0xffffff : 0x111111 })); f.position.z = .0085; G.add(f);
  };
  btn('▲', 1.0, 1.17, .014, 0, L, true); btn('▼', 1.0, 1.08, .014, 0, L, false);

  // yazılar: metal hərflər
  let label = 'PREMİUM R.E', family = 'Montserrat';
  const drawName = (g, w, h) => { g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; try { g.letterSpacing = '14px'; } catch {} let s = h * .62; g.font = `600 ${s}px ${family}, Arial`; const k = g.measureText(label).width; if (k > w * .94) s *= w * .94 / k; g.font = `600 ${s}px ${family}, Arial`; g.fillText(label, w / 2, h / 2); };
  const nameTex = canvasTex(1024, 160, drawName);
  const letter = Z => { const m = phys({ metalness: 1, roughness: .22, color: METAL.gold.color, alphaMap: nameTex, alphaTest: .4, transparent: false }); m.map = null; return m; };
  L.letters = letter(L); L.letters.emissive.set(0xc98f3c); L.letters.emissiveIntensity = .55; C.letters = letter(C);
  const plaque = (w, x, y, z, ry, m, back) => { const h = w * 160 / 1024; if (back) { const b = box(w + .06, h + .03, .012, back, x, y, z, { r: .004, k: .4 }); b.rotation.y = ry; } const d = .008, nx = Math.sin(ry), nz = Math.cos(ry);
    const sh = plane(w, h, new THREE.MeshBasicMaterial({ color: 0, alphaMap: nameTex, transparent: true, opacity: .55, depthWrite: false }), x + nx * d + .003, y - .004, z + nz * d, ry); sh.renderOrder = 1;
    for (let i = 0; i < 5; i++) plane(w, h, m, x + nx * (d + .001 + i * .0012), y, z + nz * (d + .001 + i * .0012), ry); };
  plaque(1.25, 0, 2.74, .0, 0, L.letters);
  // mərtəbə göstəricisi
  const dispTex = canvasTex(256, 96, () => {}); const drawDisp = (f, a) => dispTex.redraw((g, w, h) => { g.fillStyle = '#050607'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd9a0'; g.textBaseline = 'middle'; g.textAlign = 'center'; g.font = '600 70px Arial'; g.fillText(f, w * .62, h * .54); if (a) { g.font = '44px Arial'; g.fillText(a, w * .3, h * .54); } });
  drawDisp('1', '▲'); const disp = new THREE.MeshBasicMaterial({ map: dispTex });
  box(.27, .1, .012, L.glass, 0, DH + F / 2 + .005, .045, { r: .004 }); plane(.2, .075, disp, 0, DH + F / 2 + .005, .0525);

  /* ---------- qapılar ---------- */
  const doors = [-1, 1].map(s => { const G = new THREE.Group(); scene.add(G);
    box(DW / 2 + .02, DH + .03, .028, L.metal, s * (DW / 4 + .009), (DH + .03) / 2 + .012, -.18, { to: G, r: .003, k: .55 });
    box(.012, DH, .031, L.trim, s * .018, DH / 2 + .012, -.18, { to: G, r: .003 }); return G; });

  /* ---------- kabinə ---------- */
  const W = .85, Z0 = -.22, Z1 = -1.82, CH = 2.38, ZC = (Z0 + Z1) / 2, D = Z0 - Z1;
  box(2 * W + .1, .06, D + .1, C.dark, 0, -.032, ZC, { r: 0 });
  plane(2 * W, D, C.floor, 0, .002, ZC, 0, -Math.PI / 2).receiveShadow = true;
  { const t = scene.children.at(-1).geometry.attributes.uv; for (let i = 0; i < t.count; i++) t.setXY(i, t.getX(i) * 1.2, t.getY(i) * 1.1); }
  { const q = .12; for (const s of [-1, 1]) { box(.01, .002, D - 2 * q, C.trim, s * (W - q), .003, ZC, { r: 0, cast: false }); box(2 * (W - q), .002, .01, C.trim, 0, .003, ZC + s * (D / 2 - q), { r: 0, cast: false }); } }
  plane(2 * W, D, ao, 0, .0045, ZC, 0, -Math.PI / 2);
  for (const s of [-1, 1]) {
    box(.06, CH + .1, D + .1, C.dark, s * (W + .045), CH / 2, ZC, { r: 0 });
    const n = 3, w = D / n; for (let i = 0; i < n; i++) box(.022, CH - .16, w - .012, C.wall, s * (W + .004), CH / 2 + .03, Z0 - w * (i + .5), { ox: i * .9, r: .003, k: 1.1 });
    for (let i = 1; i < n; i++) box(.012, CH - .16, .008, C.trim, s * (W + .004), CH / 2 + .03, Z0 - w * i, { r: .002 });
    box(.02, .1, D, C.metal, s * (W - .003), .052, ZC, { r: .003, k: .5 });
    const a = plane(D, CH, ao, s * (W - .009), CH / 2, ZC, -s * Math.PI / 2); a.renderOrder = 1;
    // tutacaq
    const hx = s * (W - .065); rod([hx, .93, Z0 - .72], [hx, .93, Z1 + .16], .019, C.trim);
    for (const z of [Z0 - .82, Z1 + .3]) rod([hx, .93, z], [s * W, .93, z], .009, C.trim);
    // ön dirəklər
    box(W - DW / 2, CH, .03, C.metal, s * (DW / 2 + (W - DW / 2) / 2), CH / 2, Z0 + .004, { r: .003, k: .5 });
  }
  box(DW, CH - DH, .03, C.metal, 0, (CH + DH) / 2, Z0 + .004, { r: .003, k: .5 });
  box(2 * W + .1, CH + .1, .06, C.dark, 0, CH / 2, Z1 - .045, { r: 0 });
  for (let i = 0; i < 3; i++) { const w = 2 * W / 3; box(w - .012, CH - .16, .022, C.wall, -W + w * (i + .5), CH / 2 + .03, Z1 - .004, { ox: 2.3 + i * .8, r: .003, k: 1.1 }); }
  box(2 * W, .1, .02, C.metal, 0, .052, Z1 + .003, { r: .003, k: .5 });
  plane(2 * W, CH, ao, 0, CH / 2, Z1 + .009).renderOrder = 1;
  rod([-W + .16, .93, Z1 + .065], [W - .16, .93, Z1 + .065], .019, C.trim); for (const x of [-.5, .5]) rod([x, .93, Z1 + .065], [x, .93, Z1], .009, C.trim);
  // güzgü
  const MW = 1.36, MH = .98, MY = 1.55; box(MW + .03, MH + .03, .012, C.trim, 0, MY, Z1 + .013, { r: .004 });
  plane(MW, MH, phys({ color: 0x9aa0a4, metalness: 1, roughness: .15 }), 0, MY, Z1 + .0195);
  const mr = mirror(MW, MH, 1000); mr.position.set(0, MY, Z1 + .0205);
  plaque(.62, 0, 2.19, Z1 + .012, 0, C.letters);
  // tavan
  box(2 * W + .1, .06, D + .1, ceil, 0, CH + .03, ZC, { r: 0 });
  box(1.36, .035, 1.26, C.metal, 0, CH - .035, ZC, { r: .01, k: .5, cast: false });
  { const a = .62, b = .57; for (const s of [-1, 1]) { box(.035, .006, 2 * b, led, s * a, CH - .0535, ZC, { r: 0, cast: false }); box(2 * a + .035, .006, .035, led, 0, CH - .0535, ZC + s * b, { r: 0, cast: false }); } }
  for (const x of [-.3, .3]) for (const z of [-.27, .27]) { const q = new THREE.Mesh(new THREE.CylinderGeometry(.036, .036, .006, 32), led); q.position.set(x, CH - .0545, ZC + z); scene.add(q); const r = new THREE.Mesh(new THREE.TorusGeometry(.041, .006, 12, 40), C.trim); r.rotation.x = Math.PI / 2; r.position.copy(q.position); scene.add(r); }
  // idarə paneli
  { const x = W - .012, z = Z0 - .32, R = -Math.PI / 2;
    box(.016, 1.3, .27, C.metal, x, 1.3, z, { r: .006, k: .4 }); box(.004, .2, .2, C.glass, x - .0085, 1.79, z, { r: .001 });
    plane(.17, .064, disp, x - .0112, 1.82, z, R);
    plaque(.18, x - .003, 1.725, z, R, C.letters);
    const n = ['9', '10', '7', '8', '5', '6', '3', '4', '1', '2']; n.forEach((t, i) => btn(t, x - .008, 1.58 - (i >> 1) * .075, z + (i % 2 ? .045 : -.045), R, C, t === '7'));
    btn('◄►', x - .008, 1.17, z - .045, R, C, false); btn('🔔︎', x - .008, 1.17, z + .045, R, C, false);
    for (let i = 0; i < 5; i++) for (let j = 0; j < 9; j++) { const q = new THREE.Mesh(new THREE.CircleGeometry(.0028, 10), C.dark); q.position.set(x - .0082, 1.0 - i * .012, z + (j - 4) * .012); q.rotation.y = R; scene.add(q); } }

  /* ---------- işıqlar ---------- */
  const cl1 = new THREE.PointLight(0xffffff, 11, 9, 1.6); cl1.position.set(0, 2.16, ZC); cl1.castShadow = true; cl1.shadow.mapSize.set(small ? 512 : 1024, small ? 512 : 1024); cl1.shadow.radius = 6; cl1.shadow.bias = -.002; cl1.shadow.normalBias = .02; cl1.shadow.camera.near = .05; scene.add(cl1);
  const spots = [[-1.9, 0], [1.9, 0], [0, 1]].map(([x, c]) => { const s = new THREE.SpotLight(0xffe2bd, c ? 60 : 85, 9, c ? .85 : .5, .9, 2); s.position.set(x, 3.0, c ? 2.6 : .75); s.target.position.set(x, 0, c ? .4 : .02); s.castShadow = !!c; s.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048); s.shadow.radius = 5; s.shadow.bias = -.0005; s.shadow.normalBias = .02; scene.add(s, s.target); return s; });

  /* ---------- yerli əksetmə xəritələri ---------- */
  const pm = new THREE.PMREMGenerator(renderer);
  const probes = [[L, 0, 1.45, 1.7, .85], [C, 0, 1.35, ZC, 1.25]].map(([z, x, y, k, i]) => { const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType }); const c = new THREE.CubeCamera(.05, 30, rt); c.position.set(x, y, k); scene.add(c); return { z, rt, c, i, env: null }; });
  function bake(n = 2) {
    const o = open; setDoors(.0);
    for (let k = 0; k < n; k++) for (const p of probes) { if (p.z === C) setDoors(0); else setDoors(1);
      p.c.update(renderer, scene); const e = pm.fromCubemap(p.rt.texture); for (const m of [...Object.values(p.z), ...(p.z === L ? [paintMat] : [ceil])]) { m.envMap = e.texture; m.envMapIntensity = p.i; m.needsUpdate = true; } p.env?.dispose(); p.env = e; }
    setDoors(o);
  }

  /* ---------- idarəetmə ---------- */
  let open = 0, goal = 0, dirty = 3, inside = false, view = 'out', tween = null, visible = true;
  function setDoors(k) { open = k; const e = k * k * (3 - 2 * k); doors[0].position.x = -e * .535; doors[1].position.x = e * .535; }
  const ctl = new OrbitControls(cam, canvas); ctl.enableDamping = true; ctl.enablePan = false; ctl.addEventListener('change', () => dirty = Math.max(dirty, 2));
  const VIEWS = { out: { p: [1.35, 1.5, 4.7], t: [-.12, 1.38, -.4], f: 38 }, in: { p: [-.52, 1.6, -.42], t: [-.4, 1.545, -.55], f: 72 }, cop: { p: [-.12, 1.5, -1.0], t: [.84, 1.42, -.6], f: 48 } };
  const wide = () => cam.aspect < .8 ? 1.42 : cam.aspect < 1.2 ? 1.15 : 1;
  function place(v) { const V = VIEWS[v], k = v === 'out' ? wide() : 1; const t = new THREE.Vector3(...V.t); return { p: new THREE.Vector3(...V.p).sub(t).multiplyScalar(k).add(t), t, f: V.f }; }
  function limits() {
    Object.assign(ctl, view === 'cop' ? { minDistance: .7, maxDistance: 1.3, minAzimuthAngle: -2.1, maxAzimuthAngle: -.75, minPolarAngle: 1.2, maxPolarAngle: 1.75, enableZoom: false, rotateSpeed: .4 } : inside ? { minDistance: .05, maxDistance: .25, minAzimuthAngle: -Infinity, maxAzimuthAngle: Infinity, minPolarAngle: 1.0, maxPolarAngle: 2.2, enableZoom: false, rotateSpeed: -.45 } : { minDistance: 2, maxDistance: 9, minAzimuthAngle: -.75, maxAzimuthAngle: .75, minPolarAngle: 1.15, maxPolarAngle: 1.62, enableZoom: false, rotateSpeed: .5 });
  }
  function go(v, ms = 2200) {
    view = v; inside = v !== 'out'; const a = { p: cam.position.clone(), t: ctl.target.clone(), f: cam.fov }, b = place(v); ctl.enabled = false; goal = 1;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) ms = 0;
    tween = { a, b, s: performance.now(), ms };
  }
  function size() { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 1.75)); renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); if (!inside && !tween) { const b = place('out'); cam.position.copy(b.p); ctl.target.copy(b.t); cam.fov = b.f; cam.updateProjectionMatrix(); } dirty = 3; }
  const ro = new ResizeObserver(size); ro.observe(canvas);
  const io = new IntersectionObserver(e => { visible = e[0].isIntersecting; dirty = 2; }); io.observe(canvas);
  let last = 0;
  function frame(t) {
    requestAnimationFrame(frame); if (!visible) return; const dt = Math.min(.05, (t - last) / 1000); last = t;
    if (open !== goal) { setDoors(goal > open ? Math.min(goal, open + dt / 2.2) : Math.max(goal, open - dt / 2.2)); dirty = 2; }
    if (tween) { const k = tween.ms ? cl((performance.now() - tween.s) / tween.ms) : 1, e = k * k * (3 - 2 * k), { a, b } = tween; cam.position.lerpVectors(a.p, b.p, e); ctl.target.lerpVectors(a.t, b.t, e); cam.fov = mix(a.f, b.f, e); cam.updateProjectionMatrix(); cam.lookAt(ctl.target); dirty = 2; if (k === 1) { tween = null; limits(); ctl.enabled = true; } }
    else ctl.update();
    if (dirty > 0) { dirty--; renderer.render(scene, cam); }
  }

  const cur = {};
  function apply(o) {
    Object.assign(cur, o);
    if (o.metal) for (const z of [L, C]) { const m = METAL[o.metal], c = new THREE.Color(m.color); if (z === C) c.lerp(new THREE.Color(0xdfe3ea), o.metal === 'gold' ? .32 : 0); z.metal.color.copy(c); z.metal.roughness = m.roughness; z.trim.color.copy(c); z.letters.color.set(o.metal === 'black' ? 0xd9d9dc : m.color); }
    for (const [k, m] of [['wall', C.wall], ['floor', C.floor], ['lobby', L.wall], ['floor', L.floor]]) if (o[k]) { const d = SURF[o[k]](); m.color.set(d.color); const { color, ...rest } = d; Object.assign(m, rest); m.needsUpdate = true; }
    if (o.light) { const warm = o.light === 'warm'; const c = new THREE.Color(warm ? 0xfff0da : 0xf4f7ff); cl1.color.copy(c); led.color.copy(c).multiplyScalar(11); ledLobby.color.copy(c).multiplyScalar(5); ring.color.copy(c).multiplyScalar(1.6); spots.forEach(s => s.color.copy(new THREE.Color(warm ? 0xffebd0 : 0xfff8f0))); }
    const bright = ['steel', 'whiteMarble'].includes(cur.wall) ? .5 : 1; cl1.intensity = 11 * bright * (cur.floor === 'whiteMarble' ? .85 : 1); probes[1].i = 1.25 * (bright < 1 ? .72 : 1);
    if (o.name) { label = o.name; nameTex.redraw(drawName); }
    bake(); dirty = 3;
  }
  // sayt nümunələri üçün hazır kadr
  function shot(look, view, w, h) {
    const keep = { ...cur }, st = { p: cam.position.clone(), q: cam.quaternion.clone(), f: cam.fov, a: cam.aspect, o: open };
    apply(look); setDoors(view === 'closed' ? 0 : 1); renderer.setPixelRatio(1); renderer.setSize(w, h, false); cam.aspect = w / h; const b = place(view === 'closed' ? 'out' : view); cam.position.copy(b.p); cam.fov = b.f; cam.lookAt(b.t); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    renderer.render(scene, cam); const url = canvas.toDataURL('image/jpeg', .88);
    apply(keep); setDoors(st.o); cam.position.copy(st.p); cam.quaternion.copy(st.q); cam.fov = st.f; size(); renderer.render(scene, cam); return url;
  }
  size(); limits(); apply({ metal: 'gold', wall: 'walnut', floor: 'blackMarble', lobby: 'noir', light: 'warm' }); goal = 1; onStep(1); requestAnimationFrame(frame);
  return { apply, go, shot, toggle() { goal = goal ? 0 : 1; return goal; }, get inside() { return inside; } };
}
