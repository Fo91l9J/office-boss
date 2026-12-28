// Захват двома руками: розкидані предмети з простою фізикою та роботи-регдоли.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { weld } from './geometry.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { clamp } = THREE.MathUtils;
const REACH = 2.2, AHEAD = .75, BELOW = .3, STEP = 1 / 120, GRAVITY = -9.81;
const PROP_THROW = 8, ROBOT_THROW = 5.5, HIT_SPEED = 3, ROBOT_R = .4, ROBOT_TOP = 1.7;

// ---------- моделі ----------
// Шорсткість і металевість лежать у вершинах: предмет має один меш і один матеріал.
const material = new THREE.MeshStandardMaterial({ vertexColors: true });
material.onBeforeCompile = (s) => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 surf; varying vec2 vSurf;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = surf;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vSurf;')
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurf.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;');
};
material.customProgramCacheKey = () => 'grab-prop';

class Model {
  list = [];
  /** paint(x, y, z) → колір, якщо він залежить від точки. */
  add(geo, colour, [rough, metal] = [.6, 0], { at, rot, scale, paint } = {}) {
    geo = geo.index ? geo.toNonIndexed() : geo;
    if (scale) geo.scale(...scale);
    const p = geo.attributes.position, n = p.count, col = new Float32Array(n * 3), surf = new Float32Array(n * 2), c = new THREE.Color(colour);
    for (let i = 0; i < n; i++) { if (paint) c.set(paint(p.getX(i), p.getY(i), p.getZ(i))); c.toArray(col, i * 3); surf.set([rough, metal], i * 2); }
    if (rot) geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot))); if (at) geo.translate(...at);
    for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k);
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setAttribute('surf', new THREE.BufferAttribute(surf, 2)); this.list.push(geo); return this;
  }
  build() { const g = weld(mergeGeometries(this.list)); this.list.forEach((x) => x.dispose()); return g; }
}
const ball = (r, u = 24, v = 16) => new THREE.SphereGeometry(r, u, v);
const cyl = (a, b, h, seg = 28) => new THREE.CylinderGeometry(a, b, h, seg);
const slab = (w, h, d, r = .01, seg = 1) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
const lathe = (pts, seg = 32) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
const tube = (pts, r, seg = 20, side = 9) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((q) => V(...q))), seg, r, side);
const torus = (R, r, side = 8, seg = 40, arc = Math.PI * 2) => new THREE.TorusGeometry(R, r, side, seg, arc);

// Початок координат моделі = центр тіла; half = піврозміри коробки, r = куля.
const MODELS = {
  ball() {
    const r = .121, m = new Model().add(ball(r, 40, 28), '#c8622a', [.72, 0]), seam = [.8, 0], ink = '#1d1a19';
    m.add(torus(r, .0022, 6, 56), ink, seam).add(torus(r, .0022, 6, 56), ink, seam, { rot: [0, Math.PI / 2, 0] });
    for (const s of [-1, 1]) m.add(tube(Array.from({ length: 33 }, (_, i) => { const a = i / 32 * Math.PI * 2, d = V(s * (.62 + .2 * Math.cos(2 * a)), Math.sin(a), Math.cos(a)); d.x *= .95; return d.setLength(r).toArray(); }), .0022, 64, 6), ink, seam);
    return { geo: m.build(), r, bounce: .74, roll: .35, mass: .6 };
  },
  box() {
    const h = [.2, .15, .16], m = new Model(), card = [.92, 0];
    m.add(slab(.4, .3, .32, .006), '#b98a58', card).add(slab(.401, .003, .052, .001), '#d9bd8d', [.35, 0], { at: [0, .15, 0] }).add(slab(.4, .0015, .003, .0005), '#7d5a36', card, { at: [0, .1518, 0] });
    for (const s of [-1, 1]) {
      m.add(slab(.003, .075, .052, .001), '#d9bd8d', [.35, 0], { at: [s * .2, .114, 0] }).add(slab(.004, .024, .085, .0018), '#5d4327', card, { at: [s * .2, .035, 0] });
      // Стрілки «верх» і смужка на боках.
      for (const x of [-.12, -.075]) m.add(slab(.008, .035, .002, .0008), '#4b3521', card, { at: [x, -.07, s * .1602] }).add(new THREE.ConeGeometry(.013, .02, 3), '#4b3521', card, { scale: [1, 1, .08], at: [x, -.044, s * .1602] });
      m.add(slab(.1, .06, .002, .0008), '#efe9dc', [.6, 0], { at: [.105, .06, s * .1602] }); for (let i = 0; i < 9; i++) m.add(slab(.002 + i % 3 * .0015, .022, .002, .0004), '#23201d', card, { at: [.07 + i * .0085, .066, s * .161] }); m.add(slab(.07, .004, .002, .0008), '#8b8378', card, { at: [.105, .043, s * .161] });
    }
    return { geo: m.build(), half: h, bounce: .14, kind: 'box', mass: 1.2 };
  },
  cactus() {
    const m = new Model(), pot = [.78, 0], y0 = -.15, green = (x, y, z) => new THREE.Color('#3f7a4c').lerp(new THREE.Color('#79ad6a'), .5 + .5 * Math.cos(Math.atan2(z, x) * 11));
    m.add(lathe([[0, y0], [.062, y0], [.068, y0 + .006], [.084, y0 + .1], [.092, y0 + .1], [.093, y0 + .125], [.082, y0 + .126], [.079, y0 + .108], [0, y0 + .108]], 36), '#c26a44', pot).add(cyl(.0795, .0795, .004, 30), '#4a3a2c', [1, 0], { at: [0, y0 + .109, 0] });
    for (let i = 0; i < 14; i++) { const a = i * 2.4, r = .03 + i % 4 * .013; m.add(ball(.006 + i % 3 * .002, 7, 5), '#b9b2a4', [.8, 0], { at: [Math.cos(a) * r, y0 + .112, Math.sin(a) * r] }); }
    // Ребристе тіло: радіус хвилею по колу.
    const rib = (geo, k = 11) => { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), f = 1 + .09 * Math.cos(Math.atan2(z, x) * k); p.setX(i, x * f); p.setZ(i, z * f); } geo.computeVertexNormals(); return geo; };
    const body = rib(new THREE.CapsuleGeometry(.047, .13, 10, 66)); m.add(body, '', [.62, 0], { at: [0, .06, 0], paint: green });
    const arm = (s, y, l) => { m.add(tube([[s * .035, y, 0], [s * .078, y + .004, 0], [s * .09, y + .03, 0]], .021, 14, 14), '#4c8a56', [.62, 0]).add(rib(new THREE.CapsuleGeometry(.022, l, 8, 48), 8), '', [.62, 0], { at: [s * .09, y + .03 + l / 2, 0], paint: (x, yy, z) => new THREE.Color('#3f7a4c').lerp(new THREE.Color('#79ad6a'), .5 + .5 * Math.cos(Math.atan2(z, x) * 8)) }); };
    arm(1, .045, .05); arm(-1, .012, .035);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; m.add(ball(.012, 8, 6), i % 2 ? '#ec7fa4' : '#f3a0bd', [.6, 0], { scale: [1, .5, .7], at: [Math.cos(a) * .012, .176, Math.sin(a) * .012] }); } m.add(ball(.007, 8, 6), '#f2c74a', [.7, 0], { at: [0, .18, 0] });
    for (let k = 0; k < 11; k++) for (let j = 0; j < 7; j++) { const a = (k + .0) / 11 * Math.PI * 2; m.add(new THREE.ConeGeometry(.0012, .012, 3), '#efe6c8', [.6, 0], { rot: [0, -a, -Math.PI / 2], at: [Math.cos(a) * .056, .005 + j * .019, Math.sin(a) * .056] }); }
    return { geo: m.build(), half: [.088, .15, .088], bounce: .1, kind: 'pot', mass: 1.3 };
  },
  cushion(colour) {
    const h = [.21, .075, .21], g = new THREE.BoxGeometry(2, 2, 2, 22, 6, 22).toNonIndexed(), p = g.attributes.position;
    const m = new Model(), seam = [];
    // Подушка надута посередині, кути тонкі й трохи витягнуті.
    const at = (x, y, z) => { const e = Math.max(0, 1 - Math.abs(x) ** 3.2) ** .5 * Math.max(0, 1 - Math.abs(z) ** 3.2) ** .5, pull = 1 - .1 * (1 - x * x * z * z) * (Math.abs(x) ** 4 + Math.abs(z) ** 4) / 2; return [x * h[0] * pull, y * (.012 + e * (h[1] - .012)), z * h[2] * pull]; };
    for (let i = 0; i < p.count; i++) p.setXYZ(i, ...at(p.getX(i), p.getY(i), p.getZ(i)));
    // Нормалі з аналітичної форми, щоб грані не читались.
    g.computeVertexNormals(); const n = g.attributes.normal, sum = new Map(), key = (i) => [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 1e4)).join();
    for (let i = 0; i < p.count; i++) { const k = key(i), s = sum.get(k) ?? V(); s.x += n.getX(i); s.y += n.getY(i); s.z += n.getZ(i); sum.set(k, s); }
    for (let i = 0; i < p.count; i++) { const s = sum.get(key(i)); const l = s.length() || 1; n.setXYZ(i, s.x / l, s.y / l, s.z / l); }
    for (let i = 0; i < 48; i++) { const a = i / 48 * 4, s = Math.floor(a), t = (a - s) * 2 - 1; seam.push(at(...[[t, 0, -1], [1, 0, t], [-t, 0, 1], [-1, 0, -t]][s])); }
    const base = new THREE.Color(colour), dark = base.clone().multiplyScalar(.78);
    m.add(g, colour, [.96, 0], { paint: (x, y, z) => base.clone().lerp(dark, (Math.sin(x * 190) * Math.sin(z * 190) + 1) * .22) }).add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(seam.map((q) => V(...q)), true), 96, .0058, 7, true), dark, [.9, 0]);
    return { geo: m.build(), half: [h[0], .062, h[2]], bounce: .05, kind: 'soft', mass: .4 };
  },
  duck() {
    const m = new Model(), y = [.34, 0], yellow = '#f4c21f';
    const body = ball(1, 32, 22), p = body.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i), q = p.getY(i); p.setY(i, q < -.72 ? -.72 : q + Math.max(0, -z - .45) * .75); } body.computeVertexNormals();
    m.add(body, yellow, y, { scale: [.068, .056, .086], at: [0, -.03, 0] }).add(ball(.049, 28, 20), yellow, y, { at: [0, .046, .036] });
    m.add(ball(.022, 18, 12), '#e8702a', [.36, 0], { scale: [1.05, .34, 1], at: [0, .041, .09] }).add(ball(.02, 18, 12), '#cf5a1d', [.36, 0], { scale: [.95, .28, .9], at: [0, .033, .086] });
    for (const s of [-1, 1]) {
      m.add(ball(.0095, 14, 10), '#fbfbf7', [.2, 0], { at: [s * .021, .061, .074] }).add(ball(.0062, 12, 9), '#14161a', [.12, 0], { at: [s * .0225, .0618, .0795] }).add(ball(.0018, 6, 5), '#ffffff', [.1, 0], { at: [s * .021, .0645, .085] });
      m.add(ball(1, 20, 14), '#e9b312', y, { scale: [.014, .031, .048], rot: [-.25, s * .12, 0], at: [s * .064, -.022, -.012] });
    }
    return { geo: m.build(), r: .072, sink: .002, bounce: .5, roll: 2.6, kind: 'duck', upright: true, mass: .25 };
  },
  can() {
    const m = new Model(), green = [.42, .15], body = '#2f6b5c', dark = '#24544a', y0 = -.13;
    m.add(lathe([[0, y0], [.088, y0], [.093, y0 + .006], [.093, y0 + .016], [.09, y0 + .02], [.083, y0 + .16], [.087, y0 + .165], [.087, y0 + .172], [.079, y0 + .172], [.077, y0 + .15], [0, y0 + .15]], 40), body, green).add(cyl(.078, .078, .002, 30), '#4e8fae', [.08, 0], { at: [0, y0 + .152, 0] });
    m.add(lathe([[.084, y0 + .166], [.075, y0 + .182], [0.05, y0 + .19]], 40), body, green, { scale: [1, 1, 1] });
    m.add(tube([[.075, y0 + .035, 0], [.125, y0 + .07, 0], [.17, y0 + .15, 0], [.2, y0 + .205, 0]], .014, 26, 14), body, green).add(cyl(.032, .015, .034, 24), '#b8924a', [.3, .9], { rot: [0, 0, -.72], at: [.21, y0 + .222, 0] });
    for (let i = 0; i < 9; i++) { const a = i / 8 * Math.PI * 2, r = i === 8 ? 0 : .019, d = V(Math.cos(a) * r, .0178, Math.sin(a) * r).applyEuler(new THREE.Euler(0, 0, -.72)); m.add(ball(.0028, 6, 4), '#2a2013', [.8, 0], { at: [.21 + d.x, y0 + .222 + d.y, d.z] }); }
    m.add(tube([[-.084, y0 + .03, 0], [-.14, y0 + .06, 0], [-.15, y0 + .14, 0], [-.1, y0 + .21, 0], [-.02, y0 + .235, 0], [.05, y0 + .2, 0], [.07, y0 + .17, 0]], .0085, 40, 10), '#b8924a', [.3, .9]);
    for (const h of [.05, .11]) m.add(torus(.0885 - h * .04, .0022, 6, 44), dark, green, { rot: [Math.PI / 2, 0, 0], at: [0, y0 + h, 0] });
    return { geo: m.build(), half: [.1, .13, .095], bounce: .2, kind: 'metal', mass: .9 };
  },
  extinguisher() {
    const m = new Model(), red = [.24, .1], y0 = -.235, steel = [.28, .95];
    m.add(lathe([[0, y0], [.062, y0], [.068, y0 + .01], [.07, y0 + .03], [.07, y0 + .31], [.066, y0 + .345], [.05, y0 + .375], [.028, y0 + .39], [.024, y0 + .4], [0, y0 + .4]], 40), '#c3211c', red).add(cyl(.071, .071, .035, 40), '#1d1f21', [.7, 0], { at: [0, y0 + .02, 0] });
    m.add(cyl(.02, .022, .04, 24), '#aeb4b7', steel, { at: [0, y0 + .415, 0] }).add(slab(.03, .022, .044, .005), '#aeb4b7', steel, { at: [0, y0 + .435, 0] });
    m.add(slab(.022, .009, .125, .004), '#1b1d1f', [.5, .2], { rot: [-.12, 0, 0], at: [0, y0 + .453, -.05] }).add(slab(.022, .009, .125, .004), '#1b1d1f', [.5, .2], { rot: [.16, 0, 0], at: [0, y0 + .481, -.05] });
    m.add(torus(.012, .0018, 6, 20), '#d8d8d2', steel, { rot: [0, Math.PI / 2, 0], at: [.022, y0 + .468, -.008] }).add(cyl(.0145, .0145, .009, 22), '#aeb4b7', steel, { rot: [Math.PI / 2, 0, 0], at: [0, y0 + .428, .027] }).add(cyl(.0125, .0125, .002, 22), '#8fc37a', [.3, 0], { rot: [Math.PI / 2, 0, 0], at: [0, y0 + .428, .032] });
    m.add(tube([[.014, y0 + .432, 0], [.06, y0 + .425, .012], [.092, y0 + .37, .02], [.09, y0 + .27, .02], [.083, y0 + .19, .016]], .0075, 34, 10), '#17191b', [.7, 0]).add(cyl(.009, .017, .085, 20), '#17191b', [.55, 0], { at: [.081, y0 + .15, .015] });
    // Етикетка лежить на циліндрі.
    const patch = (h, a, y, r, c) => m.add(new THREE.CylinderGeometry(r, r, h, 24, 1, true, -a / 2, a), c, [.5, 0], { at: [0, y0 + y, 0] }); patch(.13, 1.9, .2, .0706, '#f0ede4'); patch(.032, 1.9, .25, .0709, '#c3211c'); for (let i = 0; i < 4; i++) patch(.005, 1.3 - i % 2 * .3, .222 - i * .014, .0709, '#5b5a56');
    return { geo: m.build(), half: [.075, .235, .075], bounce: .22, kind: 'metal', mass: 1.8 };
  },
  crate() {
    const m = new Model(), plastic = [.48, 0], c = '#c99a1f', w = .37, d = .27, h = .2, y0 = -.13;
    m.add(slab(w, .012, d, .004), c, plastic, { at: [0, y0 + .006, 0] });
    for (const s of [-1, 1]) {
      for (const [y, t] of [[.045, .078], [h - .02, .04]]) m.add(slab(w, t, .012, .004), c, plastic, { at: [0, y0 + y, s * (d / 2 - .006)] }).add(slab(.012, t, d, .004), c, plastic, { at: [s * (w / 2 - .006), y0 + y, 0] });
      for (const x of [-.176, -.06, .06, .176]) m.add(slab(.018, h, .012, .004), c, plastic, { at: [x, y0 + h / 2, s * (d / 2 - .006)] }); for (const z of [-.126, 0, .126]) m.add(slab(.012, h, .018, .004), c, plastic, { at: [s * (w / 2 - .006), y0 + h / 2, z] });
      m.add(slab(.12, .05, .002, .0008), '#f5efe0', [.6, 0], { at: [0, y0 + .045, s * (d / 2 + .0008)] }).add(slab(.085, .012, .002, .0006), '#7a3d0c', [.6, 0], { at: [0, y0 + .05, s * (d / 2 + .0016)] }).add(slab(.05, .005, .002, .0006), '#7a3d0c', [.6, 0], { at: [0, y0 + .034, s * (d / 2 + .0016)] });
    }
    for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) {
      if (i === 2 && k === 1) continue; const x = -.128 + i * .0853, z = -.082 + k * .082;
      m.add(lathe([[0, 0], [.029, 0], [.0305, .005], [.0305, .125], [.026, .15], [.0135, .185], [.012, .215], [.014, .217], [.014, .226], [0, .226]], 18), '#6a3410', [.1, .05], { at: [x, y0 + .013, z] }).add(cyl(.0308, .0308, .055, 18), '#efe4c6', [.6, 0], { at: [x, y0 + .085, z] }).add(cyl(.0148, .0148, .008, 16), i % 2 ? '#c3a13a' : '#b03a2e', [.3, .7], { at: [x, y0 + .24, z] });
    }
    return { geo: m.build(), half: [.185, .13, .135], bounce: .1, kind: 'crate', mass: 2 };
  },
};

// Місця поза меблями; на терасі m'яч і ящик пива.
const PLACES = [
  ['баскетбольний м’яч', 'ball', [2.2, -9.6, 0]], ['ящик пива', 'crate', [-5, -9.1, .3]], ['лійку', 'can', [7.7, -9, .6]],
  ['картонну коробку', 'box', [-8.2, 7.2, .4]], ['кактус', 'cactus', [-3.4, 4.6, 0]], ['подушку', 'cushion', [5.4, -3, .5], '#d9694f'], ['подушку', 'cushion', [4.9, -5, 1.2], '#5f8f86'],
  ['гумову качку', 'duck', [.6, 2.4, 2.4]], ['вогнегасник', 'extinguisher', [6.4, 5, 0]],
];

export function createGrab({ camera, nav, crew, sound }) {
  const group = new THREE.Group(), eye = V(), dir = V(), a = V(), b = V(), n = V(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ');
  const props = PLACES.map(([name, model, [x, z, ry], colour]) => {
    const { geo, ...m } = MODELS[model](colour), mesh = new THREE.Mesh(geo, material); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh);
    const o = { name, mesh, kind: model === 'ball' ? 'ball' : 'box', bounce: .1, roll: 1, ...m, pos: mesh.position, vel: V(), spin: V(), sleep: true, still: 0, hit: null, quiet: 0 };
    // Радіус для меблів = найменша «горизонтальна» куля, опора об підлогу рахується по кутах коробки.
    o.r ??= Math.min(o.half[0], o.half[2]); o.size = o.half ? Math.max(o.half[0], o.half[2]) : o.r; mesh.rotation.y = ry;
    // Місце зайняте: шукаємо вільне по спіралі, тому перестановка меблів нічого не ламає.
    let fx = x, fz = z; for (let i = 0; i < 240 && nav.hits(fx, fz, o.size + .06); i++) { const t = i * 2.4, k = .09 * Math.sqrt(i + 1) * 2; fx = x + Math.cos(t) * k; fz = z + Math.sin(t) * k; }
    o.pos.set(fx, o.half ? o.half[1] : o.r, fz); return o;
  });
  let puppet = false, onThrow = null; // спільна гра в гостя: речі рухає господар
  let held = null, aim = null, ready = 0; // held: { prop } або { member, point }
  const hold = V(), holdVel = V(), old = V();

  // Найнижча точка тіла відносно центра: для коробки це проєкція на вертикаль.
  function support(o) {
    if (!o.half) return o.r - (o.sink ?? 0);
    a.set(0, 1, 0).applyQuaternion(q.copy(o.mesh.quaternion).invert()); return Math.abs(a.x) * o.half[0] + Math.abs(a.y) * o.half[1] + Math.abs(a.z) * o.half[2];
  }
  function thud(o, speed) { if (speed > .55 && o.quiet <= 0) { o.quiet = .07; sound?.bump?.(o.pos, clamp((speed - .3) / 5, .05, 1), o.kind); } }

  function bounceOff(o, normal) { // normal: одинична нормаль поверхні
    const into = o.vel.dot(normal); if (into >= 0) return;
    const speed = -into, rest = speed > .5 ? o.bounce : 0; o.vel.addScaledVector(normal, speed * (1 + rest)); thud(o, speed);
    b.copy(o.vel).addScaledVector(normal, -o.vel.dot(normal)); const grip = clamp(speed * (o.half ? .5 : .15), 0, .6); o.vel.addScaledVector(b, -grip);
    // Коробку удар закручує, кулю котить поверхня.
    if (o.half && speed > 1) o.spin.add(a.crossVectors(normal, b).multiplyScalar(.6 / o.size)).clampLength(0, 14);
  }

  function hitRobots(o) {
    if (o.vel.lengthSq() < HIT_SPEED * HIT_SPEED) return;
    for (const m of crew?.members ?? []) {
      if (m === o.hit || m.rig?.isDown) continue; const dx = o.pos.x - m.pos.x, dz = o.pos.z - m.pos.y, d = hypot2(dx, dz);
      if (d > ROBOT_R + o.r * .5 || o.pos.y > ROBOT_TOP) continue;
      n.set(d > .01 ? dx / d : 1, 0, d > .01 ? dz / d : 0); if (o.vel.dot(n) >= 0) continue;
      o.hit = m; crew.knock?.(m, o.pos.clone(), o.vel.clone()); const v = o.vel.length(); o.vel.addScaledVector(n, -o.vel.dot(n) * 1.35).multiplyScalar(.55); sound?.bump?.(o.pos, clamp(v / 8, .2, 1), o.kind);
      return;
    }
  }
  const hypot2 = Math.hypot;

  function substep(o) {
    o.vel.y += GRAVITY * STEP; o.vel.multiplyScalar(.9992); o.pos.addScaledVector(o.vel, STEP);
    const w = o.spin.length(); if (w > 1e-4) o.mesh.quaternion.premultiply(q.setFromAxisAngle(a.copy(o.spin).divideScalar(w), w * STEP)).normalize();
    hitRobots(o);
    // Меблі: виштовхування дає і нормаль, і глибину.
    const h = support(o), lift = o.half ? h - o.r : 0; old.copy(o.pos); a.copy(o.pos); a.y -= lift; nav.resolve(a, o.r); a.y += lift; n.subVectors(a, old);
    let ground = false; const deep = n.length();
    if (deep > 1e-6) { o.pos.add(n.clampLength(0, .06)); n.normalize(); ground = n.y > .7; bounceOff(o, n.clone()); }
    if (o.pos.y < h) { o.pos.y = h; ground = true; bounceOff(o, n.set(0, 1, 0)); }
    if (o.pos.y > 2.9 && Math.abs(o.pos.z) < 8.5) { o.pos.y = 2.9; bounceOff(o, n.set(0, -1, 0)); }
    if (ground && Math.abs(o.vel.y) < .5) {
      if (o.half) settle(o); else {
        const k = Math.exp(-o.roll * STEP); o.vel.x *= k; o.vel.z *= k; a.set(o.vel.z / o.r, 0, -o.vel.x / o.r); if (!o.upright) o.spin.lerp(a, .2); else right(o, 7);
      }
      const move = o.vel.x ** 2 + o.vel.z ** 2 + o.spin.lengthSq() * o.r * o.r; o.still = move < .0016 ? o.still + STEP : 0;
      if (o.still > .35) { o.sleep = true; o.vel.set(0, 0, 0); o.spin.set(0, 0, 0); }
    } else o.still = 0;
  }
  // Повертає вісь up тіла до вертикалі: качка завжди сідає правильно.
  function right(o, rate) { a.set(0, 1, 0).applyQuaternion(o.mesh.quaternion); q.setFromUnitVectors(a, b.set(0, 1, 0)); o.mesh.quaternion.premultiply(new THREE.Quaternion().slerp(q, 1 - Math.exp(-rate * STEP))); o.spin.multiplyScalar(.93); }
  // Коробка на опорі лягає на найближчу грань і тертям гасить ковзання.
  function settle(o) {
    const k = Math.exp(-5.5 * STEP); o.vel.x *= k; o.vel.z *= k; o.spin.multiplyScalar(Math.exp(-7 * STEP));
    // Висока вузька грань нестійка, а річ із дном не стоїть догори ногами, тому такі опори програють.
    let best = -9, tall = 0; const high = Math.max(...o.half);
    for (const [i, v] of [a.set(1, 0, 0), b.set(0, 1, 0), old.set(0, 0, 1)].entries()) {
      v.applyQuaternion(o.mesh.quaternion); const score = Math.abs(v.y) - (o.kind === 'soft' ? 1.6 : .86) * o.half[i] / high - (i === 1 && v.y < 0 && o.kind !== 'soft' && o.kind !== 'box' ? .9 : 0);
      if (score > best) { best = score; tall = Math.abs(v.y); n.copy(v); }
    }
    if (tall > .99999) return; if (n.y < 0) n.negate(); q.setFromUnitVectors(n, a.set(0, 1, 0));
    // Що ближче до грані, то швидше падає: як справжнє перекидання.
    const tilt = Math.acos(clamp(tall, 0, 1)), turn = Math.min(1, Math.max(1.8, 1.2 + (1 - tilt) * 5) * STEP / Math.max(tilt, .02)); if (tilt > .1) o.still = 0;
    o.mesh.quaternion.premultiply(new THREE.Quaternion().slerp(q, turn)).normalize();
  }

  // Предмети розсувають один одного як кулі.
  function separate() {
    for (let i = 0; i < props.length; i++) for (let k = i + 1; k < props.length; k++) {
      const x = props[i], y = props[k]; if ((x.sleep && y.sleep) || held?.prop === x || held?.prop === y) continue;
      n.subVectors(y.pos, x.pos); const d = n.length(), gap = x.r + y.r - d; if (gap <= 0 || d < 1e-4) continue; n.divideScalar(d);
      const w = x.mass + y.mass, speed = b.subVectors(x.vel, y.vel).dot(n); x.pos.addScaledVector(n, -gap * y.mass / w); y.pos.addScaledVector(n, gap * x.mass / w);
      if (speed > 0) { const j = speed * (1 + Math.min(x.bounce, y.bounce)); x.vel.addScaledVector(n, -j * y.mass / w); y.vel.addScaledVector(n, j * x.mass / w); if (speed > .8) thud(x, speed); }
      if (speed > .15 || gap > .01) x.sleep = y.sleep = false;
    }
  }

  const look = () => { camera.getWorldPosition(eye); camera.getWorldDirection(dir); };
  // Приціл: найближчий до променя центр у межах досяжності. Роботи беруться за капсулу тулуба.
  function point() {
    aim = null; if (held) return null; look(); let best = Infinity;
    for (const o of props) {
      if (o.taken) continue; a.subVectors(o.pos, eye); const t = a.dot(dir); if (t < .15 || a.length() > REACH + .15) continue;
      const off = Math.sqrt(Math.max(0, a.lengthSq() - t * t)), room = o.size + .09; if (off < room && t + off * 2 < best) { best = t + off * 2; aim = { prop: o, name: o.name }; }
    }
    for (const m of crew?.members ?? []) {
      const p = m.rig?.root?.position, x = p?.x ?? m.pos.x, z = p?.z ?? m.pos.y, flat = hypot2(dir.x, dir.z); if (flat < .1) continue;
      const t = clamp(((x - eye.x) * dir.x + (z - eye.z) * dir.z) / (flat * flat), 0, REACH), y = eye.y + dir.y * t, off = hypot2(eye.x + dir.x * t - x, eye.z + dir.z * t - z);
      if (t < .2 || t >= REACH || off > .33 || y < .05 || y > ROBOT_TOP + .15) continue; if (t + off * 2 < best) { best = t + off * 2; aim = { member: m, name: 'робота', y: clamp(y, .45, 1.15) }; }
    }
    return aim && { name: aim.name };
  }

  function target(out) {
    look(); const wide = held.member ? .4 : held.prop.size * .45;
    out.copy(eye).addScaledVector(dir, AHEAD + wide); out.y -= BELOW * (1 - Math.abs(dir.y) * .6); out.y = clamp(out.y, held.member ? .5 : held.prop.r, 2.5);
    // Стіна між гравцем і руками: предмет зупиняється перед нею.
    const r = held.member ? .22 : held.prop.r; a.copy(out); let free = 0;
    for (let i = 1; i <= 8; i++) { b.lerpVectors(eye, a, i / 8); old.copy(b); nav.resolve(b, Math.min(r, .2)); if (b.distanceToSquared(old) > 1e-5) break; free = i / 8; }
    out.lerpVectors(eye, a, Math.max(held.member ? .85 : .55, free)); nav.resolve(out, r); return out;
  }

  function take() {
    if (held) return false; if (!aim) point(); if (!aim) return false;
    const it = aim; aim = null; holdVel.set(0, 0, 0); ready = 0;
    if (it.member) { const p = it.member.rig.root?.position; hold.set(p?.x ?? it.member.pos.x, it.y, p?.z ?? it.member.pos.y); held = { member: it.member }; crew.lift?.(it.member); it.member.rig.grab?.(hold); }
    else { held = { prop: it.prop, turn: it.prop.mesh.quaternion.clone() }; held.prop.sleep = false; hold.copy(it.prop.pos); }
    sound?.grab?.(); return true;
  }
  function release(velocity) {
    const h = held; held = null; if (!h) return;
    if (h.member) return void h.member.rig.letGo?.(velocity);
    const o = h.prop; o.vel.copy(velocity); o.sleep = false; o.still = 0; o.hit = null;
  }
  function drop() { if (!held) return false; const o = held.prop; release(holdVel.clone().clampLength(0, 2.5)); if (o) onThrow?.(o); return true; }
  function toss() {
    if (!held) return false; look(); const robot = !!held.member, v = dir.clone(); v.y += .16; v.normalize().multiplyScalar(robot ? ROBOT_THROW : PROP_THROW);
    const o = held.prop; release(v); if (o) o.spin.set(-dir.z, 0, dir.x).multiplyScalar(-(o.half ? 4 : 9)).add(a.set(0, (Math.random() - .5) * 4, 0)); if (o) onThrow?.(o); sound?.toss?.(); return true;
  }

  function update(dt) {
    dt = clamp(Number.isFinite(dt) ? dt : 0, 0, .1); if (!dt) return;
    if (held) {
      target(b); ready = Math.min(1, ready + dt / .25); old.copy(hold); hold.lerp(b.clone(), 1 - Math.exp(-(held.member ? 9 : 14) * (.35 + ready * .65) * dt)); holdVel.lerp(n.subVectors(hold, old).divideScalar(dt), 1 - Math.exp(-12 * dt));
      if (held.member) held.member.rig.grab?.(hold);
      else { const o = held.prop; o.pos.copy(hold); o.vel.copy(holdVel); o.spin.set(0, 0, 0); e.setFromQuaternion(camera.quaternion); o.mesh.quaternion.slerp(q.setFromEuler(e.set(clamp(holdVel.y * .06, -.25, .25), e.y + (o.upright ? Math.PI : 0), clamp(-holdVel.x * .04, -.2, .2))), 1 - Math.exp(-9 * dt)); }
    }
    for (const o of props) {
      if (o.goal && held?.prop !== o && (puppet || o.taken)) { const k = 1 - Math.exp(-16 * dt); o.pos.lerp(o.goal.pos, k); o.mesh.quaternion.slerp(o.goal.q, k); o.vel.set(0, 0, 0); continue; } if (puppet) continue;
      o.quiet -= dt; if (o.sleep || held?.prop === o) { o.left = 0; continue; }
      o.left = Math.min((o.left ?? 0) + dt, .1); while (o.left >= STEP && !o.sleep) { o.left -= STEP; substep(o); }
      if (!Number.isFinite(o.pos.x + o.pos.y + o.pos.z)) { o.pos.set(0, 1, 0); o.vel.set(0, 0, 0); o.spin.set(0, 0, 0); o.mesh.quaternion.identity(); }
      if (o.hit && o.vel.lengthSq() < 1) o.hit = null;
    }
    if (!puppet) separate();
  }

  return {
    group, update, point, take, drop, throw: toss, props, puppet(on) { puppet = on; }, set onThrow(f) { onThrow = f; }, get prop() { return held?.prop ?? null; },
    get busy() { return !!held; },
    /** Ширина того, що в руках, щоб тіло розвело долоні. */
    get width() { return !held ? 0 : held.member ? .42 : held.prop.half ? held.prop.half[0] * 2 : held.prop.r * 2; },
    /** Точка, де зараз річ у руках. */
    get member() { return held?.member ?? null; },
    get at() { return held ? hold : null; },
  };
}
