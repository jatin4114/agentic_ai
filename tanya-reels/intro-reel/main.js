// Tanya — intro reel. Pop Art screen-print, 1080×1920, 24 fps. One timeline (timeline.json); render(t) is pure.
// ?nosubs=1 hides the subtitle slip (poster frames).
import { createPop, T, rectPts, ellipsePts, dens } from './engine/pop.js';
import * as I from './icons.js';
import { clamp, lerp, seg, ss, eio, eo, ei, hash } from '/core/lib.js';

const W = 1080, H = 1920;
const pop = createPop(document.getElementById('c'), { W, H });
const Q = new URLSearchParams(location.search);
const TL = await (await fetch('timeline.json')).json();
await Promise.all(['40px Anton', '40px Archivo'].map(f => document.fonts.load(f)));
window.DUR = TL.dur;
const h2 = (i, j, k = 0) => hash(i * 17.13 + j * 91.7 + k * 7.31);

// The subject zone sits between screen y 330 and 1300 (Instagram UI covers the top and bottom).
// camAt puts page point (cx, cy) at the centre of that zone.
const ZONE = 815;
const camAt = (cx, cy, zoom = 1, rot = 0) => ({ x: cx, y: cy + (H / 2 - ZONE) / zoom, zoom, rot });
const lz = (a, b, p) => Math.exp(lerp(Math.log(a), Math.log(b), p));   // logarithmic zoom

// ---------------------------------------------------------------- events (sound) ----
const EV = [];
const ev = (t, type, o = {}) => EV.push({ t: +t.toFixed(3), type, ...o });

// ---------------------------------------------------------------- helpers ----
const screen = (fn) => { pop.save(); [pop.P, pop.L, pop.S].forEach(c => c.setTransform(1, 0, 0, 1, 0, 0)); fn(); pop.restore(); };
function frame(cam, draw, sx = 1) {
  pop.begin(cam, { desk: null });
  if (sx < 1) {                                       // a card turn: the whole print on a red table, squeezed in X
    screen(() => pop.fill(rectPts(-20, -20, W + 40, H + 40), T.red));
    pop.save();
    const s = Math.max(.02, sx);
    [pop.P, pop.L, pop.S].forEach(c => { c.setTransform(1, 0, 0, 1, 0, 0); c.beginPath(); c.rect(W / 2 - W / 2 * s, 0, W * s, H); c.clip(); });
    const M = new DOMMatrix().translate(W / 2, H / 2).scale(s, 1).translate(-W / 2, -H / 2);
    [pop.P, pop.L, pop.S].forEach(c => c.setTransform(M.multiply(new DOMMatrix().translate(W / 2, H / 2).rotate(cam.rot * 180 / Math.PI).scale(cam.zoom).translate(-cam.x, -cam.y))));
    draw();
    screen(() => pop.outline(rectPts(W / 2 - W / 2 * s, 0, W * s, H), 10, { closed: true }));
    pop.restore();
  } else draw();
}
const flipX = (t, t0, d = .3) => { const p = seg(t, t0, t0 + d); return { p, sx: Math.abs(Math.cos(p * Math.PI)), second: p >= .5 }; };
// sunburst: every other ray gets extra ink
function rays(cx, cy, n, R, ink, rot = 0) {
  for (let k = 0; k < n; k += 2) {
    const a0 = rot + k / n * Math.PI * 2, a1 = rot + (k + 1) / n * Math.PI * 2;
    pop.over([[cx, cy], [cx + Math.cos(a0) * R, cy + Math.sin(a0) * R], [cx + Math.cos(a1) * R, cy + Math.sin(a1) * R]], ink);
  }
}
// a headline printed in: colour lands from an offset, then the black key snaps on
function printType(str, x, y, o, p) {
  if (p <= 0) return;
  const e = eo(seg(p, 0, .7));
  const dx = (o.fromX ?? 70) * (1 - e), dy = (o.fromY ?? -34) * (1 - e);
  const base = { size: o.size, font: o.font || 'Anton', align: o.align || 'center', letter: o.letter, rot: o.rot || 0, lh: o.lh };
  if (o.drop) pop.text(str, x + o.drop[0] - dx * .6, y + o.drop[1] - dy * .6, { ...base, fill: o.dropInk || T.blue });
  pop.text(str, x + dx, y + dy, { ...base, fill: o.ink || T.red });
  if (p > .45) pop.text(str, x, y, { ...base, outline: o.outline ?? Math.max(3, o.size * .04), spot: 'rgba(0,0,0,0)', read: o.read || ('type:' + str) });
}
// a stamped print: scales from 1.14 to 1 with its plates sliding into register
function stamped(p, x, y, fn) {
  if (p <= 0) return;
  pop.save(); pop.translate(x, y); pop.scale(1 + .14 * (1 - eo(p))); fn(1 - eo(p)); pop.restore();
}
// paper label slip (screen space): lines [{s, size, font, ink}]
function label(x, y, lines, p, o = {}) {
  if (p <= 0) return;
  const padX = o.padX ?? 30, padY = o.padY ?? 20, gap = o.gap ?? 8;
  const ws = lines.map(l => pop.measure(l.s, { size: l.size, font: l.font || 'Anton' }));
  const w = Math.max(...ws) + padX * 2, h = lines.reduce((a, l) => a + l.size * (l.lh ?? 1.12), 0) + gap * (lines.length - 1) + padY * 2;
  const e = eo(seg(p, 0, .55)), k = seg(p, .25, 1);
  const ax = o.align === 'center' ? x - w / 2 : x;
  pop.save(); pop.translate(ax + w / 2, y + h / 2); pop.rotate(o.rot || 0); pop.translate(-(ax + w / 2), -(y + h / 2));
  const off = o.shadow ?? 12;
  pop.fill(rectPts(ax + off + (1 - e) * -60, y + off + (1 - e) * 26, w, h), o.shadowInk || T.red);
  pop.fill(rectPts(ax + (1 - e) * 44, y - (1 - e) * 22, w, h), o.bg || T.white);
  if (p > .2) pop.outline(rectPts(ax, y, w, h), o.lw ?? 5, { closed: true });
  let yy = y + padY;
  lines.forEach((l, n) => {
    const lh = l.size * (l.lh ?? 1.12);
    const lx = o.align === 'center' ? ax + w / 2 : ax + padX;
    if (k > 0) {
      const ke = eo(seg(k, n * .12, n * .12 + .5));
      pop.text(l.s, lx + (1 - ke) * 22, yy + lh / 2 + 1, { size: l.size, font: l.font || 'Anton', align: o.align === 'center' ? 'center' : 'left', read: 'label:' + l.s, ...(l.ink ? { fill: l.ink, outline: Math.max(2, l.size * .035) } : {}) });
    }
    yy += lh + gap;
  });
  pop.restore();
}
const exitX = (t, t1) => t > t1 ? -ei(seg(t, t1, t1 + .35)) * 1100 : 0;

// ---------------------------------------------------------------- subtitles ----
function subtitle(t) {
  const S = TL.subs.find(s => t >= s.t0 && t < s.t1); if (!S) return;
  const p = seg(t, S.t0, S.t0 + .12);
  const lines = S.text.split('\n');
  let size = 42;
  const mw = () => Math.max(...lines.map(l => pop.measure(l, { size, font: 'Archivo' })));
  while (mw() > 820 && size > 30) size -= 1;
  const lh = size * 1.28, w = mw() + 56, h = lh * lines.length + 30;
  const cx = 525, cy = 1430, x = cx - w / 2, y = cy - h / 2;
  pop.fill(rectPts(x + 9, y + 9, w, h), T.blue);
  pop.fill(rectPts(x, y, w, h), T.white);
  pop.outline(rectPts(x, y, w, h), 4, { closed: true });
  lines.forEach((l, k) => pop.text(l, cx, y + 15 + lh * (k + .5) + (1 - p) * 6, { size, font: 'Archivo' }));
}

// ---------------------------------------------------------------- overlay labels (screen space) ----
const lab = (t, t0, t1) => t < t0 || t > t1 + .36 ? 0 : seg(t, t0, t0 + .5);
function overlay(t) {
  label(56 + exitX(t, 3.55), 214, [{ s: 'ADVOCATE TANYA', size: 100, ink: T.red }, { s: 'WELCOME TO MY PAGE', size: 38, font: 'Archivo' }], lab(t, 1.0, 3.55), { rot: -.03 });
  label(56, 214, [{ s: 'ADVOCATE TANYA', size: 100, ink: T.red }, { s: 'LAW · LEARNING · CAREERS', size: 36, font: 'Archivo' }], lab(t, 57.95, 99), { rot: -.03, shadowInk: T.blue });
}
ev(1.0, 'print'); ev(57.95, 'print', { v: .8 });

// ================================================================ SHOT A · HEY! (0 – 3.5) ====
const A_HEY = .5, A_EVERY = .78, A_DIVE = 3.2;
function heyPoster(t) {
  pop.fill(rectPts(-1400, -2400, 2800, 4800), T.yellow);
  rays(0, -150, 36, 3200, { b: .38 }, t * .05);
  pop.fill(ellipsePts(0, -150, 400, 400, 90), T.white);
  pop.outline(ellipsePts(0, -150, 400, 400, 90), 10, { closed: true });
  pop.line(ellipsePts(0, -150, 430, 430, 90), 5, { taper: 0, closed: true });
  stamped(seg(t, A_HEY, A_HEY + .16), 0, -220, (m) => {
    pop.text('HEY!', 10 + 16 + m * 60, 6 + 16 - m * 30, { size: 360, font: 'Anton', fill: T.blue });
    pop.text('HEY!', 10 + m * 60, 6 - m * 30, { size: 360, font: 'Anton', fill: T.red });
    pop.text('HEY!', 10, 6, { size: 360, font: 'Anton', outline: 13, spot: 'rgba(0,0,0,0)', read: 'type:HEY!' });
  });
  printType('EVERYONE!', 0, 70, { size: 140, ink: T.blue, drop: [8, 8], dropInk: T.yellow, fromX: -80 }, seg(t, A_EVERY, A_EVERY + .45));
}
function shotA(t, sx = 1) {
  const d = seg(t, A_DIVE, 3.5);
  const z = t < A_DIVE ? lerp(1, 1.06, ss(seg(t, 0, A_DIVE))) * (1 + .04 * (1 - eo(seg(t, A_HEY, A_HEY + .25))) * (t > A_HEY ? 1 : 0)) : lz(1.06, 9, ei(d));
  const cam = camAt(0, lerp(-150, -60, eio(d)), z, lerp(-.02, 0, ss(seg(t, 0, A_DIVE))));
  frame(cam, () => heyPoster(t), sx);
}
ev(A_HEY, 'stampbig'); ev(A_EVERY, 'print', { v: .8 }); ev(A_DIVE, 'dive', { d: .3 });

// ================================================================ SHOT B · WHO (3.5 – 13.0) ====
const B0 = 3.5, B_STAMP = [4.0, 5.5, 7.5], B_PULL = 9.4, B_PULLE = 10.9, B_RIGHT = 10.6, B_FLIP = 12.85;
const TW = 920, TH = 300, TGX = 980, TGY = 330;
const KINDS = [
  { ground: T.yellow, text: 'LAW\nSTUDENT', ink: T.red, drop: T.blue, icon: I.books },
  { ground: T.red, text: 'RECENT\nGRADUATE', ink: T.yellow, drop: T.blue, icon: I.gradCap },
  { ground: T.blue, text: 'FUTURE\nLAWYER', ink: T.yellow, drop: T.red, icon: I.briefcase },
];
const kindOf = j => ((j + 1) % 3 + 3) % 3;
function whoTile(i, j, appear = 1, read = false) {
  if (appear <= 0) return;
  const K = KINDS[kindOf(j)];
  const mis = [(h2(i, j, 1) - .5) * 12, (h2(i, j, 2) - .5) * 9];
  const m = 1 - eo(appear), big = m * 50;
  pop.save(); pop.translate(i * TGX, j * TGY); pop.scale(1 + .12 * m);
  pop.fill(rectPts(-TW / 2, -TH / 2, TW, TH), K.ground);
  pop.save(); pop.translate(mis[0] + big, mis[1] - big * .5);
  pop.fill(ellipsePts(-300, 0, 128, 128, 60), T.white);
  pop.restore();
  pop.outline(ellipsePts(-300, 0, 128, 128, 60), 6, { closed: true });
  pop.save(); pop.translate(-300, 8); pop.scale(.5); K.icon(pop); pop.restore();
  const tx = -140, opt = { size: 112, font: 'Anton', align: 'left', lh: .98 };
  pop.text(K.text, tx + 9 + mis[0] * .4, 9 + mis[1] * .4, { ...opt, fill: K.drop });
  pop.text(K.text, tx + big, -big * .6, { ...opt, fill: K.ink });
  pop.text(K.text, tx, 0, { ...opt, outline: 4.5, spot: 'rgba(0,0,0,0)', ...(read ? { read: 'who:' + K.text } : {}) });
  pop.outline(rectPts(-TW / 2, -TH / 2, TW, TH), 7, { closed: true });
  pop.restore();
}
// copies: rings around the first three, accelerating like a press finding its rhythm
const ORDER = [];
for (let j = -11; j <= 11; j++) for (let i = -2; i <= 2; i++) if (!(i === 0 && j >= -1 && j <= 1)) ORDER.push([i, j]);
ORDER.sort((a, b) => (Math.hypot(a[0] * 3, a[1]) - Math.hypot(b[0] * 3, b[1])) || (a[1] - b[1]));
const STAMP = new Map();
ORDER.forEach(([i, j], n) => {
  const ta = B_PULL + .15 + 1.35 * Math.pow((n + 1) / ORDER.length, .55);
  STAMP.set(i + ',' + j, ta);
  if (n < 10 || n % 4 === 0) ev(ta, 'stamp', { pan: clamp(i / 2, -1, 1) * .6, v: n < 6 ? .9 : .5 });
});
function shotB(t, sx = 1) {
  const pu = eio(seg(t, B_PULL, B_PULLE));
  const z = lerp(1.0, 1.03, ss(seg(t, B0, B_PULL))) ;
  const cam = camAt(0, lerp(-10, 0, ss(seg(t, B0, B_PULL))), t < B_PULL ? z : lz(1.03, .3, pu), lerp(0, -.04, pu));
  frame(cam, () => {
    pop.fill(rectPts(-4000, -5000, 8000, 10000), T.white);
    // the empty frames waiting for their prints
    for (let j = -1; j <= 1; j++) if (t < B_STAMP[j + 1]) {
      pop.over(rectPts(-TW / 2, j * TGY - TH / 2, TW, TH), { b: .12 });
      pop.outline(rectPts(-TW / 2, j * TGY - TH / 2, TW, TH), 4, { closed: true });
    }
    for (const [i, j] of ORDER) { const ta = STAMP.get(i + ',' + j); if (t >= ta) whoTile(i, j, seg(t, ta, ta + .14)); }
    for (let j = -1; j <= 1; j++) whoTile(0, j, seg(t, B_STAMP[j + 1], B_STAMP[j + 1] + .16), true);
  }, sx);
  // RIGHT PLACE! — a big stamp over the wall
  const sp = seg(t, B_RIGHT, B_RIGHT + .16);
  if (sp > 0) screen(() => {
    pop.save(); pop.translate(530, 780); pop.rotate(-.07); pop.scale(1 + .5 * (1 - eo(sp)));
    pop.fill(rectPts(-400 + 16, -150 + 16, 800, 300), T.blue);
    pop.fill(rectPts(-400, -150, 800, 300), T.yellow);
    pop.outline(rectPts(-400, -150, 800, 300), 9, { closed: true });
    pop.outline(rectPts(-378, -128, 756, 256), 4, { closed: true });
    pop.text('RIGHT PLACE!', 8, 8, { size: 170, font: 'Anton', fill: T.blue });
    pop.text('RIGHT PLACE!', 0, 0, { size: 170, font: 'Anton', fill: T.red, outline: 6, read: 'stamp:RIGHT PLACE!' });
    pop.restore();
  });
}
B_STAMP.forEach((t, k) => ev(t, 'stamp', { v: 1.1, pan: 0, note: k }));
ev(B_PULL, 'pull', { d: 1.5 }); ev(B_RIGHT, 'stampbig');

// ================================================================ SHOT C · FOUR PROMISES (13.0 – 18.0) ====
const C0 = 13.0, C_STAMP = [13.5, 14.25, 15.0, 15.75], C_PUSH = 17.45, C_END = 18.0;
const PROM = [
  { x: -245, y: -245, ground: T.yellow, word: 'LAW', icon: I.scales, wInk: T.red },
  { x: 245, y: -245, ground: T.red, word: 'LEARNING', icon: I.openBook, wInk: T.yellow },
  { x: -245, y: 245, ground: T.blue, word: 'OPPORTUNITIES', icon: I.key, wInk: T.yellow },
  { x: 245, y: 245, ground: T.green, word: 'GROWTH', icon: (p) => I.growth(p, 1), wInk: T.yellow },
];
const PS = 470;
function shotC(t, sx = 1) {
  const pp = ei(seg(t, C_PUSH, C_END));
  const G = PROM[3];
  const cam = t < C_PUSH ? camAt(0, 0, lerp(.98, 1.05, ss(seg(t, C0, C_PUSH))), lerp(.015, -.01, ss(seg(t, C0, C_PUSH))))
    : { ...camAt(lerp(0, G.x, eio(pp)), lerp(0, G.y - 40, eio(pp)), lz(1.05, 7, pp)), rot: -.01 };
  if (t >= C_PUSH) cam.y = lerp(cam.y, G.y - 40, eio(pp));
  frame(cam, () => {
    pop.fill(rectPts(-3000, -3000, 6000, 6000), T.white);
    PROM.forEach((P, k) => {
      const p = seg(t, C_STAMP[k], C_STAMP[k] + .16);
      if (p <= 0) { pop.over(rectPts(P.x - PS / 2, P.y - PS / 2, PS, PS), { r: .1 }); pop.outline(rectPts(P.x - PS / 2, P.y - PS / 2, PS, PS), 4, { closed: true }); return; }
      stamped(p, P.x, P.y, (m) => {
        pop.fill(rectPts(-PS / 2, -PS / 2, PS, PS), P.ground);
        rays(0, -40, 20, 400, k === 2 ? { y: .3 } : { b: .25 }, t * .1 * (k % 2 ? 1 : -1));
        pop.save(); pop.translate(m * 40, -m * 20); pop.fill(ellipsePts(0, -40, 168, 168, 64), T.white); pop.restore();
        pop.outline(ellipsePts(0, -40, 168, 168, 64), 6, { closed: true });
        pop.save(); pop.translate(0, -40); pop.scale(.68); P.icon(pop); pop.restore();
        const ws = P.word.length > 9 ? 66 : 84;
        pop.text(P.word, 6, 190 + 6, { size: ws, font: 'Anton', fill: k === 1 ? T.blue : T.red });
        pop.text(P.word, m * 40, 190, { size: ws, font: 'Anton', fill: P.wInk });
        pop.text(P.word, 0, 190, { size: ws, font: 'Anton', outline: 4, spot: 'rgba(0,0,0,0)', read: 'prom:' + P.word });
        pop.outline(rectPts(-PS / 2, -PS / 2, PS, PS), 7, { closed: true });
      });
    });
  }, sx);
}
C_STAMP.forEach((t, k) => ev(t, 'stamp', { v: 1, pan: [-.4, .4, -.4, .4][k], stab: k }));
ev(C_PUSH, 'dive', { d: .55 });

// ================================================================ SHOT D · WHAT YOU'LL FIND (18.0 – 32.2) ====
const D0 = 18.0, D_FLIP = [21.45, 24.0, 26.45, 29.15], D_END = 32.2;
const CARDS = [
  { ground: T.yellow, ray: { r: .35 }, title: 'ALL AREAS\nOF LAW', tInk: T.red, icon: I.gavel },
  { ground: T.red, ray: { y: .45 }, title: 'LEGAL\nUPDATES', tInk: T.blue, icon: I.newspaper },
  { ground: T.blue, ray: { y: .35 }, title: 'INTERNSHIPS', tInk: T.red, icon: I.badge },
  { ground: T.green, ray: { r: .3 }, title: 'GOVT\nINTERNSHIPS', tInk: T.blue, icon: (p) => I.building(p, { flag: T.red }) },
  { ground: T.orange, ray: { b: .35 }, title: 'PRACTICAL\nEXPOSURE', tInk: T.blue, icon: I.pen },
];
const CS = 880;
function card(k, t) {
  const C = CARDS[k];
  pop.fill(rectPts(-3000, -3000, 6000, 6000), T.white);
  pop.fill(rectPts(-CS / 2, -CS / 2, CS, CS), C.ground);
  rays(0, -110, 28, 900, C.ray, t * .06 * (k % 2 ? 1 : -1));
  pop.fill(ellipsePts(0, -110, 270, 270, 80), T.white);
  pop.outline(ellipsePts(0, -110, 270, 270, 80), 8, { closed: true });
  pop.save(); pop.translate(0, -110); pop.scale(.88); C.icon(pop); pop.restore();
  // title band
  pop.fill(rectPts(-CS / 2 + 40 + 12, 205 + 12, CS - 80, 190), C.tInk);
  pop.fill(rectPts(-CS / 2 + 40, 205, CS - 80, 190), T.white);
  pop.outline(rectPts(-CS / 2 + 40, 205, CS - 80, 190), 6, { closed: true });
  const two = C.title.includes('\n');
  pop.text(C.title, 0, 300, { size: two ? 82 : 110, font: 'Anton', fill: C.tInk, lh: .98 });
  pop.text(C.title, 0, 300, { size: two ? 82 : 110, font: 'Anton', outline: 3.5, spot: 'rgba(0,0,0,0)', lh: .98, read: 'card:' + C.title });
  pop.outline(rectPts(-CS / 2, -CS / 2, CS, CS), 9, { closed: true });
  // a page-number tab: 1/5 …
  pop.fill(ellipsePts(CS / 2 - 40, -CS / 2 + 40, 56, 56, 30), T.white);
  pop.outline(ellipsePts(CS / 2 - 40, -CS / 2 + 40, 56, 56, 30), 6, { closed: true });
  pop.text(String(k + 1), CS / 2 - 40, -CS / 2 + 42, { size: 66, font: 'Anton', fill: T.red, outline: 3 });
}
function shotD(t, sx = 1) {
  let k = 0; for (let n = 0; n < D_FLIP.length; n++) if (t >= D_FLIP[n] + .15) k = n + 1;
  const tk = k === 0 ? D0 : D_FLIP[k - 1] + .15, tn = k < D_FLIP.length ? D_FLIP[k] : D_END;
  const pr = seg(t, tk, tn);
  let z = lerp(.97, 1.05, ss(pr)), rot = (k % 2 ? 1 : -1) * lerp(.02, -.005, ss(pr));
  if (t < D0 + .6) z = lz(6, .97, eo(seg(t, D0, D0 + .6)));   // arriving out of the dots
  const f = D_FLIP.findIndex(x => t >= x && t < x + .3);
  if (f >= 0) { const F = flipX(t, D_FLIP[f]); frame(camAt(0, 0, z, rot), () => card(F.second ? f + 1 : f, t), F.sx); return; }
  frame(camAt(0, 0, z, rot), () => card(k, t), sx);
}
ev(D0, 'pull', { d: .6 });
D_FLIP.forEach((t, k) => ev(t, 'flip', { v: 1.1, note: k + 1 }));
ev(D0 + .5, 'note', { note: 0 });

// ================================================================ SHOT E · THE CLIMB (32.2 – 44.8) ====
const E0 = 32.2, E_FLIP = 32.05;
const STEPS = [
  { x: -190, y: -700, ink: T.red, top: { r: .5 }, text: 'CORPORATE WORLD', icon: I.towers, t: 33.9 },
  { x: 190, y: -1300, ink: T.blue, top: { b: .5 }, text: 'INTERVIEWS', icon: I.tie, t: 35.6 },
  { x: -190, y: -1900, ink: T.yellow, top: { y: .5 }, text: 'YOUR CV', icon: I.cvDoc, t: 37.1 },
  { x: 190, y: -2500, ink: T.green, top: { y: .5, b: .3 }, text: 'CORPORATE LAW', icon: I.contract, t: 38.6 },
];
const E_PULL = 39.9, E_PULLE = 41.3, E_SCHOOL = 41.4, E_STAR = 42.45, STAR_Y = -3150;
const PATH = [[0, -60], [-60, -300], [-190, -560], [-40, -900], [190, -1160], [40, -1500], [-190, -1760], [-40, -2100], [190, -2360], [120, -2750], [0, -3000]];
const catmull = (P, n = 14) => { const o = []; for (let i = 0; i < P.length - 1; i++) { const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)]; for (let k = 0; k < n; k++) { const u = k / n, u2 = u * u, u3 = u2 * u; o.push([0, 1].map(c => .5 * (2 * p1[c] + (-p0[c] + p2[c]) * u + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * u2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * u3))); } } o.push(P[P.length - 1]); return o; };
const ROAD = catmull(PATH);
const CRANE = [[E0, -200], [33.5, -200], [33.9, -820], [35.25, -820], [35.6, -1420], [36.75, -1420], [37.1, -2020], [38.25, -2020], [38.6, -2620], [E_PULL, -2620]];
function craneY(t) {
  for (let i = 0; i < CRANE.length - 1; i++) { const [a, ya] = CRANE[i], [b, yb] = CRANE[i + 1]; if (t <= b) return lerp(ya, yb, eio(seg(t, a, b))); }
  return CRANE[CRANE.length - 1][1];
}
function stepBlock(S, p) {
  stamped(p, S.x, S.y, (m) => {
    // block with a top face
    pop.fill([[-260, 0], [260, 0], [230, -50], [-290, -50]], S.top); pop.outline([[-260, 0], [260, 0], [230, -50], [-290, -50]], 6, { closed: true });
    pop.fill(rectPts(-260, 0, 520, 120), S.ink); pop.outline(rectPts(-260, 0, 520, 120), 7, { closed: true });
    const ink = S.ink === T.yellow ? T.red : T.white;
    pop.text(S.text, m * 30, 62, { size: S.text.length > 10 ? 62 : 78, font: 'Anton', fill: ink });
    pop.text(S.text, 0, 62, { size: S.text.length > 10 ? 62 : 78, font: 'Anton', outline: 3.5, spot: 'rgba(0,0,0,0)', read: 'step:' + S.text });
    pop.save(); pop.translate(0, -210); pop.scale(.62); S.icon(pop); pop.restore();
  });
}
function shotE(t, sx = 1) {
  const pu = eio(seg(t, E_PULL, E_PULLE));
  const zc = lz(1, .32, pu), cy = lerp(craneY(t), -1544, pu);
  const z = zc * (1 + .05 * ss(seg(t, E_PULLE, 44.8)));
  const cam = camAt(lerp(0, -10, pu), cy, z, lerp(.01, 0, pu));
  frame(cam, () => {
    // the tall print: blue sky in dots that thin out toward the top, a sunburst behind the star
    pop.fill(rectPts(-4000, -9000, 8000, 9500), { b: .12, y: .25 });
    for (let k = 0; k < 14; k++) { const y0 = -3900 + k * 300; pop.fill(rectPts(-4000, y0, 8000, 302), { b: lerp(.12, .38, k / 13), y: k < 4 ? .25 - k * .06 : 0 }); }
    pop.save(); rays(0, STAR_Y, 40, 1600, { y: .6 }, t * .04); pop.restore();
    pop.fill(rectPts(-4000, 190, 8000, 8000), T.green); pop.line([[-4000, 190], [4000, 190]], 8, { taper: 0 });
    // the road draws itself as the camera climbs
    const g = clamp(seg(t, E0, 43.0) * 1.08), n = Math.max(2, Math.floor(ROAD.length * g));
    const road = ROAD.slice(0, n);
    pop.line(road, 120, { taper: 0 });
    pop.fill(pop.ribbon(road, 100, { taper: 0, tmin: 1 }), T.yellow);
    for (let k = 4; k < n - 2; k += 6) pop.line([ROAD[k], ROAD[k + 2]], 12, { taper: 0 });
    // law school at the bottom
    pop.save(); pop.translate(0, 10); pop.scale(1.05); I.building(pop, { cap: true, roof: T.blue, trim: T.red }); pop.restore();
    pop.text('LAW SCHOOL', 0, 245, { size: 80, font: 'Anton', fill: T.white, outline: 4, read: 'school:LAW SCHOOL' });
    STEPS.forEach(S => stepBlock(S, seg(t, S.t, S.t + .16)));
    // the star: a legal career
    stamped(seg(t, E_STAR, E_STAR + .18), 0, STAR_Y, () => {
      I.star(pop, 330);
      pop.fill(rectPts(-470 + 18, 370 + 18, 940, 230), T.red);
      pop.fill(rectPts(-470, 370, 940, 230), T.white); pop.outline(rectPts(-470, 370, 940, 230), 12, { closed: true });
      pop.text('LEGAL CAREER', 0, 490, { size: 190, font: 'Anton', fill: T.blue, outline: 7, read: 'star:LEGAL CAREER' });
    });
    // law school lights up: a big slip on the building
    stamped(seg(t, E_SCHOOL, E_SCHOOL + .16), -900, -380, () => {
      pop.rotate(-.06);
      pop.line([[420, 60], [800, 330]], 26, { taper: 0 });
      pop.fill(rectPts(-440 + 18, -120 + 18, 880, 240), T.blue);
      pop.fill(rectPts(-440, -120, 880, 240), T.yellow); pop.outline(rectPts(-440, -120, 880, 240), 12, { closed: true });
      pop.text('LAW SCHOOL', 0, 0, { size: 180, font: 'Anton', fill: T.red, outline: 7, read: 'school2:LAW SCHOOL' });
    });
  }, sx);
}
ev(E0, 'note', { note: 6 });
STEPS.forEach((S, k) => { ev(S.t - .4, 'crane', { d: .4 }); ev(S.t, 'stamp', { v: 1.1, pan: S.x > 0 ? .4 : -.4, step: k }); });
ev(E_PULL, 'pull', { d: 1.5 }); ev(E_SCHOOL, 'stampbig'); ev(E_STAR, 'stampbig', { star: 1 });

// ================================================================ SHOT F · FOR EVERYONE (44.8 – 52.6) ====
const F_FLIP = 44.6, F_ONE = 45.75, F_WAVE = 50.25, F_END = 52.45;
const TS = 300;
const GREY = { ground: { b: .2 }, fig: { b: .5 }, skin: { b: .3 }, hair: { b: .62 } };
const GROUNDS = [T.yellow, T.red, T.blue, T.green, T.orange, T.purple];
const FIGS = [T.red, T.blue, T.yellow, T.green, T.purple, T.orange];
const SKINS = [{ r: .22, y: .3 }, { r: .36, y: .45 }, { r: .5, y: .6 }, { r: .62, y: .55, b: .12 }, { r: .75, y: .6, b: .28 }];
const look = (i, j, colour) => {
  const style = Math.floor(h2(i, j, 4) * 4);
  if (!colour) return { ...GREY, style };
  const g = Math.floor(h2(i, j, 5) * GROUNDS.length);
  let f = Math.floor(h2(i, j, 6) * FIGS.length); if (FIGS[f] === GROUNDS[g]) f = (f + 1) % FIGS.length;
  return { ground: GROUNDS[g], fig: FIGS[f], skin: SKINS[Math.floor(h2(i, j, 7) * SKINS.length)], hair: I.DARK, style };
};
const wflip = (i, j) => (i === 0 && j === 0) ? F_ONE : F_WAVE + Math.hypot(i, j * .9) * .14 + h2(i, j, 8) * .08;
function faceTile(i, j, colour) {
  const L = look(i, j, colour);
  pop.save(); pop.translate(i * TS, j * TS);
  pop.fill(rectPts(-TS / 2, -TS / 2, TS, TS), L.ground);
  pop.fill(ellipsePts(0, 0, 128, 128, 48), T.white);
  pop.save(); pop.clip(ellipsePts(0, 0, 128, 128, 48)); pop.translate(0, 10); pop.scale(.95); I.person(pop, L); pop.restore();
  pop.outline(ellipsePts(0, 0, 128, 128, 48), 6, { closed: true });
  pop.outline(rectPts(-TS / 2, -TS / 2, TS, TS), 5, { closed: true });
  pop.restore();
}
function wallFace(i, j, t) {
  const tf = wflip(i, j), p = seg(t, tf, tf + .3);
  if (p <= 0) return faceTile(i, j, false);
  if (p >= 1) return faceTile(i, j, true);
  pop.save(); pop.translate(i * TS, j * TS); pop.scale(Math.max(.02, Math.abs(Math.cos(p * Math.PI))), 1); pop.translate(-i * TS, -j * TS);
  faceTile(i, j, p >= .5); pop.restore();
}
function shotF(t, sx = 1) {
  const a = ss(seg(t, F_ONE, F_WAVE)), b = eio(seg(t, F_WAVE, F_WAVE + 1.8));
  const z = t < F_WAVE ? lz(.95, 1.35, a) : lz(1.35, .62, b);
  const cam = camAt(0, 0, z, lerp(0, .03, b));
  frame(cam, () => {
    pop.fill(rectPts(-4000, -4000, 8000, 8000), T.white);
    const hw = W / 2 / z + TS, hh = H / 2 / z + TS;
    for (let j = Math.floor((cam.y - hh) / TS); j <= Math.ceil((cam.y + hh) / TS); j++)
      for (let i = Math.floor((cam.x - hw) / TS); i <= Math.ceil((cam.x + hw) / TS); i++) wallFace(i, j, t);
  }, sx);
  const sp = seg(t, F_WAVE + .08, F_WAVE + .24);
  if (sp > 0) screen(() => {
    pop.save(); pop.translate(525, 800); pop.rotate(.05); pop.scale(1 + .5 * (1 - eo(sp)));
    pop.fill(rectPts(-420 + 16, -130 + 16, 840, 260), T.red);
    pop.fill(rectPts(-420, -130, 840, 260), T.white);
    pop.outline(rectPts(-420, -130, 840, 260), 9, { closed: true });
    pop.text('FOR EVERYONE', 7, 7, { size: 150, font: 'Anton', fill: T.yellow });
    pop.text('FOR EVERYONE', 0, 0, { size: 150, font: 'Anton', fill: T.blue, outline: 6, read: 'stamp:FOR EVERYONE' });
    pop.restore();
  });
}
ev(F_FLIP, 'flip', { v: .5 }); ev(F_ONE, 'flip', { v: 1.3, one: 1 });
{ const fl = []; for (let j = -6; j <= 6; j++) for (let i = -3; i <= 3; i++) if (i || j) fl.push(wflip(i, j)); fl.sort((a, b) => a - b); let last = -1, n = 0;
  for (const t of fl) if (t - last > .06 && t < F_WAVE + 1.6) { ev(t, 'flip', { v: .45, wave: n++ }); last = t; } }
ev(F_WAVE + .08, 'stampbig');

// ================================================================ SHOT G · FOLLOW (52.6 – 56.5) ====
const G_FLIP = 52.45, G_PRESS = 52.85, G_BELL = 53.95, G_GROW = 55.2, G_END = 56.5;
function shotG(t, sx = 1) {
  const cam = camAt(0, 0, lerp(.98, 1.06, ss(seg(t, G_FLIP, G_END))), lerp(-.015, .01, ss(seg(t, G_FLIP, G_END))));
  frame(cam, () => {
    pop.fill(rectPts(-3000, -3000, 6000, 6000), T.yellow);
    rays(0, -230, 36, 2600, { r: .32 }, -t * .05);
    // the button
    const pr = seg(t, G_PRESS, G_PRESS + .25), press = pr > 0 && pr < 1 ? Math.sin(pr * Math.PI) : 0;
    pop.save(); pop.translate(0, -250); pop.scale(1 - .07 * press);
    pop.fill(I.rr(-340 + 18, -115 + 18, 680, 230, 115), T.red);
    pop.fill(I.rr(-340, -115, 680, 230, 115), T.blue); pop.outline(I.rr(-340, -115, 680, 230, 115), 10, { closed: true });
    pop.text('FOLLOW', 0, 2, { size: 160, font: 'Anton', fill: T.white, outline: 6, letter: 4, read: 'btn:FOLLOW' });
    pop.restore();
    // burst lines from the tap
    const bu = seg(t, G_PRESS, G_PRESS + .45);
    if (bu > 0 && bu < 1) for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2, r0 = 380 + bu * 160, r1 = r0 + 90 * (1 - bu); pop.line([[Math.cos(a) * r0, -250 + Math.sin(a) * r0 * .5], [Math.cos(a) * r1, -250 + Math.sin(a) * r1 * .5]], 12 * (1 - bu) + 2, { taper: 0 }); }
    // the cursor comes in from the lower right and taps
    const ca = eo(seg(t, G_FLIP + .1, G_PRESS)), cl = seg(t, G_PRESS + .3, G_PRESS + .8);
    pop.save(); pop.translate(lerp(520, 150, ca) + ei(cl) * 500, lerp(320, -230, ca) + ei(cl) * 400); pop.scale(1.3 * (1 - .1 * press)); I.cursor(pop); pop.restore();
    // bell
    stamped(seg(t, G_BELL, G_BELL + .16), -230, 210, () => {
      pop.fill(ellipsePts(0, 0, 200, 200, 60), T.white); pop.outline(ellipsePts(0, 0, 200, 200, 60), 8, { closed: true });
      const sw = Math.sin((t - G_BELL) * 16) * .35 * Math.exp(-(t - G_BELL) * 1.6) * (t > G_BELL ? 1 : 0);
      pop.save(); pop.translate(0, -120); pop.rotate(sw); pop.translate(0, 120); pop.scale(.8); I.bell(pop); pop.restore();
      for (const s of [-1, 1]) for (let k = 0; k < 2; k++) pop.line(ellipsePts(s * 30, -20, 150 + k * 32, 150 + k * 32, 10, s > 0 ? -.5 : Math.PI - .4, s > 0 ? .4 : Math.PI + .5), 8, { taper: .3 });
    });
    // growing bars
    stamped(seg(t, G_GROW, G_GROW + .16), 230, 210, () => {
      pop.fill(ellipsePts(0, 0, 200, 200, 60), T.white); pop.outline(ellipsePts(0, 0, 200, 200, 60), 8, { closed: true });
      pop.save(); pop.translate(10, -10); pop.scale(.6); I.growth(pop, eo(seg(t, G_GROW, G_GROW + .9))); pop.restore();
    });
  }, sx);
}
ev(G_FLIP, 'flip', { v: 1 }); ev(G_PRESS, 'press'); ev(G_BELL, 'bell'); ev(G_GROW, 'grow');

// ================================================================ SHOT H · SEE YOU (56.5 – 61) ====
const H0 = 56.5, H_PL = [56.5, 56.65, 56.8, 56.95], H_PULL = 57.6;
function shotH(t) {
  const z = lz(1.15, .86, eio(seg(t, H_PULL, 59.8)));
  const cam = camAt(0, 0, z, lerp(.02, -.015, eio(seg(t, H_PULL, 59.8))));
  frame(cam, () => {
    pop.fill(rectPts(-3000, -3000, 6000, 6000), T.white);
    // the sheet of paper the print sits on, a blue table behind it at the very end
    pop.fill(rectPts(-3000, -3000, 6000, 6000), { b: .9, r: .25 });
    pop.fill(rectPts(-520, -640, 1040, 1280), T.white);
    pop.save(); pop.clip(rectPts(-470, -590, 940, 1080));
    pop.fill(rectPts(-470, -590, 940, 1080), T.yellow);
    rays(0, -230, 36, 1600, { b: .38 }, t * .05);
    pop.restore();
    pop.outline(rectPts(-470, -590, 940, 1080), 8, { closed: true });
    pop.fill(ellipsePts(0, -230, 330, 330, 90), T.white);
    pop.outline(ellipsePts(0, -230, 330, 330, 90), 9, { closed: true });
    pop.text('SEE YOU', 14, -232 + 14, { size: 210, font: 'Anton', fill: T.blue });
    pop.text('SEE YOU', 0, -232, { size: 210, font: 'Anton', fill: T.red, outline: 8, read: 'end:SEE YOU' });
    pop.fill(rectPts(-410 + 14, 112 + 14, 820, 156), T.red);
    pop.fill(rectPts(-410, 112, 820, 156), T.white); pop.outline(rectPts(-410, 112, 820, 156), 7, { closed: true });
    pop.text('IN THE NEXT REEL!', 6, 190 + 6, { size: 104, font: 'Anton', fill: T.yellow });
    pop.text('IN THE NEXT REEL!', 0, 190, { size: 104, font: 'Anton', fill: T.blue, outline: 5, read: 'end:IN THE NEXT REEL!' });
    pop.save(); pop.translate(0, 380); pop.scale(.42); I.scales(pop); pop.restore();
  });
  const pl = k => t >= H_PL[k] ? 1 : 0;
  const settle = seg(t, H_PL[3], H_PL[3] + .6);
  return { mask: [pl(1), pl(0), pl(2), pl(3)], off: [[0, 0], [lerp(26, 1.2, eo(settle)), lerp(-20, -.8, eo(settle))], [lerp(-22, -1, eo(settle)), lerp(16, 1, eo(settle))]], offMax: 30 };
}
H_PL.forEach((t, k) => ev(t, 'plate', { k })); ev(H_PULL, 'pull', { d: 2.2 }); ev(57.0, 'end');

// ---------------------------------------------------------------- the cut ----
function renderAt(t) {
  // whole-frame card turns between shots
  if (t >= B_FLIP && t < B_FLIP + .3) { const F = flipX(t, B_FLIP); return F.second ? shotC(t, F.sx) : shotB(t, F.sx); }
  if (t >= E_FLIP && t < E_FLIP + .3) { const F = flipX(t, E_FLIP); return F.second ? shotE(t, F.sx) : shotD(t, F.sx); }
  if (t >= F_FLIP && t < F_FLIP + .3) { const F = flipX(t, F_FLIP); return F.second ? shotF(t, F.sx) : shotE(t, F.sx); }
  if (t >= G_FLIP && t < G_FLIP + .3) { const F = flipX(t, G_FLIP); return F.second ? shotG(t, F.sx) : shotF(t, F.sx); }
  if (t < B0) return shotA(t);
  if (t < B_FLIP) return shotB(t);
  if (t < D0) return shotC(t);
  if (t < E_FLIP) return shotD(t);
  if (t < F_FLIP) return shotE(t);
  if (t < G_FLIP) return shotF(t);
  if (t < H0) return shotG(t);
  return shotH(t);
}
ev(B_FLIP, 'flip', { v: 1 }); ev(E_FLIP, 'flip', { v: 1 });

window.EV = EV.sort((a, b) => a.t - b.t);
window.render = (t) => {
  const fx = renderAt(t) || {};
  screen(() => { overlay(t); if (!Q.has('nosubs')) subtitle(t); });
  pop.present({ cell: 6, ...fx });
};
window.TEXTS = () => pop.reads.map(r => r.id.startsWith('school:') ? { ...r, pass: true } : r);   // the building's own sign is passed by; its slip is read later
window.READY = true;
