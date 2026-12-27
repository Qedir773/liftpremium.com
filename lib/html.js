// Şablonlarda istifadə olunan kiçik HTML parçaları
import { esc } from './util.js';
import { q } from './db.js';
const P = {
  wa: '<path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15L2 22l5.2-1.3A10 10 0 1 0 12 2zm5 13.7c-.3.7-1.3 1.200-1.900 1.200-1.600 0-6.600-2.200-7.900-6.800-.2-1 .3-2 1-2.500.5-.4 1.200-.2 1.400.3l.7 1.700c.2.5-.6 1.200-.7 1.500.7 1.500 2 2.600 3.400 3.200.4-.2 1-1.300 1.500-1.100l1.900.9c.5.3.8.9.6 1.600z"/>',
  mail: '<path d="M3 5h18v14H3z M3 6l9 7 9-7"/>', phone: '<path d="M5 3h4l2 5-2.500 2a12 12 0 0 0 5.500 5.500L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>', x: '<path d="M5 5l14 14M19 5L5 19"/>', arrow: '<path d="M4 12h16M14 6l6 6-6 6"/>', list: '<path d="M5 4h14v17H5z M9 9h6M9 13h6M9 17h3"/>', cube: '<path d="M12 2l9 5v10l-9 5-9-5V7z M3 7l9 5 9-5M12 12v10"/>', play: '<path fill="currentColor" d="M7 4l13 8-13 8z"/>', prev: '<path d="M15 5l-7 7 7 7"/>', next: '<path d="M9 5l7 7-7 7"/>',
  instagram: '<path d="M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4z M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M17.500 6.500v.01"/>', facebook: '<path fill="currentColor" stroke="none" d="M14 22v-8h3l.5-4H14V7.500c0-1 .5-1.500 1.600-1.500H18V2.200C17.500 2.100 16.300 2 15 2c-3 0-5 1.800-5 5v3H7v4h3v8z"/>', tiktok: '<path d="M14 3v12a4 4 0 1 1-4-4M14 3c0 3 2 5 5.500 5"/>', youtube: '<path d="M3 6h18v12H3z M10 9l5 3-5 3z"/>', linkedin: '<path d="M4 9v11M4 4v.01M9 20V9M9 13c0-5 10-5 10 1v6"/>',
  plan: '<path d="M4 20L20 4M4 20h16V4M13 20v-3M16.500 20v-2"/>', tool: '<path d="M4 3h16v18H4z M12 3v18M7.500 11v3M16.500 11v3"/>', check: '<path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M8 12l3 3 5-6"/>', fix: '<path d="M15 4a5 5 0 0 0-5 6.500L3.500 17 7 20.500 13.500 14A5 5 0 0 0 20 8l-3 2.500L14 8z"/>', up: '<path d="M6 21V9M12 21V3M18 21v-8M9 6l3-3 3 3"/>',
};
export const ICONS = ['plan', 'tool', 'check', 'fix', 'up', 'phone', 'cube', 'list'];
export const icon = n => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || P.check}</svg>`;
export function logo(s) {
  if (s.logo) return `<img class="logo-img" src="${esc(s.logo)}" alt="${esc(s.brand)}">`;
  const w = s.brand.trim().split(/\s+/), b = w.length > 1 ? w.pop() : '';
  return `<span class="logo"><svg viewBox="0 0 64 64" aria-hidden="true"><path fill="currentColor" d="M6 6h24v13L15 36h11v22H6z"/><path class="g" d="M58 6H34v13l15 17H38v22h20z"/></svg><span><b>${esc(w.join(' '))}</b>${b ? `<small>${esc(b)}</small>` : ''}</span></span>`;
}
export function pic(u, alt = '', { sizes = '100vw', eager = false, cls = '' } = {}) {
  if (!u) return '<span class="noimg"></span>';
  const m = q('SELECT * FROM media WHERE url = ?').get(u) || {};
  return `<img${cls ? ` class="${cls}"` : ''} src="${esc(m.thumb && !eager ? m.thumb : u)}"${m.thumb && m.w ? ` srcset="${esc(m.thumb)} 640w, ${esc(u)} ${m.w}w" sizes="${sizes}"` : ''}${m.w ? ` width="${m.w}" height="${m.h}"` : ''} alt="${esc(alt)}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async">`;
}
