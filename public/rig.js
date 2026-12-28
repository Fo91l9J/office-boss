// Робот: модель, пози, регдол. Кістки пласкі (усі діти root): поза й регдол дають однаковий набір
// суглобів і поворотів, тому між ними можна плавно переходити.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { accessorize } from './accessories.js';
import { J, SIZE, createRagdoll, solveLinks } from './ragdoll.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { sin, cos, abs, min, max, PI, hypot, sign } = Math;
const clamp = (v, a, b) => min(b, max(a, v));
const mix = (a, b, k) => a + (b - a) * k;
const ease = (v) => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); };
const damp = (dt, rate) => 1 - Math.exp(-rate * dt);

// ---------- матеріал ----------
// Один матеріал на всіх: шорсткість, металевість і лак лежать у вершинах, тож різні поверхні не множать draw call.
const skin = new THREE.MeshPhysicalMaterial({ vertexColors: true, clearcoat: 1, clearcoatRoughness: .12 });
skin.onBeforeCompile = (s) => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 surf; varying vec3 vSurf;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = surf;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSurf;')
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = abs(vSurf.x);')
    // Від'ємна шорсткість позначає світлодіод: він світиться власним кольором.
    .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * max(0., -vSurf.x) * 2.6;')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;')
    .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= vSurf.z;');
};
skin.customProgramCacheKey = () => 'rig-skin';
const SHELL = [.4, 0, .55], RUBBER = [.7, 0, 0], GLASS = [.2, 0, .45], METAL = [.32, .9, 0], CLOTH = [.92, 0, 0], LED = [-1, 0, 0], FRAME = [.45, .55, .1];
const DARK = '#1f2428', SEAM = '#5b6164', IRON = '#8b9297';

// ---------- геометрія ----------
class Parts {
  list = [];
  add(geo, color, surf, { at, rot, scale } = {}) {
    if (scale) geo.scale(...scale);
    if (rot) geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)));
    if (at) geo.translate(...at);
    const n = geo.attributes.position.count, c = new THREE.Color(color), col = new Float32Array(n * 3), sf = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { c.toArray(col, i * 3); sf.set(surf, i * 3); }
    for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k);
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setAttribute('surf', new THREE.BufferAttribute(sf, 3));
    this.list.push(geo); return this;
  }
  build() { const g = mergeGeometries(this.list); this.list.forEach((x) => x.dispose()); return g; }
}

// Суперовал: м'який «камінець» між еліпсоїдом і коробкою.
// Дрібні деталі ділимо грубіше: на відстані вигляд той самий, а восьмеро роботів малюються в кількох проходах.
const lean = (n) => max(5, Math.round(n * (n > 36 ? .84 : .68)));
function pebble(a, b, c, n = 2.8, u = 24, v = 16, flat = -Infinity) {
  u = lean(u); v = lean(v);
  const g = new THREE.SphereGeometry(1, u, v), p = g.attributes.position, m = g.attributes.normal, s = V();
  for (let i = 0; i < p.count; i++) {
    s.fromBufferAttribute(p, i); const k = (abs(s.x / a) ** n + abs(s.y / b) ** n + abs(s.z / c) ** n) ** (-1 / n); s.multiplyScalar(k);
    const f = (q, r) => sign(q) * abs(q / r) ** (n - 1) / r;
    const nx = f(s.x, a), ny = f(s.y, b), nz = f(s.z, c), l = hypot(nx, ny, nz) || 1;
    p.setXYZ(i, s.x, max(s.y, flat), s.z);
    if (s.y < flat) m.setXYZ(i, 0, -1, 0); else m.setXYZ(i, nx / l, ny / l, nz / l);
  }
  return g;
}
const turned = (pts, seg = 14, rows = 8) => new THREE.LatheGeometry(rows ? new THREE.SplineCurve(pts.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(lean(rows)).map((q) => (q.x = max(0, q.x), q)) : pts.map(([r, y]) => new THREE.Vector2(r, y)), lean(seg));
const tube = (pts, r, seg = 16, side = 7, closed = false) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((q) => V(...q)), closed), seg, r, max(5, side - 2), closed);
const ring = (R, r, side = 7, seg = 28) => new THREE.TorusGeometry(R, r, max(4, side - 2), lean(seg));
const ball = (r, u = 10, v = 6) => new THREE.SphereGeometry(r, lean(u), lean(v));

function grid(rows, cols, at, normalAt) {
  const pos = [], nor = [], idx = [];
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) { pos.push(...at(i, j)); if (normalAt) nor.push(...normalAt(i, j)); }
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = i * (cols + 1) + j, b = a + cols + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); if (normalAt) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); else g.computeVertexNormals();
  return g;
}
// Накладка, що лягає на криву поверхню z = f(x, y), з обідком, який ховає зазор.
function patch(f, { w, h, y = 0, off, power = 4, rings = 5, seg = 32, lip = .012 }) {
  const n = V(), e = 1e-3, pw = (c) => sign(c) * abs(c) ** (2 / power);
  const point = (i, j) => {
    const k = min(1, i / rings), t = j / seg * PI * 2, x = pw(cos(t)) * w / 2 * k, v = y + pw(sin(t)) * h / 2 * k;
    n.set(-(f(x + e, v) - f(x - e, v)) / (2 * e), -(f(x, v + e) - f(x, v - e)) / (2 * e), 1).normalize();
    const o = i > rings ? off - lip : off;
    return [[x + n.x * o, v + n.y * o, f(x, v) + n.z * o], i >= rings && lip ? n.clone().add(V(pw(cos(t)), pw(sin(t)), 0)).normalize().toArray() : n.toArray()];
  };
  return grid(rings + (lip ? 1 : 0), seg, (i, j) => point(i, j)[0], (i, j) => point(i, j)[1]);
}

const HEAD = { a: .235, b: .185, c: .2, n: 2.7, y: SIZE.headUp };
const headZ = (x, y) => HEAD.c * max(1e-4, 1 - abs(x / HEAD.a) ** HEAD.n - abs((y - HEAD.y) / HEAD.b) ** HEAD.n) ** (1 / HEAD.n);
// Корпус = стос суперовалів [y, півширина, півглибина]: груди й таз окремо, між ними гнучкий пояс.
const CHEST = [[.442, .05, .05], [.436, .095, .078], [.42, .137, .104], [.392, .164, .124], [.35, .175, .137], [.3, .172, .139], [.255, .158, .131], [.222, .138, .117], [.208, .122, .104], [.204, .09, .08]];
const HIPS = [[.112, .085, .075], [.108, .118, .1], [.092, .138, .114], [.055, .144, .118], [.012, .134, .112], [-.03, .108, .096], [-.062, .066, .068], [-.074, .02, .02]];
const CHEST_LADY = [...CHEST.slice(0, 5), [.3, .166, .136], [.255, .14, .122], [.222, .113, .102], [.208, .098, .088], [.204, .078, .07]];
const HIPS_LADY = [[.112, .078, .07], [.108, .104, .092], [.092, .132, .112], [.055, .154, .126], [.012, .146, .12], [-.03, .112, .1], [-.062, .066, .068], [-.074, .02, .02]];
const HULL_N = 2.7, hullOf = (chest, hips, waist) => [...chest.slice(1, 8), waist, ...hips.slice(1, 6)], PLAIN = hullOf(CHEST, HIPS, [.16, .128, .112]), SLIM = hullOf(CHEST_LADY, HIPS_LADY, [.16, .1, .092]);
let HULL = PLAIN; // buildBones перемикає силует перед побудовою деталей
const hull = (y) => { for (let i = 1; i < HULL.length; i++) if (HULL[i][0] <= y) { const a = HULL[i - 1], b = HULL[i], k = clamp((y - b[0]) / (a[0] - b[0]), 0, 1); return [mix(b[1], a[1], k), mix(b[2], a[2], k)]; } return HULL.at(-1).slice(1); };
const eggZ = (x, y) => { const [w, d] = hull(y); return d * max(1e-4, 1 - abs(x / w) ** HULL_N) ** (1 / HULL_N); };
const around = (t, w, d, n = HULL_N) => { const x = cos(t), z = sin(t), r = (abs(x / w) ** n + abs(z / d) ** n) ** (-1 / n); return [x * r, z * r]; };
function loft(rows, seg = 44, n = HULL_N, smooth = 3) {
  const curve = new THREE.CatmullRomCurve3(rows.map((r) => V(...r)), false, 'centripetal'), pts = curve.getPoints((rows.length - 1) * smooth);
  const g = grid(pts.length - 1, seg, (i, j) => { const q = pts[i], [x, z] = around(-j / seg * PI * 2 - PI / 2, max(.001, q.y), max(.001, q.z), n); return [x, q.x, z]; });
  // Шов кола лежить на спині: зшиваємо нормалі, щоб його не було видно.
  const m = g.attributes.normal; for (let i = 0; i < pts.length; i++) { const p = i * (seg + 1), q = p + seg, x = m.getX(p) + m.getX(q), y = m.getY(p) + m.getY(q), z = m.getZ(p) + m.getZ(q), l = hypot(x, y, z) || 1; m.setXYZ(p, x / l, y / l, z / l); m.setXYZ(q, x / l, y / l, z / l); }
  return g;
}
const hoop = (y, off, h, seg = 44) => { const [w, d] = hull(y); return loft([[y + h, w + off - .003, d + off - .003], [y + h * .7, w + off, d + off], [y - h * .7, w + off, d + off], [y - h, w + off - .003, d + off - .003]], seg, HULL_N, 1); };

// Шапка повторює форму голови вище лінії y0.
function dome(y0, off, rows, puff = 0, seg = 32) {
  return grid(rows, seg, (i, j) => {
    const y = mix(y0, HEAD.b * .999, sin((1 - i / rows) * PI / 2)), t = -j / seg * PI * 2 - PI / 2;
    const k = max(0, 1 - abs(y / HEAD.b) ** HEAD.n) ** (1 / HEAD.n);
    const dx = cos(t), dz = sin(t), r = (abs(dx / HEAD.a) ** HEAD.n + abs(dz / HEAD.c) ** HEAD.n) ** (-1 / HEAD.n);
    return [dx * (r * k + off * min(1, k * 3)), HEAD.y + y + (off + puff) * (1 - k), dz * (r * k + off * min(1, k * 3))];
  });
}

const KIT = { hoop, hull, THREE, HEAD, headZ, eggZ, around, dome, pebble, turned, tube, ring, ball, grid, patch, loft, Parts, SHELL, RUBBER, GLASS, METAL, CLOTH, LED, FRAME, DARK, IRON };

const EYES = patch(headZ, { w: .4, h: .276, y: HEAD.y + .004, off: .0115, rings: 9, seg: 48, lip: 0 });
const LAMP = { beacon: ball(.021, 18, 12), chest: patch(eggZ, { w: .034, h: .034, y: .372, off: .0075, power: 2, rings: 2, seg: 20, lip: .004 }) };

const X_AXIS = (s) => ({ rot: [0, 0, -s * PI / 2] });
// Шарнір: темний диск на осі x із металевою шайбою з обох боків.
function joint(g, r, w, accent) {
  g.add(turned([[0, -w], [r * .9, -w], [r, -w + .006], [r, w - .006], [r * .9, w], [0, w]], 26, 0), DARK, RUBBER, { rot: [0, 0, PI / 2] });
  for (const s of [-1, 1]) g.add(turned([[0, w - .002], [r * .66, w - .002], [r * .6, w + .004], [r * .3, w + .005], [r * .24, w + .002], [0, w + .002]], 22, 0), IRON, METAL, X_AXIS(s));
  if (accent) g.add(ring(r * .82, .0028, 5, 26), accent, LED, { rot: [0, PI / 2, 0], at: [w + .001, 0, 0] }).add(ring(r * .82, .0028, 5, 26), accent, LED, { rot: [0, PI / 2, 0], at: [-w - .001, 0, 0] });
}

function buildBones({ shell, accent, accessory, suit, lady }) {
  HULL = lady ? SLIM : PLAIN; const boot = suit ? '#b57a3c' : shell, glove = suit ? '#e9a63a' : shell, pad = suit ? '#2b3035' : null;
  const wear = suit ?? shell, WEAR = suit ? CLOTH : SHELL; // комбінезон ремонтника вкриває тулуб, руки й ноги
  const torso = new Parts(), head = new Parts(), trim = new THREE.Color(shell).multiplyScalar(.62);
  torso.add(loft(lady ? CHEST_LADY : CHEST), wear, WEAR).add(loft(lady ? HIPS_LADY : HIPS, 40), wear, WEAR);
  // Гнучкий пояс із гумових кілець.
  for (let i = 0; i < 6; i++) { const y = .115 + i * .0175, r = lady ? .079 - sin((i + .5) / 6 * PI) * .004 : .098 + sin((i + .5) / 6 * PI) * .008; torso.add(ring(r, .0115, 8, 32), DARK, RUBBER, { rot: [PI / 2, 0, 0], scale: [1, 1, .9], at: [0, y, 0] }); }
  torso.add(hoop(.228, .0016, .0035), SEAM, FRAME).add(hoop(.088, .0025, .0075), accent, SHELL);
  // Груди: заглиблена рамка, пластина, реактор зі світним кільцем і решітка.
  torso.add(patch(eggZ, { w: .206, h: .15, y: .335, off: .0032, power: 3.4, seg: 40, rings: 5, lip: .006 }), SEAM, FRAME);
  torso.add(patch(eggZ, { w: .198, h: .142, y: .335, off: .0058, power: 3.4, seg: 40, rings: 5, lip: .006 }), wear, WEAR);
  torso.add(patch(eggZ, { w: .062, h: .062, y: .372, off: .0065, power: 2, rings: 3, seg: 28, lip: .006 }), DARK, FRAME);
  torso.add(ring(.0245, .0032, 8, 32), accent, LED, { at: [0, .372, eggZ(0, .372) + .0085], rot: [-.22, 0, 0] });
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) torso.add(pebble(.012, .0022, .003, 4, 10, 6), DARK, RUBBER, { rot: [0, s * .35, 0], at: [s * .066, .347 - i * .009, eggZ(.066, .345) + .0048] });
  for (const s of [-1, 1]) { // комірець-плече, шви й болти
    torso.add(turned([[0, -.01], [.05, -.01], [.054, 0], [.05, .022], [.036, .034], [0, .034]], 26, 0), DARK, RUBBER, { ...X_AXIS(s), at: [s * .158, .38, 0] });
    torso.add(tube([[s * .112, .43, eggZ(.112, .43) * .6], [s * .126, .39, eggZ(.126, .39) + .001], [s * .128, .32, eggZ(.128, .32) + .001], [s * .108, .25, eggZ(.108, .25) + .001]], .0018, 18, 5), SEAM, RUBBER);
    torso.add(turned([[0, 0], [.03, 0], [.028, .008], [0, .01]], 18, 0), IRON, METAL, { ...X_AXIS(s), at: [s * .14, .045, 0] });
    torso.add(pebble(.0045, .0045, .003, 2, 8, 6), IRON, METAL, { at: [s * .086, .276, eggZ(.086, .276) + .006] });
  }
  for (const [y, r] of [[.436, .066], [.45, .061], [.464, .063], [.478, .06]]) torso.add(ring(r - .012, .0125, 7, 24), DARK, RUBBER, { rot: [PI / 2, 0, 0], at: [0, y, 0] });
  torso.add(ring(.069, .008, 8, 30), IRON, METAL, { rot: [PI / 2, 0, 0], at: [0, .432, 0] });

  // Голова: шолом, темна потилиця, рамка екрана з м'яким бортиком, вуха-динаміки.
  head.add(pebble(HEAD.a, HEAD.b, HEAD.c, HEAD.n, 48, 30), shell, SHELL, { at: [0, HEAD.y, 0] });
  const back = (x, y) => headZ(x, y);
  head.add(patch(back, { w: .3, h: .2, y: HEAD.y, off: .003, power: 3.4, rings: 6, seg: 40 }), trim, SHELL, { rot: [0, PI, 0] });
  for (let i = 0; i < 4; i++) head.add(pebble(.06 - i * .006, .0045, .005, 4, 14, 6), DARK, RUBBER, { at: [0, HEAD.y + .035 - i * .022, -headZ(0, HEAD.y + .035 - i * .022) - .003] });
  head.add(patch(headZ, { w: .448, h: .318, y: HEAD.y + .004, off: .007, power: 3.6, rings: 9, seg: 56 }), trim, SHELL);
  head.add(patch(headZ, { w: .432, h: .304, y: HEAD.y + .004, off: .0088, power: 3.6, rings: 9, seg: 56, lip: .01 }), DARK, FRAME);
  head.add(patch(headZ, { w: .418, h: .29, y: HEAD.y + .004, off: .0105, power: 3.6, rings: 9, seg: 56 }), '#050709', GLASS);
  head.add(tube(Array.from({ length: 15 }, (_, i) => { const y = mix(-.05, .05, i / 14) * 0 + .176, a = PI * (.16 + .68 * i / 14), k = (1 - ((y - 0) / HEAD.b) ** HEAD.n) ** (1 / HEAD.n), [x, z] = around(a, HEAD.a * k, HEAD.c * k, HEAD.n); return [x, HEAD.y + y + .0015, z]; }), .0016, 26, 5), SEAM, RUBBER);
  for (const s of [-1, 1]) {
    const side = { ...X_AXIS(s), at: [s * .216, HEAD.y, 0] };
    head.add(turned([[0, 0], [.078, 0], [.085, .005], [.087, .012], [.085, .02], [.074, .026], [0, .026]], 36, 0), DARK, FRAME, side);
    head.add(turned([[.036, .022], [.074, .022], [.08, .028], [.079, .038], [.068, .046], [.05, .046], [.044, .04], [.036, .036]], 36, 0), shell, SHELL, side);
    head.add(ring(.0405, .0035, 7, 34), accent, LED, { rot: [0, PI / 2, 0], at: [s * .256, HEAD.y, 0] });
    head.add(turned([[0, .034], [.036, .034], [.034, .04], [.018, .043], [0, .043]], 26, 0), IRON, METAL, side);
    head.add(pebble(.009, .03, .02, 3, 12, 8), accent, SHELL, { at: [s * .243, HEAD.y + .088, 0] });
  }
  head.add(turned([[0, 0], [.036, 0], [.034, .008], [.022, .014], [.014, .022], [0, .022]], 24, 0), DARK, FRAME, { at: [0, HEAD.y + HEAD.b - .004, 0] });
  head.add(turned([[.0055, .018], [.0055, .1], [0, .1]], 12, 0), IRON, METAL, { at: [0, HEAD.y + HEAD.b - .004, 0] });
  const extra = accessorize(accessory, { head, torso }, accent, KIT);
  // Бейдж висить на стрічці: сама картка окрема, бо має свою текстуру.
  for (const s of [-1, 1]) torso.add(tube([[s * .062, .44, .05], [s * .092, .4, eggZ(.092, .4) + .008], [s * .078, .355, eggZ(.078, .355) + .01], [s * .02, .313, eggZ(.02, .313) + .014]], .0042, 14, 5), accent, CLOTH);
  torso.add(pebble(.104, .0745, .006, 6, 24, 10), '#f6f5f0', SHELL, { rot: [.02, 0, 0], at: [0, .236, eggZ(0, .3) + .009] });
  torso.add(pebble(.014, .009, .006, 3, 10, 6), DARK, METAL, { at: [0, .312, eggZ(0, .3) + .013] });
  { // блок живлення на спині
    torso.add(pebble(.1, .092, .036, 4, 28, 16), trim, SHELL, { at: [0, .315, -.142] }).add(pebble(.088, .08, .036, 4, 28, 16), shell, SHELL, { at: [0, .315, -.15] });
    for (let i = 0; i < 4; i++) torso.add(pebble(.05, .0042, .006, 4, 14, 6), DARK, RUBBER, { at: [0, .352 - i * .015, -.185] });
    for (const s of [-1, 1]) torso.add(tube([[s * .07, .24, -.14], [s * .1, .19, -.12], [s * .085, .1, -.1]], .009, 14, 8), DARK, RUBBER);
    torso.add(pebble(.032, .0045, .004, 4, 14, 6), accent, LED, { at: [0, .275, -.186] });
  }

  const limb = (parts, pts, color = wear, scale) => parts.add(turned(pts, 26, 18), color, WEAR, { scale });
  const cuff = (g, y, r, h = .008, color = accent, surf = SHELL) => g.add(turned([[r - .006, y - h], [r, y - h * .8], [r, y + h * .8], [r - .006, y + h]], 28, 0), color, surf);
  const upper = (s) => {
    const g = new Parts(); g.add(ball(.044, 20, 14), DARK, RUBBER);
    // Наплічник накриває суглоб зверху й збоку.
    g.add(pebble(.058, .054, .06, 2.7, 26, 18, -.022), wear, WEAR, { at: [s * .008, .006, 0] });
    g.add(tube(Array.from({ length: 13 }, (_, i) => { const a = PI * i / 12; return [s * .008 + cos(a) * .0592, -.014, sin(a) * .0612]; }), .003, 24, 6), accent, SHELL).add(tube(Array.from({ length: 13 }, (_, i) => { const a = PI * i / 12; return [s * .008 + cos(a) * .0592, -.014, -sin(a) * .0612]; }), .003, 24, 6), accent, SHELL);
    limb(g, [[0, -.166], [.026, -.165], [.034, -.155], [.0375, -.12], [.039, -.075], [.034, -.03], [0, -.024]]); cuff(g, -.142, .0372, .003, SEAM, RUBBER); return g;
  };
  const fore = () => {
    const g = new Parts(); joint(g, .034, .027);
    limb(g, [[0, -.176], [.033, -.175], [.0435, -.165], [.0475, -.135], [.046, -.095], [.038, -.05], [.029, -.032], [0, -.028]]);
    cuff(g, -.158, .0465, .007); cuff(g, -.06, .0422, .002, SEAM, RUBBER); g.add(pebble(.012, .026, .006, 4, 12, 8), DARK, FRAME, { at: [0, -.11, .046] }).add(pebble(.0035, .017, .003, 4, 8, 6), accent, LED, { at: [0, -.11, .051] });
    g.add(turned([[0, -.196], [.024, -.196], [.027, -.186], [.024, -.172], [0, -.172]], 20, 0), DARK, RUBBER); return g;
  };
  const hand = (s) => {
    const g = new Parts(); g.add(ball(.023, 14, 10), DARK, RUBBER).add(pebble(.037, .034, .019, 3, 20, 12), DARK, RUBBER, { at: [0, -.038, 0] });
    g.add(pebble(.034, .028, .009, 3.2, 18, 10), glove, SHELL, { at: [0, -.036, .0155] });
    // Пальці трохи зігнуті до долоні (−z): так вони виглядають живими і на клавішах, і на кухлі.
    for (const x of [-.026, -.0087, .0087, .026]) {
      const k = abs(x) > .02 ? .92 : 1; g.add(ball(.0098, 10, 8), IRON, METAL, { at: [x, -.066, .003] });
      g.add(tube([[x, -.066, .002], [x * 1.05, -.084 * k, -.002], [x * 1.05, -.098 * k, -.013], [x * 1.02, -.108 * k, -.026]], .0088, 8, 9), DARK, RUBBER).add(ball(.0092, 10, 8), glove, SHELL, { scale: [1, 1.15, 1], at: [x * 1.02, -.107 * k, -.026] });
      g.add(pebble(.0072, .0095, .004, 3, 10, 6), glove, SHELL, { rot: [.25, 0, 0], at: [x * 1.03, -.079 * k, .0065] });
    }
    g.add(tube([[-s * .028, -.022, -.004], [-s * .046, -.038, -.011], [-s * .049, -.058, -.024]], .0104, 8, 9), DARK, RUBBER).add(ball(.0108, 10, 8), glove, SHELL, { at: [-s * .049, -.059, -.025] }); return g;
  };
  const thigh = () => {
    const g = new Parts(); g.add(ball(.05, 20, 14), DARK, RUBBER);
    limb(g, [[0, -.17], [.034, -.169], [.044, -.158], [.0505, -.12], [.055, -.07], [.052, -.035], [.036, -.018], [0, -.014]], wear, [1, 1, 1.06]); cuff(g, -.146, .0495, .003, SEAM, RUBBER);
    g.add(pebble(.004, .03, .02, 3.4, 10, 10), trim, SHELL, { at: [.053, -.085, 0] }).add(pebble(.004, .03, .02, 3.4, 10, 10), trim, SHELL, { at: [-.053, -.085, 0] }); return g;
  };
  const shin = () => {
    const g = new Parts(); joint(g, .04, .034); g.add(pebble(pad ? .038 : .03, pad ? .044 : .036, pad ? .021 : .016, 2.8, 20, 14), pad ?? wear, pad ? RUBBER : WEAR, { at: [0, -.004, .036] }).add(pebble(.014, .005, .004, 3.4, 12, 6), accent, SHELL, { at: [0, .002, .052] });
    limb(g, [[0, -.178], [.034, -.177], [.045, -.166], [.05, -.135], [.051, -.1], [.044, -.06], [.034, -.038], [0, -.034]], wear, [1, 1, 1.08]); cuff(g, -.16, .0515, .006); g.add(turned([[0, -.2], [.03, -.2], [.034, -.188], [.03, -.176], [0, -.176]], 20, 0), DARK, RUBBER); return g;
  };
  const foot = () => {
    const g = new Parts(); joint(g, .03, .036);
    g.add(pebble(.055, .05, .096, 2.7, 28, 18, -.02), boot, suit ? CLOTH : SHELL, { at: [0, -.012, .034] }).add(pebble(.051, .03, .04, 2.6, 24, 14, -.012), suit ? '#6d747a' : trim, SHELL, { at: [0, -.018, .094] });
    g.add(pebble(.0605, .0125, .108, 3.2, 30, 8), DARK, RUBBER, { at: [0, -.028, .036] }).add(pebble(.0595, .0035, .1055, 3.2, 30, 6), accent, SHELL, { at: [0, -.0155, .036] });
    for (let i = 0; i < 5; i++) g.add(new THREE.BoxGeometry(.1 - abs(i - 2) * .012, .004, .012), IRON, RUBBER, { at: [0, -.039, -.045 + i * .04] });
    return g;
  };
  const shared = [fore(), thigh(), shin(), foot()].map((g) => g.build());
  const list = [torso.build(), head.build(), upper(-1).build(), upper(1).build(), shared[0], shared[0], hand(-1).build(), hand(1).build(), shared[1], shared[1], shared[2], shared[2], shared[3], shared[3]]; list.extra = extra; return list;
}
const BONE_JOINT = [J.pelvis, J.neck, J.shoulder, J.shoulder + 1, J.elbow, J.elbow + 1, J.hand, J.hand + 1, J.hip, J.hip + 1, J.knee, J.knee + 1, J.foot, J.foot + 1];
const UPPER = 2, FORE = 4, HAND = 6, THIGH = 8, SHIN = 10, FOOT = 12;

function bookGeometry(accent) {
  const g = new Parts();
  for (const s of [-1, 1]) {
    g.add(new THREE.BoxGeometry(.13, .008, .18), accent, CLOTH, { rot: [0, 0, s * .16], at: [s * .066, .002, 0] });
    g.add(new THREE.BoxGeometry(.12, .014, .168), '#f3efe4', CLOTH, { rot: [0, 0, s * .16], at: [s * .062, .013, 0] });
    for (let i = 0; i < 6; i++) g.add(new THREE.BoxGeometry(.085, .001, .004), '#8b8a85', CLOTH, { rot: [0, 0, s * .16], at: [s * .062, .0205, -.055 + i * .021] });
  }
  return g.build();
}
const bottleGeometry = () => new Parts()
  .add(turned([[0, -.075], [.026, -.075], [.029, -.07], [.029, .02], [.025, .036], [.012, .06], [.011, .092], [0, .092]], 22, 0), '#7a3d0c', GLASS)
  .add(turned([[.0293, -.05], [.0298, -.05], [.0298, .006], [.0293, .006]], 22, 0), '#f2b632', CLOTH).add(turned([[.0118, .07], [.0126, .07], [.0126, .092], [.0118, .092]], 16, 0), '#f1efe8', SHELL).build();
// Автомат: начало координат на руків'ї, ствол уздовж +z.
const MUZZLE = .47;
const gunGeometry = (accent) => new Parts()
  .add(new THREE.BoxGeometry(.036, .058, .24), '#2b3035', FRAME, { at: [0, .042, .04] }).add(new THREE.BoxGeometry(.028, .02, .3), '#1b1f22', FRAME, { at: [0, .079, .07] })
  .add(new THREE.BoxGeometry(.026, .075, .032), DARK, RUBBER, { rot: [.3, 0, 0], at: [0, -.012, -.01] }).add(new THREE.BoxGeometry(.022, .1, .042), '#3a4046', FRAME, { rot: [-.22, 0, 0], at: [0, -.03, .075] })
  .add(pebble(.022, .025, .075, 4, 14, 10), '#3a4046', RUBBER, { at: [0, .042, .225] }).add(new THREE.BoxGeometry(.024, .05, .11), DARK, RUBBER, { at: [0, .034, -.135] })
  .add(turned([[0, 0], [.0085, 0], [.0085, .15], [.013, .152], [.013, .19], [.006, .19], [0, .186]], 14, 0), IRON, METAL, { rot: [PI / 2, 0, 0], at: [0, .046, .28] })
  .add(turned([[0, 0], [.014, 0], [.016, .02], [.014, .085], [0, .085]], 16, 0), '#14171a', GLASS, { rot: [PI / 2, 0, 0], at: [0, .108, .01] }).add(new THREE.BoxGeometry(.038, .008, .1), accent, LED, { at: [0, .06, .05] }).build();
const FLASH = new Parts().add(new THREE.ConeGeometry(.03, .16, 7, 1, true).rotateX(PI / 2), '#ffd27a', [-3, 0, 0], { at: [0, 0, .08] }).add(new THREE.SphereGeometry(.036, 8, 6), '#ffb347', [-3, 0, 0]).build();
const mugGeometry = (accent) => new Parts()
  .add(turned([[0, -.045], [.032, -.045], [.036, -.04], [.037, .045], [.034, .047], [.032, .044], [.031, .03], [0, .03]], 24, 0), accent, SHELL)
  .add(turned([[.036, -.016], [.0378, -.016], [.0382, 0], [.036, 0]], 24, 0), '#f4f2ec', SHELL)
  .add(new THREE.CircleGeometry(.0315, 20).rotateX(-PI / 2), '#3a2012', GLASS, { at: [0, .034, 0] })
  .add(ring(.02, .006, 7, 16), accent, SHELL, { at: [-.045, 0, 0] }).build();

/** Таця секретарки: чашка кави й стос резюме. */
const trayGeometry = () => { const p = new Parts().add(turned([[0, -.006], [.15, -.006], [.168, .012], [.163, .014], [.146, 0], [0, 0]], 40, 0), '#5b4636', SHELL)
  .add(turned([[0, .002], [.026, .002], [.034, .03], [.038, .074], [.035, .074], [.031, .034], [0, .034]], 28, 0), '#f4f2ec', SHELL, { at: [.075, 0, .02] }).add(new THREE.CircleGeometry(.0345, 24).rotateX(-PI / 2), '#3a2012', GLASS, { at: [.075, .066, .02] }).add(ring(.017, .005, 8, 18), '#f4f2ec', SHELL, { at: [.115, .038, .02] });
  for (let i = 0; i < 3; i++) p.add(new THREE.BoxGeometry(.13, .003, .18), i === 1 ? '#e6dfcd' : '#f7f4ea', SHELL, { at: [-.045 + i * .006, .003 + i * .0036, i * .004] }); return p.build(); };

// ---------- перекур ----------
// Сигарета: фільтр у початку координат, тліє кінець на +z. Геометрія одна на всіх роботів.
const CIG = .07, BIG = 1.9; // мультяшний масштаб реквізиту, щоб його було видно в руках
const SMOKE_KIT = {
  cig: new Parts().add(turned([[0, 0], [.0036, 0], [.0038, .001], [.0038, .021], [0, .021]], 12, 0), '#c98f55', CLOTH, { rot: [PI / 2, 0, 0] })
    .add(turned([[.0039, .021], [.0039, .0235]], 12, 0), '#a8a29a', CLOTH, { rot: [PI / 2, 0, 0] }).add(turned([[.0037, .0235], [.0037, CIG], [0, CIG]], 12, 0), '#f4f1ea', CLOTH, { rot: [PI / 2, 0, 0] }).build(),
  ember: turned([[0, 0], [.0039, 0], [.0038, .0035], [.0022, .0062], [0, .0068]], 10, 0).rotateX(PI / 2),
  box: new Parts().add(new THREE.BoxGeometry(.044, .048, .019), '#f0ece2', CLOTH, { at: [0, .024, 0] }).add(new THREE.BoxGeometry(.0444, .015, .0194), '#2f5d62', CLOTH, { at: [0, .012, 0] })
    .add(new THREE.BoxGeometry(.0444, .0025, .0194), '#d9694f', CLOTH, { at: [0, .022, 0] }).add(new THREE.CylinderGeometry(.0075, .0075, .0008, 20).rotateX(PI / 2), '#2f5d62', CLOTH, { at: [0, .035, .0099] })
    .add(new THREE.BoxGeometry(.04, .012, .0155), '#dcd6c8', CLOTH, { at: [0, .0505, 0] })
    .add(mergeGeometries(Array.from({ length: 10 }, (_, i) => new THREE.CylinderGeometry(.0034, .0034, .006, 8).translate(-.0155 + (i % 5) * .0078, .0585, i < 5 ? -.0038 : .0038))), '#c98f55', CLOTH).build(),
  // Кришка відкидається назад навколо заднього ребра.
  lid: new Parts().add(new THREE.BoxGeometry(.0445, .019, .0012), '#f0ece2', CLOTH, { at: [0, .0095, .0193] }).add(new THREE.BoxGeometry(.0445, .019, .0012), '#f0ece2', CLOTH, { at: [0, .0095, .0002] })
    .add(new THREE.BoxGeometry(.0012, .019, .0195), '#f0ece2', CLOTH, { at: [-.0217, .0095, .0098] }).add(new THREE.BoxGeometry(.0012, .019, .0195), '#f0ece2', CLOTH, { at: [.0217, .0095, .0098] }).add(new THREE.BoxGeometry(.0445, .0015, .0203), '#2f5d62', CLOTH, { at: [0, .0195, .0098] }).build(),
  lighter: new Parts().add(pebble(.0105, .02, .0065, 5, 16, 12), '#d9694f', SHELL, { at: [0, .02, 0] }).add(new THREE.BoxGeometry(.017, .011, .0095), IRON, METAL, { at: [0, .044, 0] })
    .add(new THREE.CylinderGeometry(.0042, .0042, .007, 14).rotateZ(PI / 2), '#4a5054', METAL, { at: [0, .0505, -.002] }).build(),
  flame: new Parts().add(turned([[0, 0], [.0038, .004], [.0046, .01], [.0024, .021], [0, .03]], 10, 10), '#ff9a3a', [-1.6, 0, 0]).add(turned([[0, 0], [.0042, .003], [0, .007]], 8, 6), '#4a7dff', [-1.4, 0, 0]).build(),
};
const MOUTH = V(.012, .088, headZ(.012, .088) + .008), CIG_AXIS = V(.42, -.14, 1).normalize();

// ---------- обличчя ----------
// Очі малює один SDF-шейдер на вигнутій накладці: вирази змінюються юніформами, без перемальовування текстур.
const MOOD_KEYS = ['happy', 'focus', 'wide', 'dizzy', 'sad', 'angry', 'sleepy', 'blush', 'dots', 'heart', 'smile', 'mouth'];
const faceMaterial = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, toneMapped: false,
  uniforms: { open: { value: new THREE.Vector2(1, 1) }, look: { value: new THREE.Vector2() }, spin: { value: 0 }, clock: { value: 0 }, lady: { value: 0 }, ...FACE_HOLE.uniforms(), tint: { value: new THREE.Color('#fff0cf') }, ...Object.fromEntries(MOOD_KEYS.map((k) => [k, { value: 0 }])) },
  vertexShader: FACE_HOLE.vertex + 'varying vec2 q; void main(){ vHole = position; q = position.xy - vec2(0., .204); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `
    ${FACE_HOLE.fragment}
    varying vec2 q; uniform vec2 open, look; uniform float lady, happy, focus, wide, dizzy, sad, angry, sleepy, blush, dots, heart, smile, mouth, spin, clock; uniform vec3 tint;
    float box(vec2 p, vec2 b, float r){ vec2 d = abs(p) - b + r; return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r; }
    float arc(vec2 p, float R, float a, float w){ p.x = abs(p.x); vec2 e = vec2(sin(a), cos(a)); return (e.y * p.x > e.x * p.y ? length(p - e * R) : abs(length(p) - R)) - w; }
    float seg(vec2 p, vec2 a, vec2 b, float w){ vec2 u = p - a, v = b - a; return length(u - v * clamp(dot(u, v) / dot(v, v), 0., 1.)) - w; }
    float love(vec2 p){ p = vec2(abs(p.x), p.y + .024) / .052; float d = p.y + p.x > 1. ? length(p - vec2(.25, .75)) - .3536 : sqrt(min(dot(p - vec2(0., 1.), p - vec2(0., 1.)), dot(p - .5 * max(p.x + p.y, 0.), p - .5 * max(p.x + p.y, 0.)))) * sign(p.x - p.y); return d * .052; }
    float eye(vec2 p, float side, float o){
      vec2 size = vec2(.031, .05) * (1. + wide * vec2(.22, .2) - sad * vec2(0., .12)); size.y = max(size.y * o * (1. - .72 * sleepy), .0055);
      float d = box(p + vec2(0., sleepy * .012), size, min(size.x, size.y));
      // Повіка зрізає око: до перенісся вниз = злість, назовні вниз = сум.
      d = max(d, (p.y + p.x * side * (-.25 * focus - .75 * angry + .6 * sad) - mix(mix(.09, .018, focus), .014, max(angry, sad))) * .9);
      d = mix(d, arc(p + vec2(0., .026), .04, 1.12, .0105), happy);
      d = mix(d, love(p), heart);
      if (lady > 0.) { // вії з зовнішнього боку повіки рухаються разом із нею
        float lid = mix(size.y * .86, .012, happy) - sleepy * .012, l = 1.; vec2 k = vec2(p.x * side, p.y - lid);
        l = min(l, seg(k, vec2(.02, .004), vec2(.036, .024), .0036)); l = min(l, seg(k, vec2(.026, -.004), vec2(.049, .011), .0036)); l = min(l, seg(k, vec2(.029, -.013), vec2(.053, -.004), .0032));
        d = min(d, l + heart);
      }
      float s = sin(spin * side), c = cos(spin * side); vec2 r = abs(mat2(c, -s, s, c) * p);
      return mix(d, box(vec2(r.x + r.y, r.x - r.y) * .7071, vec2(.045, .0095), .0095), dizzy);
    }
    void main(){
      vec2 p = q - look * (1. - dizzy) - vec2(0., .018);
      float d = min(eye(p - vec2(.093, 0.), 1., open.x), eye(p + vec2(.093, 0.), -1., open.y));
      // Рот: крива від суму до усмішки, відкривається під час розмови й подиву.
      vec2 m = q - look * .6 + vec2(0., .072); float bend = smile * 13.; float line = abs(m.y - bend * (m.x * m.x - .0006)) / sqrt(1. + 4. * bend * bend * m.x * m.x);
      float lips = max(line - .0055, abs(m.x) - .034);
      lips = mix(lips, box(m, vec2(.017 + .01 * max(smile, 0.), .004 + .02 * mouth), .004 + .012 * mouth), smoothstep(.05, .2, mouth));
      lips = mix(lips, abs(m.y - sin(m.x * 190. + clock * 6.) * .006) * .8 - .005 + max(abs(m.x) - .045, 0.), dizzy);
      // Поки думає, замість рота біжать три крапки.
      float three = 1.; for (int i = 0; i < 3; i++) three = min(three, length(m - vec2(float(i - 1) * .032, .008 * max(0., sin(clock * 5. - float(i) * .9)))) - .0085);
      d = min(d, mix(lips, three, step(.5, dots)));
      float w = max(fwidth(d), 1e-5), a = 1. - smoothstep(-w, w, d), glow = exp(-max(d, 0.) * 70.) * .26;
      float cheek = blush * (exp(-dot(q - vec2(.15, -.045), q - vec2(.15, -.045)) * 1900.) + exp(-dot(q - vec2(-.15, -.045), q + vec2(.15, .045)) * 1900.));
      vec3 col = tint * mix(1., 1.9, a); if (lady > 0. && dots < .5) col = mix(col, vec3(2., .5, .62), (1. - smoothstep(.028, .036, length((q - look * .6 + vec2(0., .07)) * vec2(.62, 1.)))) * (1. - dizzy)); col = mix(col, vec3(1.4, .32, .36), clamp(cheek, 0., 1.) * (1. - a));
      ${FACE_HOLE.cut}
      gl_FragColor = vec4(col, max(max(a, glow), max(cheek * .75, .035)));
      #include <colorspace_fragment>
    }`,
});
// Настрій = ваги виразів і колір екрана. Чого немає в переліку, те плавно згасає.
const MOODS = {
  calm: { smile: .35 }, happy: { happy: 1, smile: 1, blush: .5 }, focus: { focus: .8, smile: .1 }, think: { focus: .35, dots: 1, tint: '#bcd4ff' },
  ask: { wide: 1, smile: .8, mouth: .55, tint: '#ffd36b' }, talk: { smile: .5, talking: 1 }, sleepy: { sleepy: 1, smile: .2 }, love: { heart: 1, smile: 1, blush: .8, tint: '#ff9aa5' },
  sleep: { sleepy: 1, smile: .1, tint: '#7f8fb0' }, dizzy: { dizzy: 1, tint: '#ff9a7a' }, angry: { angry: 1, smile: -.8, blush: .4, tint: '#ff7a5c' }, sad: { sad: 1, smile: -.9, tint: '#a9c8ff' }, wow: { wide: 1, mouth: 1 },
};

// ---------- підпис ----------
function makeLabel() {
  let g, tex, last = '';
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
  sprite.scale.set(1.5, .41, 1); sprite.center.set(.5, 0); sprite.layers.set(1); sprite.visible = false; sprite.renderOrder = 5;
  const font = (w, s) => `${w} ${s}px "Avenir Next", system-ui, sans-serif`;
  const clip = (t, width) => { let s = t; while (s && g.measureText(s).width > width) s = s.slice(0, -1); return s === t ? s : s.trimEnd() + '…'; };
  function set(title, detail = '', urgent = false, note = '') {
    sprite.visible = title != null && !!(title || detail); if (!sprite.visible) return;
    title = String(title); detail = String(detail ?? '');
    const key = JSON.stringify([title, detail, !!urgent, note]); if (key === last) return; last = key;
    if (!g) { const c = document.createElement('canvas'); c.width = 768; c.height = 210; g = c.getContext('2d'); tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; sprite.material.map = tex; sprite.material.needsUpdate = true; }
    g.clearRect(0, 0, 768, 210); g.textAlign = 'center';
    g.font = font(600, 46); const a = clip(title, 690), wa = g.measureText(a).width;
    g.font = font(500, 34); const b = clip(detail, 690), wb = g.measureText(b).width;
    g.font = font(500, 28); const c = clip(note, 690), wc = g.measureText(c).width;
    const w = max(wa, wb, wc) + 60, h = 80 + (b ? 46 : 0) + (c ? 42 : 0), y = 194 - h;
    g.fillStyle = urgent ? '#f2b632' : '#1b1f22e6'; g.beginPath(); g.roundRect(384 - w / 2, y, w, h, 16); g.fill();
    g.beginPath(); g.moveTo(370, 193); g.lineTo(398, 193); g.lineTo(384, 208); g.fill();
    g.fillStyle = urgent ? '#1b1f22' : '#f1f0ea'; g.font = font(600, 46); g.fillText(a, 384, y + 55);
    g.fillStyle = urgent ? '#1b1f22' : '#a9b5b0'; g.font = font(500, 34); g.fillText(b, 384, y + 102);
    g.fillStyle = urgent ? '#1b1f22' : '#f2b632'; g.font = font(500, 28); g.fillText(c, 384, y + h - 22);
    tex.needsUpdate = true;
  }
  return { sprite, set };
}

// ---------- бейдж ----------
function makeBadge(accent) {
  const c = document.createElement('canvas'); c.width = 480; c.height = 336;
  const g = c.getContext('2d'), tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(.196, .137), new THREE.MeshStandardMaterial({ map: tex, roughness: .35 }));
  mesh.position.set(0, .236, eggZ(0, .3) + .0165); mesh.rotation.x = .02;
  const font = (w, s) => `${w} ${s}px "Avenir Next", system-ui, sans-serif`;
  let last = '';
  function set(info) {
    const model = info?.model || 'Гість', chat = info?.chat || '', kind = info?.kind || 'Відвідувач';
    const key = [model, chat, kind].join('|'); if (key === last) return; last = key;
    g.fillStyle = '#f6f5f0'; g.fillRect(0, 0, 480, 336); g.fillStyle = accent; g.fillRect(0, 0, 480, 104);
    g.fillStyle = new THREE.Color(accent).getHSL({}).l > .5 ? '#15191b' : '#ffffff'; g.font = font(700, 84); g.fillText(model, 24, 84, 432);
    g.fillStyle = '#5f6966'; g.font = font(600, 34); g.fillText(kind, 26, 148);
    g.fillStyle = '#15191b'; g.font = font(700, 58);
    const lines = ['']; for (const word of chat.split(' ')) { const t = `${lines.at(-1)} ${word}`.trim(); if (g.measureText(t).width > 428 && lines.at(-1)) lines.push(word); else lines[lines.length - 1] = t; }
    if (lines.length > 2) { lines.length = 2; lines[1] += '…'; }
    lines.forEach((l, i) => g.fillText(l, 26, 218 + i * 66, 428)); tex.needsUpdate = true;
  }
  set(null);
  return { mesh, set };
}
const markerGeometry = () => new Parts().add(turned([[0, -.075], [.004, -.07], [.009, -.05], [.011, -.045], [.011, .06], [0, .062]], 12, 0), '#2f6db5', SHELL).build();

// ---------- пози ----------
// Поза = плаский масив чисел у просторі root, щоб змішувати дві будь-які пози одним циклом.
const P = 0, T = 3, HD = 6, ARM = 9, LEG = 33, BOOK = 49, MUG = 50, TILT = 51, GUN = 52, N = 53; // рука: pos dir back pole; нога: pos pitch yaw pole
const e1 = new THREE.Euler(0, 0, 0, 'YXZ'), q1 = new THREE.Quaternion(), v1 = V(), v2 = V(), v3 = V(), m1 = new THREE.Matrix4();
const HIP_ON_SEAT = .085; // від сидіння до осі стегон

function frame(out, y, x) { // осі з «верху» кістки та бажаного x
  v2.copy(x).addScaledVector(y, -x.dot(y)); if (v2.lengthSq() < 1e-8) v2.set(y.y, -y.x, 0).addScaledVector(y, 0); if (v2.lengthSq() < 1e-8) v2.set(1, 0, 0);
  v2.normalize(); v3.crossVectors(v2, y); return out.setFromRotationMatrix(m1.makeBasis(v2, y, v3));
}

const ikD = V(), ikP = V(), ikX = V(), ikY = V();
function limbIK(joints, quats, a, b, c, target, pole, boneA, boneB, side) {
  const A = joints[a], L0 = SIZE.bone; ikD.subVectors(target, A); const L = clamp(ikD.length(), .1, 2 * L0 - .001); ikD.normalize();
  ikP.copy(pole).addScaledVector(ikD, -pole.dot(ikD)); if (ikP.lengthSq() < 1e-8) ikP.set(0, 0, side).addScaledVector(ikD, -ikD.z * side); ikP.normalize();
  joints[b].copy(A).addScaledVector(ikD, L / 2).addScaledVector(ikP, Math.sqrt(L0 * L0 - L * L / 4));
  joints[c].copy(A).addScaledVector(ikD, L);
  ikX.crossVectors(ikP, ikD).multiplyScalar(side).normalize();
  frame(quats[boneA], ikY.subVectors(A, joints[b]).normalize(), ikX); frame(quats[boneB], ikY.subVectors(joints[b], joints[c]).normalize(), ikX);
}

import { coarse } from './geometry.js';
import { FACE_HOLE, createWounds } from './wounds.js';

/** Шар, якого не бачить жодна камера, але бачить промінь. */
export const SPARE = 9;
export function createRig({ shell = '#eceae3', accent, accessory = null, main = false, height = 1.25, suit = null, lady = false } = {}) {
  accent ??= main ? '#f2b632' : '#5f8f86';
  const root = new THREE.Group(), inner = new THREE.Group(), H = height, seed = Math.random() * 100;
  const built = buildBones({ shell, accent, accessory, suit, lady }), bones = built.map((g) => { const m = new THREE.Mesh(g, skin); m.castShadow = m.receiveShadow = true; inner.add(m); return m; });
  // Один виклик малювання замість чотирнадцяти: злита копія ходить за тими самими деталями. Самі деталі лишаються для влучань і дір від куль.
  // detail(0) повна форма, 1 і 2 грубіші для далеких, null = окремі деталі (так завжди в ?test і в пораненого).
  const CELLS = [0, .011, .026], shapes = []; let one = null, detailNow = null;
  function shape(k) {
    return shapes[k] ??= mergeGeometries(bones.map((b, i) => {
      const g = k ? coarse(b.geometry, CELLS[k]) : b.geometry.clone(), n = g.attributes.position.count, at = new Uint8Array(n * 4), w = new Uint8Array(n * 4); for (let v = 0; v < n; v++) { at[v * 4] = i; w[v * 4] = 255; }
      return g.setAttribute('skinIndex', new THREE.BufferAttribute(at, 4)).setAttribute('skinWeight', new THREE.BufferAttribute(w, 4, true));
    }));
  }
  function detail(k) {
    if (bones.some((b) => b.material !== skin)) k = null; if (k === detailNow) return;
    if ((k === null) !== (detailNow === null)) for (const b of bones) b.layers.set(k === null ? 0 : SPARE);
    detailNow = k; if (k === null) { one.visible = false; return; }
    if (!one) { one = new THREE.SkinnedMesh(shape(k), skin); one.castShadow = one.receiveShadow = true; one.raycast = () => {}; one.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .6 * H, 0), 1.5 * H); one.bind(new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())), new THREE.Matrix4()); root.add(one); }
    one.geometry = shape(k); one.visible = true;
  }
  // Пози й регдол рахуються в одиницях моделі, зріст додає лише масштаб inner.
  inner.scale.setScalar(H); root.add(inner);
  const face = new THREE.Mesh(EYES, faceMaterial()); face.material.uniforms.lady.value = lady ? 1 : 0; face.renderOrder = 1; bones[1].add(face);
  const spin = built.extra?.spin, spinner = spin && new THREE.Mesh(spin.geometry, skin); if (spinner) { spinner.position.set(...spin.at); spinner.castShadow = true; bones[1].add(spinner); }
  const lamp = new THREE.MeshBasicMaterial({ toneMapped: false });
  const beacon = new THREE.Mesh(LAMP.beacon, lamp); beacon.position.y = SIZE.headUp + SIZE.tipUp - .012; bones[1].add(beacon);
  bones[0].add(new THREE.Mesh(LAMP.chest, lamp));
  const prop = (g) => { const m = new THREE.Mesh(g, skin); m.castShadow = m.receiveShadow = true; m.visible = false; inner.add(m); return m; };
  const book = prop(bookGeometry(accent)), mug = prop(mugGeometry(accent)), marker = prop(markerGeometry()), bottle = prop(bottleGeometry()), gun = prop(gunGeometry(accent)), flash = new THREE.Mesh(FLASH, skin);
  flash.position.set(0, .046, MUZZLE); flash.visible = false; gun.add(flash);
  const cig = prop(SMOKE_KIT.cig), pack = prop(SMOKE_KIT.box), lighter = prop(SMOKE_KIT.lighter), lid = new THREE.Mesh(SMOKE_KIT.lid, skin), flame = new THREE.Mesh(SMOKE_KIT.flame, skin);
  const ember = new THREE.Mesh(SMOKE_KIT.ember, new THREE.MeshBasicMaterial({ color: '#5a524c', toneMapped: false })); ember.position.z = CIG - .001; cig.add(ember); lid.position.set(0, .048, -.0098); pack.add(lid); flame.position.set(0, .05, .001); lighter.add(flame);
  const badge = makeBadge(accent); bones[0].add(badge.mesh); const wounds = createWounds({ bones, skin, face });
  const label = makeLabel(); root.add(label.sprite);

  const target = V(), rootUnits = V();
  let want = { name: 'stand', seatY: 0, busy: true }, shown = 'stand', shownSeat = 0, mode = 'idle', look = null, world = null;
  let fade = 1, fadeTime = .4, phase = 0, speed = 0, blink = 1 + Math.random() * 3, glanceAt = 0;
  const glance = V(), glanceTo = V(), lookNow = { yaw: 0, pitch: 0, w: 0 }, stepDir = new THREE.Vector2(0, 1), lastRoot = V(NaN), velocity = V();
  const from = new Float32Array(N), live = new Float32Array(N), cur = new Float32Array(N), alt = new Float32Array(N);
  let gesture = null, moodSet = null, asleep = false, armed = false, beer = false, recoil = 0, flashFor = 0, held = false, sound = null, keyAt = 0, wasSip = 0, foot = 0, clock = 0; const ear = V(), penOld = V();
  const joints = Array.from({ length: J.count }, () => V()), quats = bones.map(() => new THREE.Quaternion());

  // --- перекур: власний годинник, бо поза має початок і розпорядок ---
  const sm = { on: false, t: 0, heat: 0, tilt: 0, drag: -1, dragAt: 0, tap: -1, tapAt: 0, burnt: 0, out: 0, ring: false, trail: 0, puffAt: 0, done: 0 }, LIT = 7, mouthNow = V(), axisNow = V(), sp = V(), sv = V(), cigQ = new THREE.Quaternion(), Z = V(0, 0, 1);
  let drop = null;
  const span = (a, b, t) => ease((t - a) / (b - a));
  // 0 = сигарета в руці, 1 = у роті.
  const inMouth = () => (sm.t < LIT + .5 ? span(2.75, 2.95, sm.t) : sm.drag >= 0 ? span(.62, .72, sm.drag) * (1 - span(1.75, 1.85, sm.drag)) : 0);
  const toWorldPoint = (out) => out.multiplyScalar(H).applyQuaternion(root.quaternion).add(root.position);
  const mouthWorld = (out, ahead = 0) => toWorldPoint(out.copy(MOUTH).addScaledVector(CIG_AXIS, ahead).applyQuaternion(quats[1]).add(joints[J.neck]));
  const emberWorld = (out) => toWorldPoint(out.set(0, 0, CIG * cig.scale.z).applyQuaternion(cig.quaternion).add(cig.position));
  const cue = (n, at, name) => { if (sm.done < n && sm.t >= at) { sm.done = n; sound?.[name]?.(mouthWorld(sp)); } };

  function smokeStep(dt) {
    const on = state === 'up' && want.name === 'smoke' && !asleep && !armed;
    if (!on) { sm.on = false; return; }
    if (!sm.on) Object.assign(sm, { on: true, t: 0, heat: 0, tilt: 0, drag: -1, dragAt: LIT + 4 + Math.random() * 4, tap: -1, tapAt: LIT + 2.6, burnt: 0, out: 0, trail: 0, done: 0 });
    sm.t += dt; const t = sm.t, puff = world?.smoke;
    cue(1, 1.35, 'pack'); cue(2, 4.45, 'lighter'); cue(3, 4.95, 'lighter'); cue(4, 5.5, 'inhale');
    if (t > LIT) {
      if (sm.drag < 0 && t > sm.dragAt) { sm.drag = 0; sm.tap = -1; sm.pulled = false; }
      if (sm.drag >= 0) {
        sm.drag += dt; if (sm.drag > .75 && !sm.pulled) { sm.pulled = true; sound?.inhale?.(mouthWorld(sp)); }
        if (sm.drag > 2.7) { sm.drag = -1; sm.dragAt = t + 6 + Math.random() * 6; sm.tapAt = t + 1.5 + Math.random() * 3; startExhale(Math.random() < .3); }
      } else if (sm.tap < 0 && t > sm.tapAt) { sm.tap = 0; sm.tapAt = Infinity; }
      if (sm.tap >= 0 && (sm.tap += dt) > .9) sm.tap = -1;
      if (sm.done < 5 && t > LIT + .75) { sm.done = 5; startExhale(false); }
    }
    const pull = (t > 5.4 && t < 6.4) || (sm.drag > .75 && sm.drag < 1.7);
    sm.heat = mix(sm.heat, t < 5.3 ? 0 : pull ? 1 : .32 + sin(clock * 3 + seed) * .06, damp(dt, 5)); if (sm.heat > .1) sm.burnt = min(.52, sm.burnt + dt * (pull ? .012 : .0035));
    sm.tilt = mix(sm.tilt, sm.out > 0 ? -.2 : t > 3.9 && t < 6.3 ? .07 : 0, damp(dt, 5));
    if (sm.out > 0) {
      sm.out -= dt;
      if (sm.ring) { if (sm.out < .55) { sm.ring = false; sm.out = 0; // кільце: клуби розходяться від спільного центра
        mouthWorld(sp, .03); sv.copy(CIG_AXIS).setY(.05).normalize().applyQuaternion(quats[1]).applyQuaternion(root.quaternion); const up = V(0, 1, 0).addScaledVector(sv, -sv.y).normalize(), right = V().crossVectors(up, sv);
        for (let i = 0; i < 16; i++) { const a = i / 16 * PI * 2, r = V().addScaledVector(up, sin(a)).addScaledVector(right, cos(a)); puff?.puff(r.clone().multiplyScalar(.022).add(sp), r.multiplyScalar(.09).addScaledVector(sv, .55), .075, 2.3, .5); } } }
      else if ((sm.puffAt -= dt) <= 0) { sm.puffAt = .06; mouthWorld(sp, .015); sv.set((Math.random() - .5) * .16, -.02 + (Math.random() - .5) * .1, .62 + Math.random() * .25).applyQuaternion(quats[1]).applyQuaternion(root.quaternion); puff?.puff(sp, sv, .22 + Math.random() * .16, 1.9 + Math.random(), .26); }
    }
    if (sm.heat > .15 && cig.visible && (sm.trail -= dt) <= 0) { sm.trail = .17; puff?.puff(emberWorld(sp), sv.set((Math.random() - .5) * .02, .09, (Math.random() - .5) * .02), .07, 1.7, .2); }
  }
  function startExhale(ring) { sm.out = 1.15; sm.ring = ring; sm.puffAt = 0; sound?.exhale?.(mouthWorld(sp)); }
  /** Удар вибиває сигарету: вона падає окремо від робота. */
  function dropCig() {
    if (sm.on && cig.visible && root.parent) {
      drop?.mesh.removeFromParent(); const m = new THREE.Group(); m.add(new THREE.Mesh(SMOKE_KIT.cig, skin)); m.scale.set(H, H, H * cig.scale.z); toWorldPoint(m.position.copy(cig.position)); m.quaternion.copy(root.quaternion).multiply(cig.quaternion);
      drop = { mesh: m, v: V((Math.random() - .5) * 1.6, 1.4, (Math.random() - .5) * 1.6), spin: 9 + Math.random() * 8, t: 0 }; root.parent.add(m);
    }
    sm.on = false;
  }
  function dropStep(dt) {
    const m = drop.mesh; drop.t += dt; if (drop.t > 9) { m.removeFromParent(); drop = null; return; }
    if (m.position.y > .006 || drop.v.y > 0) { drop.v.y -= 9.8 * dt; m.position.addScaledVector(drop.v, dt); m.rotateX(drop.spin * dt); if (m.position.y <= .006) { m.position.y = .006; e1.setFromQuaternion(m.quaternion); m.quaternion.setFromEuler(e1.set(0, e1.y, 0)); if (drop.v.y < -1) drop.v.set(drop.v.x * .4, -drop.v.y * .25, drop.v.z * .4); else drop.v.set(0, 0, 0); } }
  }

  // --- опис поз ---
  const set = (o, i, x, y, z) => { o[i] = x; o[i + 1] = y; o[i + 2] = z; };
  function arm(o, i, pos, dir, back, pole) { const b = ARM + i * 12; set(o, b, ...pos); set(o, b + 3, ...dir); set(o, b + 6, ...back); if (pole) set(o, b + 9, ...pole); }
  function leg(o, i, x, y, z, pitch = 0, yaw = 0, pole = [0, .1, 1]) { const b = LEG + i * 8; set(o, b, x, y, z); o[b + 3] = pitch; o[b + 4] = yaw; set(o, b + 5, ...pole); }
  // Точку рук у просторі тулуба переносимо в простір root, щоб вони їхали разом із нахилом.
  const onTorso = (o, x, y, z) => { v1.set(x, y, z).applyQuaternion(q1.setFromEuler(e1.set(o[T], o[T + 1], o[T + 2]))); return [v1.x + o[P], v1.y + o[P + 1], v1.z + o[P + 2]]; };
  const side = (i) => (i ? 1 : -1);

  function legsSeated(o, seatY, t, ahead, drop, swing) {
    const hipY = o[P + 1];
    for (const i of [0, 1]) {
      const sw = sin(t * 1.7 + seed + i * 2.6) * swing, floorSit = hipY - drop < .05;
      leg(o, i, side(i) * .1, max(.04, hipY - drop + abs(sw) * .3), o[P + 2] + (floorSit ? .37 : ahead) + sw, floorSit ? -.5 : .12 - sw * 3, side(i) * .12, [side(i) * .1, 1, .5]);
    }
  }

  function write(o, name, seatY, busy, t) {
    o.fill(0);
    const n = (k, f = 1) => (sin(t * f * 1.13 + k + seed) + sin(t * f * .71 + k * 2.3 + seed * 1.7)) / 2;
    const breath = sin(t * 1.9 + seed) * .004, seated = seatY > 0 || name === 'sit' || name === 'lounge';
    set(o, P, seated ? 0 : n(3, .5) * .012, seated ? seatY + HIP_ON_SEAT : .43 + breath, seated ? .03 : 0);
    set(o, T, .01 + breath * 2, 0, seated ? 0 : -n(3, .5) * .03); set(o, HD, glance.x, glance.y, glance.z);
    for (const i of [0, 1]) {
      const s = side(i);
      arm(o, i, onTorso(o, s * .275, .015 + breath, .045), [0, -1, .18], [s, 0, .1], [s * .5, 0, -1]);
      leg(o, i, s * .1, .04, 0, 0, s * .14);
    }
    if (seated) legsSeated(o, seatY, t, .29, .15, busy ? .006 : .02);
    const lap = () => { for (const i of [0, 1]) { const s = side(i); arm(o, i, [s * .125, o[P + 1] + .085, o[P + 2] + .15], [-s * .15, -.25, 1], [s * .2, 1, .2], [s, -.1, -.6]); } };
    const chin = (i) => arm(o, i, onTorso(o, side(i) * .1, .4, .235), [-side(i) * .45, .75, .1], [side(i) * .3, -.1, 1], [side(i) * .6, -1, .1]);

    if (name === 'walk') {
      const S = clamp(.2 + speed * .115, .2, .42), bend = .1, shift = -.045;
      o[P + 1] = .384 + abs(cos(phase * PI * 2)) * .012; o[P] = sin(phase * PI * 2) * .012;
      set(o, T, .05 + speed * .035, sin(phase * PI * 2) * .1, sin(phase * PI * 2) * .035); set(o, HD, -o[T] * .7 + glance.x * .4, -o[T + 1] + glance.y * .4, -o[T + 2] * .6);
      for (const i of [0, 1]) {
        const s = side(i), f = (phase + (i ? 0 : .5)) % 1;
        let along, pitch, lift = 0;
        if (f < .5) { const u = f / .5; along = S * (.5 - u); pitch = ease((u - .6) / .4) * .65; } // опорна нога їде назад рівно на пройдену відстань
        else { const u = (f - .5) / .5; along = S * (ease(u) - .5); pitch = u < .5 ? mix(.65, -.25, ease(u * 2)) : mix(-.25, 0, ease(u * 2 - 1)); lift = sin(u * PI) * .055; }
        const y = pitch > 0 ? .04 * cos(pitch) + bend * sin(pitch) : .04 - sin(pitch) * .05, heel = pitch > 0 ? .04 * sin(pitch) - bend * cos(pitch) + bend : 0;
        leg(o, i, s * .085 + stepDir.x * along, y + lift, stepDir.y * along + shift + heel, pitch, s * .06);
        const a = cos(f * PI * 2) * -min(.75, .3 + speed * .2);
        arm(o, i, onTorso(o, s * (.27 - max(0, a) * .07), .38 - .345 * cos(a) + max(0, a) * .06, .345 * sin(a) + .02), [0, -cos(a * 1.4), sin(a * 1.4) + .25], [s, 0, .1], [s * .35, -.1, -1]);
      }
    } else if (name === 'type') {
      const think = mode === 'think', k = busy ? 1 : 0;
      set(o, T, seatY ? .07 : .04, 0, n(5, .4) * .015); set(o, HD, busy ? .1 + sin(t * .9 + seed) * .03 : glance.x, busy ? n(1, .6) * .14 : glance.y, think ? .12 : 0);
      for (const i of [0, 1]) {
        const s = side(i), burst = ease(n(i * 4 + 7, 1.1) * 2 + 1) * k, tap = abs(sin(t * (15 + i * 2.3) + i)) * .014 * burst;
        arm(o, i, [s * .1 + n(i * 3 + 2, 2.6) * .028 * k, .806 / H + tap, .335 / H + n(i * 5 + 1, 1.9) * .012 * k], [-s * .12, -.16 - tap * 9, 1], [s * .12, 1, .1], [s * .9, -.8, -.35]);
      }
      if (think) chin(0);
    } else if (name === 'read') {
      if (seated) o[T] = -.05; set(o, HD, .3, sin(t * 1.1 + seed) * .1, 0); o[BOOK] = 1;
      const flip = ease(1 - abs(((t + seed) % 7) - 6.3) / .6), y = o[P + 1] + .22 + breath;
      for (const i of [0, 1]) { const s = side(i); arm(o, i, [s * (.128 - (i ? 0 : flip * .1)), y + (i ? 0 : flip * .07), .235], [-s * .3, .22, 1], [s * .55, -1, -.1], [s * .8, -1, -.3]); }
    } else if (name === 'peek') {
      set(o, P, 0, .42, -.3 / H); set(o, T, .62 + breath, 0, 0); set(o, HD, -.5, n(1, .5) * .03, .05);
      const turnKnob = n(6, 1.6) * .012;
      for (const i of [0, 1]) { const s = side(i); arm(o, i, [s * .15, (1.0 - i * .05) / H + (i ? turnKnob : 0), .36 / H], [-s * .35, .3, 1], [s, .35, 0], [s, -1, -.2]); }
      leg(o, 0, -.1, .04, .05, 0, -.14); leg(o, 1, .1, .055, -.1, .3, .14);
    } else if (name === 'point') {
      const a = n(2, 1.1); set(o, T, -.02, -.12, .02); set(o, HD, -.16 + a * .05, -.22 + a * .12, .03);
      v1.set(-.3 + a * .18, .5 + n(4, .9) * .16, .85).normalize();
      const d = v1.toArray(), h = onTorso(o, -.215, .38, 0).map((c, k) => c + d[k] * .385);
      arm(o, 0, h, d, [-.5, .85, -.2], [-1, -.6, -.2]);
      arm(o, 1, onTorso(o, .2, .06, .06), [-.7, -.5, .5], [.7, .2, .7], [1, .1, -.6]);
    } else if (name === 'draw') {
      // Маркер іде за текстом на дошці, корпус трохи тягнеться за рукою.
      v1.copy(target).sub(root.position).applyAxisAngle(v2.set(0, 1, 0), -root.rotation.y).divideScalar(H);
      const x = v1.x, y = v1.y, z = v1.z, up = clamp((y - .9) / .5, 0, 1);
      set(o, T, -.05 * up, clamp(-x * .35, -.35, .35), -.07 * up); set(o, HD, -.3 * up + .05, clamp(x * .9, -.5, .7), 0);
      arm(o, 1, [x, y - .03, z - .13], [.1, .3, 1], [.2, 1, -.3], [1, -.8, -.4]);
      arm(o, 0, onTorso(o, -.24, .1, .14), [.6, -.1, .6], [-.4, .8, .2], [-1, -.3, -.6]);
    } else if (name === 'sit') { lap(); set(o, T, -.03, 0, 0); }
    else if (name === 'lounge') {
      o[P + 2] = .07; set(o, T, -.36 + breath * 2, 0, .04); set(o, HD, .2 + glance.x * .6, glance.y * .8, -.05 + sin(t * 1.6 + seed) * .03);
      legsSeated(o, seatY, t, .33, .1, .025);
      arm(o, 0, onTorso(o, -.075, .12, .215), [.9, -.1, .25], [-.1, .2, 1], [-1, -.3, -.2]); arm(o, 1, onTorso(o, .075, .15, .225), [-.9, -.05, .25], [.1, .2, 1], [1, -.3, -.2]);
    } else if (name === 'drink') {
      if (seated) lap();
      const c = (t + seed) % 9, sip = ease(c / .9) * ease((3 - c) / .9);
      set(o, T, -.05 * sip, 0, o[T + 2]); set(o, HD, mix(glance.x, -.2, sip), mix(glance.y, 0, sip), 0);
      const lo = onTorso(o, -.12, .24, .215), hi = onTorso(o, -.085, .47, .24);
      arm(o, 0, lo.map((v, k) => mix(v, hi[k], sip)), [.4, .02, 1], [-1, 0, .4], [-1, -1, -.1]); o[MUG] = 1; o[TILT] = sip * .75;
    } else if (name === 'talk') {
      // Обвідна чергує «говорить» і «слухає», тож за столом не махають усі разом.
      const env = .25 + .75 * ease(sin(t * .55 + seed * 3) * 1.4 + .5), nod = sin(t * 2.6 + seed) * .05;
      set(o, T, .05 * env, n(9, .7) * .12 * env, n(8, .6) * .03); set(o, HD, nod * (1.3 - env) + glance.x * .5, glance.y - o[T + 1], n(4, .8) * .09);
      for (const i of [0, 1]) {
        const s = side(i), on = env * ease(n(i * 9 + 5, .8) * 1.6 + .6), y = o[P + 1] + .3;
        const wide = n(i * 4 + 1, 2.1);
        arm(o, i, [s * (.15 + on * (.09 + wide * .05)), y + on * (.09 + n(i * 7 + 3, 2.7) * .07), .215 + on * (.04 + n(i + 2, 1.8) * .04)], [-s * mix(.7, -.15, on), mix(-.1, .45, on), .8], [s * .7, mix(.7, -.6, on), .1], [s * .8, -1, -.3]);
      }
    } else if (name === 'pee') { // стоїть до пісуара, руки попереду, час від часу дивиться вгору
      const up = ease(sin(t * .5 + seed) * 2 - .6); set(o, P, 0, o[P + 1], .03); set(o, T, -.07 + breath, 0, n(3, .5) * .03); set(o, HD, mix(.26, -.22, up), n(2, .4) * .12 * up, sin(t * 2.2) * .05 * up);
      for (const i of [0, 1]) { const s = side(i); arm(o, i, [s * .042, o[P + 1] + .01 + i * .012, o[P + 2] + .165], [-s * .5, -.35, .8], [s * .4, .9, .2], [s, -.35, -.5]); leg(o, i, s * .115, .04, .02, 0, s * .22); }
    } else if (name === 'wave') {
      const w = sin(t * 7.5) * ease(sin(t * .9) * 2 + 1.6);
      set(o, T, -.02, .04, -.05); set(o, HD, -.08, 0, .09 + w * .02);
      arm(o, 0, [-.4 + w * -.035, 1.115 + breath, .1], [-.12 - w * .4, 1, .08], [.1, .05, -1], [-1, -.7, -.25]);
      arm(o, 1, onTorso(o, .265, .03, .05), [.1, -1, .2], [1, 0, .1], [.5, 0, -1]);
    } else if (name === 'crouch') {
      set(o, P, 0, .2, -.05); set(o, T, .5, 0, 0); set(o, HD, -.2, 0, 0);
      for (const i of [0, 1]) { const s = side(i); arm(o, i, [s * .24, .2, .2], [0, -.3, 1], [0, 1, .3], [s, .2, -.6]); leg(o, i, s * .13, .04, .03, 0, s * .3, [s * .5, .3, 1]); }
    } else if (name === 'aim') {
      // Ціль у просторі root; руки тримають зброю на лінії погляду.
      v1.copy(target).sub(root.position).applyAxisAngle(v2.set(0, 1, 0), -root.rotation.y).divideScalar(H); v1.y -= .82; v1.normalize(); if (v1.z < .2) { v1.z = .2; v1.normalize(); }
      const d = v1.toArray(), kick = recoil * .035, up = clamp(d[1], -.4, .9);
      set(o, P, 0, .41 + breath, -.02 - kick * .6); set(o, T, -.12 * up - recoil * .05, -.28, 0); set(o, HD, -up * .8, .28 + d[0] * .5, .06);
      const g = onTorso(o, .085, .4 + up * .03, .235 - kick);
      arm(o, 1, g, [-.15 + d[0], d[1], d[2]], [1, .1, 0], [1, -.7, -.2]);
      arm(o, 0, g.map((c, k) => c + d[k] * .2 + (k === 0 ? -.03 : k === 1 ? -.02 : 0)), [d[0] + .5, d[1] + .25, d[2]], [-.6, -.8, 0], [-.8, -1, 0]);
      leg(o, 0, -.12, .04, .1, 0, -.1); leg(o, 1, .12, .04, -.1, 0, .35); o[GUN] = 1;
    } else if (name === 'free' && gesture) { // рух, який вигадав сам робот: лише числа, без готової анімації
      const g = gesture, w = t * g.freq * PI * 2 + (g.phase ?? 0), hop = max(0, sin(w)) * (g.hop ?? 0) * .07, low = clamp(g.crouch ?? 0, 0, 1) * .16;
      set(o, P, sin(w) * (g.sway ?? 0) * .05, .43 - low + hop + breath, 0); set(o, T, clamp(g.lean ?? 0, -.5, .6) + sin(w * 2) * .03, sin(w) * clamp(g.twist ?? 0, -.6, .6), sin(w) * (g.sway ?? 0) * .12);
      const h = g.head ?? [0, 0, 0]; set(o, HD, sin(w * 2) * h[0], sin(w) * h[1], sin(w + .8) * h[2]);
      for (const i of [0, 1]) {
        const s = side(i), a = g.arms?.[i] ?? [.27, .05, .05, 0, 0, 0], k = w + (i ? PI * .5 : 0);
        arm(o, i, onTorso(o, s * clamp(abs(a[0]) + sin(k) * a[3], .06, .42), clamp(a[1] + sin(k * (i ? 1 : 2)) * a[4], -.05, .72), clamp(a[2] + cos(k) * a[5], -.1, .36)), [-s * .2, a[1] > .3 ? .9 : -.3, .7], [s, 0, .1], [s * .8, -.7, -.5]);
        leg(o, i, s * (.1 + low * .2) + sin(w) * (g.sway ?? 0) * .01, .04 + hop + max(0, s * sin(w)) * (g.hop ?? 0) * .05, 0, 0, s * (.14 + low));
      }
    } else if (name === 'sleep') { // обм'якнув там, де стояв, або в кріслі
      const slow = sin(t * .8 + seed) * .012;
      if (seated) { lap(); set(o, T, .16 + slow, 0, .05); }
      else { set(o, P, 0, .1, -.12); set(o, T, .2 + slow, 0, .04); for (const i of [0, 1]) { const s = side(i); leg(o, i, s * .13, .05, .24, -.7, s * .35, [s * .2, 1, .2]); arm(o, i, [s * .27, .075, .05], [0, -.3, 1], [0, 1, .2], [s, -.1, -.6]); } }
      set(o, HD, .42 + slow * 2, .08, .14);
    } else if (name === 'punch' || name === 'bang') {
      const w = t * (name === 'bang' ? 9 : 11) + seed, high = name === 'bang' ? .52 : .4; set(o, T, .14, sin(w) * .3, 0); set(o, HD, -.12, -sin(w) * .25, 0); o[P + 1] = .4;
      for (const i of [0, 1]) { const s = side(i), out = ease(s * sin(w) * .9 + .4); arm(o, i, onTorso(o, s * mix(.2, .09, out), high - .06 + out * .08, mix(.12, .37, out)), [-s * .2, .1, 1], [s * .5, .9, 0], [s, -.7, -.3]); }
      leg(o, 0, -.12, .04, .11, 0, -.1); leg(o, 1, .12, .04, -.1, .1, .2);
    } else if (name === 'smoke') {
      const st = sm.t, shift = sin(t * .37 + seed) * .6 + sin(t * .23 + seed * 2) * .4;
      if (!seated) { o[P] = shift * .035; set(o, T, .01 + breath * 2, shift * .05, -shift * .05); leg(o, 0, -.105, .04, .01, 0, -.2); leg(o, 1, .115, .04, .035, 0, .3); }
      set(o, HD, glance.x * .5 + sm.tilt, glance.y * .7, glance.z + shift * .03);
      // Рот рахуємо з тим самим поглядом, що й solve, щоб рука влучала в нього й тоді, коли робот дивиться на гравця.
      const w = lookNow.w; q1.setFromEuler(e1.set(mix(o[HD], lookNow.pitch - o[T], w), mix(o[HD + 1], lookNow.yaw - o[T + 1], w), o[HD + 2]));
      mouthNow.copy(MOUTH).applyQuaternion(q1); axisNow.copy(CIG_AXIS).applyQuaternion(q1); mouthNow.y += SIZE.neckY;
      const unit = (a) => { const l = hypot(...a); return a.map((v) => v / l); };
      // Де має бути зап'ясток, щоб точка між пальцями опинилась у (x, y, z).
      const grip = (p, d, b, reach, depth) => p.map((v, k) => v - d[k] * reach + b[k] * depth);
      const track = (keys, u) => { let i = 0; while (i < keys.length - 2 && u > keys[i + 1][0]) i++; const a = keys[i], b = keys[i + 1], k = span(a[0], b[0], u); return [1, 2, 3].map((c) => a[c].map((v, j) => mix(v, b[c][j], k))); };
      const put = (i, [p, d, b], pole) => { const at = onTorso(o, ...p); arm(o, i, at, d, b, pole); };
      const hipL = [[-.225, .015, .075], [.1, -1, .2], [-1, 0, .15]], hipR = [[.225, .015, .075], [-.1, -1, .2], [1, 0, .15]];
      const dM = unit([-.5, .82, -.1]), bM = unit([.1, .2, 1]), lip = (far) => mouthNow.toArray().map((v, k) => v + axisNow.getComponent(k) * far), atMouth = [grip(lip(.05), dM, bM, .098, .022), dM, bM];
      const dF = unit([-.62, .5, .45]), bF = unit([.75, .3, .5]), tip = lip(CIG * BIG + .004), fire = [grip([tip[0], tip[1] - .115, tip[2]], dF, bF, .082, .03), dF, bF];
      const cup = [[tip[0] - .12, tip[1] - .09, tip[2] + .035], unit([.35, .9, .1]), unit([-.75, .1, .65])];
      const chest = [[-.1, .175, .235], unit([.5, .2, .8]), unit([-.75, -.6, .3])], pinch = [[.055, .275, .275], unit([-.65, -.45, .1]), unit([.4, .5, .7])], pulled = [[.065, .345, .275], unit([-.7, -.25, .1]), unit([.35, .5, .8])];
      const rest = [[.205, .14 + breath, .21], unit([-.8, .15, .35]), unit([.25, .6, .75])], easy = [[-.215, .06, .1], [.25, -1, .35], [-1, 0, .3]];
      const flick = sm.tap >= 0 ? sin(clamp((sm.tap - .25) / .4, 0, 1) * PI * 3) * .035 * span(0, .25, sm.tap) : 0;
      put(0, track([[0, ...easy], [.6, ...hipL], [.8, ...hipL], [1.3, ...chest], [2.7, ...chest], [3.3, ...hipL], [3.6, ...hipL], [4.25, ...cup], [6.2, ...cup], [6.9, ...easy], [7, ...easy]], st), [-.9, -.7, -.5]);
      let r;
      if (st < LIT + .5) r = track([[0, ...rest], [.7, ...rest], [1.35, ...pinch], [1.9, ...pinch], [2.25, ...pulled], [2.75, ...atMouth], [2.95, ...atMouth], [3.5, ...hipR], [3.7, ...hipR], [4.3, ...fire], [6.15, ...fire], [6.65, ...hipR], [6.8, ...hipR], [7.35, ...atMouth], [7.5, ...atMouth]], st);
      else if (sm.drag >= 0) r = track([[0, ...rest], [.62, ...atMouth], [1.85, ...atMouth], [2.6, ...rest]], sm.drag); else r = track([[LIT + .55, ...atMouth], [LIT + 1.25, ...rest]], st);
      r[0][1] += flick; r[1][1] += flick * 5; put(1, r, [.9, -.9, -.4]);
    } else if (name === 'grab') {
      const reach = ease(sin((t * .9) % PI) * 1.6); set(o, T, .16 * reach, .12, 0); set(o, HD, .1, -.1, 0);
      const lo = onTorso(o, .2, .15, .2), hi = [.1, 1.02 / H + .04, .34];
      arm(o, 1, lo.map((v, k) => mix(v, hi[k], reach)), [-.1, .1, 1], [.6, .8, 0], [1, -.8, -.4]);
    } else if (mode === 'think' && !seated) { chin(0); arm(o, 1, onTorso(o, .06, .16, .215), [-.9, .1, .3], [.1, .3, 1], [1, -.4, -.2]); set(o, HD, -.12 + n(2, .7) * .05, .2 + n(1, .5) * .2, .14); }
    else if (seated) lap();
    if (armed && name !== 'aim') { // зброя напоготові біля грудей
      o[GUN] = 1; arm(o, 1, onTorso(o, .12, .2, .2), [-.75, .1, .6], [.6, .3, -.4], [1, -.6, -.4]); arm(o, 0, onTorso(o, -.075, .28, .25), [.5, .35, .8], [-.5, -.8, .2], [-1, -.8, -.1]);
    }
    if (tray && name !== 'sleep') { const tip = tray > 1 ? sin(t * 9) * .05 : 0; set(o, T, .03, 0, tip * 1.5); for (const i of [0, 1]) { const s = side(i); arm(o, i, [s * .185, o[P + 1] + .245 + s * tip, .25], [-s * .32, .1, 1], [s * .35, -1, 0], [s * .75, -1, -.35]); } }
    if (beer && name === 'walk') { arm(o, 0, onTorso(o, -.17, .2, .2), [.35, .05, 1], [-1, 0, .3], [-1, -.8, -.4]); o[MUG] = 1; }
  }

  function solve(o, js, qs, useLook = true) {
    const q = qs[0].setFromEuler(e1.set(o[T], o[T + 1], o[T + 2]));
    js[J.pelvis].fromArray(o, P); js[J.neck].set(0, SIZE.neckY, 0).applyQuaternion(q).add(js[J.pelvis]);
    const w = useLook ? lookNow.w : 0;
    qs[1].setFromEuler(e1.set(mix(o[HD], lookNow.pitch - o[T], w), mix(o[HD + 1], lookNow.yaw - o[T + 1], w), o[HD + 2])).premultiply(q);
    js[J.head].set(0, SIZE.headUp, 0).applyQuaternion(qs[1]).add(js[J.neck]); js[J.tip].set(0, SIZE.headUp + SIZE.tipUp, 0).applyQuaternion(qs[1]).add(js[J.neck]);
    const tgt = V(), pole = V(), dir = V();
    for (const i of [0, 1]) {
      const s = side(i), a = ARM + i * 12, l = LEG + i * 8;
      js[J.shoulder + i].set(s * SIZE.shoulderX, SIZE.shoulderY, 0).applyQuaternion(q).add(js[J.pelvis]);
      js[J.hip + i].set(s * SIZE.hipX, 0, 0).applyQuaternion(q).add(js[J.pelvis]);
      limbIK(js, qs, J.shoulder + i, J.elbow + i, J.hand + i, tgt.fromArray(o, a), pole.fromArray(o, a + 9), UPPER + i, FORE + i, -1);
      dir.fromArray(o, a + 3).negate().normalize(); pole.fromArray(o, a + 6); if (dir.lengthSq() < .5) dir.set(0, 1, 0);
      frame(qs[HAND + i], dir, tgt.crossVectors(dir, pole));
      limbIK(js, qs, J.hip + i, J.knee + i, J.foot + i, tgt.fromArray(o, l), pole.fromArray(o, l + 5), THIGH + i, SHIN + i, 1);
      qs[FOOT + i].setFromEuler(e1.set(o[l + 3], o[l + 4], 0));
    }
  }

  function place(js, qs) { bones.forEach((b, i) => { b.position.copy(js[BONE_JOINT[i]]); b.quaternion.copy(qs[i]); }); }

  // --- регдол ---
  const doll = createRagdoll(), wq = quats.map(() => new THREE.Quaternion()), wj = joints.map(() => V()), goalJ = joints.map(() => V()), goalQ = quats.map(() => new THREE.Quaternion()), keepQ = quats.map(() => new THREE.Quaternion());
  const inv = new THREE.Quaternion(), footQ = new THREE.Quaternion(), footUp = V();
  let forced14 = null; // спільна гра: кістки лежачого робота приходять від господаря
  let state = 'up', downFor = 0, calm = 0, rise = 0, enter = 0, squash = 0, squashV = 0;

  // Повороти кісток за частинками: x тягнемо з минулого кадру, тому кістка не прокручується стрибком.
  const ax = V(), ay = V();
  // Піднімає напрям пальців чи носка так, щоб кінчик на відстані reach не заходив під підлогу.
  function keepAbove(dir, y, reach, r) {
    const low = clamp((r - y) / reach, -.98, .98); if (dir.y >= low) return false;
    dir.y = 0; if (dir.lengthSq() < 1e-4) dir.set(0, 0, 1).applyQuaternion(wq[0]).setY(0); if (dir.lengthSq() < 1e-4) dir.set(1, 0, 0);
    dir.setLength(Math.sqrt(1 - low * low)).y = low; return true;
  }
  function aim(js, qs) {
    const seg = (b, from, to) => frame(qs[b], ay.subVectors(js[from], js[to]).normalize(), ax.set(1, 0, 0).applyQuaternion(qs[b]));
    frame(qs[0], ay.subVectors(js[J.neck], js[J.pelvis]).normalize(), ax.subVectors(js[J.shoulder + 1], js[J.shoulder]));
    frame(qs[1], ay.subVectors(js[J.head], js[J.neck]).normalize(), ax.subVectors(js[J.shoulder + 1], js[J.shoulder]));
    for (const i of [0, 1]) {
      seg(UPPER + i, J.shoulder + i, J.elbow + i); seg(FORE + i, J.elbow + i, J.hand + i); seg(THIGH + i, J.hip + i, J.knee + i); seg(SHIN + i, J.knee + i, J.foot + i);
      frame(footQ, ay.subVectors(js[J.elbow + i], js[J.hand + i]).normalize(), ax.set(1, 0, 0).applyQuaternion(qs[HAND + i])); qs[HAND + i].slerp(footQ, .25);
      ay.set(0, -1, 0).applyQuaternion(qs[HAND + i]);
      if (keepAbove(ay, js[J.hand + i].y, .11, .022)) frame(qs[HAND + i], ay.negate(), ax.set(1, 0, 0).applyQuaternion(qs[HAND + i]));
      qs[FOOT + i].slerp(qs[SHIN + i], .3); // стопа перпендикулярна до гомілки
      ay.set(0, 0, 1).applyQuaternion(qs[FOOT + i]);
      if (keepAbove(ay, js[J.foot + i].y, .14, .045)) { ax.set(1, 0, 0).applyQuaternion(qs[FOOT + i]).addScaledVector(ay, -ax.dot(ay)).normalize(); frame(qs[FOOT + i], footUp.crossVectors(ay, ax).normalize(), ax); }
    }
  }
  const toWorld = () => { joints.forEach((v, i) => wj[i].copy(v).applyQuaternion(root.quaternion).add(rootUnits.copy(root.position).divideScalar(H))); quats.forEach((q, i) => wq[i].copy(root.quaternion).multiply(q)); };
  const toLocal = () => { inv.copy(root.quaternion).invert(); wj.forEach((v, i) => joints[i].copy(v).sub(rootUnits.copy(root.position).divideScalar(H)).applyQuaternion(inv)); wq.forEach((q, i) => quats[i].copy(inv).multiply(q)); };

  let tray = 0; const plate = prop(trayGeometry());
  let broken = false, dying = 0; // прострілений робот лежить із погаслим екраном, доки не полагодять
  /** Кістки одним списком: 14 × (місце, поворот), цілі тисячні. */
  function dump() { const l = []; for (const b of bones) l.push(b.position.x, b.position.y, b.position.z, b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w); return l.map((v) => Math.round(v * 1000)); }
  const bonePos = V(), boneQ = new THREE.Quaternion();
  function follow14(dt) { const k = 1 - Math.exp(-16 * dt), f = forced14; bones.forEach((b, i) => { const o = i * 7; b.position.lerp(bonePos.set(f[o], f[o + 1], f[o + 2]).multiplyScalar(.001), k); boneQ.set(f[o + 3], f[o + 4], f[o + 5], f[o + 6]).normalize(); b.quaternion.slerp(boneQ, k); }); joints[J.head].copy(bones[1].position); }
  function hit(point, impulse) {
    dropCig(); if (state !== 'down') { toWorld(); doll.start(wj, velocity); quats.forEach((_, i) => keepQ[i].copy(wq[i])); enter = 0; state = 'down'; }
    doll.kick(point.clone().divideScalar(H), impulse); downFor = 0; calm = 0; squashV += 5;
  }

  function fallStep(dt) {
    doll.step(dt, world?.resolve ? (p, r) => { p.multiplyScalar(H); world.resolve(p, r * H); p.divideScalar(H); } : null);
    doll.p.forEach((v, i) => wj[i].copy(v)); aim(wj, wq);
    downFor += dt; enter = min(1, enter + dt / .18); calm = doll.speed < .12 ? calm + dt : 0;
    const blow = min(6, doll.takeImpact()); squashV += min(4, blow) * 1.6; if (blow > 1.1 && sound) sound.fall(ear.copy(wj[J.pelvis]).multiplyScalar(H), blow);
    toLocal();
    if (enter < 1) { inv.copy(root.quaternion).invert(); quats.forEach((q, i) => q.slerp(q1.copy(inv).multiply(keepQ[i]), 1 - ease(enter))); }
    if (held) { downFor = 0; calm = 0; } else if (!broken && (downFor > 5 || (downFor > 2 && calm > .3))) standUp();
  }

  function standUp() {
    // Лежачи на спині сідає обличчям до ніг, на животі підводиться в бік голови.
    const f = V(0, 0, 1).applyQuaternion(wq[0]), u = V(0, 1, 0).applyQuaternion(wq[0]);
    const x = f.x - u.x * f.y, z = f.z - u.z * f.y, yaw = hypot(x, z) > .05 ? Math.atan2(x, z) : root.rotation.y;
    root.position.set(wj[J.pelvis].x * H, 0, wj[J.pelvis].z * H); root.rotation.set(0, yaw, 0); toLocal();
    joints.forEach((v, i) => wj[i].copy(v)); quats.forEach((q, i) => wq[i].copy(q)); // далі wj/wq: знімок у просторі root
    state = 'rise'; rise = 0; lookNow.w = 0;
  }

  function riseStep(dt, time) {
    rise = min(1, rise + dt / 1.1);
    write(live, 'stand', 0, false, time); write(alt, 'crouch', 0, false, time);
    const up = ease((rise - .42) / .58); for (let i = 0; i < N; i++) cur[i] = mix(alt[i], live[i], up);
    solve(cur, goalJ, goalQ, false);
    const k = ease(rise / .55), k2 = ease((rise - .15) / .5);
    joints.forEach((v, i) => v.lerpVectors(wj[i], goalJ[i], k));
    if (k < 1) { for (let n = 0; n < 6; n++) { joints.forEach((v) => { v.y = max(v.y, .04); }); solveLinks(joints, 3); } }
    const target = goalQ.map((q) => q.clone()); aim(joints, quats);
    quats.forEach((q, i) => q.slerp(target[i], k2));
    if (rise >= 1) { state = 'up'; shown = 'stand'; shownSeat = 0; fade = 1; }
  }

  // --- кадр ---
  function poseStep(dt, time) {
    if (want.name !== shown || want.seatY !== shownSeat) { from.set(cur); fade = 0; fadeTime = want.name === 'walk' ? .22 : (want.seatY > 0) !== (shownSeat > 0) ? .55 : .4; shown = want.name; shownSeat = want.seatY; }
    write(live, shown, shownSeat, want.busy, time);
    fade = min(1, fade + dt / fadeTime); const k = ease(fade);
    if (k < 1) for (let i = 0; i < N; i++) cur[i] = mix(from[i], live[i], k); else cur.set(live);
    // Погляд: кути в просторі root, шия повертається лише в межах.
    let w = 0;
    if (look) {
      v1.copy(look).sub(root.position).applyAxisAngle(v2.set(0, 1, 0), -root.rotation.y).divideScalar(H); v1.y -= cur[P + 1] + SIZE.neckY + SIZE.headUp; v1.z -= cur[P + 2];
      const flat = hypot(v1.x, v1.z), yaw = Math.atan2(v1.x, v1.z);
      if (flat > .05 && Number.isFinite(yaw + v1.y)) { const e = damp(dt, 7); w = abs(yaw) < 2.3 ? 1 : 0; if (w) { lookNow.yaw = mix(lookNow.yaw, clamp(yaw, -1.15, 1.15), e); lookNow.pitch = mix(lookNow.pitch, clamp(-Math.atan2(v1.y, flat), -.5, .4), e); } }
    }
    lookNow.w = mix(lookNow.w, w, damp(dt, 5));
    solve(cur, joints, quats);
  }

  function propsStep() {
    const hold = state === 'up' ? 1 : 0;
    for (const [m, w] of [[book, cur[BOOK] * hold], [mug, beer ? 0 : cur[MUG] * hold], [bottle, beer ? cur[MUG] * hold : 0], [gun, cur[GUN] * hold]]) { m.visible = w > .03; m.scale.setScalar(max(.001, w) * (m === mug ? 1.2 : m === gun ? 1.55 : 1)); }
    if (bottle.visible) { v1.set(0, -.085, -.045).applyQuaternion(quats[HAND]); bottle.position.copy(joints[J.hand]).add(v1); bottle.rotation.set(-cur[TILT] * 1.9, .5, 0, 'YXZ'); }
    if (gun.visible) { // ствол завжди йде від правої руки до лівої
      v3.subVectors(joints[J.hand], joints[J.hand + 1]); v3.y += .02; v3.normalize(); if (shown === 'aim') v3.lerp(v1.copy(target).sub(root.position).applyAxisAngle(v2.set(0, 1, 0), -root.rotation.y).divideScalar(H).sub(joints[J.hand + 1]).normalize(), ease(fade)).normalize();
      gun.position.set(0, -.055, 0).applyQuaternion(quats[HAND + 1]).add(joints[J.hand + 1]).addScaledVector(v3, -recoil * .02); const y = V(0, 1, 0).addScaledVector(v3, -v3.y).normalize(); gun.quaternion.setFromRotationMatrix(m1.makeBasis(v1.crossVectors(y, v3), y, v3));
      flash.visible = flashFor > 0; flash.rotation.z = clock * 40;
    }
    if (book.visible) { book.position.addVectors(joints[J.hand], joints[J.hand + 1]).multiplyScalar(.5); book.position.set(joints[J.hand + 1].x - .128, joints[J.hand + 1].y + .045, joints[J.hand + 1].z + .075); book.rotation.set(.55, 0, 0); }
    const st = sm.t; pack.visible = sm.on && st > .7 && st < 3.3; lighter.visible = sm.on && st > 3.6 && st < 6.7; cig.visible = sm.on && st > 1.9;
    if (pack.visible) {
      pack.position.set(0, -.07, -.028).applyQuaternion(quats[HAND]).add(joints[J.hand]); pack.position.y -= .03; pack.rotation.set(-.12, .25, .1);
      lid.rotation.x = -2 * span(1.35, 1.7, st) * (1 - span(2.5, 2.75, st)); pack.scale.setScalar(BIG);
    }
    if (lighter.visible) {
      lighter.position.set(0, -.082, -.03).applyQuaternion(quats[HAND + 1]).add(joints[J.hand + 1]); lighter.rotation.set(0, .5, 0); lighter.scale.setScalar(BIG); const lit = st > 4.98 && st < 6.1, spark = (st > 4.45 && st < 4.52);
      flame.visible = lit || spark; const j = sin(clock * 47) * .12 + sin(clock * 31 + 1) * .1; flame.scale.set(1 + j * .4, spark ? .35 : span(4.98, 5.12, st) * (1 + j), 1 + j * .4); flame.rotation.set(sin(clock * 9) * .08, 0, sin(clock * 13) * .1);
    }
    if (cig.visible) {
      const k = inMouth(); cig.scale.set(BIG, BIG, BIG * (1 - sm.burnt)); const hq = quats[HAND + 1]; sp.set(-.0087, -.1, -.044).applyQuaternion(hq).add(joints[J.hand + 1]); cigQ.copy(hq);
      if (st < 2.3) { // виїжджає з пачки фільтром угору, далі рука перевертає її до рота
        const a = span(1.95, 2.25, st); sv.set(0, (.058 + .05 * a) * BIG, .004).applyQuaternion(pack.quaternion).add(pack.position); sp.copy(sv); cigQ.setFromUnitVectors(Z, sv.set(0, -1, 0)).premultiply(pack.quaternion);
      } else if (st < 2.7) { const a = span(2.3, 2.7, st); wasQ.setFromUnitVectors(Z, sv.set(0, -1, 0)); cigQ.slerp(wasQ, 1 - a); sv.set(0, -.1, -.02).applyQuaternion(hq).add(joints[J.hand + 1]); sp.lerp(sv, 1 - a); }
      sv.copy(MOUTH).applyQuaternion(quats[1]).add(joints[J.neck]); wasQ.setFromUnitVectors(Z, CIG_AXIS).premultiply(quats[1]);
      cig.position.lerpVectors(sp, sv, k); cig.quaternion.copy(cigQ).slerp(wasQ, k);
      ember.material.color.set('#5a524c').lerp(emberHot, min(1, sm.heat * 1.4)).multiplyScalar(1 + sm.heat * 2.2);
    }
    marker.visible = state === 'up' && shown === 'draw';
    if (marker.visible) { marker.quaternion.copy(quats[HAND + 1]); marker.position.set(0, -.1, -.01).applyQuaternion(quats[HAND + 1]).add(joints[J.hand + 1]); }
    if (mug.visible) { v1.set(0, -.085, -.05).applyQuaternion(quats[HAND]); mug.position.copy(joints[J.hand]).add(v1); mug.rotation.set(-cur[TILT], .5, 0, 'YXZ'); }
  }

  let mood = 'calm', moodUntil = 0, forced = '', forcedFor = 0;
  function chooseMood(time) {
    if (forced14 || state === 'down' || (state === 'rise' && rise < .6)) { forced = Math.random() < .5 ? 'angry' : 'sad'; forcedFor = 5; return 'dizzy'; }
    if (asleep) return 'sleep';
    if ((forcedFor > 0) && mode !== 'ask') return forced; if (moodSet) return moodSet;
    if (mode === 'ask') return 'ask'; if (mode === 'think') return 'think';
    if (['type', 'read', 'peek'].includes(shown)) return 'focus'; if (shown === 'talk') return 'talk'; if (shown === 'draw' || shown === 'point') return 'calm';
    if (shown === 'smoke') return sm.out > 0 ? 'happy' : (sm.drag > .5 || (sm.t > 5.3 && sm.t < 6.6)) ? 'sleepy' : sm.t < 6.9 ? 'focus' : 'calm';
    if (time > moodUntil || moodUntil - time > 20) { moodUntil = time + 3 + Math.random() * 6; const pool = shown === 'lounge' ? ['sleepy', 'happy', 'calm'] : shown === 'drink' ? ['happy', 'love', 'calm'] : ['calm', 'happy', 'calm', 'wow']; mood = pool[Math.floor(Math.random() * pool.length)]; }
    return mood;
  }
  const tintTo = new THREE.Color(), emberHot = new THREE.Color('#ff5a1c'), wasQ = new THREE.Quaternion();
  function faceStep(dt, time) {
    const u = face.material.uniforms, down = state !== 'up', now = MOODS[chooseMood(time)], quick = damp(dt, down ? 18 : 9); forcedFor -= dt;
    const speech = now.talking ? max(0, n2(time)) : 0;
    for (const k of MOOD_KEYS) u[k].value = k === 'dots' ? now.dots ?? 0 : mix(u[k].value, k === 'mouth' ? now.mouth ?? speech : now[k] ?? 0, k === 'mouth' ? damp(dt, 22) : quick);
    u.tint.value.lerp(tintTo.set(now.tint ?? '#fff0cf'), quick); if (asleep && !down) blink = -.05; u.spin.value = sin(time * 5) * .35; u.clock.value = time;
    blink -= dt; if (blink < -.13) blink = Math.random() < .15 ? .12 : 2 + Math.random() * 3.5;
    const lid = blink < 0 ? .08 : 1, e = min(1, dt * 32);
    u.open.value.x = mix(u.open.value.x, lid, e); u.open.value.y = mix(u.open.value.y, shown === 'peek' && !down ? .1 : lid, e);
    u.look.value.set(clamp(cur[HD + 1], -.6, .6) * .02 + lookNow.w * clamp(lookNow.yaw, -1, 1) * .012, -clamp(cur[HD], -.4, .4) * .016);
    const pulse = mode === 'ask' ? 1.15 + sin(time * 7) * .35 : down ? .8 + sin(time * 16) * .2 : 1;
    beacon.scale.setScalar(pulse); lamp.color.set(down || moodSet === 'angry' ? '#ff6a4d' : asleep ? '#2a3550' : { ask: '#ffb21c', idle: '#8fb4c4', think: '#8ea2ff' }[mode] ?? '#6fe0a0').multiplyScalar(1.1 + (pulse - 1) * .8);
  }
  const n2 = (t) => sin(t * 13 + seed) * .5 + sin(t * 21.7 + seed * 2) * .35 + .25;

  // Звуки прив'язані до того, що видно: контакт стопи, натиск, ковток, рух маркера.
  function noises(time) {
    ear.copy(root.position).setY(.9 * H);
    const at = Math.floor(phase * 2); if (shown === 'walk' && at !== foot && speed > .3) sound.step(ear.setY(.05), { kind: 'robot', run: clamp(speed / 3, 0, 1), surface: root.position.z < -8.5 ? 'deck' : 'wood' }); foot = at;
    if (shown === 'type' && want.busy && fade >= 1 && time > keyAt) { const burst = sin(time * .9 + seed) > -.35; if (burst) Math.random() < .07 ? sound.mouse(ear) : sound.key(ear); keyAt = time + (burst ? .07 + Math.random() * .16 : .4 + Math.random() * .8); }
    if (keyAt - time > 3) keyAt = time;
    const sip = cur[TILT] > .55 ? 1 : 0; if (sip && !wasSip) sound.gulp(ear.setY(1.05 * H)); wasSip = sip;
    if (shown === 'draw') { if (target.distanceToSquared(penOld) > .0016) { if (time > keyAt) { sound.marker(ear.copy(target)); keyAt = time + .11 + Math.random() * .12; } penOld.copy(target); } }
  }

  function update(dt, time) {
    dt = Number.isFinite(dt) ? clamp(dt, 0, .1) : 0; clock += dt; recoil *= Math.exp(-16 * dt); flashFor -= dt;
    if (state === 'up' && dt > 0) {
      v1.copy(root.position).sub(lastRoot); v1.y = 0; v1.divideScalar(H); let moved = v1.length();
      if (!(moved < .6)) { moved = 0; v1.set(0, 0, 0); } // перший кадр або телепорт
      velocity.lerp(v2.copy(v1).divideScalar(dt), .4).clampLength(0, 4); speed = mix(speed, moved / dt, damp(dt, 10));
      if (moved > 1e-4) { const c = cos(root.rotation.y), s = sin(root.rotation.y), k = damp(dt, 14); stepDir.x = mix(stepDir.x, (v1.x * c - v1.z * s) / moved, k); stepDir.y = mix(stepDir.y, (v1.x * s + v1.z * c) / moved, k); }
      phase = (phase + moved / (2 * clamp(.2 + speed * .115, .2, .42))) % 1;
    }
    if (time > glanceAt || glanceAt - time > 8) { glanceAt = time + 1.4 + Math.random() * 3.6; Math.random() < .35 ? glanceTo.set(0, 0, 0) : glanceTo.set((Math.random() - .45) * .3, (Math.random() - .5) * 1.1, (Math.random() - .5) * .16); }
    glance.lerp(glanceTo, damp(dt, 5));

    smokeStep(dt); if (drop) dropStep(dt);
    if (forced14) follow14(dt); else { if (state === 'up') poseStep(dt, time); else if (state === 'down') fallStep(dt); else riseStep(dt, time);
    place(joints, quats); }

    // Желейне стискання після ударів: пружина із затуханням, дрібні кроки заради стійкості.
    for (let left = dt; left > 1e-6; left -= .01) { const h = min(left, .01); squashV += (-420 * squash - 9 * squashV) * h; squash = clamp(squash + squashV * h, -.14, .14); }
    bones[0].scale.set(1 + squash * .6, 1 - squash, 1 + squash * .6); bones[1].scale.set(1 - squash * .45, 1 + squash * .8, 1 - squash * .45);

    if (spinner) spinner.rotation.y = (spinner.rotation.y + dt * spin.speed * (.35 + min(3, speed))) % (PI * 2);
    propsStep(); faceStep(dt, time); wounds.update(dt, world); plate.visible = tray > 0 && state === 'up'; if (plate.visible) { const k = tray > 1 ? Math.sin(time * 9) * .05 : 0; plate.position.set(0, cur[P + 1] + .275, cur[P + 2] + .33); plate.rotation.set(tray > 1 ? Math.sin(time * 7) * .12 : 0, 0, k * 4); } if (broken) { dying -= dt; face.visible = dying > 0 && Math.random() < dying / 1.6; lamp.color.setScalar(.03); } if (sound && state === 'up') noises(time);
    label.sprite.position.copy(joints[J.head]).multiplyScalar(H); label.sprite.position.y += .34 * H;
    lastRoot.copy(root.position);
  }

  write(cur, 'stand', 0, false, 0); solve(cur, joints, quats); place(joints, quats);
  return {
    detail,
    root, hit, update,
    setPose(name, { seatY = 0, busy = true, at = null, gesture: g = null } = {}) { if (g) gesture = g; if (at) target.copy(at); want = { name, seatY: (seatY ?? 0) / H, busy }; },
    setBadge: badge.set,
    setMode(m) { mode = m ?? 'idle'; },
    setLabel: label.set,
    lookAt(p) { look = p ? (look ?? V()).copy(p) : null; },
    setWorld(w) { world = w; sound = w.sound ?? null; },
    arm(on) { armed = on; if (on) beer = false; },
    setBeer(on) { beer = on; },
    setMood(name) { moodSet = MOODS[name] ? name : null; },
    setAsleep(on) { asleep = on; if (on) { armed = beer = false; } },
    fire() { recoil = 1; flashFor = .045; },
    muzzle(pos, dir) { gun.updateWorldMatrix(true, false); pos.set(0, .046, MUZZLE).applyMatrix4(gun.matrixWorld); dir?.set(0, 0, 1).transformDirection(gun.matrixWorld); return pos; },
    /** Поки викликають щокадру, робот висить за груди в цій точці світу. */
    grab(point) { if (state !== 'down') hit(point, V()); held = true; doll.hold(v1.copy(point).divideScalar(H)); },
    letGo(v) { held = false; doll.launch(v1.copy(v).divideScalar(H)); downFor = 0; calm = 0; },
    cheer(sec) { forced = 'happy'; forcedFor = sec; },
    wounds, lady, set tray(v) { tray = v; }, /** Де зараз тулуб, навіть коли лежить. */ center(v) { return bones[0].getWorldPosition(v); }, get broken() { return broken; }, set broken(v) { if (v && !broken) dying = 1.6; broken = v; if (!v) face.visible = true; }, get isDown() { return state !== 'up' || !!forced14; }, dump,
    /** Чужі кістки замість власної пози; null повертає позу. */
    force(list) { forced14 = list?.length === 98 && list.every(Number.isFinite) ? list : null; },
    get smoking() { return !sm.on ? null : sm.t < LIT ? 'lighting' : 'lit'; },
  };
}
