// Stylised Pop Art portraits of the three institutions (drawn, not traced from photos; no logos or emblems).
// Each scene fills the box x -450..450, y -280..280 (sky, building, ground), clipped to it.
import { T, rectPts, ellipsePts } from './engine/pop.js';
import { rr } from './icons.js';

const BW = 900, BH = 560, X0 = -450, Y0 = -280;
const box = () => rectPts(X0, Y0, BW, BH);
const o = (pop, pts, ink, w = 6) => { pop.fill(pts, ink); if (w) pop.outline(pts, w, { closed: true }); };
const SAND = { r: .18, y: .48 }, SANDD = { r: .32, y: .62 }, GLASS = { b: .62, r: .18 }, LAWN = { y: .85, b: .55 }, LEAF = { y: 1, b: .62 }, LEAFD = { y: 1, b: .85, r: .2 };
const BRICK = { r: .78, y: .55 }, BRICKD = { r: .9, y: .6, b: .15 };

function tree(pop, x, y, s = 1) {
  pop.fill(rectPts(x - 7 * s, y - 10 * s, 14 * s, 50 * s), { r: .55, y: .7, b: .2 });
  const c = ellipsePts(x, y - 40 * s, 52 * s, 46 * s, 30);
  pop.fill(c, LEAF); pop.over(ellipsePts(x + 14 * s, y - 28 * s, 34 * s, 30 * s, 24), LEAFD); pop.outline(c, 5, { closed: true });
}
function sky(pop, ink, t = 0, rays = true) {
  pop.fill(box(), ink);
  if (rays) for (let k = 0; k < 24; k += 2) {
    const a0 = -Math.PI + k / 24 * Math.PI, a1 = -Math.PI + (k + 1) / 24 * Math.PI, cx = 0, cy = 120;
    pop.over([[cx, cy], [cx + Math.cos(a0 + t) * 1200, cy + Math.sin(a0 + t) * 1200], [cx + Math.cos(a1 + t) * 1200, cy + Math.sin(a1 + t) * 1200]], { y: .3 });
  }
}
function flag(pop, x, y) {
  pop.line([[x, y], [x, y - 120]], 6, { taper: 0 });
  const fw = 84, fh = 54, fx = x + 3, fy = y - 120;
  pop.fill(rectPts(fx, fy, fw, fh / 3), { r: .55, y: 1 });
  pop.fill(rectPts(fx, fy + fh / 3, fw, fh / 3), T.white);
  pop.fill(rectPts(fx, fy + 2 * fh / 3, fw, fh / 3), { y: 1, b: .62 });
  pop.line(ellipsePts(fx + fw / 2, fy + fh / 2, 7, 7, 16), 2.5, { taper: 0, closed: true });
  pop.outline(rectPts(fx, fy, fw, fh), 4, { closed: true });
}

// ---------------------------------------------------------------- Ministry of Law and Justice: a long modernist government block
export function ministry(pop, t = 0) {
  pop.save(); pop.clip(box());
  sky(pop, { b: .3 }, t * .03);
  pop.fill(rectPts(X0, 190, BW, 100), LAWN);
  pop.fill(rectPts(X0, 238, BW, 60), { b: .18 }); pop.line([[X0, 238], [450, 238]], 4, { taper: 0 });
  // main block
  o(pop, rectPts(-430, -150, 860, 345), SAND, 7);
  o(pop, rectPts(-440, -172, 880, 26), SANDD, 6);
  for (let r = 0; r < 6; r++) {
    const y = -132 + r * 50;
    pop.fill(rectPts(-410, y, 820, 26), GLASS);
    for (let x = -410; x <= 410; x += 34) pop.fill(rectPts(x - 4, y - 2, 9, 30), SAND);
    pop.line([[-410, y + 28], [410, y + 28]], 3, { taper: 0 });
  }
  // central entrance block
  o(pop, rectPts(-95, -230, 190, 425), SANDD, 7);
  for (let r = 0; r < 7; r++) for (let c = 0; c < 4; c++) o(pop, rectPts(-74 + c * 40, -208 + r * 44, 26, 28), GLASS, 3);
  o(pop, rectPts(-120, 105, 240, 18), T.white, 5);
  for (let c = 0; c < 5; c++) o(pop, rectPts(-104 + c * 48, 123, 16, 72), T.white, 4);
  flag(pop, 0, -230);
  for (const [x, s] of [[-370, 1], [-250, .85], [250, .85], [375, 1]]) tree(pop, x, 228, s);
  pop.restore();
  pop.outline(box(), 8, { closed: true });
}

// ---------------------------------------------------------------- Competition Commission of India: a modern glass office tower
export function cci(pop, t = 0) {
  pop.save(); pop.clip(box());
  sky(pop, { b: .22, y: .12 }, -t * .03);
  pop.fill(rectPts(X0, 196, BW, 100), { b: .14 }); pop.line([[X0, 196], [450, 196]], 4, { taper: 0 });
  // low wing (right)
  o(pop, rectPts(170, 20, 250, 178), { b: .15 }, 6);
  for (let r = 0; r < 4; r++) pop.fill(rectPts(186, 40 + r * 40, 218, 20), GLASS);
  // teal wing (left)
  const L = rectPts(-400, -60, 250, 258);
  o(pop, L, { b: .5, y: .3 }, 6);
  pop.save(); pop.clip(L);
  for (let x = -400; x < -150; x += 36) pop.line([[x, -60], [x, 200]], 3, { taper: 0 });
  for (let y = -60; y < 200; y += 40) pop.line([[-400, y], [-150, y]], 2.5, { taper: 0 });
  pop.fill([[-380, 200], [-300, -60], [-270, -60], [-350, 200]], { y: .25 });
  pop.restore();
  // main glass tower
  const M = rectPts(-150, -250, 330, 448);
  o(pop, M, { b: .7 }, 7);
  pop.save(); pop.clip(M);
  for (let k = -2; k < 5; k++) pop.fill([[-150 + k * 120, 200], [-40 + k * 120, -260], [0 + k * 120, -260], [-110 + k * 120, 200]], { b: .35 });
  for (let x = -150; x < 180; x += 33) pop.line([[x, -250], [x, 200]], 3, { taper: 0 });
  for (let y = -250; y < 200; y += 38) pop.line([[-150, y], [180, y]], 2.5, { taper: 0 });
  pop.restore();
  o(pop, rectPts(-165, -275, 360, 30), { b: .9, r: .3 }, 6);
  o(pop, rectPts(-40, -320, 110, 46), { b: .4 }, 5);
  // entrance canopy
  o(pop, rectPts(-70, 150, 200, 16), T.red, 5);
  for (const x of [-60, 110]) pop.line([[x, 166], [x, 196]], 5, { taper: 0 });
  for (const [x, s] of [[-430, .8], [300, .7], [400, .9]]) tree(pop, x, 236, s);
  pop.restore();
  pop.outline(box(), 8, { closed: true });
}

// ---------------------------------------------------------------- Centre for Trade and Investment Law: a red-brick institute, a globe, cargo boxes
export function ctil(pop, t = 0) {
  pop.save(); pop.clip(box());
  sky(pop, { b: .28 }, t * .03);
  pop.fill(rectPts(X0, 188, BW, 110), LAWN); pop.line([[X0, 188], [450, 188]], 4, { taper: 0 });
  const main = rectPts(-420, -110, 840, 300);
  o(pop, main, BRICK, 7);
  pop.save(); pop.clip(main); for (let y = -100; y < 190; y += 22) pop.over(rectPts(-420, y, 840, 4), BRICKD); pop.restore();
  o(pop, rectPts(-430, -128, 860, 22), T.white, 5);
  const arch = (x, y, w, h) => { const p = [[x, y + h], [x, y + w / 2]].concat(ellipsePts(x + w / 2, y + w / 2, w / 2, w / 2, 14, Math.PI, Math.PI * 2)).concat([[x + w, y + h]]); o(pop, p, GLASS, 4); };
  for (let r = 0; r < 2; r++) for (let c = 0; c < 9; c++) { const x = -400 + c * 92; if (x > -150 && x < 100) continue; arch(x + 18, -80 + r * 120, 50, 90); }
  // central tower with a tall arched entrance
  const tw = rectPts(-120, -250, 240, 440);
  o(pop, tw, BRICKD, 7);
  pop.save(); pop.clip(tw); for (let y = -240; y < 190; y += 22) pop.over(rectPts(-120, y, 240, 4), { r: 1, y: .6, b: .3 }); pop.restore();
  o(pop, rectPts(-132, -272, 264, 26), T.white, 5);
  for (let c = 0; c < 3; c++) o(pop, rectPts(-80 + c * 60, -220, 40, 150), GLASS, 4);
  arch(-55, 50, 110, 140);
  // the globe (lines of latitude and longitude only: no map)
  pop.save(); pop.translate(300, 95);
  o(pop, rectPts(-30, 70, 60, 26), { b: .2 }, 5);
  const g = ellipsePts(0, 0, 82, 82, 48);
  pop.fill(g, T.blue);
  for (let k = -2; k <= 2; k++) pop.line(ellipsePts(0, 0, Math.abs(82 * Math.cos(k * .55)) + 1, 82, 30), 3.5, { taper: 0, closed: true, });
  for (let k = -2; k <= 2; k++) { const y = k * 30, w = Math.sqrt(Math.max(0, 82 * 82 - y * y)); pop.line([[-w, y], [w, y]], 3.5, { taper: 0 }); }
  pop.over(ellipsePts(-26, -26, 30, 24, 20), { y: .6 });
  pop.outline(g, 7, { closed: true });
  pop.restore();
  // stacked cargo boxes (trade)
  const box3 = (x, y, w, ink) => { o(pop, rectPts(x, y, w, 56), ink, 5); for (let k = 1; k < 8; k++) pop.line([[x + k * w / 8, y + 6], [x + k * w / 8, y + 50]], 2.5, { taper: 0 }); };
  box3(-430, 136, 170, T.red); box3(-410, 80, 150, T.yellow); box3(-280, 136, 120, T.blue);
  tree(pop, 420, 226, .8);
  pop.restore();
  pop.outline(box(), 8, { closed: true });
}

export const INST = [
  { key: 'molj', draw: ministry, name: 'MINISTRY OF LAW\nAND JUSTICE', short: 'MINISTRY OF LAW & JUSTICE', tag: 'LAW-MAKING', ground: T.yellow, ink: T.red },
  { key: 'cci', draw: cci, name: 'COMPETITION\nCOMMISSION OF INDIA', short: 'COMPETITION COMMISSION', tag: 'COMPETITION', ground: T.red, ink: T.blue },
  { key: 'ctil', draw: ctil, name: 'CENTRE FOR TRADE &\nINVESTMENT LAW', short: 'CENTRE FOR TRADE & INVESTMENT LAW', tag: 'TRADE LAW', ground: T.blue, ink: T.red },
];
