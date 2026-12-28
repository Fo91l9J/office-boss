// Поверх хмарочоса: стіни, меблі, екрани, світло й місця для роботів.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Batch, FONT, PALETTE, box, canvasTexture, cyl, materials, soft } from './kit.js';
import { punch } from './holes.js';
import { DOOR as BACK } from './corridor.js';
import { SUN_DIR } from './city.js';

export const TERRACE = { x0: -5.5, x1: 13, z0: -12.2 };
const X = 13, Z = 8.5, H = 3.8, PI = Math.PI;

// Один сегмент фаски: згладжені нормалі дають м'який відблиск, а трикутників у дев'ять разів менше.
const s = (w, h, d, r = .012, seg = 1) => soft(w, h, d, r, seg);
let seed = 7;
const rnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * (seed / 2147483647); };
const pick = (list) => list[Math.floor(rnd() * list.length)];

// Лист із прогином уздовж і згином по жилці; основа в нулі, росте вгору й хилиться до +z.
function leaf(len, wid, tilt = .2, bend = 1, { seg = 6, tip = .8, fold = .25 } = {}) {
  const pos = [], idx = []; let y = 0, z = 0;
  for (let i = 0; i <= seg; i++) {
    const u = i / seg, a = tilt + bend * u, w = wid / 2 * Math.sin(PI * Math.min(1, .06 + .94 * u ** tip));
    const lift = w * fold;
    pos.push(-w, y + Math.sin(a) * lift, z - Math.cos(a) * lift, 0, y, z, w, y + Math.sin(a) * lift, z - Math.cos(a) * lift);
    y += Math.cos(a) * len / seg; z += Math.sin(a) * len / seg;
    if (i < seg) { const k = i * 3; idx.push(k, k + 1, k + 3, k + 1, k + 4, k + 3, k + 1, k + 2, k + 4, k + 2, k + 5, k + 4); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const tube = (points, r, seg = 12, sides = 7) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), seg, r, sides);

import { createPanels, createPlanBoard, createWall, PANEL } from './screens.js';

// Холодильник із живими дверцятами й пивом на полицях.
function createFridge(M, x, z) {
  const group = new THREE.Group(), door = new THREE.Group(); group.position.set(x, 0, z); group.rotation.y = PI;
  const parts = new Batch(), p = parts.at(), leaf = new Batch(), d = leaf.at(), glow = new THREE.MeshStandardMaterial({ color: '#f4fbff', emissive: '#dff1ff', emissiveIntensity: 0 });
  const amber = new THREE.MeshStandardMaterial({ color: '#7a3d0c', roughness: .12 }), label = new THREE.MeshStandardMaterial({ color: '#f2b632', roughness: .6 });
  p(s(.66, .8, .64, .012), M.steel, 0, .42, .33); p(box(.64, .008, .01), M.black, 0, .56, .655); p(s(.02, .3, .025, .008), M.graphite, .26, .62, .665);
  for (const u of [-1, 1]) p(box(.03, 1.28, .62), M.steel, u * .315, 1.46, .32); p(box(.66, .03, .62), M.steel, 0, 2.1, .32); p(box(.6, 1.25, .02), M.white, 0, 1.46, .03);
  for (const u of [-1, 1]) p(box(.01, 1.24, .56), M.white, u * .295, 1.46, .32); p(box(.5, .01, .3), glow, 0, 2.08, .3);
  [.86, 1.2, 1.54, 1.84].forEach((y, r) => { p(box(.58, .012, .5), M.steel, 0, y, .32); for (let i = 0; i < 5; i++) for (let k = 0; k < 2; k++) { if (r === 3 && i % 2) continue; const u = -.22 + i * .11, v = .44 - k * .17; p(cyl(.03, .031, .15, 14), amber, u, y + .082, v); p(cyl(.012, .026, .06, 12), amber, u, y + .185, v); p(cyl(.0135, .0135, .012, 10), label, u, y + .22, v); p(cyl(.0312, .0312, .06, 14), label, u, y + .08, v); } });
  d(s(.65, 1.28, .05, .012), M.steel, -.325, 0, .025); d(box(.6, 1.2, .01), M.white, -.325, 0, -.003); d(s(.02, .62, .03, .008), M.graphite, -.585, -.1, .062);
  door.position.set(.325, 1.46, .635); parts.build(group); leaf.build(door); group.add(door);
  let open = 0;
  return { group, step(dt, want) { open += ((want ? 1 : 0) - open) * (1 - Math.exp(-5 * dt)); door.rotation.y = open * 1.75; glow.emissiveIntensity = open * 5; } };
}

export function createFloor() {
  const M = materials(), group = new THREE.Group(), raw = new Batch();
  // Зони розставлені у власних координатах; zone(dx, dz) пересуває все, що ставиться після неї.
  let dx = 0, dz = 0;
  const zone = (x, z) => { dx = x; dz = z; };
  const batch = { at: (x = 0, y = 0, z = 0, ry = 0) => raw.at(x + dx, y, z + dz, ry) }, world = raw.at();
  const W = (geo, mat, x = 0, y = 0, z = 0, ...r) => world(geo, mat, x + dx, y, z + dz, ...r);
  const blockers = [], slots = [], doors = []; let shelf = null, fridge = null;
  const block = (x, z, w, d, h) => blockers.push({ x: x + dx, z: z + dz, w, d, h });
  const count = {};
  const slot = (kind, x, z, ry, pose, seatY = 0, extra = {}) => { count[kind] = (count[kind] ?? 0) + 1; slots.push({ id: `${kind}-${count[kind]}`, kind, x: x + dx, z: z + dz, ry, pose, seatY, ...extra }); };

  const coolLamp = new THREE.MeshStandardMaterial({ color: '#dfeaff', emissive: '#a9c8ff', emissiveIntensity: 3 });
  const carpetDark = M.carpet.clone(); carpetDark.color.set('#3f4a4c'); punch(carpetDark);
  const leafDeep = M.leaf.clone(); leafDeep.color.set('#2c5240');
  const leafLight = M.leaf.clone(); leafLight.color.set('#6d8f4e');

  // ---------- Скло ----------
  // Адитивне змішування лишає тільки відблиск за Френелем: місто видно без сірої плівки.
  const glassMat = new THREE.MeshStandardMaterial({ color: '#05080a', roughness: .04, metalness: 0, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.2 });
  // Точкові лампи дали б на склі круглі плями без видимого джерела; лампи й так є в карті середовища.
  glassMat.onBeforeCompile = (shader) => { shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular *= 0.;'); };
  const frostMat = new THREE.MeshStandardMaterial({ color: '#e6eeee', roughness: .8, transparent: true, opacity: .2, depthWrite: false, side: THREE.DoubleSide });
  const panes = [], frost = [];
  const pane = (list, x, y, z, w, h, alongZ) => { const g = new THREE.PlaneGeometry(w, h); if (alongZ) g.rotateY(PI / 2); list.push(g.translate(x + dx, y, z + dz)); };
  const clearLayer = (list, mat) => { const m = new THREE.Mesh(mergeGeometries(list), mat); m.layers.set(1); m.renderOrder = 5; group.add(m); return m; };

  // Перегородка вздовж осі z (x сталий) або x (z сталий): скло, рейки, матова смуга на рівні очей.
  function partition(at, from, to, alongZ) {
    const len = to - from, mid = (from + to) / 2, put = (geo, u, y) => (alongZ ? W(geo, M.graphite, at, y, u) : W(geo, M.graphite, u, y, at));
    const bar = (l, h, t) => (alongZ ? box(t, h, l) : box(l, h, t));
    put(bar(len, .07, .06), mid, .035); put(bar(len, .07, .06), mid, H - .035);
    const n = Math.max(1, Math.round(len / 1.5));
    for (let i = 0; i <= n; i++) put(bar(.035, H, .06), from + len * i / n, H / 2);
    const [px, pz] = alongZ ? [at, mid] : [mid, at];
    pane(panes, px, H / 2, pz, len, H, alongZ);
    for (const [y, h] of [[1.12, .26], [1.33, .05], [.93, .04]]) pane(frost, px, y, pz, len, h, alongZ);
    block(px, pz, alongZ ? .1 : len, alongZ ? len : .1, H);
  }
  // Рама дверного прорізу й скляне полотно, відсунуте вбік по рейці.
  function slidingDoor(at, from, to, side, leafMid, leaf = true, name = 'Двері') {
    const len = to - from, mid = (from + to) / 2, x = at + side * .075;
    W(box(.06, .06, len), M.graphite, at, 2.43, mid); W(box(.06, .07, len), M.graphite, at, H - .035, mid);
    pane(panes, at, (H + 2.46) / 2, mid, len, H - 2.46, true);
    for (const z of [from, to]) W(box(.08, 2.42, .05), M.graphite, at, 1.21, z);
    W(s(.03, .06, len * 2, .01), M.steel, x, 2.46, (mid + leafMid) / 2); if (!leaf) return; // рухоме полотно серверної робить uprising.js
    doors.push({ kind: 'slide', name, x: x + dx, z: mid + dz, to: { x: x + dx, z: leafMid + dz }, ry: PI / 2, w: len - .04, h: 2.4, frost: true, open: true, grip: leafMid < mid ? -1 : 1, box: { x: at + dx, z: mid + dz, w: .1, d: len } });
  }

  // ---------- Оболонка ----------
  W(box(X * 2 + .5, .3, Z * 2 + .5), M.floorWood, 0, -.15, 0);
  W(box(X * 2 + .8, .32, Z * 2 + .8), M.plaster, 0, H + .16, 0);
  // Південна стіна з прорізом лівого ліфта: за ним справжня кабіна, з якої виходить ремонтна бригада.
  const LIFT = { x: -6.6, z: 8.44, w: 1.3, h: 2.35 };
  { const l = LIFT.x - LIFT.w / 2, r = LIFT.x + LIFT.w / 2, e = X + .4, h = H + .6, z = Z + .15;
    W(box(l + e, h, .3), M.plaster, (l - e) / 2, H / 2, z); { const a = BACK.x - BACK.w / 2, b = BACK.x + BACK.w / 2, top = H + .3 - BACK.h; W(box(a - r, h, .3), M.plaster, (r + a) / 2, H / 2, z); W(box(e - b, h, .3), M.plaster, (b + e) / 2, H / 2, z); W(box(BACK.w, top, .3), M.plaster, BACK.x, BACK.h + top / 2, z); } W(box(LIFT.w, H + .3 - LIFT.h + .3, .3), M.plaster, LIFT.x, (H + .6 + LIFT.h) / 2, z);
    const c = Z + 1.02, wall = [M.steel, .04]; W(box(1.7, .05, 1.7), M.graphite, LIFT.x, -.02, c); W(box(1.7, .05, 1.7), M.steel, LIFT.x, 2.6, c); W(box(1.7, 2.6, wall[1]), M.steel, LIFT.x, 1.3, c + .82);
    for (const s of [-1, 1]) { W(box(.04, 2.6, 1.7), M.steel, LIFT.x + s * .85, 1.3, c); W(s === 1 ? cyl(.018, .018, 1.4, 10) : cyl(.018, .018, 1.4, 10), M.brass, LIFT.x + s * .78, .95, c, PI / 2); }
    W(box(1.1, .02, 1.1), M.lamp, LIFT.x, 2.57, c); }
  // Північна стіна має два прорізи на терасу; полотна дверей відсунуті на сусіднє скло.
  const DOORS = new Set([4, 7]);
  for (const [len, z, x] of [[X * 2, -Z, 0], [Z * 2, 0, -X], [Z * 2, 0, X]]) {
    const alongZ = x !== 0, n = alongZ ? 6 : 9, step = len / n;
    const bar = (l, h, t) => (alongZ ? box(t, h, l) : box(l, h, t));
    const put = (geo, u, y, off = 0) => (alongZ ? W(geo, M.graphite, x, y, u) : W(geo, M.graphite, u, y, z + off));
    for (let i = 0; i <= n; i++) put(bar(.055, H, .14), -len / 2 + i * step, H / 2);
    put(bar(len, .09, .16), 0, H - .045);
    for (let i = 0; i < n; i++) {
      const u = -len / 2 + (i + .5) * step;
      if (!alongZ && DOORS.has(i)) {
        put(bar(step, .06, .14), u, 2.6); pane(panes, u, (H + 2.6) / 2, z, step, H - 2.6, false); put(bar(step, .02, .2), u, .01);
        doors.push({ kind: 'slide', name: 'Двері на терасу', x: u + dx, z: z + .1 + dz, to: { x: u + step + dx, z: z + .1 + dz }, w: step - .06, h: 2.54, open: true, grip: -1, box: { x: u + dx, z: z + dz, w: step, d: .12 } });
        continue;
      }
      put(bar(step, .07, .16), u, .035); pane(panes, x || u, H / 2, x ? u : z, step, H, alongZ);
      if (!alongZ) block(u, z - .05, step, .2, H);
    }
    if (alongZ) block(x + Math.sign(x) * .1, 0, .2, len, H);
  }
  { const a = BACK.x - BACK.w / 2, b = BACK.x + BACK.w / 2; block((a - X) / 2, Z + .15, a + X, .3, H); block((b + X) / 2, Z + .15, X - b, .3, H); }

  // Колони з бетону.
  for (const x of [-4.85, 4.85]) { W(cyl(.27, .27, H, 40), M.concrete, x, H / 2, -1.5); W(cyl(.285, .285, .06, 40), M.graphite, x, .03, -1.5); block(x, -1.5, .5, .5, H); }

  // Відкриті повітропроводи.
  for (const [z, x0, x1] of [[-2.1, -5.2, 8], [3.1, -7.1, 6.3]]) {
    const len = x1 - x0, mid = (x0 + x1) / 2;
    W(cyl(.15, .15, len, 24), M.steel, mid, 3.5, z, 0, 0, PI / 2);
    for (let x = x0 + .4; x < x1; x += 2.3) { W(cyl(.162, .162, .05, 24), M.steel, x, 3.5, z, 0, 0, PI / 2); W(box(.015, .2, .015), M.graphite, x + .1, 3.72, z); }
    for (let x = x0 + 2; x < x1; x += 4.6) W(box(.5, .05, .12), M.graphite, x, 3.36, z);
  }

  // Лінійні світильники на тонких підвісах.
  const linear = (x, z, len, mat = M.lamp, alongZ = false, y = 3.3) => {
    const p = batch.at(x, y, z, alongZ ? PI / 2 : 0);
    p(s(len, .07, .07, .01), M.graphite, 0, .045, 0); p(box(len - .04, .016, .05), mat, 0, .004, 0);
    for (const u of [-1, 1]) p(cyl(.004, .004, H - y - .08, 5), M.graphite, u * (len / 2 - .2), (H - y) / 2 + .04, 0);
  };
  for (const x of [-2.5, 1.7]) linear(x, -4.8, 2.9);
  linear(5.4, -5.1, 2.2); linear(-5.2, 5.2, 3.6, M.lamp, true); linear(-9.6, -.5, 5); linear(-10, 6, 2.4); linear(4.3, 3.6, 2.6);

  // Акустичні ламелі ділять стелю на зони.
  const baffles = (x0, x1, z0, z1, step, mat, h) => { for (let x = x0; x <= x1; x += step) W(s(.045, h, z1 - z0, .01), mat, x, H - h / 2 - .03, (z0 + z1) / 2); };
  baffles(-4.3, 3.7, -7.6, -2.4, .61, M.felt, .22); baffles(6.4, 12.4, -5.2, 1.2, .3, M.wood, .1); baffles(-3.3, 2, -.2, 2.6, .3, M.wood, .1);
  zone(5, 2.5);
  for (const [x, w, h, a, b, c] of [[-16.3, 1.1, 1.5, M.cream, M.rust, M.graphite], [-13.9, 1.5, 1.1, M.moss, M.yellow, M.cream]]) {
    const p = batch.at(x, 1.75, .93); p(s(w + .07, h + .07, .04, .006), M.graphite, 0, 0, .0); p(box(w, h, .01), a, 0, 0, -.022);
    p(cyl(h * .27, h * .27, .008, 40), b, -w * .12, h * .1, -.029, PI / 2); p(box(w * .62, h * .16, .006), c, w * .12, -h * .22, -.034); p(box(w, .014, .006), M.graphite, 0, -h * .3, -.036);
  }

  zone(0, 0);

  // ---------- Дрібні речі ----------
  const mug = (p, x, y, z, mat = M.white) => { p(cyl(.04, .034, .09, 16), mat, x, y + .045, z); p(cyl(.034, .034, .004, 14), M.soil, x, y + .0895, z); p(new THREE.TorusGeometry(.024, .006, 5, 10), mat, x + .045, y + .045, z); };
  const notebook = (p, x, y, z, ry = .2, mat = M.moss) => { p(s(.15, .014, .21, .004), mat, x, y + .007, z, 0, ry); p(box(.142, .01, .2), M.white, x + .003, y + .008, z, 0, ry); };
  const vase = (p, x, y, z, k = 1, mat = M.pot) => p(new THREE.LatheGeometry([[0, 0], [.05, 0], [.075, .07], [.06, .14], [.028, .19], [.034, .23]].map(([a, b]) => new THREE.Vector2(a * k, b * k)), 18), mat, x, y, z);
  const laptop = (p, x, y, z) => {
    p(s(.31, .014, .21, .006), M.steel, x, y + .009, z); p(box(.27, .002, .1), M.black, x, y + .017, z - .03 + .05);
    p(s(.31, .2, .008, .003), M.steel, x, y + .11, z + .137, .28);
  };

  // ---------- Рослини ----------
  const pot = (p, r, h, mat = M.pot) => {
    p(new THREE.LatheGeometry([[0, 0], [r * .74, 0], [r * .8, .02], [r, h - .02], [r * .99, h], [r * .9, h], [r * .88, h - .05]].map(([a, b]) => new THREE.Vector2(a, b)), 28), mat);
    p(cyl(r * .88, r * .88, .02, 20), M.soil, 0, h - .05, 0);
  };
  // Стрелиція: довгі черешки з широкими листками, що звисають.
  function strelitzia(x, z, k = 1, potMat = M.pot) {
    const p = batch.at(x, 0, z, rnd(0, 6)), h = .46 * k; pot(p, .25 * k, h, potMat);
    for (let i = 0; i < 13; i++) {
      const yaw = i * 2.4, lean = .1 + (i % 4) * .13, len = (1.35 - (i % 4) * .22) * k * rnd(.88, 1.1);
      const q = batch.at(x, h - .06, z, yaw), top = [0, Math.cos(lean) * len * .62, .03 + Math.sin(lean) * len * .62];
      q(tube([[0, 0, .03], [0, top[1] * .55, top[2] * .4], top], .011 * k, 6, 5), leafDeep);
      q(leaf(.68 * k, .25 * k, lean + .1, 1.15, { seg: 8 }), i % 3 ? M.leaf : leafDeep, ...top);
    }
    block(x, z, .5 * k, .5 * k, 1.2 * k);
  }
  // Сансевієрія: щільний пучок вертикальних листків.
  function sansevieria(p, y, k = 1, n = 11) {
    for (let i = 0; i < n; i++) { const a = i * 2.4, r = .02 + .013 * Math.sqrt(i) * 3 * k; p(leaf(rnd(.55, .95) * k, .075 * k, .03, rnd(.05, .3), { tip: .5, fold: .6 }), i % 3 ? leafDeep : leafLight, Math.sin(a) * r, y, Math.cos(a) * r, 0, a); }
  }
  // Кущик із дугастим листям: для столів, полиць і кашпо.
  function fern(p, x, y, z, k = 1, n = 16, mat = M.leaf) {
    for (let i = 0; i < n; i++) p(leaf(rnd(.22, .34) * k, .055 * k, .15 + (i % 4) * .2, rnd(1, 1.9), { seg: 5 }), i % 5 ? mat : leafLight, x, y, z, 0, i * 2.4 + rnd());
  }
  const deskPlant = (p, x, y, z, k = .7) => { p(cyl(.055 * k * 1.3, .042 * k * 1.3, .1, 16), M.pot, x, y + .05, z); fern(p, x, y + .09, z, k, 11); };
  // Фікус: стовбури з гілками й листям у кілька ярусів.
  function ficus(x, y, z, k, branches, perBranch, spread = 1) {
    for (let b = 0; b < branches; b++) {
      const q = batch.at(x, y, z, b * 2.4 + .3), h = (1 + (b % 3) * .3) * k, out = (.16 + (b % 4) * .13) * k * spread;
      const pts = [[0, 0, .03], [.03 * k, h * .4, out * .3], [-.02 * k, h * .75, out * .65], [0, h, out]];
      q(tube(pts, .013 * k + .004, 9, 6), M.walnut);
      const curve = new THREE.CatmullRomCurve3(pts.map((a) => new THREE.Vector3(...a)));
      for (let i = 0; i < perBranch; i++) {
        const c = curve.getPoint(.42 + .58 * i / (perBranch - 1));
        q(leaf(rnd(.17, .27) * k, .105 * k, rnd(.5, 1.1), rnd(.5, 1.1), { seg: 4 }), i % 4 ? M.leaf : pick([leafDeep, leafLight]), c.x, c.y, c.z, 0, i * 2.4 + b);
      }
    }
  }
  function pottedFicus(x, z, k = 1) { const p = batch.at(x, 0, z); pot(p, .24 * k, .42 * k, M.graphite); ficus(x, .38 * k, z, 1.15 * k, 7, 13); block(x, z, .5 * k, .5 * k, 1.5 * k); }

  // ---------- Крісла ----------
  function officeChair(x, z, ry, shell = M.graphite, fabric = M.felt) {
    const p = batch.at(x, 0, z, ry);
    for (let i = 0; i < 5; i++) {
      const a = i * PI * 2 / 5, sx = Math.sin(a), cz = Math.cos(a);
      p(s(.036, .028, .27, .01), M.steel, sx * .145, .085, cz * .145, .1, a);
      p(cyl(.026, .026, .036, 10), M.black, sx * .27, .027, cz * .27, 0, a, PI / 2);
    }
    p(cyl(.034, .042, .07, 14), M.steel, 0, .11, 0); p(cyl(.02, .02, .27, 12), M.steel, 0, .27, 0); p(s(.2, .04, .22), M.black, 0, .385, 0);
    p(s(.47, .062, .45, .03, 2), fabric, 0, .43, 0);
    p(s(.05, .32, .025, .01), shell, 0, .52, -.255, -.12); p(s(.045, .025, .2, .01), shell, 0, .385, -.17);
    p(s(.43, .46, .045, .022, 2), fabric, 0, .8, -.245, -.1); p(s(.4, .42, .02, .01), shell, 0, .8, -.275, -.1);
    p(s(.4, .13, .035, .016, 2), fabric, 0, 1.13, -.285, -.06); for (const a of [-.1, .1]) p(cyl(.007, .007, .12, 8), M.steel, a, 1.045, -.275, -.08); // підголівник
    p(s(.34, .1, .04, .018, 2), shell, 0, .66, -.212, -.1); p(cyl(.006, .006, .14, 8), M.black, .2, .4, .02, 0, 0, PI / 2); p(cyl(.013, .013, .035, 10), M.black, .275, .4, .02, 0, 0, PI / 2);
    block(x - Math.sin(ry) * .05, z - Math.cos(ry) * .05, .46, .46, .9);
  }
  function woodChair(x, z, ry, fabric) {
    const p = batch.at(x, 0, z, ry);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) p(cyl(.017, .011, .43, 9), M.wood, a * .19, .212, b * .18, b * -.09, 0, a * -.09);
    p(s(.44, .045, .43, .022, 2), fabric, 0, .44, 0);
    // Спинка: суцільна вигнута подушка на двох дерев'яних стійках.
    const back = soft(.43, .25, .045, .02, 5), q = back.attributes.position; for (let i = 0; i < q.count; i++) q.setZ(i, q.getZ(i) + q.getX(i) ** 2 * 1.5); back.computeVertexNormals();
    p(back, fabric, 0, .74, -.265, -.12);
    for (const a of [-1, 1]) p(cyl(.013, .015, .46, 10), M.wood, a * .15, .6, -.225, -.12);
    block(x, z, .42, .42, .85);
  }

  // ---------- Екрани ----------
  const screens = new Map(), pcs = new Map();
  // Плоский екран зі своїми UV; Batch перерахував би їх у метри.
  const screen = (mat, x, y, z, ry, w, h, u0 = 0, v0 = 0, uw = 1, vh = 1) => {
    const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv;
    for (let i = 0; i < 4; i++) uv.setXY(i, u0 + uv.getX(i) * uw, v0 + uv.getY(i) * vh);
    g.rotateY(ry).translate(x + dx, y, z + dz);
    if (!screens.has(mat)) screens.set(mat, []); screens.get(mat).push(g);
  };
  const live = (tex) => new THREE.MeshBasicMaterial({ map: tex });
  const main = canvasTexture(1280, 560), mainMat = live(main.texture), panels = createPanels(), wall = createWall();

  // Монітор на ніжці; сидять із боку −z локальної системи.
  function monitor(f, x, y, z, w, h, mat, uv = []) {
    const p = batch.at(f.x, 0, f.z, f.ry);
    p(s(w + .02, h + .02, .022, .008), M.black, x, y, z); p(s(w * .5, h * .5, .03, .012), M.graphite, x, y, z + .02);
    p(s(.045, y - .75, .02, .006), M.steel, x, (y + .74) / 2, z + .045); p(s(.24, .012, .17, .005), M.steel, x, .747, z + .03);
    const v = new THREE.Vector3(x, 0, z - .0125).applyAxisAngle(new THREE.Vector3(0, 1, 0), f.ry);
    screen(mat, f.x + v.x, y, f.z + v.z, f.ry + PI, w, h, ...uv);
    { const id = `${f.x}|${f.z}|${dx}|${dz}`; if (!pcs.has(id)) pcs.set(id, { x: f.x + dx, z: f.z + dz, screens: [] }); pcs.get(id).screens.push({ x: f.x + v.x + dx, y, z: f.z + v.z + dz, ry: f.ry + PI, w, h }); }
  }
  function keyboard(p, x = 0, z = .35, mouse = true) {
    p(s(.42, .016, .135, .006), M.graphite, x, .749, z);
    for (let r = 0; r < 4; r++) p(box(.395, .005, .024), M.white, x, .7585, z - .047 + r * .031);
    if (mouse) { p(s(.24, .004, .2, .002), M.black, x + .37, .742, z + .01); p(s(.06, .03, .1, .014), M.white, x + .36, .757, z); }
  }
  function deskLamp(p, x, z) {
    p(cyl(.065, .07, .016, 20), M.graphite, x, .748, z); p(cyl(.007, .007, .36, 7), M.brass, x, .93, z - .02, -.12); p(cyl(.007, .007, .28, 7), M.brass, x, 1.12, z - .17, -1.35);
    p(cyl(.022, .06, .07, 18), M.graphite, x, 1.12, z - .31); p(cyl(.05, .05, .006, 16), M.lamp, x, 1.085, z - .31);
  }

  // ---------- Робоча зона ----------
  W(s(8.2, .014, 5.4, .006), M.carpet, -.55, .007, -4.9);
  zone(0, 2.5);
  let home = 1;
  for (const px of [-2.5, 1.7]) {
    W(s(3.2, .46, .035, .012), M.felt, px, .96, -7.3); W(box(3.2, .02, .045), M.graphite, px, .735, -7.3);
    for (const [ry, side] of [[0, -1], [PI, 1]]) for (const du of [-.8, .8]) {
      const i = home++, x = px + du, z = -7.3 + side * .95, p = batch.at(x, 0, z, ry), f = { x, z, ry }, out = du * (ry ? -1 : 1) > 0 ? 1 : -1;
      p(s(1.59, .032, .74, .01), M.wood, 0, .724, .575);
      for (const u of [-.72, .72]) { p(s(.05, .68, .06, .008), M.graphite, u, .365, .62); p(s(.05, .025, .62, .008), M.graphite, u, .028, .56); }
      p(box(1.4, .04, .05), M.graphite, 0, .68, .72); p(box(1.0, .06, .14), M.graphite, 0, .6, .84);
      p(s(.38, .52, .5, .012), M.white, out * .5, .3, .62); for (const y of [.17, .33, .47]) p(box(.34, .006, .01), M.graphite, out * .5, y, .366);
      const show = (n) => [panels.material, panels.rect(n)], order = [PANEL.activity, PANEL.files, PANEL.feed, PANEL.work, PANEL.tokens, PANEL.plan];
      if (i % 3 === 0) { monitor(f, -.31, 1.12, .76, .58, .326, ...show(order[i % 6])); monitor(f, .31, 1.12, .76, .58, .326, ...show(order[(i + 2) % 6])); }
      else monitor(f, 0, 1.13, .76, .7, .394, ...show(order[(i + 1) % 6]));
      keyboard(p); mug(p, -.42, .74, .42, pick([M.white, M.yellow, M.moss, M.rust]));
      if (i % 2) deskLamp(p, out * .68, .8); else deskPlant(p, out * .66, .74, .72);
      if (i % 3) notebook(p, -.56, .74, .55, rnd(-.3, .3), pick([M.rust, M.moss, M.graphite]));
      p(s(.19, .4, .4, .014), M.black, -out * .5, .24, .66); p(box(.012, .34, .006), M.lamp, -out * .5 + .06, .24, .458); p(cyl(.012, .012, .006, 12), M.steel, -out * .5 - .05, .39, .458, PI / 2); // системний блок
      p(s(1.1, .05, .1, .01), M.graphite, 0, .655, .8); for (const u of [-.2, .25]) p(cyl(.005, .005, .5, 6), M.black, u, .43, .84, .06, 0, u * .25);
      if (i % 4 === 1) { const u = out * .42; p(cyl(.05, .055, .012, 20), M.graphite, u, .746, .84); p(cyl(.007, .007, .24, 8), M.steel, u, .86, .84); p(new THREE.TorusGeometry(.082, .01, 10, 26, PI), M.black, u, .94, .84); for (const a of [-1, 1]) p(cyl(.036, .036, .032, 20), a > 0 ? M.black : M.rust, u + a * .078, .925, .84, 0, 0, PI / 2); }
      if (i % 4 === 2) { p(cyl(.034, .034, .19, 20), M.steel, out * .44, .835, .5); p(cyl(.024, .03, .035, 16), M.black, out * .44, .947, .5); }
      for (let k = 0; k < i % 3 + 1; k++) p(box(.07, .003, .07), [M.yellow, M.rust, M.cream][k], -.6 + k * .02, .7425 + k * .003, .72 + k * .02, 0, rnd(-.3, .3));
      officeChair(x, z, ry, M.graphite, i % 3 ? M.felt : M.moss);
      slot('desk', x, z, ry, 'type', .46, { enter: 'back', home: i });
    }
    block(px, -7.3, 3.2, 1.5, 1.2);
  }

  // Стіл головного робота.
  {
    const x = 5.4, z = -7.85, ry = PI, p = batch.at(x, 0, z, ry), f = { x, z, ry };
    W(cyl(1.75, 1.75, .014, 64), M.rug, x, .007, -8.1);
    p(s(2.4, .045, .9, .014, 2), M.walnut, 0, .718, .65);
    for (const u of [-1.05, 1.05]) { p(s(.06, .67, .08), M.graphite, u, .36, .68); p(s(.06, .03, .8), M.graphite, u, .03, .65); }
    p(box(2.05, .05, .05), M.graphite, 0, .67, .8);
    p(s(.42, .5, .55), M.walnut, -.72, .42, .68); for (const y of [.33, .5]) p(box(.38, .006, .01), M.black, -.72, y, .402);
    monitor(f, 0, 1.17, .86, 1.28, .56, mainMat);
    keyboard(p); mug(p, .62, .74, .4, M.yellow); deskLamp(p, -1.02, .92); deskPlant(p, 1.0, .74, .9, 1.05);
    notebook(p, -.62, .74, .42, .15, M.rust); notebook(p, .86, .74, .5, -.2, M.graphite);
    p(new THREE.TorusGeometry(.085, .012, 8, 20, PI), M.black, .78, .77, .72, -1.2); for (const u of [-1, 1]) p(cyl(.038, .038, .03, 14), M.graphite, .78 + u * .085, .775, .72, 0, 0, PI / 2);
    officeChair(x, z, ry, M.black, M.cream);
    block(x, z - .65, 2.4, .9, 1.4); slot('desk', x, z, ry, 'type', .46, { enter: 'back', home: 0 });
  }

  // ---------- Переговорна ----------
  zone(5, 2.5);
  partition(-10.5, -11, -6.5, true); partition(-10.5, -5, -4.5, true);
  slidingDoor(-10.5, -6.5, -5, 1, -7.28, true, 'Переговорна');
  W(box(7.5, H, .16), M.plaster, -14.25, H / 2, -4.5); block(-14.25, -4.5, 7.5, .2, H);
  W(box(7.5, H, .01), M.black, -14.25, H / 2, -4.586); for (let x = -17.95; x < -10.55; x += .075) W(box(.042, H, .03), M.walnut, x, H / 2, -4.6);
  W(s(6.4, .014, 5.2, .006), carpetDark, -14.3, .007, -7.85);
  {
    const p = batch.at(-14.4, 0, -7.8);
    p(s(3.6, .045, 1.3, .02, 2), M.walnut, 0, .718, 0); p(s(3.3, .03, 1.02, .01), M.graphite, 0, .682, 0);
    for (const u of [-1.05, 1.05]) { p(s(.09, .66, .6, .02), M.graphite, u, .34, 0); p(s(.42, .025, .8, .01), M.graphite, u, .026, 0); }
    p(s(.42, .012, .12, .005), M.graphite, 0, .744, 0); p(cyl(.07, .08, .03, 24), M.black, .55, .755, 0); vase(p, -.55, .74, .04, .9, M.cream); fern(p, -.55, .92, .04, .8, 9);
    for (const [u, v, m] of [[-1.05, -.35, M.white], [.3, -.38, M.moss], [1.1, .36, M.white], [-.35, .36, M.yellow]]) mug(p, u, .74, v, m);
    notebook(p, -.8, .74, -.42, .1, M.rust); notebook(p, .8, .74, .42, -.2, M.graphite); notebook(p, 1.35, .74, -.1, 1.4, M.moss);
    laptop(p, 0, .74, -.4 + .02);
    block(-14.4, -7.8, 3.6, 1.3, .76);
    linear(-14.4, -7.8, 2.8, M.lamp, false, 2.15);
    for (const u of [-1.1, 0, 1.1]) for (const v of [-1, 1]) { officeChair(-14.4 + u, -7.8 + v * .86, v < 0 ? 0 : PI, M.white, M.cream); slot('meet', -14.4 + u, -7.8 + v * .86, v < 0 ? 0 : PI, 'talk', .46, { enter: 'back' }); }
    for (const v of [-1, 1]) { officeChair(-14.4 + v * 2.02, -7.8, -v * PI / 2, M.white, M.cream); slot('meet', -14.4 + v * 2.02, -7.8, -v * PI / 2, 'talk', .46, { enter: 'back' }); }
  }
  // Дошка плану: робот малює на ній новий план, решта слухає за столом.
  const BOARD = { x: -14.4, y: 1.52, z: -4.69, w: 3.9, h: 1.62 };
  const planBoard = createPlanBoard({ ...BOARD, x: BOARD.x + dx, z: BOARD.z + dz });
  W(s(BOARD.w + .08, BOARD.h + .08, .04, .012), M.steel, BOARD.x, BOARD.y, -4.655); screen(planBoard.material, BOARD.x, BOARD.y, BOARD.z, PI, BOARD.w, BOARD.h);
  W(s(1.2, .025, .09, .008), M.steel, BOARD.x, BOARD.y - BOARD.h / 2 - .05, -4.71);
  ['#2f6db5', '#c9481f', '#2f8a57'].forEach((c, i) => W(cyl(.011, .011, .13, 10), new THREE.MeshStandardMaterial({ color: c, roughness: .4 }), BOARD.x - .3 + i * .2, BOARD.y - BOARD.h / 2 - .027, -4.72, 0, 0, PI / 2));
  slot('plan', BOARD.x, -5.13, 0, 'draw');
  strelitzia(-17.3, -5.25, 1.05); 

  const picture = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return new THREE.MeshStandardMaterial({ map: t, roughness: .75 }); };
  const hang = (mat, x, y, z, ry, w, h) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x + dx, y, z + dz); m.rotation.y = ry; m.receiveShadow = true; group.add(m); return m; };
  // ---------- Бібліотека ----------
  {
    const p = batch.at(-14.5, 0, -4.23), L = 6.8, bays = 5, bw = L / bays, levels = [.09, .55, .99, 1.43, 1.87, 2.31];
    p(box(L, 2.7, .02), M.walnut, 0, 1.4, -.17); p(box(L, .08, .32), M.black, 0, .04, -.02);
    for (let i = 0; i <= bays; i++) p(s(.035, 2.68, .36, .006), M.walnut, -L / 2 + i * bw, 1.39, 0);
    for (const y of [...levels, 2.72]) p(s(L, .032, .36, .006), M.walnut, 0, y, 0);
    p(box(L - .1, .012, .02), M.lamp, 0, 2.695, .15);
    block(-14.5, -4.23, L, .4, 2.75);
    // Карниз, латунні лампи над секціями, рейка й приставна драбина.
    p(s(L + .12, .07, .44, .012), M.walnut, 0, 2.775, .01); p(s(L + .06, .05, .4, .01), M.walnut, 0, 2.835, .01); p(box(L + .04, .014, .4), M.brass, 0, 2.737, .012);
    for (let i = 0; i < bays; i++) { const u = -L / 2 + (i + .5) * bw; p(cyl(.008, .008, .26, 8), M.brass, u, 2.8, .3, PI / 2 - .35); p(cyl(.022, .022, .5, 16, 1), M.brass, u, 2.73, .43, 0, 0, PI / 2); p(box(.46, .008, .022), M.lamp, u, 2.709, .43); }
    p(cyl(.013, .013, L, 12), M.brass, 0, 2.44, .235, 0, 0, PI / 2); for (let i = 0; i <= bays; i++) p(cyl(.008, .008, .07, 8), M.brass, -L / 2 + i * bw, 2.44, .2, PI / 2);
    { const u = L / 2 - .32, lean = -.17; for (const a of [-.2, .2]) { p(s(.032, 2.5, .06, .008), M.wood, u + a, 1.24, .43, lean); p(new THREE.TorusGeometry(.03, .008, 8, 18, PI * 1.4), M.brass, u + a, 2.45, .235, 0, PI / 2); p(cyl(.045, .045, .022, 20), M.black, u + a, .045, .645, 0, 0, PI / 2); } for (let i = 0; i < 8; i++) { const y = .26 + i * .29; p(s(.38, .022, .075, .006), M.wood, u, y, .43 + (1.24 - y) * .172); } block(-14.5 + u, -3.62, .46, .42, 2.4); }
    // Зверху: коробки з архівом, глобус, рослини.
    for (const [u, w, h, m] of [[-3, .42, .24, M.cream], [-2.52, .36, .3, M.moss], [.9, .44, .22, M.graphite], [1.36, .34, .27, M.cream]]) { p(s(w, h, .3, .01), m, u, 2.86 + h / 2, 0); p(s(w + .02, .05, .32, .008), m, u, 2.86 + h - .02, 0); p(s(.1, .05, .006, .002), M.brass, u, 2.86 + h * .45, .153); }
    p(cyl(.09, .1, .02, 24), M.walnut, -.6, 2.87, 0); p(new THREE.SphereGeometry(.14, 30, 20), M.rust, -.6, 3.05, 0); p(new THREE.TorusGeometry(.158, .007, 8, 36), M.brass, -.6, 3.05, 0, 0, 0, .4); deskPlant(p, 2.5, 2.86, .02, 1.5); deskPlant(p, -1.6, 2.86, .02, 1.25);
    const spines = ['#d8d3c6', '#37505c', '#8c3f2f', '#4f6352', '#c79a3b', '#2b2f33', '#9aa5a8', '#b9674a', '#6b7f8c', '#e8e4da'];
    const items = [];
    for (let b = 0; b < bays; b++) levels.forEach((y0, l) => {
      const x0 = -14.5 - L / 2 + b * bw + .035, x1 = x0 + bw - .07, y = y0 + .016; let u = x0;
      if (l > 1 && l < 5) return; // ці полиці займають справжні документи
      const kind = (b * 3 + l * 2) % 7, end = kind === 0 ? x0 + .55 : kind === 3 ? x0 + .8 : x1 - rnd(.02, .16);
      while (u < end) { const w = rnd(.022, .055), h = rnd(.24, .37); if (u + w > x1) break; items.push([u + w / 2, y + h / 2, w * .94, h, rnd(.18, .24), rnd() < .04 ? .12 : 0]); u += w + (rnd() < .05 ? .03 : 0); }
      const q = batch.at(0, 0, -4.2);
      if (kind === 0) deskPlant(q, x1 - .26, y, 0, 1);
      if (kind === 3) { vase(q, x1 - .2, y, 0, 1.15, pick([M.rust, M.pot, M.moss])); }
      if (kind === 5 && x1 - u > .02) items.push([x1 - .01, y + .12, .02, .24, .2, 0]);
    });
    const books = new THREE.InstancedMesh(box(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: .8 }), items.length), o = new THREE.Object3D(), c = new THREE.Color();
    items.forEach(([x, y, w, h, d, tilt], i) => { o.position.set(x, y, -4.2 + (.24 - d) / 2); o.scale.set(w, h, d); o.rotation.z = tilt; o.updateMatrix(); books.setMatrixAt(i, o.matrix); books.setColorAt(i, c.set(pick(spines)).multiplyScalar(rnd(.8, 1.1))); });
    books.position.set(dx, 0, dz); books.castShadow = false; books.receiveShadow = true; group.add(books);
    shelf = { bays: Array.from({ length: bays }, (_, b) => ({ x0: -14.5 + dx - L / 2 + b * bw + .03, x1: -14.5 + dx - L / 2 + (b + 1) * bw - .03 })), rows: levels.slice(2, 5).map((y) => y + .017), signY: levels[5] + .0, front: -4.23 + .18 + dz };
    for (const x of [-16.7, -14.5, -12.3]) slot('shelf', x, -3.58, PI, 'read');
  }
  function loungeChair(x, z, ry, fabric) {
    const p = batch.at(x, 0, z, ry);
    p(s(.62, .15, .64, .05, 2), fabric, 0, .345, .02); p(s(.66, .56, .14, .06, 2), fabric, 0, .65, -.37, -.2);
    p(s(.7, .035, .7, .012), M.walnut, 0, .25, 0); p(s(.42, .13, .08, .04, 2), M.cream, 0, .85, -.32, -.2);
    for (const a of [-1, 1]) {
      p(s(.05, .03, .6, .012), M.walnut, a * .38, .58, -.03); p(cyl(.013, .013, .57, 8), M.graphite, a * .38, .29, .24); p(cyl(.013, .013, .57, 8), M.graphite, a * .38, .29, -.28); p(box(.03, .02, .55), M.graphite, a * .37, .235, -.02);
    }
    block(x, z - Math.cos(ry) * .06, .76, .76, .9); slot('sofa', x, z, ry, 'lounge', .42, { enter: 'front' });
  }
  const roundTable = (x, z, r, h, top) => { const p = batch.at(x, 0, z); p(cyl(r, r, .03, 40), top, 0, h, 0); p(cyl(r * .98, r * .9, .015, 40), top, 0, h - .022, 0); p(cyl(.022, .022, h, 12), M.graphite, 0, h / 2, 0); p(cyl(r * .5, r * .55, .018, 30), M.graphite, 0, .025, 0); block(x, z, r * 1.6, r * 1.6, h); return batch.at(x, h + .015, z); };
  function floorLamp(x, z, r = .2) {
    const p = batch.at(x, 0, z); p(cyl(.14, .15, .025, 28), M.brass, 0, .013, 0); p(cyl(.011, .011, 1.5, 10), M.brass, 0, .76, 0);
    p(cyl(r * .72, r, .27, 32, 1), M.lamp, 0, 1.6, 0); p(cyl(r * .73, r * .73, .012, 32), M.brass, 0, 1.74, 0); p(cyl(r * 1.01, r * 1.01, .012, 32), M.brass, 0, 1.465, 0);
    block(x, z, .28, .28, 1.7);
  }
  W(cyl(1.7, 1.7, .016, 64), M.rug, -15, .008, -1.2);
  { const q = roundTable(-15, -1.35, .34, .48, M.walnut); mug(q, .2, 0, .12, M.rust); notebook(q, -.18, 0, .1, .5, M.graphite); notebook(q, -.175, .014, .1, .9, M.moss);
    // Розгорнута книжка: дві вигнуті половини.
    for (const a of [-1, 1]) { const g = soft(.15, .018, .21, .006, 6), v = g.attributes.position; for (let i = 0; i < v.count; i++) v.setY(i, v.getY(i) + .016 * Math.sin((v.getX(i) * a + .075) / .15 * PI) ** .8 || v.getY(i)); g.computeVertexNormals(); q(g, M.white, a * .076 + .02, .016, -.12); q(s(.156, .005, .22, .002), M.rust, a * .078 + .02, .003, -.12); } }
  loungeChair(-16.05, -1.5, .35, M.rust); loungeChair(-13.95, -1.5, -.35, M.moss); floorLamp(-16.95, -2.1); pottedFicus(-17.35, .35, 1.15);

  // ---------- Чіл-зона ----------
  zone(-5, 2.5);
  W(s(5.6, .018, 4.4, .008), M.rug, 14.6, .009, -4.1);
  function sofaRun(x, z, ry, len, n, fabric, arms) {
    const p = batch.at(x, 0, z, ry), w = len / n;
    p(s(len, .14, .92, .03, 2), fabric, 0, .19, -.06); p(s(len, .44, .16, .06, 2), fabric, 0, .46, -.45);
    for (let i = 0; i < n; i++) { const u = -len / 2 + w * (i + .5); p(s(w - .012, .17, .74, .055, 2), fabric, u, .335, .03); p(s(w - .03, .36, .17, .075, 2), fabric, u, .6, -.32, -.17); }
    for (const a of arms) p(s(.17, .36, .92, .06, 2), fabric, a * (len / 2 + .05), .4, -.06);
    for (const a of [-1, 1]) for (const v of [-.42, .3]) p(cyl(.018, .014, .13, 8), M.graphite, a * (len / 2 - .15), .065, v);
    return p;
  }
  {
    const a = sofaRun(13.7, -1.95, PI, 5, 4, M.felt, [-1]), b = sofaRun(11.75, -3.85, PI / 2, 2.95, 2, M.felt, [1]);
    W(s(.16, .44, 1.05, .06, 2), M.felt, 11.28, .46, -1.9);
    a(s(.42, .4, .13, .06, 2), M.rust, -2.18, .6, -.1, -.3, .3); a(s(.4, .38, .13, .06, 2), M.cream, 1.72, .6, -.14, -.3, .1); b(s(.42, .4, .13, .06, 2), M.moss, 1.15, .6, -.12, -.3, -.3); b(s(.36, .34, .12, .055, 2), M.yellow, -1.05, .58, -.1, -.3, .2);
    a(s(.6, .02, .9, .01), M.rust, -1.25, .43, .04); 
    block(13.7, -1.88, 5.2, .96, .8); block(11.68, -3.85, .96, 3.15, .8);
    for (const x of [13.1, 14.35, 15.55]) slot('sofa', x, -1.95, PI, 'lounge', .42, { enter: 'front' });
    for (const z of [-4.55, -3.2]) slot('sofa', 11.75, z, PI / 2, 'lounge', .42, { enter: 'front' });
    const q = roundTable(14.3, -4.1, .5, .36, M.walnut), k = roundTable(14.95, -4.55, .3, .46, M.concrete);
    mug(q, .2, 0, .15); notebook(q, -.15, 0, -.1, .4, M.rust); notebook(q, -.13, .014, -.09, .8, M.moss); vase(k, 0, 0, 0, 1, M.moss); fern(k, 0, .2, 0, .9, 10);
    loungeChair(16.55, -4.5, -PI / 2, M.cream); loungeChair(14.3, -6.55, 0, M.cream);
    floorLamp(16.95, -2.0, .22);
  }
  // Великий екран процесу висить на склі серверної, його видно з робочих місць і з дивана.
  {
    const x = 14.75, y = 2.12, z = -.16, w = 4.1, h = w * 1000 / 1920; W(s(w + .09, h + .09, .06, .012), M.black, x, y, z); W(s(w * .8, .3, .05, .01), M.graphite, x, y, z + .05); screen(wall.material, x, y, z - .032, PI, w, h);
    for (const u of [-1.5, 1.5]) { W(box(.05, H, .05), M.graphite, x + u, H / 2, z + .1); W(s(.3, .02, .3, .006), M.graphite, x + u, .012, z + .1); }
    slot('board', x - 1.25, -.82, 0, 'point'); slot('board', x + 1.25, -.82, 0, 'point');
  }
  strelitzia(17.45, -1.0, .8); strelitzia(11.1, -10.35, 1.1, M.graphite); pottedFicus(17.4, -7, 1.05);
  {
    // Телескоп: штатив і труба, спрямована на місто.
    const ry = PI * .75, p = batch.at(16.4, 0, -9.4, ry);
    for (let i = 0; i < 3; i++) { const a = i * PI * 2 / 3, q = batch.at(16.4, 0, -9.4, ry + a); q(cyl(.015, .02, 1.02, 10), M.walnut, 0, .49, .17, -.31); q(box(.02, .012, .2), M.brass, 0, .42, .1); }
    p(cyl(.045, .06, .09, 18), M.graphite, 0, 1.0, 0); p(new THREE.SphereGeometry(.05, 16, 10), M.brass, 0, 1.06, 0);
    const tilt = PI / 2 - .1;
    p(cyl(.066, .05, .72, 28), M.white, 0, 1.13, .1, tilt); p(cyl(.078, .078, .14, 28), M.brass, 0, 1.166, .47, tilt); p(cyl(.054, .054, .04, 24), M.brass, 0, 1.097, -.23, tilt); p(cyl(.026, .026, .14, 16), M.graphite, 0, 1.087, -.32, tilt); p(cyl(.014, .014, .2, 10), M.graphite, 0, 1.22, .02, tilt);
    block(16.4, -9.4, .4, .4, 1.2); slot('telescope', 16.4 - Math.sin(ry) * .62, -9.4 - Math.cos(ry) * .62, ry, 'peek');
  }

  // ---------- Коворкінг ----------
  zone(1.3, -.4);
  {
    const p = batch.at(-2, 0, 1.6);
    p(s(5.2, .05, 1.3, .016, 2), M.wood, 0, .715, 0); p(box(4.6, .07, .08), M.graphite, 0, .655, 0);
    for (const u of [-2.2, 0, 2.2]) { for (const v of [-1, 1]) p(s(.055, .7, .055, .01), M.graphite, u, .345, v * .5, v * .06); p(box(.05, .05, 1.0), M.graphite, u, .665, 0); }
    p(s(1.5, .11, .2, .02), M.pot, 0, .795, 0); for (const u of [-.5, 0, .5]) fern(p, u, .84, 0, .85, 12);
    p(s(.3, .01, .1, .004), M.graphite, 1.5, .745, 0); p(s(.3, .01, .1, .004), M.graphite, -1.5, .745, 0);
    block(-2, 1.6, 5.2, 1.3, .76);
    [-1.95, -.65, .65, 1.95].forEach((u, i) => [-1, 1].forEach((v) => {
      const x = -2 + u, z = 1.6 + v * .85, ry = v < 0 ? 0 : PI, q = batch.at(x, 0, z, ry), n = i * 2 + (v > 0 ? 1 : 0);
      woodChair(x, z, ry, [M.moss, M.cream, M.rust, M.felt][(i + (v > 0 ? 2 : 0)) % 4]);
      if (n === 2 || n === 5) { notebook(q, 0, .74, .4, .1, M.graphite); mug(q, -.26, .74, .42, M.yellow); }
      else {
        laptop(q, 0, .74, .4); const c = Math.cos(ry), g = new THREE.PlaneGeometry(.285, .178), uv = g.attributes.uv, [u0, v0, uw, vh] = panels.rect(n % 6);
        for (let k = 0; k < 4; k++) uv.setXY(k, u0 + uv.getX(k) * uw, v0 + uv.getY(k) * vh);
        g.rotateY(PI).rotateX(.28).translate(0, .851, .5315).rotateY(ry).translate(x + dx, 0, z + dz); screens.get(panels.material).push(g);
        if (c > 0) mug(q, .27, .74, .36, pick([M.white, M.rust, M.moss]));
      }
      slot('cowork', x, z, ry, 'type', .46, { enter: 'back' });
    }));
    for (const x of [-3.7, -2, -.3]) {
      const q = batch.at(x, 1.95, 1.6); q(cyl(.006, .006, H - 2.18, 6), M.black, 0, (H - 1.95 + .22) / 2, 0);
      q(new THREE.LatheGeometry([[.03, .24], [.05, .22], [.09, .17], [.2, .05], [.24, 0], [.232, 0], [.19, .05], [.08, .16], [.03, .2]].map(([a, b]) => new THREE.Vector2(a, b)), 32), M.graphite); q(new THREE.SphereGeometry(.07, 18, 12), M.lamp, 0, .07, 0);
    }
  }
  zone(2.1, -.4);
  // Кашпо відділяє проходи від коворкінгу.
  {
    const p = batch.at(-6.6, 0, 1.6); p(s(.44, .6, 2.8, .015), M.graphite, 0, .33, 0); p(box(.38, .02, 2.72), M.soil, 0, .625, 0); p(box(.36, .04, 2.7), M.black, 0, .02, 0); block(-6.6, 1.6, .46, 2.82, 1.3);
    for (let i = 0; i < 6; i++) { const q = batch.at(-6.6, 0, .45 + i * .46, i); if (i % 2) fern(q, 0, .62, 0, 1.7, 20); else sansevieria(q, .62, .95, 13); }
  }
  zone(-3.3, -1.4);
  // Дерево в круглій лаві: якір порожнього центру.
  {
    const p = batch.at(7.6, 0, 3);
    p(new THREE.LatheGeometry([[.72, 0], [.72, .5], [.66, .5], [.66, .4]].map(([a, b]) => new THREE.Vector2(a, b)), 48), M.concrete); p(cyl(.67, .67, .02, 40), M.soil, 0, .42, 0);
    p(new THREE.LatheGeometry([[.74, .38], [1.2, .38], [1.215, .395], [1.215, .43], [1.2, .445], [.74, .445]].map(([a, b]) => new THREE.Vector2(a, b)), 64), M.wood);
    p(cyl(1.05, 1.05, .34, 48, 1), M.black, 0, .18, 0); block(7.6, 3, 2.2, 2.2, .45); block(7.6, 3, .8, .8, 2.6);
    ficus(7.6, .4, 3, 1.72, 17, 24, 1.5);
    for (let i = 0; i < 7; i++) { const a = i * .9; fern(batch.at(7.6, 0, 3, a), 0, .42, .45, 1, 9, leafDeep); }
  }

  // ---------- Кабінет власника ----------
  zone(5, 2.5); let owner = null;
  function paint(z0) {
    // Захід сонця над містом: шари вежі за вежею.
    const art = picture(1024, 640, (g, w, h) => { const sky = g.createLinearGradient(0, 0, 0, h); [['0', '#243a4e'], ['.45', '#c9694a'], ['.75', '#f0b45c'], ['1', '#f6d9a0']].forEach(([a, c]) => sky.addColorStop(+a, c)); g.fillStyle = sky; g.fillRect(0, 0, w, h); g.fillStyle = '#fbe6b4'; g.beginPath(); g.arc(w * .64, h * .52, 78, 0, 7); g.fill();
      ['#a75a45', '#6c4247', '#34323f', '#191d28'].forEach((c, k) => { g.fillStyle = c; for (let x = -20; x < w;) { const v = Math.abs(Math.sin(x * 3.7 + k * 9.1)), bw = 26 + v * 50 + k * 8, bh = h * (.2 + v * .3 - k * .035); g.fillRect(x, h - bh, bw + 1, bh); if (v > .82) g.fillRect(x + bw / 2 - 2, h - bh - 46, 4, 46); x += bw; } });
      g.globalAlpha = .07; for (let i = 0; i < 2600; i++) { g.fillStyle = i % 2 ? '#fff' : '#000'; g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 22, 2); } });
    W(s(1.78, 1.14, .04, .006), M.brass, -15.6, 1.86, z0 + .145); hang(art, -15.6, 1.86, z0 + .168, 0, 1.7, 1.06);
    const plate = picture(1024, 256, (g, w, h) => { g.fillStyle = '#1b2023'; g.fillRect(0, 0, w, h); g.strokeStyle = '#b8924a'; g.lineWidth = 8; g.strokeRect(14, 14, w - 28, h - 28); g.fillStyle = '#ecd9ab'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '600 104px "Avenir Next", system-ui, sans-serif'; g.fillText('Кабінет власника', w / 2, h / 2 + 4); });
    hang(plate, -12.4 + .045, 1.62, 3.66, PI / 2, .84, .21); W(s(.02, .23, .87, .004), M.brass, -12.4 + .03, 1.62, 3.66);
  }
  W(box(5.6, H, .14), M.plaster, -15.2, H / 2, 1); block(-15.2, 1, 5.6, .16, H);
  partition(-12.4, 1, 4.3, true); partition(-12.4, 5.8, 6, true); slidingDoor(-12.4, 4.3, 5.8, 1, 2.75, true, 'Кабінет');
  [[1, 6, 3.52, M.moss]].forEach(([z0, z1, z, accent], r) => {
    W(s(5.3, .014, 4.7, .006), carpetDark, -15.25, .007, (z0 + z1) / 2);
    for (let i = 0; i < 5; i++) W(s(.86, 2.5, .05, .02), accent, -17.3 + i * .9, 1.5, z0 + .1);
    W(box(3.2, 2.42, .03), M.walnut, -15.95, 1.25, z1 - .11);
    W(s(3.5, .014, 2.9, .006), M.rug, -15.7, .02, z);
    // Стіл власника: обличчям до зали, за спиною місто.
    const x = -16.95, ry = PI / 2, p = batch.at(x, 0, z, ry), top = .762;
    p(s(1.96, .05, .98, .014), M.walnut, 0, .737, .72); p(s(1.15, .006, .56, .004), M.black, 0, .765, .56); p(box(1.92, .012, .94), M.brass, 0, .705, .72);
    for (const u of [-.74, .74]) { p(s(.42, .66, .8, .012), M.walnut, u, .365, .72); p(box(.4, .05, .74), M.black, u, .025, .72); for (let i = 0; i < 3; i++) { p(s(.4, .2, .02, .006), M.walnut, u, .16 + i * .205, .315); p(s(.14, .014, .022, .005), M.brass, u, .2 + i * .205, .3); } }
    p(s(1.08, .52, .03, .008), M.walnut, 0, .43, 1.06); for (let i = 0; i < 7; i++) p(box(.012, .5, .012), M.brass, -.48 + i * .16, .43, 1.078);
    { const f = { x: x + .8, z: z - .56, ry: ry + .42 }; monitor(f, 0, 1.13, .02, .72, .405, panels.material, panels.rect(PANEL.tokens)); }
    { const k = batch.at(x, .03, z, ry); keyboard(k, 0, .5); deskLamp(k, -.84, .98); } mug(p, -.52, top, .5, M.black); notebook(p, .52, top, .5, -.12, M.rust);
    p(s(.3, .06, .012, .004), M.brass, -.1, top + .04, 1.1, .35); p(s(.32, .016, .06, .005), M.walnut, -.1, top + .008, 1.09); // табличка на столі
    p(cyl(.04, .036, .1, 18), M.brass, -.72, top + .05, .86); for (let i = 0; i < 4; i++) p(cyl(.004, .004, .16, 6), i % 2 ? M.black : M.yellow, -.72 + (i - 1.5) * .012, top + .13, .86, (i - 1) * .09, 0, (i - 1.5) * .12);
    p(cyl(.07, .08, .018, 24), M.walnut, -.42, top + .009, .98); p(new THREE.SphereGeometry(.095, 28, 18), M.moss, -.42, top + .135, .98); p(new THREE.TorusGeometry(.108, .005, 8, 32), M.brass, -.42, top + .135, .98, 0, 0, .4);
    // Шкіряне крісло з високою спинкою.
    { const c = batch.at(x, 0, z, ry); for (let i = 0; i < 5; i++) { const t = i / 5 * PI * 2; c(s(.05, .028, .3, .01), M.brass, Math.sin(t) * .16, .075, Math.cos(t) * .16, 0, t); c(cyl(.03, .03, .045, 14), M.black, Math.sin(t) * .3, .03, Math.cos(t) * .3, 0, t, PI / 2); }
      c(cyl(.03, .03, .3, 16), M.steel, 0, .22, 0); c(s(.6, .13, .58, .055, 3), M.black, 0, .42, 0); c(s(.56, .78, .13, .06, 3), M.black, 0, .86, -.29, -.12); c(s(.42, .17, .1, .045, 3), M.black, 0, 1.24, -.31, -.12); for (const y of [.64, .82, 1]) c(s(.5, .15, .05, .022, 2), M.black, 0, y, -.215 - (y - .64) * .12, -.12);
      for (const u of [-.33, .33]) { c(s(.075, .05, .38, .02, 2), M.black, u, .65, -.02); c(s(.03, .22, .05, .01), M.brass, u, .53, -.06); } }
    block(-16.23, z, .98, 1.96, 1.1);
    // Два крісла для відвідувачів.
    for (const v of [.1]) { const c = batch.at(-14.75, 0, z + v, -PI / 2 + v); c(s(.56, .13, .54, .05, 3), M.rust, 0, .41, 0); c(s(.56, .42, .11, .05, 3), M.rust, 0, .68, -.25, -.16); for (const u of [-.29, .29]) c(s(.07, .32, .5, .03, 2), M.rust, u, .5, -.02); for (const u of [-.2, .2]) for (const w of [-.19, .19]) c(cyl(.014, .011, .34, 10), M.brass, u, .17, w); block(-14.75, z + v, .54, .54, .8); }
    // Стелаж на всю південну стіну: нагороди, книжки, бар і сейф.
    { const q = batch.at(-15.95, 0, z1 - .13, PI), L = 3.2, D = .36; for (let i = 0; i < 5; i++) q(s(.035, 2.42, D, .006), M.walnut, -L / 2 + i * L / 4, 1.25, D / 2);
      for (const y of [.06, .82, 1.32, 1.82, 2.45]) q(s(L + .03, .035, D, .006), M.walnut, 0, y, D / 2); for (const y of [1.3, 1.8, 2.43]) q(box(L - .1, .008, .015), M.lamp, 0, y, D - .03);
      for (const i of [0, 1, 3]) { const u = -L / 2 + L / 4 * (i + .5); q(s(L / 4 - .045, .7, .022, .006), M.walnut, u, .44, D - .01); q(s(.012, .16, .02, .004), M.brass, u + .3, .5, D + .008); }
      const safe = -L / 2 + L / 4 * 2.5; q(s(.68, .68, .32, .02), M.graphite, safe, .43, .17); q(s(.58, .58, .02, .012), M.steel, safe, .43, .34); q(cyl(.075, .075, .03, 32), M.black, safe - .08, .47, .36, PI / 2); q(cyl(.02, .02, .05, 16), M.brass, safe - .08, .47, .37, PI / 2); for (let i = 0; i < 3; i++) q(cyl(.008, .008, .2, 8), M.brass, safe + .14, .43, .375, 0, 0, i * PI / 3);
      const tint = [M.moss, M.rust, M.cream, M.graphite, M.yellow, M.white]; let n = 3; const shelfOf = (i, y, count, from = -.34) => { let u = -L / 2 + L / 4 * (i + .5) + from; for (let k = 0; k < count; k++) { n = (n * 7 + 5) % 97; const w = .022 + n % 4 * .007, h = .26 + n % 5 * .028; q(s(w, h, .2, .004), tint[n % 6], u + w / 2, y + .018 + h / 2, .17, 0, 0, k === count - 1 ? -.13 : 0); u += w + .003; } };
      shelfOf(0, 1.32, 11); shelfOf(1, 1.82, 15); shelfOf(3, 1.32, 9); shelfOf(2, 1.82, 8);
      const cup = (u, y, k) => { q(s(.12 * k, .06 * k, .12 * k, .006), M.black, u, y + .03 * k, .2); q(new THREE.LatheGeometry([[0, 0], [.05, 0], [.045, .012], [.014, .03], [.012, .09], [.03, .11], [.065, .15], [.08, .25], [.074, .25], [.058, .155], [0, .125]].map(([a, b]) => new THREE.Vector2(a * k, b * k)), 28), M.brass, u, y + .06 * k, .2); for (const a of [-1, 1]) q(new THREE.TorusGeometry(.036 * k, .006 * k, 8, 18, PI), M.brass, u + a * .072 * k, y + .24 * k, .2, 0, 0, -a * PI / 2); };
      cup(-1.35, 1.838, 1.35); cup(-1.03, 1.838, 1); cup(.95, 1.838, 1.1); q(s(.3, .24, .02, .006), M.brass, 1.33, 1.965, .14, -.14); q(s(.26, .2, .022, .004), M.moss, 1.33, 1.965, .146, -.14); q(cyl(.05, .05, .024, 24), M.yellow, 1.33, 1.98, .15, PI / 2 - .14);
      for (let i = 0; i < 3; i++) { const u = -.62 + i * .17; q(cyl(.045, .045, .15, 24), i === 1 ? M.moss : M.rust, u, 1.415, .18); q(cyl(.016, .04, .06, 20), i === 1 ? M.moss : M.rust, u, 1.52, .18); q(cyl(.018, .018, .035, 16), M.black, u, 1.565, .18); } for (let i = 0; i < 3; i++) q(cyl(.034, .03, .075, 20), M.steel, -.17 + i * .001, 1.375, .1 + i * .085);
      vase(q, .4, 1.34, .18, 1.15, M.pot); deskPlant(q, -1.2, .84, .18, 1.3); q(s(.5, .06, .24, .01), M.graphite, .4, .87, .19); q(cyl(.1, .1, .012, 36), M.black, .33, .906, .19); q(s(.02, .012, .14, .004), M.brass, .55, .912, .2, 0, .3); shelfOf(3, .82, 13); shelfOf(1, .82, 6, 0);
      block(-15.95, z1 - .31, L, .4, 2.4); }
    // Диван під картиною.
    { const q = sofaRun(-13.72, z0 + .72, 0, 1.9, 2, M.felt, [-1, 1]); q(s(.42, .4, .13, .06, 2), M.rust, -.68, .6, -.1, -.3, .25); q(s(.4, .38, .13, .06, 2), M.moss, .7, .6, -.12, -.3, -.2); block(-13.72, z0 + .62, 2.2, .95, .8); }
    floorLamp(-17.45, z0 + .55); pottedFicus(-13.85, z1 - .42, 1.0);
    // Тумба з макетом міста.
    { const q = batch.at(-12.68, 0, 2.98, -PI / 2); q(s(1.15, .5, .4, .012), M.walnut, 0, .29, 0); q(box(1.05, .06, .34), M.black, 0, .03, 0); q(s(1.1, .03, .38, .006), M.graphite, 0, .555, 0); block(-12.68, 2.98, .42, 1.15, 1);
      for (let i = 0; i < 11; i++) for (let k = 0; k < 4; k++) { const v = Math.sin(i * 12.9 + k * 78.2) * 43758.5, h = .04 + (v - Math.floor(v)) ** 2 * .3; if (i === 5 && k === 2) continue; q(box(.062, h, .062), (i + k) % 5 ? M.white : M.wood, (i - 5) * .094, .57 + h / 2, (k - 1.5) * .088); } q(box(.066, .42, .066), M.brass, 0, .78, .044); }
    paint(z0); owner = { x: x + dx, z: z + dz, yaw: -PI / 2, out: { x: -17.1 + dx, z: z - 1.35 + dz } };
  });

  // ---------- Кухня ----------
  zone(1.6, -2.5);
  {
    const p = batch.at(-1.1, 0, 11, PI); // локальний +z дивиться в зал, +x світу = −x локально
    const L = 6.8; p(box(L - .05, .1, .5), M.black, 0, .05, .27); p(box(L, .78, .58), M.graphite, 0, .49, .3);
    for (let i = 0; i < 11; i++) { const w = L / 11, u = -L / 2 + w * (i + .5); p(s(w - .008, .765, .022, .006), M.moss, u, .49, .6); p(s(.13, .012, .018, .004), M.brass, u, .8, .62); }
    p(s(L + .02, .04, .66, .01), M.stone, 0, .9, .33); p(box(L, .58, .015), M.white, 0, 1.21, .01);
    for (let i = 1; i < 23; i++) p(box(.004, .58, .003), M.felt, -L / 2 + i * .296, 1.21, .019); for (const y of [1.07, 1.21, 1.35]) p(box(L, .004, .003), M.felt, 0, y, .019);
    for (const y of [1.52, 1.92]) { p(s(5.6, .04, .3, .01), M.wood, .5, y, .16); for (const u of [-2, .5, 3]) p(box(.025, .06, .26), M.brass, u, y - .045, .14); }
    p(box(5.4, .012, .025), M.lamp, .5, 1.493, .24);
    for (let i = 0; i < 9; i++) mug(p, -2 + i * .16, 1.54, .16 + (i % 2) * .05, pick([M.white, M.cream, M.moss, M.rust]));
    for (let i = 0; i < 7; i++) { p(cyl(.05, .05, .15, 16), pick([M.cream, M.rust, M.yellow, M.white]), -.3 + i * .15, 1.615, .16); p(cyl(.052, .052, .02, 16), M.walnut, -.3 + i * .15, 1.7, .16); }
    for (let k = 0; k < 3; k++) for (let i = 0; i < 6; i++) p(cyl(.11, .075, .012, 20), k % 2 ? M.white : M.cream, 1.4 + k * .3, 1.546 + i * .013, .16);
    deskPlant(p, 2.7, 1.54, .16, 1.2); deskPlant(p, -1.7, 1.94, .16, 1.3); vase(p, -.6, 1.94, .16, 1, M.rust); vase(p, -.35, 1.94, .16, .8, M.pot); vase(p, 1.9, 1.94, .16, 1.1, M.moss); p(new THREE.LatheGeometry([[0, .01], [.08, 0], [.17, .09], [.165, .09], [.07, .015]].map(([a, b]) => new THREE.Vector2(a, b)), 24), M.wood, .9, 1.94, .16);
    // Кавомашина.
    const c = batch.at(-2.6, .92, 11, PI);
    c(s(.5, .06, .46, .015), M.black, 0, .04, .34); c(s(.5, .4, .24, .025, 2), M.steel, 0, .27, .22); c(s(.5, .13, .46, .03, 2), M.steel, 0, .41, .33); c(s(.42, .008, .24, .003), M.steel, 0, .075, .42); c(box(.3, .06, .01), M.black, 0, .42, .565); c(box(.05, .02, .012), M.lamp, .1, .42, .566);
    for (const u of [-.12, .12]) { c(cyl(.034, .038, .05, 16), M.black, u, .32, .44); c(cyl(.01, .01, .13, 8), M.walnut, u, .31, .52, PI / 2 - .1); mug(c, u, .08, .44); }
    for (let i = 0; i < 6; i++) mug(c, -.18 + (i % 3) * .14, .475, .25 + Math.floor(i / 3) * .13, i % 2 ? M.white : M.cream);
    c(cyl(.075, .075, .24, 20), M.graphite, -.45, .12, .3); c(cyl(.085, .055, .16, 20), M.steel, -.45, .32, .3); c(cyl(.086, .086, .015, 20), M.black, -.45, .405, .3);
    // Мийка, кран, чайник, дошка.
    const k = batch.at(.5, .92, 11, PI);
    k(s(.62, .008, .42, .003), M.steel, 0, .003, .34); k(box(.54, .006, .34), M.black, 0, .006, .34); k(cyl(.014, .014, .26, 12), M.brass, 0, .13, .1); k(new THREE.TorusGeometry(.08, .012, 8, 16, PI), M.brass, 0, .26, .18, 0, PI / 2); k(cyl(.012, .012, .06, 10), M.brass, 0, .23, .26); k(box(.07, .012, .014), M.brass, .06, .05, .1);
    k(new THREE.LatheGeometry([[0, 0], [.095, 0], [.09, .1], [.05, .18], [0, .19]].map(([a, b]) => new THREE.Vector2(a, b)), 22), M.black, -.75, 0, .3); k(new THREE.TorusGeometry(.07, .009, 6, 14, PI), M.walnut, -.75, .16, .3); k(s(.3, .42, .025, .01), M.wood, .95, .21, .08, -.14); k(s(.24, .32, .022, .01), M.walnut, 1.1, .16, .12, -.18);
    // Холодильник.
    fridge = createFridge(M, 2.68 + dx, 11 + dz); group.add(fridge.group); slot('fridge', 2.6, 9.62, 0, 'grab');
    block(-.75, 10.68, 7.5, .66, 1.4);
    slot('coffee', -2.6, 9.98, 0, 'drink');
  }
  {
    const p = batch.at(-.6, 0, 7.9); p(box(2.9, .1, .5), M.black, 0, .05, .08); p(box(3, .8, .56), M.black, 0, .48, .08);
    for (let i = 0; i < 40; i++) p(box(.05, .8, .025), M.walnut, -1.46 + i * .075, .48, -.21); for (let i = 0; i < 5; i++) p(s(.592, .79, .02, .006), M.walnut, -1.2 + i * .6, .48, .37);
    p(s(3.2, .05, .9, .014, 2), M.stone, 0, .895, 0); for (const u of [-1.52, 1.52]) p(s(.05, .87, .84, .01), M.stone, u, .435, 0);
    p(new THREE.LatheGeometry([[0, .012], [.09, 0], [.19, .1], [.182, .1], [.08, .02]].map(([a, b]) => new THREE.Vector2(a, b)), 28), M.wood, .5, .92, .02); for (const [u, y, v] of [[.42, .985, 0], [.55, .985, -.05], [.52, .985, .09], [.49, 1.05, .01]]) p(new THREE.SphereGeometry(.046, 14, 10), M.yellow, u, y, v);
    mug(p, -.3, .92, .2); mug(p, -.9, .92, -.2, M.moss); vase(p, -1.15, .92, .1, 1, M.pot); fern(p, -1.15, 1.13, .1, 1.1, 12); block(-.6, 7.9, 3.2, .9, .92);
    for (const u of [-1, 0, 1]) {
      const q = batch.at(-.6 + u, 0, 7.18, u * .3); q(cyl(.18, .17, .04, 28), M.wood, 0, .67, 0); q(new THREE.TorusGeometry(.165, .008, 6, 26), M.graphite, 0, .24, 0, PI / 2);
      for (let i = 0; i < 4; i++) { const a = i * PI / 2 + PI / 4; batch.at(-.6 + u, 0, 7.18, u * .3 + a)(cyl(.011, .011, .66, 8), M.graphite, 0, .325, .145, -.11); }
      block(-.6 + u, 7.18, .34, .34, .7);
      const l = batch.at(-.6 + u, 2.0, 7.9); l(cyl(.005, .005, H - 2.25, 6), M.black, 0, (H - 2 + .25) / 2, 0); l(cyl(.03, .03, .05, 12), M.brass, 0, .25, 0); l(new THREE.SphereGeometry(.12, 24, 16), M.lamp, 0, .11, 0);
    }
    slot('coffee', -.1, 8.72, PI, 'drink'); slot('coffee', 1.0, 8.72, PI, 'drink');
  }

  // ---------- Ліфти ----------
  zone(2.9, -2.5);
  const liftTex = canvasTexture(256, 64, (g, w, h) => { g.fillStyle = '#0c0f11'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffb648'; g.font = `600 42px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('▲  42', w / 2, h / 2 + 3); });
  const liftMat = live(liftTex.texture);
  {
    for (let i = 2; i < 4; i++) W(s(1.42, H - .02, .04, .008), M.concrete, -10.65 + i * 1.43, H / 2, 10.98);
    W(s(1.42, H - 2.38, .04, .008), M.concrete, -9.22, (H + 2.36) / 2, 10.98); W(box(.34, 2.36, .04), M.concrete, -8.68, 1.18, 10.98);
    for (const x of [-9.5, -7.5]) {
      const p = batch.at(x, 0, 10.96, PI);
      p(s(.09, 2.5, .13, .01), M.graphite, -.7, 1.25, .04); p(s(.09, 2.5, .13, .01), M.graphite, .7, 1.25, .04); p(s(1.49, .28, .13, .01), M.graphite, 0, 2.5, .04);
      if (x > -9) for (const u of [-1, 1]) { p(s(.646, 2.34, .03, .005), M.steel, u * .326, 1.18, .02); p(box(.004, 2.3, .004), M.graphite, u * .44, 1.18, .036); }
      p(box(1.3, .015, .12), M.steel, 0, .008, .06); screen(liftMat, x, 2.5, 10.853, PI, .5, .125);
    }
    const p = batch.at(-8.5, 1.12, 10.95, PI); p(s(.11, .3, .02, .008), M.steel, 0, 0, .01); for (const y of [-.05, .05]) { p(cyl(.024, .024, .012, 18), M.graphite, 0, y, .022, PI / 2); p(new THREE.TorusGeometry(.024, .003, 5, 20), M.lamp, 0, y, .028); }
    W(s(3.4, .012, 1.1, .005), carpetDark, -8.5, .006, 10.2);
  }
  // ---------- Серверна ----------
  zone(-5, -2.5);
  partition(5, 11.5, 18, false); partition(11.5, 5, 6, true); partition(11.5, 7.5, 11, true); slidingDoor(11.5, 6, 7.5, -1, 8.3, false);
  W(box(6.4, .012, 5.9), new THREE.MeshStandardMaterial({ color: '#737b80', roughness: .45 }), 14.75, .006, 8); for (let x = 12.1; x < 18; x += .6) W(box(.008, .002, 5.9), M.graphite, x, .013, 8); for (let z = 5.6; z < 11; z += .6) W(box(6.4, .002, .008), M.graphite, 14.75, .013, z);
  const leds = [];
  function rack(x, z) {
    const p = batch.at(x, 0, z, PI); p(s(.594, 2.12, .84, .01), M.black, 0, 1.08, 0); for (const u of [-.265, .265]) p(box(.03, 2.02, .02), M.graphite, u, 1.08, .425);
    for (let i = 0; i < 11; i++) {
      const y = .19 + i * .172, blank = rnd() < .14; p(box(.49, .16, .014), blank ? M.black : M.graphite, 0, y, .424); if (blank) continue;
      p(box(.012, .1, .03), M.steel, -.225, y, .438); p(box(.012, .1, .03), M.steel, .225, y, .438);
      const n = i % 3 === 0 ? 10 : 5; for (let k = 0; k < n; k++) leds.push([x + .19 - k * .024, y + (i % 2 ? .035 : -.035), z - .4325, rnd(0, 40), rnd()]);
      if (i % 3) for (let k = 0; k < 4; k++) p(box(.055, .09, .006), M.black, -.13 + k * .068 + .0, y - .0, .433);
    }
  }
  for (let i = 0; i < 5; i++) rack(14.75 + i * .6, 7.95); for (let i = 0; i < 7; i++) rack(13.75 + i * .6, 10.5);
  block(15.95, 7.95, 3, .86, 2.2); block(15.55, 10.5, 4.2, .86, 2.2);
  for (const z of [7.95, 10.5]) { for (const v of [-.18, .18]) W(box(5.6, .05, .015), M.steel, 14.9, 2.62, z + v); for (let x = 12.2; x < 17.7; x += .28) W(box(.015, .015, .36), M.steel, x, 2.6, z); for (const [v, m] of [[-.09, M.yellow], [-.03, M.black], [.04, M.black], [.1, M.moss]]) W(cyl(.02, .02, 5.5, 8), m, 14.9, 2.63, z + v, 0, 0, PI / 2); }
  linear(14.8, 6.3, 4.6, coolLamp, false, 3.2); linear(14.8, 9.2, 4.6, coolLamp, false, 3.2);
  {
    const x = 12.55, z = 9.85, p = batch.at(x, 0, z); p(s(.8, .04, .46, .01), M.graphite, 0, .94, .45, -.08); p(s(.6, .92, .34, .015), M.black, 0, .46, .52); p(s(.42, .016, .14, .005), M.steel, 0, .968, .36, -.08);
    p(s(.72, .44, .03, .01), M.black, 0, 1.28, .6); screen(panels.material, x, 1.28, z + .578, PI, .68, .4, ...panels.rect(PANEL.feed)); p(cyl(.02, .02, .2, 10), M.steel, 0, 1.03, .62);
    block(x, z + .5, .8, .5, 1.4); slot('rack', x, z, 0, 'type'); slot('rack', 15.3, 7.02, 0, 'point'); slot('rack', 16.6, 7.02, 0, 'point');
  }
  const ledMesh = new THREE.InstancedMesh(box(.011, .011, .004), new THREE.MeshBasicMaterial(), leds.length);
  { const m = new THREE.Matrix4(); leds.forEach(([x, y, z], i) => { ledMesh.setMatrixAt(i, m.makeTranslation(x + dx, y, z + dz)); ledMesh.setColorAt(i, new THREE.Color(0, 1, .5)); }); group.add(ledMesh); }
  const ledColours = [[.25, 2.6, 1.1], [.3, 1.4, 3], [2.8, 1.5, .25]].map((c) => new THREE.Color(...c)), ledOff = new THREE.Color(.02, .05, .05);

  zone(0, 0);

  // ---------- Тераса ----------
  {
    const x0 = TERRACE.x0, x1 = TERRACE.x1, z0 = TERRACE.z0, z1 = -Z, len = x1 - x0, mid = (x0 + x1) / 2, depth = z1 - z0, zm = (z0 + z1) / 2;
    W(box(len + .3, .34, depth + .15), M.concrete, mid, -.19, zm - .1); W(box(len, .03, depth), M.deck, mid, -.012, zm - .08);
    // Скляна огорожа з дерев'яним поручнем.
    const rail = (ux, uz, l, alongZ) => { const n = Math.round(l / 1.55); pane(panes, ux, .58, uz, l, .92, alongZ); W(alongZ ? s(.09, .045, l, .015) : s(l, .045, .09, .015), M.walnut, ux, 1.09, uz); W(alongZ ? box(.05, .06, l) : box(l, .06, .05), M.graphite, ux, .06, uz); for (let i = 0; i <= n; i++) { const o = -l / 2 + i * l / n; W(box(.035, 1.06, .035), M.graphite, ux + (alongZ ? 0 : o), .54, uz + (alongZ ? o : 0)); } block(ux, uz, alongZ ? .12 : l, alongZ ? l : .12, 1.12); };
    rail(mid, z0, len, false); rail(x0, zm, depth, true); rail(x1, zm, depth, true); block((x0 - X) / 2 - .1, zm - .2, X + x0 - .1, depth, 3);
    // Дощаті кашпо з травами по кутах і під стіною переговорної.
    for (const [x, z, w, d] of [[-4.95, -11.35, .7, 1.2], [12.45, -11.3, .7, 1.3], [5.75, -8.95, 2.4, .5]]) { W(s(w, .55, d, .012), M.wood, x, .28, z); W(box(w - .07, .02, d - .07), M.soil, x, .55, z); block(x, z, w, d, 1.1); const n = Math.round(w * d * 11); for (let i = 0; i < n; i++) { const px = x + (rnd() - .5) * (w - .3), pz = z + (rnd() - .5) * (d - .3); if (i % 2) fern(W, px, .55, pz, 1.7, 16); else sansevieria(batch.at(px, 0, pz, i), .55, 1.1, 10); } }
    // Лаунж і високі столики для пива.
    W(s(3.3, .016, 2.1, .006), M.carpet, -2.9, .012, -10.35);
    for (const [x, ry] of [[-4.0, .9], [-2.9, 0], [-1.8, -.9]]) { const z = x === -2.9 ? -10.75 : -10.2; loungeChair(x, z, ry, x === -2.9 ? M.rust : M.cream); slots.at(-1).kind = 'terrace'; }
    { const q = roundTable(-2.9, -9.75, .3, .42, M.walnut); vase(q, 0, 0, 0, .9, M.moss); fern(q, 0, .18, 0, .8, 9); }
    for (const [x, z] of [[3.4, -10.4], [11, -10]]) { roundTable(x, z, .34, 1.04, M.walnut); slot('terrace', x - .62, z, PI / 2, 'stand'); slot('terrace', x + .62, z, -PI / 2, 'stand'); }
    slot('terrace', 8.6, -11.72, PI, 'stand'); slot('terrace', 1.2, -11.72, PI, 'stand');
    // Гірлянда над терасою.
    const pole = [x0 + .15, 1.2, 7.1, x1 - .15]; for (const x of pole) W(cyl(.022, .028, 2.75, 12), M.graphite, x, 1.38, z0 + .16);
    for (let k = 0; k < 3; k++) { const a = pole[k], b = pole[k + 1], pts = []; for (let i = 0; i <= 14; i++) { const t = i / 14, x = a + (b - a) * t, y = 2.72 - Math.sin(t * PI) * .34; pts.push([x, y, z0 + .16]); if (i && i < 14 && i % 2) { W(cyl(.012, .012, .05, 8), M.black, x, y - .03, z0 + .16); W(new THREE.SphereGeometry(.036, 12, 9), M.lamp, x, y - .085, z0 + .16); } } W(tube(pts, .006, 28, 5), M.black); }
    for (let i = 0; i < 8; i++) slot('guard', -3.6 + i * 2.1, z0 + .52, PI, 'aim');
  }

  // ---------- Збірка ----------
  const pieces = raw.build(group); // деталі оболонки (без меблів) стоять у нульовій системі координат
  for (const p of pieces) if (!p.place.x && !p.place.y && !p.place.z) p.place = null;
  // Світильники не мають затіняти себе й підлогу під собою.
  group.children.forEach((m) => { if (m.material === M.lamp || m.material === coolLamp || m.material === M.rug || m.material === M.carpet) m.castShadow = false; });
  for (const [mat, list] of screens) { const m = new THREE.Mesh(mergeGeometries(list), mat); group.add(m); let start = 0; for (const g of list) { g.computeBoundingBox(); const count = g.attributes.position.count; pieces.push({ mesh: m, start, count, screen: true, place: null, min: g.boundingBox.min.clone(), max: g.boundingBox.max.clone() }); start += count; } }
  // Опис кожного скла в злитій сітці: damage.js вибиває їх поодинці.
  let vertex = 0; const glassInfo = panes.map((g) => { g.computeBoundingBox(); const { min, max } = g.boundingBox, start = vertex, count = g.attributes.position.count, alongZ = max.x - min.x < .01; vertex += count; return { start, count, min, max, alongZ, facade: alongZ ? Math.abs(min.x) > X - .1 && min.z > -Z - .1 : min.z < -Z + .2 && min.z > -Z - .1 }; });
  const glass = { mesh: clearLayer(panes, glassMat), panes: glassInfo }; clearLayer(frost, frostMat);

  // Стулки лівого ліфта: open(0..1) ховає їх у бічні стіни.
  const leaves = [-1, 1].map((u) => { const pivot = new THREE.Group(), b = new Batch(), p = b.at(); p(s(.646, 2.34, .03, .005), M.steel, -u * .323, 1.18, 0); p(box(.004, 2.3, .004), M.graphite, -u * .21, 1.18, -.017); b.build(pivot); pivot.position.set(LIFT.x + u * .649, 0, LIFT.z); group.add(pivot); return pivot; });
  const lift = { x: LIFT.x, z: LIFT.z, called: 0, open(k) { k = Math.max(k, this.called); for (const l of leaves) l.scale.x = 1 - .94 * k; } };

  // ---------- Світло ----------
  const sun = new THREE.DirectionalLight('#fff', 1); sun.position.copy(SUN_DIR).multiplyScalar(40); sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -.0003; sun.shadow.normalBias = .03;
  // Межі карти тіней рахуються з кутів поверху й тераси: інакше кут стелі випадає з карти й тінь обривається рівною лінією.
  {
    const cam = sun.shadow.camera, eye = new THREE.Matrix4().lookAt(sun.position, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)).setPosition(sun.position).invert(), fit = new THREE.Box3();
    for (const x of [-X - .6, X + .6]) for (const y of [-.4, H + .5]) for (const z of [TERRACE.z0 - .5, Z + .6]) fit.expandByPoint(new THREE.Vector3(x, y, z).applyMatrix4(eye));
    Object.assign(cam, { left: fit.min.x, right: fit.max.x, bottom: fit.min.y, top: fit.max.y, near: Math.max(.5, -fit.max.z - 1), far: -fit.min.z + 1 }); cam.updateProjectionMatrix();
  }
  const hemi = new THREE.HemisphereLight('#e8eff6', '#b9b4ab', 1), hemiDay = new THREE.Color('#dfe9f2'), hemiNight = new THREE.Color('#f3e6d8');
  const points = [
    ['#ffd2a0', 20, 11, -.4, 3.05, -4.3], ['#a9c8ff', 9, 9, 9.6, 3, 4.2], ['#ffcf9a', 11, 7, 5.4, 3, -4.6], ['#ffcf9a', 11, 7, -9.4, 1.95, -5.3],
    ['#ffc98f', 13, 8, -.7, 1.85, 2.2], ['#ffc98f', 12, 8, 1, 2.3, 6.2], ['#ffbd7a', 9, 8, 10.6, 1.9, -.5], ['#ffc98f', 12, 11, 3.5, 2.5, -10.9], ['#ffcf9a', 17, 11, -7.4, 3, 1.8],
  ].map(([c, power, dist, x, y, z]) => { const l = new THREE.PointLight(new THREE.Color(c).lerp(new THREE.Color('#fff'), .5), 0, dist, 1.7); l.position.set(x, y, z); l.userData.power = power; group.add(l); return l; });
  // Лампи світять униз конусами з тінями; точкові джерела лишаються слабким розсіяним світлом від стін і стелі.
  const spots = [
    ['#ffd2a0', 62, 11, -.4, 3.2, -4.4, 1.2], ['#ffcf9a', 34, 8, -9.4, 2.08, -5.3, 1.25], ['#ffc98f', 34, 8, -.7, 1.88, 1.2, 1.25], ['#ffc98f', 34, 8, 1, 1.95, 5.4, 1.25],
    ['#ffbd7a', 44, 10, 10.2, 3.25, -1.6, 1.2], ['#ffcf9a', 50, 10, -6.6, 3.25, 1.8, 1.2], ['#ffd2a0', 46, 9, 5.2, 3.25, -5, 1.2], ['#ffc98f', 38, 9, -10.2, 3.2, 6, 1.2],
  ].map(([c, power, dist, x, y, z, angle]) => { const l = new THREE.SpotLight(new THREE.Color(c).lerp(new THREE.Color('#fff'), .4), 0, dist, angle, .55, 1.7); l.position.set(x, y, z); l.target.position.set(x, 0, z + .01); l.userData.power = power; l.castShadow = true; l.shadow.mapSize.set(1024, 1024); l.shadow.camera.near = .12; l.shadow.bias = -.0012; l.shadow.normalBias = .02; l.shadow.radius = 2.5; l.shadow.autoUpdate = false; l.shadow.needsUpdate = true; group.add(l, l.target); return l; });
  let turnOf = 0;
  /** Тіні ламп оновлюються по черзі: дві найближчі до гравця щокадру, решта по одній. */
  function light(at) { const near = [...spots].sort((a, b) => Math.hypot(a.position.x - at.x, a.position.z - at.y) - Math.hypot(b.position.x - at.x, b.position.z - at.y)), on = glow > .3; if (on) near[0].shadow.needsUpdate = true; turnOf = (turnOf + 1) % (spots.length * (on ? 1 : 12)); if (turnOf % 2 === 0 && on) near[1].shadow.needsUpdate = true; const s = spots[turnOf]; if (s) s.shadow.needsUpdate = true; }
  group.add(sun, sun.target, hemi);

  let glow = 0; // миготіння ламп: 1 = звичайне світло
  const BOUNCE = .34;
  let power = 1, amb = 1; const screenMats = [];
  /** Живлення поверху: 0 гасить лампи й екрани. */
  function setPower(k) { power = k; dim(1); hemi.intensity = amb * 1.25 * (1 - .8 * glow * (1 - k)); for (const m of screenMats) m.color.setScalar(.012 + .988 * k); }
  function dim(f) { const k = f * power; points.forEach((l) => { l.intensity = l.userData.power * glow * k * BOUNCE; }); spots.forEach((l) => { l.intensity = l.userData.power * glow * k * .78; }); M.lamp.emissiveIntensity = (1.4 + .25 * glow) * k; coolLamp.emissiveIntensity = (1.5 + .1 * glow) * k; }
  function setTime(t) {
    glow = t.lamp;
    sun.color.copy(t.sun); sun.intensity = t.sunI; amb = t.amb; hemi.intensity = amb * 1.25 * (1 - .8 * glow * (1 - power)); hemi.color.copy(hemiDay).lerp(hemiNight, t.lamp);
    dim(1);
  }

  // ---------- Живі екрани ----------
  const font = (px, weight = 500) => `${weight} ${px}px ${FONT}`;
  const fit = (g, value, max) => { const text = String(value ?? ''); let t = text; while (t && g.measureText(t === text ? t : t + '…').width > max) t = t.slice(0, -1); return t === text ? t : t.trimEnd() + '…'; };
  const MODES = { work: ['#7fd6a0', 'працює'], think: ['#8fb4e0', 'думає'], ask: ['#f2b632', 'чекає на тебе'], idle: ['#93a29d', 'відпочиває'] };

  function setActivity(state) {
    const { current = {}, others = [] } = state;
    panels.update(state); wall.update(state);
    const [tone, label] = MODES[current.mode] ?? MODES.idle;
    { const { g, w, h, texture } = main;
      g.fillStyle = PALETTE.ink; g.fillRect(0, 0, w, h); g.fillStyle = '#1b2428'; g.fillRect(0, 0, w, 92); g.fillStyle = tone; g.fillRect(0, 92, w, 4);
      g.beginPath(); g.arc(70, 46, 13, 0, PI * 2); g.fill(); g.font = font(38); g.fillText(label, 102, 59);
      g.fillStyle = '#93a29d'; g.textAlign = 'right'; g.fillText(fit(g, current.project, w * .55), w - 60, 59); g.textAlign = 'left';
      g.fillStyle = current.mode === 'ask' ? '#f2b632' : '#eef2ef'; g.font = font(74, 600); g.fillText(fit(g, current.title, w - 120), 60, 260);
      g.fillStyle = '#a9b6b1'; g.font = font(50); g.fillText(fit(g, current.detail, w - 120), 60, 355);
      g.fillStyle = '#6f7d79'; g.font = font(36); g.fillText(`У команді: ${others.length}`, 60, h - 52); texture.needsUpdate = true; }
  }

  group.traverse((o) => { if (o.isMesh && o.material.isMeshBasicMaterial && o.material.map && !screenMats.includes(o.material)) screenMats.push(o.material); });
  let ledClock = 1;
  function tick(dt, time, busy) {
    // Десяти оновлень на секунду досить, щоб діоди мерехтіли.
    if ((ledClock += dt) < .1) return; ledMesh.visible = power > .3; ledClock = 0; wall.tick();
    const speed = busy ? 7 : 1.4;
    leds.forEach(([, , , phase, k], i) => ledMesh.setColorAt(i, Math.sin(time * speed * (.5 + k) + phase) > -.25 ? ledColours[k < .68 ? 0 : k < .92 ? 1 : 2] : ledOff));
    ledMesh.instanceColor.needsUpdate = true;
  }
  return { group, owner, doors, glassMat, frostMat, pcs: [...pcs.values()], blockers, slots, planBoard, shelf, fridge, lift, pieces, glass, dim, setPower, light, setTime, setActivity, tick };
}
