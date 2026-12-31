// Tanya — "How to get a government internship". Pop Art screen-print, 1080×1920, 24 fps. render(t) is pure.
// ?nosubs=1 hides the subtitle slip (poster frames).
import { createPop, T, rectPts, ellipsePts } from './engine/pop.js';
import * as I from './icons.js';
import { INST } from './buildings.js';
import { clamp, lerp, seg, ss, eio, eo, ei, hash } from '/core/lib.js';

const W = 1080, H = 1920;
const pop = createPop(document.getElementById('c'), { W, H });
const Q = new URLSearchParams(location.search);
const TL = await (await fetch('timeline.json')).json();
await Promise.all(['40px Anton', '40px Archivo'].map(f => document.fonts.load(f)));
window.DUR = TL.dur;
const h2 = (i, j, k = 0) => hash(i * 17.13 + j * 91.7 + k * 7.31);
const ZONE = 815;
const camAt = (cx, cy, zoom = 1, rot = 0) => ({ x: cx, y: cy + (H / 2 - ZONE) / zoom, zoom, rot });
const lz = (a, b, p) => Math.exp(lerp(Math.log(a), Math.log(b), p));
const EV = [];
const ev = (t, type, o = {}) => EV.push({ t: +t.toFixed(3), type, ...o });

// ---------------------------------------------------------------- helpers (same print grammar as the intro reel) ----
const screen = (fn) => { pop.save(); [pop.P, pop.L, pop.S].forEach(c => c.setTransform(1, 0, 0, 1, 0, 0)); fn(); pop.restore(); };
function frame(cam, draw, sx = 1, table = T.blue) {
  pop.begin(cam, { desk: null });
  if (sx < 1) {
    screen(() => pop.fill(rectPts(-20, -20, W + 40, H + 40), table));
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
function rays(cx, cy, n, R, ink, rot = 0) {
  for (let k = 0; k < n; k += 2) {
    const a0 = rot + k / n * Math.PI * 2, a1 = rot + (k + 1) / n * Math.PI * 2;
    pop.over([[cx, cy], [cx + Math.cos(a0) * R, cy + Math.sin(a0) * R], [cx + Math.cos(a1) * R, cy + Math.sin(a1) * R]], ink);
  }
}
function stamped(p, x, y, fn, rot = 0) {
  if (p <= 0) return;
  pop.save(); pop.translate(x, y); pop.rotate(rot); pop.scale(1 + .14 * (1 - eo(p))); fn(1 - eo(p)); pop.restore();
}
// coloured type with a drop plate and a black key line, read-tracked
function type3(str, x, y, o) {
  const base = { size: o.size, font: o.font || 'Anton', align: o.align || 'center', lh: o.lh, letter: o.letter };
  const m = o.m || 0;
  if (o.drop !== null) pop.text(str, x + (o.dx ?? o.size * .05), y + (o.dx ?? o.size * .05), { ...base, fill: o.drop || T.blue });
  pop.text(str, x + m * 50, y - m * 26, { ...base, fill: o.ink || T.red });
  pop.text(str, x, y, { ...base, outline: o.outline ?? Math.max(3, o.size * .04), spot: 'rgba(0,0,0,0)', ...(o.read ? { read: o.read } : {}) });
}
function label(x, y, lines, p, o = {}) {
  if (p <= 0) return;
  const padX = o.padX ?? 30, padY = o.padY ?? 20, gap = o.gap ?? 8;
  const ws = lines.map(l => pop.measure(l.s, { size: l.size, font: l.font || 'Anton' }));
  const w = Math.max(...ws) + padX * 2, h = lines.reduce((a, l) => a + l.size * (l.lh ?? 1.12), 0) + gap * (lines.length - 1) + padY * 2;
  const e = eo(seg(p, 0, .55)), k = seg(p, .25, 1);
  pop.save(); pop.translate(x + w / 2, y + h / 2); pop.rotate(o.rot || 0); pop.translate(-(x + w / 2), -(y + h / 2));
  pop.fill(rectPts(x + 12 + (1 - e) * -60, y + 12 + (1 - e) * 26, w, h), o.shadowInk || T.red);
  pop.fill(rectPts(x + (1 - e) * 44, y - (1 - e) * 22, w, h), o.bg || T.white);
  if (p > .2) pop.outline(rectPts(x, y, w, h), 5, { closed: true });
  let yy = y + padY;
  lines.forEach((l, n) => {
    const lh = l.size * (l.lh ?? 1.12);
    if (k > 0) { const ke = eo(seg(k, n * .12, n * .12 + .5)); pop.text(l.s, x + padX + (1 - ke) * 22, yy + lh / 2 + 1, { size: l.size, font: l.font || 'Anton', align: 'left', read: 'label:' + l.s, ...(l.ink ? { fill: l.ink, outline: Math.max(2, l.size * .035) } : {}) }); }
    yy += lh + gap;
  });
  pop.restore();
}
const exitX = (t, t1) => t > t1 ? -ei(seg(t, t1, t1 + .35)) * 1100 : 0;
const lab = (t, t0, t1) => t < t0 || t > t1 + .36 ? 0 : seg(t, t0, t0 + .5);
function bigStamp(t, t0, x, y, rot, w, h, str, size, ground, ink, drop, id) {
  const sp = seg(t, t0, t0 + .16); if (sp <= 0) return;
  pop.save(); pop.translate(x, y); pop.rotate(rot); pop.scale(1 + .5 * (1 - eo(sp)));
  pop.fill(rectPts(-w / 2 + 16, -h / 2 + 16, w, h), drop);
  pop.fill(rectPts(-w / 2, -h / 2, w, h), ground);
  pop.outline(rectPts(-w / 2, -h / 2, w, h), 9, { closed: true });
  pop.text(str, 7, 7, { size, font: 'Anton', fill: drop, lh: .98 });
  pop.text(str, 0, 0, { size, font: 'Anton', fill: ink, outline: 6, lh: .98, read: id });
  pop.restore();
}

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
  pop.fill(rectPts(x + 9, y + 9, w, h), T.red);
  pop.fill(rectPts(x, y, w, h), T.white);
  pop.outline(rectPts(x, y, w, h), 4, { closed: true });
  lines.forEach((l, k) => pop.text(l, cx, y + 15 + lh * (k + .5) + (1 - p) * 6, { size, font: 'Archivo' }));
}

// ---------------------------------------------------------------- overlay labels ----
function overlay(t) {
  label(56 + exitX(t, 5.85), 214, [{ s: 'GOVT. INTERNSHIPS', size: 96, ink: T.red }, { s: 'HOW TO GET ONE', size: 38, font: 'Archivo' }], lab(t, 1.5, 5.85), { rot: -.03 });
  label(56 + exitX(t, 14.8), 214, [{ s: 'BEYOND TEXTBOOKS', size: 90, ink: T.blue }], lab(t, 11.9, 14.8), { rot: .02, shadowInk: T.yellow });
  label(56 + exitX(t, 36.2), 214, [{ s: 'EXPLORE THEM!', size: 96, ink: T.red }], lab(t, 32.2, 36.2), { rot: -.025, shadowInk: T.blue });
  label(56 + exitX(t, 39.4), 214, [{ s: 'MY EXPERIENCE', size: 96, ink: T.blue }], lab(t, 36.6, 39.4), { rot: .02, shadowInk: T.red });
  label(56 + exitX(t, 51.6), 214, [{ s: 'MY ADVICE', size: 100, ink: T.red }], lab(t, 48.65, 51.6), { rot: -.03, shadowInk: T.yellow });
}
for (const t of [1.5, 11.9, 32.2, 36.6, 48.65]) ev(t, 'print', { v: .8 });

// ================================================================ A · LAW STUDENTS! (0 – 6.1) ====
const A_LAW = .4, A_STU = .72, A_ICON = 3.7, A_FLIP = 5.95;
function shotA(t, sx = 1) {
  const cam = camAt(0, -40, lerp(1, 1.06, ss(seg(t, 0, A_FLIP))) * (1 + .05 * (1 - eo(seg(t, A_LAW, A_LAW + .25))) * (t > A_LAW ? 1 : 0)), lerp(.02, -.01, ss(seg(t, 0, A_FLIP))));
  frame(cam, () => {
    pop.fill(rectPts(-1400, -2400, 2800, 4800), T.red);
    rays(0, -160, 36, 3200, { y: .55 }, -t * .05);
    pop.fill(ellipsePts(0, -160, 410, 410, 90), T.white);
    pop.outline(ellipsePts(0, -160, 410, 410, 90), 10, { closed: true });
    pop.line(ellipsePts(0, -160, 440, 440, 90), 5, { taper: 0, closed: true });
    stamped(seg(t, A_LAW, A_LAW + .16), 0, -300, (m) => type3('LAW', 0, 0, { size: 330, ink: T.blue, drop: T.yellow, dx: 16, m, read: 'type:LAW' }));
    stamped(seg(t, A_STU, A_STU + .16), 0, -20, (m) => type3('STUDENTS!', 0, 0, { size: 170, ink: T.red, drop: T.blue, dx: 9, m, read: 'type:STUDENTS!' }), -.03);
    stamped(seg(t, A_ICON, A_ICON + .16), 290, 210, () => {
      pop.fill(ellipsePts(0, 0, 130, 130, 48), T.yellow); pop.outline(ellipsePts(0, 0, 130, 130, 48), 8, { closed: true });
      pop.save(); pop.translate(0, 10); pop.scale(.42); I.building(pop, { flag: T.red }); pop.restore();
    }, .12);
    stamped(seg(t, 2.9, 3.06), -300, 200, () => {
      pop.fill(ellipsePts(0, 0, 120, 120, 48), T.blue); pop.outline(ellipsePts(0, 0, 120, 120, 48), 8, { closed: true });
      pop.text('?', 0, 6, { size: 190, font: 'Anton', fill: T.yellow, outline: 6, read: 'q:?' });
    }, -.1);
  }, sx);
}
ev(A_LAW, 'stampbig'); ev(A_STU, 'stamp', { v: 1.1, note: 0 }); ev(2.9, 'stamp', { v: .8, note: 1 }); ev(A_ICON, 'stamp', { v: .9, note: 2 });

// ================================================================ B · FOR YOU! (6.1 – 8.55) ====
const B_STAMP = 6.3, B_FLIP = 8.4;
function shotB(t, sx = 1) {
  const cam = camAt(0, 0, lerp(.98, 1.08, ss(seg(t, A_FLIP, B_FLIP))), .01);
  frame(cam, () => {
    pop.fill(rectPts(-1400, -2400, 2800, 4800), T.yellow);
    rays(0, -100, 30, 3000, { r: .35 }, t * .08);
    stamped(seg(t, B_STAMP, B_STAMP + .16), 0, -230, (m) => type3('FOR\nYOU!', 0, 0, { size: 300, ink: T.red, drop: T.blue, dx: 14, lh: .9, m, read: 'type:FOR YOU!' }), -.05);
    // an arrow pointing out of the print, at the viewer
    const a = eo(seg(t, B_STAMP + .2, B_STAMP + .6));
    if (a > 0) { pop.save(); pop.translate(lerp(380, 240, a), lerp(330, 220, a)); pop.rotate(-2.4); pop.scale(1 + .06 * Math.sin(t * 9));
      const ar = [[0, -60], [190, -60], [190, -130], [330, 0], [190, 130], [190, 60], [0, 60]];
      pop.fill(ar.map(([x, y]) => [x + 12, y + 12]), T.blue); pop.fill(ar, T.white); pop.outline(ar, 9, { closed: true }); pop.restore(); }
  }, sx);
}
ev(B_STAMP, 'stampbig');

// ================================================================ C · BEYOND TEXTBOOKS (8.55 – 21.55) ====
const C_BOOK = 8.75, C_PUSH = 13.3, C_GRID = 13.75, C_STAMP = [15.3, 16.2, 17.9, 19.0], C_FLIP = 21.4;
const SKILLS = [
  { word: 'LEGAL\nRESEARCH', ground: T.yellow, icon: I.magnifier, ink: T.red },
  { word: 'POLICY-\nMAKING', ground: T.red, icon: I.contract, ink: T.yellow },
  { word: 'REGULATORY\nFRAMEWORKS', ground: T.blue, icon: (p, t) => I.gears(p, t), ink: T.yellow },
  { word: 'GOVERNANCE', ground: T.green, icon: (p) => I.building(p, { flag: T.red }), ink: T.yellow },
];
function textbook(t) {
  pop.fill(rectPts(-3000, -3000, 6000, 6000), T.blue);
  rays(0, -120, 32, 2600, { y: .4 }, t * .05);
  stamped(seg(t, C_BOOK, C_BOOK + .18), 0, -120, () => {
    pop.fill(rectPts(-300 + 30, -400 + 24, 600, 780), T.white);
    pop.outline(rectPts(-300 + 30, -400 + 24, 600, 780), 6, { closed: true });
    for (let k = 1; k < 6; k++) pop.line([[300, -390 + k * 6 + 24], [330, -390 + k * 6 + 24]], 2, { taper: 0 });
    pop.fill(rectPts(-300, -400, 600, 780), T.red);
    pop.fill(rectPts(-300, -400, 70, 780), { r: 1, b: .5 });
    pop.outline(rectPts(-300, -400, 600, 780), 9, { closed: true });
    pop.fill(rectPts(-190, -300, 440, 230), T.yellow); pop.outline(rectPts(-190, -300, 440, 230), 6, { closed: true });
    pop.text('LAW', 30, -230, { size: 120, font: 'Anton', fill: T.red, outline: 4, read: 'book:LAW' });
    pop.text('TEXTBOOK', 30, -128, { size: 64, font: 'Anton', fill: T.blue, outline: 3, read: 'book:TEXTBOOK' });
    pop.save(); pop.translate(30, 160); pop.scale(.6); I.scales(pop); pop.restore();
  }, -.03);
}
function skillsGrid(t) {
  pop.fill(rectPts(-3000, -3000, 6000, 6000), T.white);
  rays(0, 0, 40, 2600, { b: .16 }, -t * .04);
  SKILLS.forEach((S, k) => {
    const x = k % 2 ? 245 : -245, y = k < 2 ? -245 : 245, PS = 470;
    const p = seg(t, C_STAMP[k], C_STAMP[k] + .16);
    if (p <= 0) { pop.fill(rectPts(x - PS / 2, y - PS / 2, PS, PS), T.white); pop.over(rectPts(x - PS / 2, y - PS / 2, PS, PS), { b: .06 }); pop.outline(rectPts(x - PS / 2, y - PS / 2, PS, PS), 4, { closed: true }); return; }
    stamped(p, x, y, (m) => {
      pop.fill(rectPts(-PS / 2, -PS / 2, PS, PS), S.ground);
      pop.save(); pop.clip(rectPts(-PS / 2, -PS / 2, PS, PS)); rays(0, -70, 20, 400, k === 2 ? { y: .3 } : { b: .25 }, t * .1 * (k % 2 ? 1 : -1)); pop.restore();
      pop.save(); pop.translate(m * 40, -m * 20); pop.fill(ellipsePts(0, -70, 135, 135, 64), T.white); pop.restore();
      pop.outline(ellipsePts(0, -70, 135, 135, 64), 6, { closed: true });
      pop.save(); pop.translate(0, -70); pop.scale(.54); S.icon(pop, t); pop.restore();
      const two = S.word.includes('\n'), ws = two ? 56 : 70;
      pop.fill(rectPts(-PS / 2 + 26 + 8, 82 + 8, PS - 52, 130), k === 1 ? T.blue : T.red);
      pop.fill(rectPts(-PS / 2 + 26, 82, PS - 52, 130), T.white); pop.outline(rectPts(-PS / 2 + 26, 82, PS - 52, 130), 5, { closed: true });
      pop.text(S.word, 0, 148, { size: ws, font: 'Anton', fill: k === 1 ? T.red : (S.ground === T.yellow ? T.red : S.ground), outline: 3, lh: .95, read: 'skill:' + S.word });
      pop.outline(rectPts(-PS / 2, -PS / 2, PS, PS), 7, { closed: true });
    });
  });
}
function shotC(t, sx = 1) {
  if (t < C_GRID) {
    const pp = ei(seg(t, C_PUSH, C_GRID));
    const cam = { ...camAt(lerp(0, 30, pp), lerp(-120, -230, pp), lz(1, 8, pp)), rot: lerp(.015, 0, pp) };
    return frame(cam, () => textbook(t), sx);
  }
  const ar = eo(seg(t, C_GRID, C_GRID + .5));
  const cam = camAt(0, 0, t < C_GRID + .5 ? lz(5, 1, ar) : lerp(1, 1.05, ss(seg(t, C_GRID + .5, C_FLIP))), lerp(-.01, .012, ss(seg(t, C_GRID, C_FLIP))));
  frame(cam, () => skillsGrid(t), sx);
}
ev(C_BOOK, 'stampbig'); ev(C_PUSH, 'dive', { d: .45 }); ev(C_GRID, 'pull', { d: .5 });
C_STAMP.forEach((t, k) => ev(t, 'stamp', { v: 1, pan: [-.4, .4, -.4, .4][k], stab: k }));

// ================================================================ D · WHERE TO START? (21.55 – 24.4) ====
const D_STAMP = 21.6, D_PUSH = 23.95, D_END = 24.4;
function shotD(t, sx = 1) {
  const pp = ei(seg(t, D_PUSH, D_END));
  // the dot of the question mark: the camera goes through it
  const dot = [0, 190];
  const cam = t < D_PUSH ? camAt(0, 0, lerp(.97, 1.04, ss(seg(t, C_FLIP, D_PUSH)))) : { ...camAt(lerp(0, dot[0], eio(pp)), lerp(0, dot[1] - 145 / lz(1.04, 14, pp) * 0, eio(pp)), lz(1.04, 14, pp)), rot: 0 };
  if (t >= D_PUSH) cam.y = lerp(cam.y, dot[1], eio(pp));
  frame(cam, () => {
    pop.fill(rectPts(-3000, -3000, 6000, 6000), T.blue);
    rays(0, -120, 40, 3000, { r: .3 }, t * .06);
    stamped(seg(t, D_STAMP, D_STAMP + .18), 0, -160, (m) => {
      const q = 'M-150,-150 C-150,-300 150,-300 150,-150 C150,-50 40,-30 40,60 L40,100 L-40,100 L-40,40 C-40,-60 70,-80 70,-150 C70,-220 -70,-220 -70,-150 Z';
      pop.save(); pop.translate(14, 14); pop.fill(q, T.red); pop.restore();
      pop.fill(q, T.yellow); pop.outline(q, 10, { closed: true });
      pop.save(); pop.translate(m * 30, 0); pop.fill(ellipsePts(0, 350, 58, 58, 40), T.yellow); pop.restore();
      pop.outline(ellipsePts(0, 350, 58, 58, 40), 10, { closed: true });
    });
    stamped(seg(t, D_STAMP + .17, D_STAMP + .33), 0, 360, () => {
      pop.fill(rectPts(-400 + 14, -80 + 14, 800, 160), T.red); pop.fill(rectPts(-400, -80, 800, 160), T.white); pop.outline(rectPts(-400, -80, 800, 160), 8, { closed: true });
      pop.text('WHERE TO START?', 0, 0, { size: 112, font: 'Anton', fill: T.blue, outline: 4, read: 'q:WHERE TO START?' });
    }, .03);
  }, sx);
}
ev(D_STAMP, 'stampbig'); ev(D_STAMP + .17, 'stamp', { v: .8 }); ev(D_PUSH, 'dive', { d: .45 });

// ================================================================ E · THE THREE INSTITUTIONS (24.4 – 36.45) ====
const E0 = 24.4, E_STAMP = [24.6, 27.0, 29.5], E_FLIP = 36.3;
const SW = 940, SH = 300;
function instStrip(k, t, p) {
  const N = INST[k];
  stamped(p, 0, (k - 1) * 330, (m) => {
    pop.fill(rectPts(-SW / 2 + 14, -SH / 2 + 14, SW, SH), N.ink);
    pop.fill(rectPts(-SW / 2, -SH / 2, SW, SH), N.ground);
    pop.save(); pop.translate(-SW / 2 + 260 + m * 30, 0); pop.scale(.5); N.draw(pop, t); pop.restore();
    const two = N.name.split('\n');
    const size = Math.min(64, 1e9);
    pop.save(); pop.translate(SW / 2 - 225, 0);
    pop.fill(rectPts(-205, -115, 410, 230), T.white); pop.outline(rectPts(-205, -115, 410, 230), 6, { closed: true });
    let s = size; while (Math.max(...two.map(l => pop.measure(l, { size: s, font: 'Anton' }))) > 370) s -= 2;
    pop.text(N.name, 0, 0, { size: s, font: 'Anton', fill: N.ink === T.blue ? T.blue : T.red, outline: 3, lh: 1.02, read: 'inst:' + N.name });
    pop.restore();
    pop.outline(rectPts(-SW / 2, -SH / 2, SW, SH), 8, { closed: true });
  });
}
function shotE(t, sx = 1) {
  const z = t < E0 + .5 ? lz(6, .9, eo(seg(t, E0, E0 + .5))) : lerp(.9, .95, ss(seg(t, E0 + .5, E_FLIP)));
  const cam = camAt(0, 0, z, lerp(-.012, .01, ss(seg(t, E0, E_FLIP))));
  frame(cam, () => {
    pop.fill(rectPts(-3000, -3000, 6000, 6000), T.white);
    rays(0, 0, 44, 2600, { b: .22 }, t * .04);
    for (let k = 0; k < 3; k++) {
      const p = seg(t, E_STAMP[k], E_STAMP[k] + .16);
      if (p <= 0) { pop.fill(rectPts(-SW / 2, (k - 1) * 330 - SH / 2, SW, SH), T.white); pop.over(rectPts(-SW / 2, (k - 1) * 330 - SH / 2, SW, SH), { b: .08 }); pop.outline(rectPts(-SW / 2, (k - 1) * 330 - SH / 2, SW, SH), 4, { closed: true }); }
      else instStrip(k, t, p);
    }
  }, sx);
}
ev(E0, 'pull', { d: .5 }); E_STAMP.forEach((t, k) => ev(t, 'stampbig', { inst: k }));

// ================================================================ F · THE INTERNSHIP PASSPORT (36.45 – 48.3) ====
const F0 = 36.45, F_PAGE = [38.5, 41.65, 45.08], F_PULL = 45.8, F_FLIP = 48.45;
const PW = 860, PH = 980;
function passportCover() {
  pop.fill(rectPts(-PW / 2 + 18, -PH / 2 + 18, PW, PH), T.red);
  pop.fill(rr(-PW / 2, -PH / 2, PW, PH, 40), { b: 1, r: .55 });
  pop.outline(rr(-PW / 2, -PH / 2, PW, PH, 40), 10, { closed: true });
  pop.line(rr(-PW / 2 + 40, -PH / 2 + 40, PW - 80, PH - 80, 24), 4, { taper: 0, closed: true });
  pop.text('INTERNSHIP', 0, -300, { size: 120, font: 'Anton', fill: T.yellow, outline: 4, read: 'pp:INTERNSHIP' });
  pop.text('PASSPORT', 0, -170, { size: 150, font: 'Anton', fill: T.yellow, outline: 5, read: 'pp:PASSPORT' });
  pop.fill(ellipsePts(0, 120, 170, 170, 60), T.yellow); pop.outline(ellipsePts(0, 120, 170, 170, 60), 8, { closed: true });
  pop.save(); pop.translate(0, 125); pop.scale(.62); I.scales(pop); pop.restore();
  pop.text('TANYA', 0, 380, { size: 84, font: 'Anton', fill: T.white, outline: 3, letter: 8, read: 'pp:TANYA' });
}
function rr(x, y, w, h, r) { return I.rr(x, y, w, h, r); }
function passportPage(k, t, stampP) {
  const N = INST[k];
  pop.fill(rectPts(-PW / 2 + 18, -PH / 2 + 18, PW, PH), T.blue);
  pop.fill(rectPts(-PW / 2, -PH / 2, PW, PH), { b: .08, y: .12 });
  pop.save(); pop.clip(rectPts(-PW / 2, -PH / 2, PW, PH));
  for (let y = -PH / 2 + 30; y < PH / 2; y += 40) { const pts = []; for (let x = -PW / 2; x <= PW / 2; x += 20) pts.push([x, y + Math.sin(x * .03 + y) * 8]); pop.over(pop.ribbon(pts, 5, { taper: 0, tmin: 1 }), { b: .25, y: .1 }); }
  pop.restore();
  pop.outline(rectPts(-PW / 2, -PH / 2, PW, PH), 8, { closed: true });
  pop.text(`PAGE ${k + 1}`, -PW / 2 + 50, -PH / 2 + 50, { size: 40, font: 'Archivo', align: 'left', read: 'page:' + k });
  pop.save(); pop.translate(0, -150); pop.scale(.86); N.draw(pop, t); pop.restore();
  // institution name band
  pop.fill(rectPts(-PW / 2 + 40 + 12, 130 + 12, PW - 80, 150), N.ink);
  pop.fill(rectPts(-PW / 2 + 40, 130, PW - 80, 150), T.white); pop.outline(rectPts(-PW / 2 + 40, 130, PW - 80, 150), 6, { closed: true });
  pop.text(N.name, 0, 205, { size: 62, font: 'Anton', fill: N.ink === T.blue ? T.blue : T.red, outline: 3, lh: 1.0, read: 'pname:' + N.name });
  // area tag
  pop.save(); pop.translate(-170, 370); pop.rotate(-.04);
  pop.fill(rectPts(-200, -55, 400, 110), N.ground); pop.outline(rectPts(-200, -55, 400, 110), 6, { closed: true });
  pop.text(N.tag, 0, 2, { size: 72, font: 'Anton', fill: N.ground === T.yellow ? T.red : T.white, outline: 3, read: 'tag:' + N.tag });
  pop.restore();
  // the passport stamp: INTERNED
  stamped(stampP, 245, 395, () => {
    const R = 125;
    pop.save(); pop.alpha(1);
    pop.fill(ellipsePts(0, 0, R, R, 60), T.white);
    pop.over(ellipsePts(0, 0, R, R, 60), { r: .12 });
    pop.line(ellipsePts(0, 0, R, R, 60), 10, { taper: 0, closed: true });
    pop.line(ellipsePts(0, 0, R - 22, R - 22, 60), 4, { taper: 0, closed: true });
    pop.text('INTERNED', 0, -24, { size: 54, font: 'Anton', fill: T.red, outline: 2.5, read: 'stamp:INTERNED' + k });
    pop.save(); pop.translate(0, 50); I.checkMark(pop, .58, T.red); pop.restore();
    pop.restore();
  }, -.22);
}
function shotF(t, sx = 1) {
  // which page is showing, and the page turns (card flips about the spine)
  let k = -1; for (let n = 0; n < 3; n++) if (t >= F_PAGE[n] + .15) k = n;
  const f = F_PAGE.findIndex(x => t >= x && t < x + .3);
  const stampT = n => F_PAGE[n] + .55;
  const pu = eio(seg(t, F_PULL, F_PULL + 1.1));
  if (t >= F_PULL) {
    const cam = camAt(lerp(0, -(PW + 120), pu), 0, lz(1, .36, pu), lerp(0, -.02, pu));
    return frame(cam, () => {
      pop.fill(rectPts(-5000, -5000, 10000, 10000), T.yellow);
      rays(0, 0, 40, 6000, { r: .35 }, t * .05);
      for (let n = 0; n < 3; n++) {
        pop.save(); pop.translate((n - 2) * (PW + 120) * pu + (n === 2 ? 0 : 0), 0); pop.rotate((n - 1) * .05 * pu);
        passportPage(n, t, 1); pop.restore();
      }
      const sp = seg(t, F_PULL + .3, F_PULL + .46);
      if (sp > 0) { pop.save(); pop.translate(-(PW + 120), -PH / 2 - 260); pop.scale(1 + .4 * (1 - eo(sp))); pop.rotate(-.04);
        pop.fill(rectPts(-900 + 30, -150 + 30, 1800, 300), T.blue); pop.fill(rectPts(-900, -150, 1800, 300), T.white); pop.outline(rectPts(-900, -150, 1800, 300), 16, { closed: true });
        pop.text('3 DIMENSIONS', 0, 0, { size: 230, font: 'Anton', fill: T.red, outline: 8, read: 'dims:3 DIMENSIONS' }); pop.restore(); }
    }, sx);
  }
  const z = t < F0 + .5 ? lz(.9, 1, eo(seg(t, F0, F0 + .5))) : lerp(1, 1.04, ss(seg(t, F0, F_PULL)));
  const cam = camAt(0, 0, z, (k % 2 ? 1 : -1) * .012);
  if (f >= 0) { const F = flipX(t, F_PAGE[f]); return frame(cam, () => { pop.fill(rectPts(-3000, -3000, 6000, 6000), T.yellow); rays(0, 0, 40, 2600, { r: .35 }, t * .05); F.second ? passportPage(f, t, 0) : (f === 0 ? passportCover() : passportPage(f - 1, t, 1)); }, F.sx * sx, T.red); }
  frame(cam, () => {
    pop.fill(rectPts(-3000, -3000, 6000, 6000), T.yellow);
    rays(0, 0, 40, 2600, { r: .35 }, t * .05);
    if (k < 0) passportCover(); else passportPage(k, t, seg(t, stampT(k), stampT(k) + .16));
  }, sx);
}
F_PAGE.forEach((t, k) => { ev(t, 'flip', { v: 1.1 }); ev(t + .55, 'stampbig', { pass: k }); });
ev(F_PULL, 'pull', { d: 1.2 }); ev(F_PULL + .3, 'stampbig');

// ================================================================ G · MY ADVICE: THE PILE (48.3 – 59.55) ====
const G0 = 48.6, G_CARD = [49.6, 51.4, 53.9, 56.55], G_FLIP = 59.4;
const ADV = [
  { txt: 'UPDATE\nYOUR CV', icon: I.cvDoc, ground: T.yellow },
  { txt: 'RESEARCH &\nDRAFTING', icon: I.pen, ground: T.red },
  { txt: 'CHECK\nNOTIFICATIONS', icon: I.bell, ground: T.green },
  { txt: 'APPLY\nSTRATEGICALLY', icon: I.target, ground: T.orange },
];
function adviceCard(k, t, p) {
  const A = ADV[k], CW = 860, CH = 300;
  const y = 330 - k * 190, rot = [-.04, .03, -.025, .035][k];
  stamped(p, 0, y, (m) => {
    pop.save(); pop.translate(m * 300, -m * 180);
    pop.fill(rectPts(-CW / 2 + 16, -CH / 2 + 16, CW, CH), T.blue);
    pop.fill(rectPts(-CW / 2, -CH / 2, CW, CH), T.white); pop.outline(rectPts(-CW / 2, -CH / 2, CW, CH), 7, { closed: true });
    pop.fill(rectPts(-CW / 2, -CH / 2, 250, CH), A.ground); pop.outline(rectPts(-CW / 2, -CH / 2, 250, CH), 6, { closed: true });
    pop.fill(ellipsePts(-CW / 2 + 125, 0, 105, 105, 40), T.white); pop.outline(ellipsePts(-CW / 2 + 125, 0, 105, 105, 40), 6, { closed: true });
    pop.save(); pop.translate(-CW / 2 + 125, 6); pop.scale(.4); A.icon(pop, t); pop.restore();
    pop.text(String(k + 1), -CW / 2 + 40, -CH / 2 + 46, { size: 60, font: 'Anton', fill: T.white, outline: 3 });
    let ts = 92; while (Math.max(...A.txt.split('\n').map(l => pop.measure(l, { size: ts, font: 'Anton' }))) > 470) ts -= 2;
    type3(A.txt, -CW / 2 + 285, 0, { size: ts, ink: T.blue, drop: T.yellow, dx: 5, align: 'left', lh: .95, read: 'adv:' + A.txt });
    const cp = seg(t, G_CARD[k] + .45, G_CARD[k] + .6);
    if (cp > 0) { pop.save(); pop.translate(CW / 2 - 30, -CH / 2 + 30); pop.rotate(.1); pop.scale(1 + .6 * (1 - eo(cp)));
      pop.fill(ellipsePts(8, 8, 78, 78, 40), T.blue); pop.fill(ellipsePts(0, 0, 78, 78, 40), T.yellow); pop.outline(ellipsePts(0, 0, 78, 78, 40), 6, { closed: true });
      pop.save(); pop.translate(0, 4); I.checkMark(pop, .55, T.red); pop.restore(); pop.restore(); }
    pop.restore();
  }, rot);
}
function shotG(t, sx = 1) {
  const n = G_CARD.filter(x => t >= x).length;
  const cam = camAt(0, lerp(120, -90, ss(seg(t, G0, G_FLIP))), lerp(1.02, .98, ss(seg(t, G0, G_FLIP))), .01);
  frame(cam, () => {
    pop.fill(rectPts(-3000, -3000, 6000, 6000), T.blue);
    rays(0, 0, 36, 2600, { y: .35 }, -t * .05);
    for (let k = 0; k < n; k++) adviceCard(k, t, seg(t, G_CARD[k], G_CARD[k] + .2));
  }, sx);
}
G_CARD.forEach((t, k) => { ev(t, 'slap', { k }); ev(t + .45, 'stamp', { v: .9, check: k }); });

// ================================================================ H · DON'T WAIT (59.55 – 64.6) ====
const H0 = 59.55, H_X = 61.35, H_NOW = 62.3, H_FLIP = 64.45;
const YEARS = ['1ST YEAR', '2ND YEAR', '3RD YEAR', 'FINAL YEAR'];
function shotH(t, sx = 1) {
  const cam = camAt(0, 0, lerp(.98, 1.05, ss(seg(t, H0, H_FLIP))), -.01);
  frame(cam, () => {
    pop.fill(rectPts(-3000, -3000, 6000, 6000), T.white);
    rays(0, 0, 40, 2600, { r: .2 }, t * .05);
    YEARS.forEach((Y, k) => {
      const y = -360 + k * 240, ink = [T.yellow, T.yellow, T.yellow, T.red][k];
      pop.save(); pop.translate(0, y); pop.rotate([-.02, .015, -.01, .02][k]);
      pop.fill(rectPts(-400 + 12, -95 + 12, 800, 190), T.blue);
      pop.fill(rectPts(-400, -95, 800, 190), ink); pop.outline(rectPts(-400, -95, 800, 190), 7, { closed: true });
      for (let r = 0; r < 2; r++) pop.fill(ellipsePts(-330, -40 + r * 80, 16, 16, 16), T.white);
      pop.text(Y, 30, 0, { size: 120, font: 'Anton', fill: k === 3 ? T.yellow : T.blue, outline: 4, read: 'yr:' + Y });
      pop.restore();
    });
    // the big X over FINAL YEAR
    const xp = seg(t, H_X, H_X + .3);
    if (xp > 0) { const y = -360 + 3 * 240;
      pop.line([[-380, y - 110], [-380 + 760 * eo(seg(xp, 0, .5)), y - 110 + 220 * eo(seg(xp, 0, .5))]], 36, { taper: 0 });
      if (xp > .5) pop.line([[380, y - 110], [380 - 760 * eo(seg(xp, .5, 1)), y - 110 + 220 * eo(seg(xp, .5, 1))]], 36, { taper: 0 }); }
    stamped(seg(t, H_NOW, H_NOW + .16), 150, -360, () => {
      pop.fill(rectPts(-300 + 16, -110 + 16, 600, 220), T.blue); pop.fill(rectPts(-300, -110, 600, 220), T.red);
      pop.outline(rectPts(-300, -110, 600, 220), 10, { closed: true });
      pop.text('START NOW!', 0, 0, { size: 140, font: 'Anton', fill: T.yellow, outline: 6, read: 'now:START NOW!' });
    }, -.12);
  }, sx);
}
ev(H_X, 'scratch'); ev(H_NOW, 'stampbig');

// ================================================================ I · FOLLOW (64.6 – 74.1) ====
const I0 = 64.6, I_PRESS = 65.05, I_B = [67.6, 69.05, 70.6], I_END = 74.1;
const BADGES = [{ s: 'OPPORTUNITIES', icon: (p) => I.briefcase(p) }, { s: 'TIPS', icon: I.bulb }, { s: 'GUIDANCE', icon: (p, t) => I.compass(p, t) }];
function shotI(t, sx = 1) {
  const cam = camAt(0, 0, lerp(.98, 1.05, ss(seg(t, I0, I_END))), lerp(-.012, .01, ss(seg(t, I0, I_END))));
  frame(cam, () => {
    pop.fill(rectPts(-3000, -3000, 6000, 6000), T.yellow);
    rays(0, -250, 36, 2600, { r: .32 }, -t * .05);
    const pr = seg(t, I_PRESS, I_PRESS + .25), press = pr > 0 && pr < 1 ? Math.sin(pr * Math.PI) : 0;
    pop.save(); pop.translate(0, -300); pop.scale(1 - .07 * press);
    pop.fill(I.rr(-340 + 18, -115 + 18, 680, 230, 115), T.red);
    pop.fill(I.rr(-340, -115, 680, 230, 115), T.blue); pop.outline(I.rr(-340, -115, 680, 230, 115), 10, { closed: true });
    pop.text('FOLLOW', 0, 2, { size: 160, font: 'Anton', fill: T.white, outline: 6, letter: 4, read: 'btn:FOLLOW' });
    pop.restore();
    const bu = seg(t, I_PRESS, I_PRESS + .45);
    if (bu > 0 && bu < 1) for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2, r0 = 380 + bu * 160, r1 = r0 + 90 * (1 - bu); pop.line([[Math.cos(a) * r0, -300 + Math.sin(a) * r0 * .5], [Math.cos(a) * r1, -300 + Math.sin(a) * r1 * .5]], 12 * (1 - bu) + 2, { taper: 0 }); }
    const ca = eo(seg(t, I0 + .05, I_PRESS)), cl = seg(t, I_PRESS + .3, I_PRESS + .8);
    pop.save(); pop.translate(lerp(520, 150, ca) + ei(cl) * 500, lerp(320, -280, ca) + ei(cl) * 400); pop.scale(1.3 * (1 - .1 * press)); I.cursor(pop); pop.restore();
    BADGES.forEach((B, k) => stamped(seg(t, I_B[k], I_B[k] + .16), (k - 1) * 310, 150 + (k === 1 ? -40 : 0), () => {
      pop.fill(ellipsePts(10, 10, 140, 140, 50), T.blue);
      pop.fill(ellipsePts(0, 0, 140, 140, 50), T.white); pop.outline(ellipsePts(0, 0, 140, 140, 50), 8, { closed: true });
      pop.save(); pop.translate(0, 0); pop.scale(.48); B.icon(pop, t); pop.restore();
      pop.fill(rectPts(-150, 160, 300, 74), T.red); pop.outline(rectPts(-150, 160, 300, 74), 5, { closed: true });
      let s = 56; while (pop.measure(B.s, { size: s, font: 'Anton' }) > 270) s -= 2;
      pop.text(B.s, 0, 198, { size: s, font: 'Anton', fill: T.white, outline: 2.5, read: 'badge:' + B.s });
    }, [-.06, .03, .06][k]));
  }, sx);
}
ev(I_PRESS, 'press'); I_B.forEach((t, k) => ev(t, 'stamp', { v: 1, badge: k }));

// ================================================================ J · LET'S BUILD (74.1 – 79) ====
const J0 = 74.1, J_PL = [74.1, 74.25, 74.4, 74.55], J_PULL = 75.3;
function shotJ(t) {
  const z = lz(1.15, .8, eio(seg(t, J_PULL, 77.8)));
  const cam = camAt(0, 110, z, lerp(.02, -.015, eio(seg(t, J_PULL, 77.8))));
  frame(cam, () => {
    pop.fill(rectPts(-3000, -3000, 6000, 6000), { b: .9, r: .25 });
    pop.fill(rectPts(-520 + 20, -640 + 20, 1040, 1280), { b: .5 }); pop.fill(rectPts(-520, -640, 1040, 1280), T.white); pop.outline(rectPts(-520, -640, 1040, 1280), 5, { closed: true });
    pop.save(); pop.clip(rectPts(-470, -590, 940, 1080));
    pop.fill(rectPts(-470, -590, 940, 1080), T.red);
    rays(0, -230, 36, 1600, { y: .55 }, -t * .05);
    pop.restore();
    pop.outline(rectPts(-470, -590, 940, 1080), 8, { closed: true });
    pop.fill(ellipsePts(0, -230, 330, 330, 90), T.white);
    pop.outline(ellipsePts(0, -230, 330, 330, 90), 9, { closed: true });
    type3("LET'S\nBUILD", 0, -240, { size: 200, ink: T.blue, drop: T.yellow, dx: 12, lh: .92, read: 'end:LETS BUILD' });
    pop.fill(rectPts(-420 + 14, 120 + 14, 840, 230), T.blue);
    pop.fill(rectPts(-420, 120, 840, 230), T.white); pop.outline(rectPts(-420, 120, 840, 230), 7, { closed: true });
    pop.text('YOUR LEGAL CAREERS\nTOGETHER!', 0, 236, { size: 92, font: 'Anton', fill: T.red, outline: 4, lh: 1.0, read: 'end:TOGETHER' });
    for (const s of [-1, 1]) { pop.save(); pop.translate(s * 320, 425); pop.scale(.38); I.star(pop, 120, T.yellow, T.blue); pop.restore(); }
    pop.save(); pop.translate(0, 425); pop.rotate(-.03);
    pop.fill(rectPts(-200 + 10, -52 + 10, 400, 104), T.blue); pop.fill(rectPts(-200, -52, 400, 104), T.yellow); pop.outline(rectPts(-200, -52, 400, 104), 6, { closed: true });
    pop.text('TANYA', 0, 2, { size: 84, font: 'Anton', fill: T.red, outline: 3, letter: 6, read: 'end:TANYA' });
    pop.restore();
    pop.text('LAW · LEARNING · CAREERS', 0, 566, { size: 40, font: 'Archivo', read: 'end:TAGLINE' });
  });
  const pl = k => t >= J_PL[k] ? 1 : 0;
  const settle = seg(t, J_PL[3], J_PL[3] + .6);
  return { mask: [pl(1), pl(0), pl(2), pl(3)], off: [[0, 0], [lerp(26, 1.2, eo(settle)), lerp(-20, -.8, eo(settle))], [lerp(-22, -1, eo(settle)), lerp(16, 1, eo(settle))]], offMax: 30 };
}
J_PL.forEach((t, k) => ev(t, 'plate', { k })); ev(J_PULL, 'pull', { d: 2.2 });

// ---------------------------------------------------------------- the cut ----
const TURNS = [[A_FLIP, shotA, shotB], [B_FLIP, shotB, shotC], [C_FLIP, shotC, shotD], [E_FLIP, shotE, shotF], [F_FLIP, shotF, shotG], [G_FLIP, shotG, shotH], [H_FLIP, shotH, shotI]];
TURNS.forEach(([t]) => ev(t, 'flip', { v: 1 }));
function renderAt(t) {
  for (const [t0, a, b] of TURNS) if (t >= t0 && t < t0 + .3) { const F = flipX(t, t0); return F.second ? b(t, F.sx) : a(t, F.sx); }
  if (t < A_FLIP) return shotA(t);
  if (t < B_FLIP) return shotB(t);
  if (t < C_FLIP) return shotC(t);
  if (t < D_END) return shotD(t);
  if (t < E_FLIP) return shotE(t);
  if (t < F_FLIP) return shotF(t);
  if (t < G_FLIP) return shotG(t);
  if (t < H_FLIP) return shotH(t);
  if (t < J0) return shotI(t);
  return shotJ(t);
}
window.EV = EV.sort((a, b) => a.t - b.t);
window.render = (t) => {
  const fx = renderAt(t) || {};
  screen(() => { overlay(t); if (!Q.has('nosubs')) subtitle(t); });
  pop.present({ cell: 6, ...fx });
};
window.TEXTS = () => pop.reads.slice();
window.READY = true;
