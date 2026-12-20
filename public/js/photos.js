// Photos for notes and groups: scaled down on the device, stored as their own
// items (type "photo", parent = note or group) so edits to the note stay small.
import * as db from './db.js';
import { h, icon, toast, fill, haptic } from './ui.js';

const MAX = 1600;
async function compress(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  const img = bmp || await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  const w0 = img.width, h0 = img.height;
  for (const [max, q] of [[MAX, .82], [1280, .75], [1000, .7]]) {
    const s = Math.min(1, max / Math.max(w0, h0));
    const c = document.createElement('canvas');
    c.width = Math.round(w0 * s); c.height = Math.round(h0 * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const src = c.toDataURL('image/jpeg', q);
    if (src.length < 480e3 || max === 1000) return { src, w: c.width, h: c.height };
  }
}

export function pickPhotos(parent) {
  const inp = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true });
  inp.addEventListener('change', async () => {
    const files = [...inp.files].slice(0, 12);
    inp.remove();
    if (!files.length) return;
    let n = 0;
    for (const f of files) {
      try { const p = await compress(f); db.create('photo', parent, { data: p }); n++; } catch { /* unreadable file */ }
    }
    if (n) { haptic(8); toast(n === 1 ? 'Foto hinzugefügt' : `${n} Fotos hinzugefügt`); } else toast('Bild konnte nicht gelesen werden');
  });
  document.body.append(inp);
  inp.click();
}

export function photosSection(parent) {
  const grid = h('div', { class: 'photo-grid' });
  const el = h('section', { class: 'photos' }, grid);
  let sig = null; // null, so the first refresh also hides an empty section
  const refresh = () => {
    const ps = db.photos(parent);
    const nsig = ps.map(p => p.id).join();
    if (nsig === sig) return; sig = nsig;
    el.hidden = !ps.length;
    fill(grid, ps.map((p, i) => h('button', { class: 'photo-thumb', 'data-key': p.id, 'aria-label': 'Foto öffnen', onclick: () => viewer(parent, i) },
      h('img', { src: p.data.src, alt: '', loading: 'lazy', decoding: 'async' }))),
    h('button', { class: 'photo-add', 'aria-label': 'Foto hinzufügen', onclick: () => pickPhotos(parent) }, icon('plus', 20)));
  };
  refresh();
  el.refresh = refresh;
  return el;
}

function viewer(parent, start) {
  let ps = db.photos(parent), i = start;
  const img = h('img', { class: 'pv-img', alt: '' });
  const count = h('span', { class: 'pv-count' });
  const show = () => { if (!ps.length) return close(); i = (i + ps.length) % ps.length; img.src = ps[i].data.src; count.textContent = ps.length > 1 ? `${i + 1} / ${ps.length}` : ''; };
  const close = () => { wrap.classList.remove('in'); removeEventListener('keydown', key, true); setTimeout(() => wrap.remove(), 220); };
  const del = () => {
    const p = ps[i];
    const ids = db.remove(p.id);
    toast('Foto gelöscht', { label: 'Rückgängig', run: () => db.restore(ids) });
    ps = db.photos(parent); show();
  };
  const key = e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); }
    else if (e.key === 'ArrowRight') { i++; show(); } else if (e.key === 'ArrowLeft') { i--; show(); }
  };
  const btn = (ic, label, fn) => h('button', { class: 'pv-btn', 'aria-label': label, title: label, onclick: e => { e.stopPropagation(); fn(); } }, icon(ic, 20));
  const wrap = h('div', { class: 'pv', onclick: e => { if (e.target === wrap) close(); } },
    h('div', { class: 'pv-bar' }, count, h('span', { class: 'grow' }),
      btn('download', 'Speichern', () => { const a = h('a', { href: ps[i].data.src, download: `hive-foto-${i + 1}.jpg` }); a.click(); }),
      btn('trash', 'Löschen', del), btn('x', 'Schließen', close)),
    img);
  let x0 = null;
  wrap.addEventListener('pointerdown', e => { x0 = e.clientX; });
  wrap.addEventListener('pointerup', e => { if (x0 == null) return; const dx = e.clientX - x0; x0 = null; if (Math.abs(dx) > 50 && ps.length > 1) { i += dx < 0 ? 1 : -1; show(); } });
  document.body.append(wrap);
  addEventListener('keydown', key, true);
  show();
  requestAnimationFrame(() => wrap.classList.add('in'));
}
