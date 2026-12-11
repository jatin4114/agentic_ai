// Printed props for Tanya's intro reel. Every icon is drawn around (0, 0), about 400 page units tall,
// with plate inks (T.*) and black key lines. Darks are never black fills: they are dense red + blue dots.
import { T, rectPts, ellipsePts } from './engine/pop.js';

export const DARK = { r: .9, b: .95 };
export const WOOD = { r: .5, y: .95 };
const LW = 8;

export const rr = (x, y, w, h, r, n = 6) => {
  r = Math.min(r, w / 2, h / 2);
  const o = [], c = [[x + w - r, y + r, -Math.PI / 2], [x + w - r, y + h - r, 0], [x + r, y + h - r, Math.PI / 2], [x + r, y + r, Math.PI]];
  for (const [cx, cy, a0] of c) for (let k = 0; k <= n; k++) { const a = a0 + k / n * Math.PI / 2; o.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  o.push(o[0]); return o;
};
export const starPts = (R, r, n = 5, rot = -Math.PI / 2) => { const o = []; for (let k = 0; k <= n * 2; k++) { const a = rot + k / (n * 2) * Math.PI * 2, rad = k % 2 ? r : R; o.push([Math.cos(a) * rad, Math.sin(a) * rad]); } return o; };
const poly = (pts, ink, w = LW) => { pop_.fill(pts, ink); if (w) pop_.outline(pts, w, { closed: true }); };
let pop_ = null;
const use = (pop) => { pop_ = pop; };

// ---------------------------------------------------------------- people & study
export function books(pop) {
  use(pop);
  const B = [[-175, 60, 350, 90, T.red], [-150, -30, 310, 90, T.blue], [-185, -120, 340, 90, T.green]];
  for (const [x, y, w, h, ink] of B) {
    poly(rectPts(x, y, w, h), ink);
    poly(rectPts(x + w - 46, y + 14, 34, h - 28), T.white, 5);
    for (let k = 0; k < 3; k++) pop.line([[x + w - 40, y + 26 + k * 18], [x + w - 18, y + 26 + k * 18]], 3, { taper: 0 });
    pop.fill(rectPts(x + 26, y + 10, 22, h - 20), T.yellow); pop.outline(rectPts(x + 26, y + 10, 22, h - 20), 4, { closed: true });
  }
  // an apple-free desk: a pencil leaning on the stack
  pop.save(); pop.translate(150, -150); pop.rotate(.5);
  poly([[-14, -110], [14, -110], [14, 70], [0, 105], [-14, 70]], T.yellow, 6);
  poly([[-14, 70], [14, 70], [0, 105]], { r: .35, y: .5 }, 5);
  poly(rectPts(-14, -130, 28, 22), T.red, 6);
  pop.restore();
}
export function gradCap(pop) {
  use(pop);
  poly([[-120, -10], [120, -10], [110, 80], [0, 110], [-110, 80]], { b: .85, r: .55 });
  poly([[-220, -60], [0, -150], [220, -60], [0, 30]], T.blue);
  pop.over([[-220, -60], [0, 30], [0, -10], [-150, -60]], { r: .4 });
  pop.fill(ellipsePts(0, -60, 18, 12, 20), T.yellow); pop.outline(ellipsePts(0, -60, 18, 12, 20), 4, { closed: true });
  pop.line([[0, -60], [150, -30], [160, 60]], 7, { taper: 0 });
  poly([[148, 60], [172, 60], [180, 130], [140, 130]], T.yellow, 5);
  // diploma scroll
  pop.save(); pop.translate(-40, 150); pop.rotate(-.12);
  poly(rr(-150, -26, 300, 52, 26), T.white, 6);
  poly(rectPts(-20, -30, 40, 60), T.red, 5);
  pop.restore();
}
export function briefcase(pop, o = {}) {
  use(pop);
  pop.line(rr(-70, -150, 140, 90, 30), 16, { taper: 0, closed: true });
  poly(rr(-200, -90, 400, 250, 26), o.ink || WOOD);
  pop.over(rr(-200, -90, 400, 80, 26), { r: .35 });
  pop.line([[-200, -10], [200, -10]], 6, { taper: 0 });
  poly(rr(-34, -30, 68, 52, 8), T.yellow, 6);
  for (const x of [-140, 140]) poly(rectPts(x - 12, -90, 24, 250), { r: .8, y: .4 }, 5);
}
export function star(pop, R = 220, ink = T.yellow, drop = T.red) {
  use(pop);
  const s = starPts(R, R * .45);
  pop.save(); pop.translate(R * .07, R * .07); pop.fill(s, drop); pop.restore();
  poly(s, ink, Math.max(6, R * .04));
  pop.fill(starPts(R * .45, R * .2).map(([x, y]) => [x - R * .1, y - R * .1]), T.white);
}

// ---------------------------------------------------------------- law
export function scales(pop) {
  use(pop);
  poly([[-130, 190], [130, 190], [90, 140], [-90, 140]], WOOD);
  poly(rectPts(-16, -150, 32, 292), T.yellow, 7);
  pop.line([[-190, -120], [190, -120]], 18, { taper: 0 });
  pop.fill(ellipsePts(0, -165, 30, 30, 24), T.yellow); pop.outline(ellipsePts(0, -165, 30, 30, 24), 7, { closed: true });
  for (const [x, ink, dy] of [[-170, T.red, 10], [170, T.blue, -10]]) {
    pop.line([[x, -120], [x - 70, 40 + dy]], 4, { taper: 0 }); pop.line([[x, -120], [x + 70, 40 + dy]], 4, { taper: 0 });
    const bowl = ellipsePts(x, 40 + dy, 95, 55, 24, 0, Math.PI);
    poly(bowl, ink, 7);
  }
}
export function gavel(pop) {
  use(pop);
  poly(rr(-190, 120, 300, 70, 20), WOOD);
  pop.over(rr(-190, 120, 300, 30, 15), { r: .3 });
  pop.save(); pop.rotate(-.55);
  poly(rr(-20, -60, 40, 330, 18), WOOD);
  poly(rr(-150, -160, 300, 120, 30), { r: .55, y: .9 });
  poly(rectPts(-110, -168, 30, 136), T.yellow, 6); poly(rectPts(80, -168, 30, 136), T.yellow, 6);
  pop.restore();
  for (let k = 0; k < 3; k++) { const a = -2.4 + k * .35; pop.line([[ -40 + Math.cos(a) * 250, 120 + Math.sin(a) * 250], [-40 + Math.cos(a) * 310, 120 + Math.sin(a) * 310]], 9); }
}
export function newspaper(pop) {
  use(pop);
  pop.save(); pop.rotate(.06);
  poly(rectPts(-190, -220, 380, 440), T.white);
  pop.fill(rectPts(-160, -190, 320, 90), T.red);
  pop.text('LAW NEWS', 0, -145, { size: 74, font: 'Anton', fill: T.white, outline: 3 });
  poly(rectPts(-160, -80, 150, 130), { b: .55 }, 5);
  for (let k = 0; k < 6; k++) pop.fill(rectPts(10, -80 + k * 24, 150 - (k === 5 ? 50 : 0), 12), { b: .4 });
  for (let k = 0; k < 5; k++) { pop.fill(rectPts(-160, 75 + k * 26, 150, 12), { b: .4 }); pop.fill(rectPts(10, 75 + k * 26, 150, 12), { b: .4 }); }
  pop.restore();
}
export function building(pop, o = {}) {
  use(pop);
  const w = 440;
  poly(rectPts(-w / 2 - 30, 150, w + 60, 40), o.base || { b: .3 });
  poly(rectPts(-w / 2 - 10, 120, w + 20, 32), o.base || { b: .3 });
  poly(rectPts(-w / 2, -80, w, 26), o.trim || T.yellow);
  poly([[-w / 2 - 20, -80], [0, -200], [w / 2 + 20, -80]], o.roof || T.red);
  pop.fill(ellipsePts(0, -125, 26, 26, 20), T.white); pop.outline(ellipsePts(0, -125, 26, 26, 20), 5, { closed: true });
  const n = 5;
  for (let k = 0; k < n; k++) {
    const x = -w / 2 + 30 + k * (w - 60) / (n - 1);
    poly(rectPts(x - 22, -54, 44, 174), T.white, 6);
    pop.line([[x, -44], [x, 110]], 3, { taper: 0 });
  }
  if (o.flag) { pop.line([[0, -200], [0, -300]], 6, { taper: 0 }); poly([[0, -300], [80, -282], [0, -262]], o.flag, 5); }
  if (o.cap) { pop.save(); pop.translate(0, -230); pop.scale(.45); gradCap(pop); pop.restore(); use(pop); }
}
export function badge(pop) {
  use(pop);
  pop.fill([[-110, -330], [-60, -330], [10, -130], [-20, -130]], T.blue); pop.outline([[-110, -330], [-60, -330], [10, -130], [-20, -130]], 5, { closed: true });
  pop.fill([[110, -330], [60, -330], [-10, -130], [20, -130]], T.blue); pop.outline([[110, -330], [60, -330], [-10, -130], [20, -130]], 5, { closed: true });
  poly(rectPts(-30, -150, 60, 40), T.yellow, 6);
  poly(rr(-150, -120, 300, 340, 22), T.white);
  pop.fill(rr(-150, -120, 300, 80, 22).filter(([, y]) => y < -40).concat([[150, -40], [-150, -40]]), T.red);
  pop.text('INTERN', 0, -78, { size: 56, font: 'Anton', fill: T.white, outline: 3 });
  poly(rectPts(-110, -20, 110, 120), { b: .3 }, 5);
  pop.fill(ellipsePts(-55, 25, 28, 32, 20), { r: .35, y: .4 }); pop.outline(ellipsePts(-55, 25, 28, 32, 20), 4, { closed: true });
  pop.fill(ellipsePts(-55, 100, 46, 34, 20, Math.PI, Math.PI * 2), T.red);
  for (let k = 0; k < 3; k++) pop.fill(rectPts(20, -10 + k * 30, 90 - k * 20, 14), { b: .45 });
  for (let k = 0; k < 2; k++) pop.fill(rectPts(-110, 130 + k * 30, 220 - k * 60, 14), { b: .45 });
}
export function pen(pop) {
  use(pop);
  // a contract with a signature, a fountain pen signing it
  pop.save(); pop.rotate(-.07);
  poly(rectPts(-180, -200, 330, 400), T.white);
  for (let k = 0; k < 7; k++) pop.fill(rectPts(-150, -160 + k * 34, 270 - (k % 3) * 40, 13), { b: .42 });
  const sig = []; for (let u = 0; u <= 1; u += .02) sig.push([-140 + u * 200, 130 + Math.sin(u * 18) * 16 - u * 20]);
  pop.line(sig, 6, { taper: .2 });
  pop.line([[-150, 165], [60, 165]], 4, { taper: 0 });
  pop.restore();
  pop.save(); pop.translate(110, 0); pop.rotate(.62);
  poly(rr(-26, -250, 52, 190, 22), T.red);
  poly(rectPts(-30, -70, 60, 26), T.yellow, 6);
  poly([[-24, -44], [24, -44], [0, 70]], T.yellow, 6);
  pop.line([[0, -30], [0, 40]], 4, { taper: 0 });
  pop.restore();
}

// ---------------------------------------------------------------- career
export function towers(pop) {
  use(pop);
  const B = [[-210, -110, 130, 310, T.blue], [-70, -230, 150, 430, T.red], [90, -60, 130, 260, T.blue]];
  for (const [x, y, w, h, ink] of B) {
    poly(rectPts(x, y, w, h), ink);
    for (let j = 0; j < Math.floor((h - 40) / 46); j++) for (let i = 0; i < 3; i++) pop.fill(rectPts(x + 16 + i * (w - 32) / 3, y + 22 + j * 46, (w - 32) / 3 - 12, 26), T.yellow);
  }
  pop.line([[5, -230], [5, -300]], 8, { taper: 0 });
  pop.line([[-260, 200], [260, 200]], 10, { taper: 0 });
}
export function tie(pop) {
  use(pop);
  // shirt collar
  poly([[-150, -210], [0, -150], [150, -210], [190, -120], [0, -90], [-190, -120]], T.white);
  const blade = [[-38, -110], [38, -110], [70, 150], [0, 230], [-70, 150]];
  pop.fill(blade, T.red);
  pop.save(); pop.clip(blade);
  for (let k = -6; k < 8; k++) pop.fill([[-200, -100 + k * 60], [200, -260 + k * 60], [200, -236 + k * 60], [-200, -76 + k * 60]], T.blue);
  pop.restore();
  pop.outline(blade, LW, { closed: true });
  poly([[-55, -175], [55, -175], [38, -105], [-38, -105]], T.red);
}
export function cvDoc(pop) {
  use(pop);
  const page = [[-170, -230], [100, -230], [170, -160], [170, 230], [-170, 230]];
  poly(page, T.white);
  poly([[100, -230], [100, -160], [170, -160]], { b: .35 }, 6);
  pop.fill(ellipsePts(-90, -140, 50, 50, 30), { b: .5 }); pop.outline(ellipsePts(-90, -140, 50, 50, 30), 6, { closed: true });
  pop.fill(ellipsePts(-90, -155, 20, 22, 20), { r: .35, y: .45 });
  pop.fill(ellipsePts(-90, -105, 32, 20, 20, Math.PI, Math.PI * 2), T.red);
  pop.text('CV', 40, -140, { size: 120, font: 'Anton', fill: T.red, outline: 5, shadow: { dx: 6, dy: 6, ink: T.yellow, steps: 3 } });
  for (let k = 0; k < 6; k++) pop.fill(rectPts(-130, -50 + k * 40, 260 - (k % 2) * 70, 16), { b: .45 });
  pop.fill(rectPts(-130, -60, 120, 6), T.red);
}
export function contract(pop) {
  use(pop);
  poly(rectPts(-170, -220, 320, 420), T.white);
  pop.text('CONTRACT', -10, -170, { size: 58, font: 'Anton', fill: T.blue, outline: 3 });
  for (let k = 0; k < 7; k++) pop.fill(rectPts(-140, -120 + k * 34, 260 - (k % 3) * 50, 13), { b: .42 });
  pop.save(); pop.translate(110, 150);
  poly([[-30, 20], [-60, 130], [-30, 110], [-10, 140], [0, 30]], T.red, 5);
  poly([[30, 20], [60, 130], [30, 110], [10, 140], [0, 30]], T.red, 5);
  poly(starPts(80, 66, 16), T.red);
  pop.fill(ellipsePts(0, 0, 46, 46, 30), T.yellow); pop.outline(ellipsePts(0, 0, 46, 46, 30), 5, { closed: true });
  pop.restore();
}
export function growth(pop, g = 1) {
  use(pop);
  const H = [110, 190, 290];
  for (let k = 0; k < 3; k++) {
    const h = Math.max(2, H[k] * g), x = -170 + k * 120;
    poly(rectPts(x, 180 - h, 90, h), [T.red, T.blue, T.green][k], 7);
  }
  pop.line([[-260, 180], [230, 180]], 8, { taper: 0 });
  if (g > .6) {
    const a = Math.min(1, (g - .6) / .4);
    const pts = [[-200, 60], [-80, -20], [20, 20], [180 * a + 20 * (1 - a), -170 * a + 20 * (1 - a)]];
    pop.line(pts, 18, { taper: 0 });
    pop.save(); pop.translate(pts[3][0], pts[3][1]); pop.rotate(-.75); poly([[-40, 30], [0, -40], [40, 30]], T.yellow, 7); pop.restore();
  }
}
export function openBook(pop) {
  use(pop);
  poly([[-230, -100], [0, -70], [230, -100], [230, 150], [0, 180], [-230, 150]], T.red);
  poly([[-210, -130], [0, -95], [0, 155], [-210, 125]], T.white, 6);
  poly([[210, -130], [0, -95], [0, 155], [210, 125]], T.white, 6);
  for (let k = 0; k < 5; k++) {
    pop.line([[-180, -90 + k * 40], [-30, -66 + k * 40]], 4, { taper: .1 });
    pop.line([[180, -90 + k * 40], [30, -66 + k * 40]], 4, { taper: .1 });
  }
  pop.line([[0, -95], [0, 155]], 6, { taper: 0 });
}
export function key(pop) {
  use(pop);
  pop.save(); pop.rotate(-.5);
  const ring = ellipsePts(-130, 0, 95, 95, 40);
  pop.fill(ring, T.yellow); pop.fill(ellipsePts(-130, 0, 38, 38, 30), T.white);
  pop.outline(ring, LW, { closed: true }); pop.outline(ellipsePts(-130, 0, 38, 38, 30), 6, { closed: true });
  pop.over(ellipsePts(-130, 0, 95, 95, 40, .3, 2.4), { r: .45 });
  poly([[-40, -22], [240, -22], [240, 22], [-40, 22]], T.yellow);
  poly(rectPts(150, 22, 30, 60), T.yellow, 6); poly(rectPts(200, 22, 30, 44), T.yellow, 6);
  pop.restore();
}

// ---------------------------------------------------------------- follow
export function bell(pop) {
  use(pop);
  pop.fill(ellipsePts(0, 120, 30, 30, 20), T.red); pop.outline(ellipsePts(0, 120, 30, 30, 20), 6, { closed: true });
  const b = 'M0,-150 C70,-150 105,-95 105,-20 L105,55 L140,100 L-140,100 L-105,55 L-105,-20 C-105,-95 -70,-150 0,-150 Z';
  pop.fill(b, T.yellow); pop.outline(b, LW, { closed: true });
  pop.over('M-60,-120 C-85,-95 -90,-40 -88,40 L-60,40 C-62,-40 -55,-95 -40,-125 Z', { r: .45 });
  pop.fill(ellipsePts(0, -158, 20, 20, 20), T.yellow); pop.outline(ellipsePts(0, -158, 20, 20, 20), 6, { closed: true });
}
export function cursor(pop) {
  use(pop);
  const c = [[0, 0], [0, 150], [36, 116], [62, 176], [86, 166], [60, 106], [108, 104]];
  poly(c, T.white);
}

// ---------------------------------------------------------------- people (the wall of everyone)
export function person(pop, look) {
  use(pop);
  const { fig, skin, hair, style } = look;
  if (style === 1) pop.fill(ellipsePts(0, -30, 72, 84, 30), hair);                    // long hair behind
  pop.fill(ellipsePts(0, 130, 110, 100, 36, Math.PI, Math.PI * 2), fig);              // shoulders
  pop.outline(ellipsePts(0, 130, 110, 100, 36, Math.PI, Math.PI * 2), 6, { closed: false, taper: 0 });
  pop.fill(ellipsePts(0, -40, 52, 60, 30), skin);
  pop.outline(ellipsePts(0, -40, 52, 60, 30), 6, { closed: true });
  if (style === 0) { const h = ellipsePts(0, -52, 56, 52, 24, Math.PI, Math.PI * 2); pop.fill(h, hair); pop.outline(h, 5, { closed: true }); }
  if (style === 2) { const h = ellipsePts(0, -112, 30, 28, 20); pop.fill(h, hair); pop.outline(h, 5, { closed: true }); const c = ellipsePts(0, -60, 54, 44, 24, Math.PI, Math.PI * 2); pop.fill(c, hair); pop.outline(c, 5, { closed: true }); }
  if (style === 1) { const f = ellipsePts(0, -58, 54, 40, 24, Math.PI, Math.PI * 2); pop.fill(f, hair); pop.outline(f, 5, { closed: true }); }
  if (style === 3) { const c = ellipsePts(0, -70, 56, 46, 24, Math.PI, Math.PI * 2); pop.fill(c, fig); pop.outline(c, 5, { closed: true }); const b = [[-58, -74], [78, -74], [78, -62], [-58, -62]]; pop.fill(b, fig); pop.outline(b, 4, { closed: true }); }   // a cap
  // a smile and eyes
  pop.fill(ellipsePts(-18, -40, 6, 8, 12), DARK); pop.fill(ellipsePts(18, -40, 6, 8, 12), DARK);
  pop.line(ellipsePts(0, -18, 18, 12, 12, .3, Math.PI - .3), 4, { taper: .3 });
}

// ---------------------------------------------------------------- reel 2 additions
export const gearPts = (R, r, teeth = 10) => { const o = []; const n = teeth * 4; for (let k = 0; k <= n; k++) { const a = k / n * Math.PI * 2, rad = (k % 4 < 2) ? R : r; o.push([Math.cos(a) * rad, Math.sin(a) * rad]); } return o; };
export function magnifier(pop) {
  pop_ = pop;
  pop.save(); pop.rotate(-.06);
  poly(rectPts(-190, -170, 300, 360), T.white);
  for (let k = 0; k < 8; k++) pop.fill(rectPts(-160, -130 + k * 38, 240 - (k % 3) * 50, 14), { b: .42 });
  pop.restore();
  pop.save(); pop.translate(70, -10);
  pop.line([[80, 80], [190, 190]], 34, { taper: 0 });
  pop.fill(ellipsePts(0, 0, 115, 115, 48), { b: .22 }); pop.over(ellipsePts(-35, -35, 45, 35, 24), { y: .5 });
  pop.outline(ellipsePts(0, 0, 115, 115, 48), 22, { closed: true });
  pop.restore();
}
export function gears(pop, t = 0) {
  pop_ = pop;
  pop.save(); pop.translate(-70, 40); pop.rotate(t * .8); poly(gearPts(150, 118, 10), T.yellow); pop.fill(ellipsePts(0, 0, 48, 48, 30), T.white); pop.outline(ellipsePts(0, 0, 48, 48, 30), 7, { closed: true }); pop.restore();
  pop.save(); pop.translate(120, -120); pop.rotate(-t * 1.2 + .3); poly(gearPts(100, 76, 8), T.red); pop.fill(ellipsePts(0, 0, 32, 32, 24), T.white); pop.outline(ellipsePts(0, 0, 32, 32, 24), 6, { closed: true }); pop.restore();
}
export function bulb(pop) {
  pop_ = pop;
  const b = 'M0,-190 C110,-190 160,-110 150,-40 C140,20 90,60 80,110 L-80,110 C-90,60 -140,20 -150,-40 C-160,-110 -110,-190 0,-190 Z';
  pop.fill(b, T.yellow); pop.over('M-80,-140 C-120,-100 -120,-40 -100,0 L-70,-10 C-85,-50 -80,-100 -55,-130 Z', { r: .1, b: 0, y: 0 });
  pop.outline(b, 8, { closed: true });
  pop.line([[-40, 110], [-30, 20], [0, 50], [30, 20], [40, 110]], 6, { taper: 0 });
  for (let k = 0; k < 3; k++) poly(rr(-80, 110 + k * 34, 160, 30, 12), { b: .35 }, 6);
  for (let k = 0; k < 7; k++) { const a = -Math.PI + .25 + k * (Math.PI - .5) / 6; pop.line([[Math.cos(a) * 210, -60 + Math.sin(a) * 210], [Math.cos(a) * 260, -60 + Math.sin(a) * 260]], 10); }
}
export function compass(pop, t = 0) {
  pop_ = pop;
  poly(ellipsePts(0, 0, 190, 190, 60), T.white, 10);
  pop.line(ellipsePts(0, 0, 160, 160, 60), 4, { taper: 0, closed: true });
  for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; pop.line([[Math.cos(a) * 140, Math.sin(a) * 140], [Math.cos(a) * 160, Math.sin(a) * 160]], 8, { taper: 0 }); }
  pop.save(); pop.rotate(.5 + Math.sin(t * 3) * .15);
  poly([[0, -150], [26, 0], [-26, 0]], T.red, 6); poly([[0, 150], [26, 0], [-26, 0]], T.blue, 6);
  pop.restore();
  pop.fill(ellipsePts(0, 0, 16, 16, 16), T.yellow); pop.outline(ellipsePts(0, 0, 16, 16, 16), 5, { closed: true });
}
export function target(pop) {
  pop_ = pop;
  [[190, T.red], [145, T.white], [100, T.red], [55, T.white], [22, T.red]].forEach(([r, ink]) => { pop.fill(ellipsePts(0, 0, r, r, 60), ink); pop.outline(ellipsePts(0, 0, r, r, 60), 6, { closed: true }); });
  pop.save(); pop.rotate(-.75);
  pop.line([[0, 0], [0, -280]], 12, { taper: 0 });
  poly([[0, -280], [-34, -240], [-34, -200], [0, -236], [34, -200], [34, -240]], T.yellow, 6);
  pop.restore();
}
export function checkMark(pop, s = 1, ink = T.red) {
  pop_ = pop;
  const c = [[-60 * s, 0], [-20 * s, 44 * s], [70 * s, -56 * s]];
  pop.fill(pop.ribbon(c, 34 * s, { taper: 0, tmin: 1 }), ink);
  pop.line(c, 8 * s, { taper: 0 });
}
