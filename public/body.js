import * as THREE from 'three';
import { GUNS, createPistol, createRifle } from './gun.js';
import { createDoll } from './doll.js';

// Усередині фігури перед = −z, право = +x (як у камери), початок координат під камерою.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const TAU = Math.PI * 2;
const wrap = a => a - TAU * Math.round(a / TAU);
const frac = a => a - Math.floor(a);

const EYE = 1.62;
const HIP = { x: .095, y: .9 }, KNEE = .48, ANKLE = .085, BALL = -.11;
const SHOULDER = { x: .185, y: 1.385 }, ELBOW = 1.1, WRIST = .85;
const THIGH = HIP.y - KNEE, SHIN = KNEE - ANKLE, UPPER = SHOULDER.y - ELBOW, FORE = ELBOW - WRIST;
const CHEST_Y = 1.08, BACK = .13;

const HOODIE = '#3d4a45', RIB = '#333e3a', JEANS = '#2d343e', WASH = '#46546a', STITCH = '#8a6f4a';
const SHOE = '#e9e5da', SHOE_TRIM = '#cfcabd', GUM = '#a87443', LACE = '#f6f4ee', SKIN = '#cf9b7c', CORD = '#d8d5c9';
const LEATHER = ['#5a3320', '#2f1a11'];

// Види поверхонь для шейдера.
const CLOTH = 0, SKINNED = 1, RUBBER = 2, METAL = 3, GLOSS = 4, DENIM = 5, CORD_KIND = 6;

/* ---------- Геометрія ---------- */

const rgb = {};
const color = hex => rgb[hex] ??= new THREE.Color(hex);

/** Плавна вибірка з таблиці [t, a, b, ...] (кубічний Ерміт): гладкий силует із кількох опорних точок. */
function sample(table, t) {
  const n = table.length - 1;
  if (t <= table[0][0]) return table[0].slice(1);
  if (t >= table[n][0]) return table[n].slice(1);
  let i = 0;
  while (t > table[i + 1][0]) i++;
  const a = table[i], b = table[i + 1], p = table[i - 1] ?? a, q = table[i + 2] ?? b;
  const h = b[0] - a[0], s = (t - a[0]) / h, s2 = s * s, s3 = s2 * s;
  return a.slice(1).map((_, k) => {
    k++;
    const ma = (b[k] - p[k]) / (b[0] - p[0]) * h, mb = (q[k] - a[k]) / (q[0] - a[0]) * h;
    return (2 * s3 - 3 * s2 + 1) * a[k] + (s3 - 2 * s2 + s) * ma + (3 * s2 - 2 * s3) * b[k] + (s3 - s2) * mb;
  });
}

const spow = (v, e) => Math.sign(v) * Math.abs(v) ** e;
function ellipse(c, u, v, n, e = 1) {
  const pts = [];
  for (let j = 0; j < n; j++) {
    const a = j / n * TAU, cu = spow(Math.cos(a), e), sv = spow(Math.sin(a), e);
    pts.push([c[0] + u[0] * cu + v[0] * sv, c[1] + u[1] * cu + v[1] * sv, c[2] + u[2] * cu + v[2] * sv]);
  }
  return pts;
}

class Shape {
  pos = []; col = []; si = []; sw = []; idx = []; kinds = []; kind = CLOTH; fixed = [];
  vertex(p, c, w, side) {
    this.pos.push(p[0] * side, p[1], p[2]);
    this.col.push(c.r, c.g, c.b); this.kinds.push(this.kind);
    this.si.push(w[0][0], w[1]?.[0] ?? 0, 0, 0);
    this.sw.push(w[0][1], w[1]?.[1] ?? 0, 0, 0);
    return this.pos.length / 3 - 1;
  }
  /** Оболонка по кільцях із закритими торцями. skin(p) → [[кістка, вага], ...]; tint(p, i, j) → hex. */
  loft(rings, { tint, skin = () => [[0, 1]], side = 1 }) {
    const n = rings[0].length, m = rings.length, base = this.pos.length / 3, tris = [];
    rings.forEach((r, i) => r.forEach((p, j) => this.vertex(p, color(tint(p, i, j)), skin(p), side)));
    for (let i = 0; i < m - 1; i++) for (let j = 0; j < n; j++) {
      const a = base + i * n + j, b = base + i * n + (j + 1) % n, c = a + n, d = b + n;
      tris.push([a, b, c], [b, d, c]);
    }
    for (const i of [0, m - 1]) {
      const mid = [0, 1, 2].map(k => rings[i].reduce((s, p) => s + p[k], 0) / n);
      const c = this.vertex(mid, color(tint(mid, i, 0)), skin(mid), side);
      for (let j = 0; j < n; j++) {
        const a = base + i * n + j, b = base + i * n + (j + 1) % n;
        tris.push(i ? [a, b, c] : [b, a, c]);
      }
    }
    this.close(tris);
  }
  // Знак об'єму сам визначає, чи нормалі дивляться назовні: дзеркальні частини не треба вивертати вручну.
  close(tris) {
    const P = this.pos, o = tris[0][0] * 3;
    let vol = 0;
    for (const t of tris) {
      const [a, b, c] = t.map(i => [P[i * 3] - P[o], P[i * 3 + 1] - P[o + 1], P[i * 3 + 2] - P[o + 2]]);
      vol += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    }
    for (const [a, b, c] of tris) vol > 0 ? this.idx.push(a, b, c) : this.idx.push(a, c, b);
  }
  /** Готова сітка з власними нормалями; обхід трикутників підлаштовується під них. */
  mesh(points, normals, tris, tints, weights, side = 1) {
    const base = this.pos.length / 3, u = V(), v = V(), w = V();
    points.forEach((p, i) => { this.vertex(p, tints[i], weights[i], side); this.fixed.push([base + i, normals[i][0] * side, normals[i][1], normals[i][2]]); });
    for (const [a, b, c] of tris) {
      u.set(...points[b]).sub(w.set(...points[a])); v.set(...points[c]).sub(w); u.cross(v); const n = normals[a];
      const out = u.x * n[0] + u.y * n[1] + u.z * n[2] > 0; if (out === side > 0) this.idx.push(base + a, base + b, base + c); else this.idx.push(base + a, base + c, base + b);
    }
  }
  build(skinned) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (skinned) {
      g.setAttribute('kind', new THREE.Float32BufferAttribute(this.kinds, 1));
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    }
    g.setIndex(this.idx);
    g.computeVertexNormals();
    for (const [i, x, y, z] of this.fixed) g.attributes.normal.setXYZ(i, x, y, z);
    return g;
  }
}

const range = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
const shade = (a, b, k) => '#' + new THREE.Color(a).lerp(color(b), clamp(k, 0, 1)).getHexString();

/** Трубка вздовж ламаної: шнурки, пальці, руків'я. radii: число або масив. */
function pipe(shape, pts, radii, n, opts) {
  const p = pts.map(a => V(...a)), rings = [];
  p.forEach((c, i) => {
    const d = (p[i + 1] ?? c).clone().sub(p[i - 1] ?? c).normalize();
    const u = V(Math.abs(d.x) > .8 ? 0 : 1, 0, Math.abs(d.x) > .8 ? 1 : 0).cross(d).normalize(), v = d.clone().cross(u);
    const r = Array.isArray(radii) ? radii[i] : radii;
    rings.push(ellipse(c.toArray(), u.multiplyScalar(r).toArray(), v.multiplyScalar(r).toArray(), n));
  });
  shape.loft(rings, opts);
}

const TORSO = [ // y, пів ширини, пів глибини, зсув z
  [.845, .172, .128, .004], [.875, .176, .131, .004], [.9, .178, .133, .004], [.93, .194, .146, .002], [1, .19, .141, .002], [1.1, .182, .134, .002],
  [1.2, .19, .137, 0], [1.29, .198, .137, .002], [1.36, .194, .126, .008], [1.41, .166, .108, .016], [1.445, .108, .085, .024], [1.475, .072, .072, .03], [1.49, .05, .05, .032]];
const TORSO_E = .84;
const torsoFront = (x, y) => {
  const [rx, rz, cz] = sample(TORSO, y);
  return cz - rz * Math.max(0, 1 - Math.abs(x / rx) ** (2 / TORSO_E)) ** (TORSO_E / 2);
};
const LEG = [ // y, пів ширини, пів глибини, зсув z
  [.075, .05, .056, .012], [.085, .06, .066, .012], [.125, .061, .067, .012], [.13, .056, .062, .01], [.2, .055, .061, .012], [.32, .059, .066, .014],
  [.42, .06, .065, .004], [.48, .064, .068, -.004], [.56, .068, .071, 0], [.7, .079, .083, .002], [.83, .087, .097, .004], [.92, .085, .1, .006], [.96, .06, .075, .006]];
const ARM = [ // y, пів ширини, пів глибини
  [.872, .028, .032], [.876, .036, .04], [.884, .038, .042], [.91, .0385, .0425], [.922, .039, .043], [.934, .048, .051], [.965, .0475, .05], [1.02, .0475, .0495], [1.06, .048, .05], [1.1, .05, .052],
  [1.16, .051, .054], [1.27, .056, .062], [1.35, .061, .068], [1.385, .06, .065], [1.415, .052, .056], [1.435, .033, .036], [1.445, .008, .009]];
const FOOT_W = [[-.2, .034], [-.16, .042], [-.115, .047], [-.05, .038], [0, .034], [.05, .036], [.078, .032]];
const FOOT_H = [[-.2, .014], [-.185, .028], [-.15, .037], [-.11, .045], [-.06, .064], [-.02, .083], [.02, .092], [.06, .085], [.078, .05]];
const SPLAY = [.21, .05, -.11, -.3]; // у моделі пальці розведені, щоб сітка не злипалася; позу задають кістки
const FINGERS = [ // z кісточки, y кісточки, довжини фаланг, радіус
  [-.029, -.088, [.037, .0235, .0195], .0083], [-.0095, -.092, [.041, .027, .0205], .0086], [.0095, -.089, [.038, .025, .02], .0081], [.027, -.081, [.029, .0185, .017], .0071]];
const THUMB = [[-.004, -.022, -.02], [-.013, -.052, -.043], [-.019, -.082, -.06]], THUMB_TIP = [-.021, -.105, -.07];

/* ---------- Кисть ---------- */

const smin = (a, b, k) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * k * .25; };
const mixv = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
/** Відстань до відрізка зі змінним радіусом. */
function cone(x, y, z, a, b, ra, rb) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2];
  const t = clamp((px * ux + py * uy + pz * uz) / (ux * ux + uy * uy + uz * uz), 0, 1);
  return Math.hypot(px - ux * t, py - uy * t, pz - uz * t) - ra - (rb - ra) * t;
}
/** Точка пальця: d уздовж осі від кісточки, x назовні (тил), z убік. */
const onFinger = (f, d, x = 0, z = 0) => { const [z0, y0] = FINGERS[f], c = Math.cos(SPLAY[f]), n = Math.sin(SPLAY[f]); return [x, y0 - d * c - z * n, z0 - d * n + z * c]; };
const alongFinger = (f, p) => { const [z0, y0] = FINGERS[f], c = Math.cos(SPLAY[f]), n = Math.sin(SPLAY[f]), y = p[1] - y0, z = p[2] - z0; return [-y * c - z * n, -y * n + z * c]; };

const PALM = [], CHAINS = [], KNUCKLES = [];
FINGERS.forEach(([z, y, len, r], f) => {
  const arch = [0, .0018, .001, -.0014][f], L1 = len[0], L2 = L1 + len[1], L = L2 + len[2];
  PALM.push([[-.001, -.004, z * .58], [arch - .0008, y + .004, z], .0128, .0108]);
  KNUCKLES.push([[arch + .0022, y + .001, z], [arch + .001, y - .006, z], .0098, r * 1.02]);
  CHAINS.push([
    [onFinger(f, -.012, arch), onFinger(f, L1 * .5), r * 1.16, r * 1.02], [onFinger(f, L1 * .5), onFinger(f, L1), r * 1.02, r * 1.01],
    [onFinger(f, L1, .0009), onFinger(f, L1 + .001, .0009), r * .98, r * .98], [onFinger(f, L1), onFinger(f, L1 + len[1] * .55, -.0005), r * .99, r * .92],
    [onFinger(f, L1 + len[1] * .55, -.0005), onFinger(f, L2), r * .92, r * .93], [onFinger(f, L2), onFinger(f, L - r * .82, -.0004), r * .92, r * .8],
    [onFinger(f, L2 + len[2] * .4, -.0018), onFinger(f, L - r * .95, -.0016), r * .78, r * .72]]);
});
PALM.push([[-.0085, -.012, -.014], [-.0125, -.05, -.034], .0135, .0135], [[-.0075, -.012, .016], [-.0065, -.066, .0265], .0125, .0112], [[-.0045, -.03, 0], [-.004, -.078, .001], .0118, .0098]);
const ARMPIT = [[[0, .075, -.0125], [0, -.004, -.0105], .0212, .0158], [[0, .075, .0125], [0, -.004, .0105], .0212, .0158]];
const TB = [THUMB[0], THUMB[1], THUMB[2], THUMB_TIP], THUMB_PRIMS = [[TB[0], TB[1], .0142, .0112], [TB[1], TB[2], .0112, .0096], [TB[2], mixv(TB[2], TB[3], .72), .0102, .0082], [mixv(TB[2], TB[3], .45).map((v, i) => v + [-.0015, 0, .0012][i]), mixv(TB[2], TB[3], .75).map((v, i) => v + [-.0014, 0, .001][i]), .0092, .0078]];

function handField(x, y, z) {
  let palm = 1; for (const [a, b, ra, rb] of PALM) palm = smin(palm, cone(x, y, z, a, b, ra, rb), .011);
  palm = smin(palm, smin(cone(x, y, z, ...ARMPIT[0]), cone(x, y, z, ...ARMPIT[1]), .012), .016);
  for (const k of KNUCKLES) palm = smin(palm, cone(x, y, z, ...k), .005);
  let digits = 1; for (const c of CHAINS) { let d = 1; for (const q of c) d = smin(d, cone(x, y, z, ...q), .003); digits = smin(digits, d, .0012); }
  let thumb = 1; for (const q of THUMB_PRIMS) thumb = smin(thumb, cone(x, y, z, ...q), .004);
  return smin(smin(palm, digits, .0075), thumb, .014);
}
const bell = (v, w) => Math.exp(-((v / w) ** 2));
/** Дрібні зморшки: вони йдуть лише в нормалі й колір, сітка для них завелика. */
function wrinkles(p, near) {
  let h = 0; const [x, y, z] = p, tendon = smoothstep(x, .004, .01) * smoothstep(-y, .008, .03) * (1 - smoothstep(-y, .07, .088));
  if (near.f >= 0) {
    const [, , len] = FINGERS[near.f], d = near.d, back = smoothstep(x, -.001, .004), front = 1 - smoothstep(x, -.004, .001), L2 = len[0] + len[1];
    h += front * (bell(d - .012, .0009) + bell(d - len[0], .0009) + .7 * bell(d - len[0] - .0026, .0008) + bell(d - L2, .0009)) * .00055;
    h += back * (bell(d - len[0], .0055) * (.5 + .5 * Math.sin((d - len[0]) * 2300)) * .0006 + bell(d - L2, .0035) * (.5 + .5 * Math.sin((d - L2) * 2900)) * .0004);
  } else if (near.f === -1) {
    h += (1 - smoothstep(x, -.012, -.006)) * (bell(y + .062 + z * .35, .0011) + bell(y + .047 + z * .75 - Math.abs(z) * .2, .0011) + bell(z + .012 - (y + .05) * .55, .0011) * smoothstep(-y, .02, .035)) * .0007;
    h += bell(y - .004, .0011) * (1 - smoothstep(x, -.004, .004)) * .0006;
    FINGERS.forEach(([fz]) => { h -= tendon * bell(z - fz * (.6 - y * 4.2), .0022) * .0007; });
  } else h += (bell(near.u - 2, .11) * (.5 + .5 * Math.sin(near.u * 60)) + bell(near.u - 1, .1) * .5) * .0005;
  return h;
}
function nearest(p) {
  let best = 9, f = -1, d = 0, u = 0, gap = 9;
  CHAINS.forEach((c, i) => { let m = 9; for (const q of c) m = Math.min(m, cone(...p, ...q)); if (m < best) { best = m; f = i; } });
  THUMB_PRIMS.slice(0, 3).forEach(([a, b], i) => {
    const e = i === 2 ? TB[3] : b, ux = e.map((v, k) => v - a[k]), t = ux.reduce((n, v, k) => n + v * (p[k] - a[k]), 0) / ux.reduce((n, v) => n + v * v, 0), q = cone(...p, a, e, .0125 - i * .0015, .011 - i * .0015);
    if (q < gap) { gap = q; u = i + (i ? clamp(t, 0, 1) : Math.min(1, t)); }
  });
  if (gap < best && gap < .009) return { f: -2, d: 0, u, gap };
  if (f >= 0) d = alongFinger(f, p)[0];
  return d > -.012 && best < .006 ? { f, d, u: 0, gap } : { f: -1, d, u: 0, gap };
}

let handCache;
/** Сітка кисті: поле відстаней зі згладженим об'єднанням → surface nets → уточнення вершин по градієнту. */
function handMesh() {
  if (handCache) return handCache;
  const C = .0023, lo = [-.035, -.206, -.109], n = [27, 119, 70], B = 4, at = (i, j, k) => i + n[0] * (j + n[1] * k), F = new Float32Array(n[0] * n[1] * n[2]);
  for (let K = 0; K < n[2]; K += B) for (let J = 0; J < n[1]; J += B) for (let I = 0; I < n[0]; I += B) {
    const c = handField(lo[0] + (I + 1.5) * C, lo[1] + (J + 1.5) * C, lo[2] + (K + 1.5) * C), skip = Math.abs(c) > C * 6;
    for (let k = K; k < Math.min(K + B, n[2]); k++) for (let j = J; j < Math.min(J + B, n[1]); j++) for (let i = I; i < Math.min(I + B, n[0]); i++) F[at(i, j, k)] = skip ? c : handField(lo[0] + i * C, lo[1] + j * C, lo[2] + k * C);
  }
  const cell = new Int32Array(F.length).fill(-1), points = [], tris = [], corner = [0, 1, 2, 3, 4, 5, 6, 7].map((q) => [q & 1, q >> 1 & 1, q >> 2]);
  const edges = []; for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) if (!(a & bit)) edges.push([a, a | bit]);
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    const v = corner.map(([a, b, c]) => F[at(i + a, j + b, k + c)]); let mask = 0; for (let q = 0; q < 8; q++) if (v[q] < 0) mask |= 1 << q; if (!mask || mask === 255) continue;
    const s = [0, 0, 0]; let m = 0;
    for (const [a, b] of edges) if ((v[a] < 0) !== (v[b] < 0)) { const t = v[a] / (v[a] - v[b]); for (let q = 0; q < 3; q++) s[q] += corner[a][q] + (corner[b][q] - corner[a][q]) * t; m++; }
    cell[at(i, j, k)] = points.push([lo[0] + (i + s[0] / m) * C, lo[1] + (j + s[1] / m) * C, lo[2] + (k + s[2] / m) * C]) - 1;
  }
  const quad = (a, b, c, d) => { if (a >= 0 && b >= 0 && c >= 0 && d >= 0) tris.push([a, b, c], [a, c, d]); };
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const v = F[at(i, j, k)] < 0, g = (a, b, c) => cell[at(i - a, j - b, k - c)];
    if (v !== F[at(i + 1, j, k)] < 0) quad(g(0, 1, 1), g(0, 0, 1), g(0, 0, 0), g(0, 1, 0));
    if (v !== F[at(i, j + 1, k)] < 0) quad(g(1, 0, 1), g(0, 0, 1), g(0, 0, 0), g(1, 0, 0));
    if (v !== F[at(i, j, k + 1)] < 0) quad(g(1, 1, 0), g(0, 1, 0), g(0, 0, 0), g(1, 0, 0));
  }
  const grad = (fn, [x, y, z], e) => { const g = [fn(x + e, y, z) - fn(x - e, y, z), fn(x, y + e, z) - fn(x, y - e, z), fn(x, y, z + e) - fn(x, y, z - e)], l = Math.hypot(...g) || 1; return g.map((v) => v / l); };
  const normals = [], tints = [], info = [], pale = new THREE.Color('#dda78a'), base = new THREE.Color(SKIN), rosy = new THREE.Color('#bf6f58'), shadow = new THREE.Color('#8d4c38'), vein = new THREE.Color('#9c8a80');
  for (const p of points) {
    let g = grad(handField, p, .0008); for (let q = 0; q < 2; q++) { const d = handField(...p); for (let a = 0; a < 3; a++) p[a] -= g[a] * d; }
    const near = nearest(p); info.push(near);
    normals.push(grad((x, y, z) => handField(x, y, z) + wrinkles([x, y, z], near.f >= 0 ? { ...near, d: alongFinger(near.f, [x, y, z])[0] } : near), p, .0006));
    // Долоня світліша й рожевіша, кісточки та кінчики червоніші, складки темніші.
    const [x, y, z] = p, c = base.clone(), inside = 1 - smoothstep(g[0], -.45, .25); c.lerp(pale, inside * .7);
    let red = .1 * Math.sin(x * 210 + z * 130) * Math.sin(y * 170 + z * 90) + .1;
    FINGERS.forEach(([fz, fy]) => { red += .42 * bell(Math.hypot(y - fy, z - fz), .0085) * (1 - inside); });
    if (near.f >= 0) { const len = FINGERS[near.f][2], L2 = len[0] + len[1]; red += (.4 * bell(near.d - len[0], .006) + .28 * bell(near.d - L2, .004)) * (1 - inside) + smoothstep(near.d, L2, L2 + len[2]) * (.22 + inside * .25); }
    if (near.f === -2) red += smoothstep(near.u, 2.1, 3) * .35 + .3 * bell(near.u - 2, .16) * (1 - inside);
    if (near.f === -1) red += inside * .16;
    c.lerp(rosy, clamp(red, 0, .75)); c.lerp(shadow, clamp(wrinkles(p, near) * 700, 0, .4));
    if (near.f === -1) c.lerp(vein, (1 - inside) * .28 * bell(z - .006 + Math.sin(y * 70) * .004, .0018) * smoothstep(-y, .01, .03) * (1 - smoothstep(-y, .06, .08)));
    tints.push(c);
  }
  return handCache = { points, normals, tris, tints, info };
}
function addHand(S, id, k, side) {
  const { points, normals, tris, tints, info } = handMesh(), H = (n) => id[n + k];
  const pair = (a, b, w) => [[a, 1 - w], [b, w]], place = (p) => [SHOULDER.x + p[0], WRIST + p[1], p[2]];
  const finger = (f, d) => {
    const [, , len] = FINGERS[f], L1 = len[0], L2 = L1 + len[1];
    return d < L1 * .5 ? pair(H('hand'), H(`f${f}0`), smoothstep(d, -.01, .011)) : d < L1 + len[1] * .5 ? pair(H(`f${f}0`), H(`f${f}1`), smoothstep(d, L1 - .007, L1 + .007)) : pair(H(`f${f}1`), H(`f${f}2`), smoothstep(d, L2 - .006, L2 + .006));
  };
  const weights = points.map((p, i) => {
    const { f, d, u, gap } = info[i];
    if (f >= 0) return finger(f, d);
    if (f === -2) return u < .5 ? pair(H('hand'), H('t0'), smoothstep(u, -.25, .5) * (1 - smoothstep(gap, .002, .009))) : u < 1.5 ? pair(H('t0'), H('t1'), smoothstep(u, .78, 1.22)) : pair(H('t1'), H('t2'), smoothstep(u, 1.75, 2.25));
    return p[1] > -.03 ? pair(H('hand'), H('fore'), smoothstep(p[1], -.02, .026)) : [[H('hand'), 1]];
  });
  S.kind = SKINNED; S.mesh(points.map(place), normals, tris, tints, weights, side);

  // Нігті: вигнута пластинка з матовим ложем, півмісяцем і світлим краєм.
  const pink = new THREE.Color('#d8967f'), moon = new THREE.Color('#f0d3c6'), edge = new THREE.Color('#ecd2c2');
  const nail = (origin, axis, out, r, length, w) => {
    const across = V().crossVectors(axis, out).normalize(), pts = [], nor = [], col = [], tri = [], nx = 10, ny = 9;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const t = j / ny, a = (i / nx * 2 - 1), round = Math.sqrt(Math.max(0, 1 - Math.max(0, .28 - t) ** 2 / .0784 * .55)) * (t > .86 ? Math.sqrt(1 - ((t - .86) / .14) ** 2 * .3) : 1), ang = a * 1.02 * round, rim = Math.abs(a) > .95 || j === 0;
      const rr = r + (rim ? -.0007 : .0007) + (t - .4) * .0006, n = V().addScaledVector(out, Math.cos(ang)).addScaledVector(across, Math.sin(ang));
      pts.push(origin.clone().addScaledVector(axis, t * length).addScaledVector(out, Math.cos(ang) * rr).addScaledVector(across, Math.sin(ang) * rr).toArray()); nor.push(n.toArray());
      col.push(pink.clone().lerp(moon, bell(Math.hypot(a * .8, t - .08), .2) * .8).lerp(edge, smoothstep(t, .88, .95) * .8));
      if (i < nx && j < ny) { const q = j * (nx + 1) + i; tri.push([q, q + 1, q + nx + 1], [q + 1, q + nx + 2, q + nx + 1]); }
    }
    S.kind = GLOSS; S.mesh(pts.map(place), nor, tri, col, pts.map(() => w), side); S.kind = SKINNED;
  };
  FINGERS.forEach(([, , len, r], f) => {
    const L = len[0] + len[1] + len[2], a = V(...onFinger(f, L - .0118, -.0006)), b = V(...onFinger(f, L, -.0014));
    nail(a, b.sub(a).normalize(), V(1, 0, 0), r * .84, .0112, [[H(`f${f}2`), 1]]);
  });
  const t2 = V(...TB[2]), axis = V(...TB[3]).sub(t2).normalize(), out = V(.8, .1, -.6); out.addScaledVector(axis, -out.dot(axis)).normalize();
  nail(t2.clone().addScaledVector(axis, .0105), axis, out, .0089, .0135, [[H('t2'), 1]]);
}
/** Годинник на лівому зап'ястку: ремінець, корпус, циферблат зі стрілками. */
function addWatch(S, id) {
  const bone = [[id.foreL, 1]], opts = (tint) => ({ side: -1, skin: () => bone, tint }), X = SHOULDER.x, y = WRIST + .0085;
  S.kind = RUBBER;
  const band = range(0, TAU, 40).slice(0, -1).map((a) => { const c = spow(Math.cos(a), .9), n = spow(Math.sin(a), .9); return [c, n]; });
  const wide = (r, h) => band.map(([c, n]) => [X + c * (.0188 + r), y + h, n * (.0292 + r)]);
  S.loft([wide(-.003, -.0085), wide(.0012, -.0085), wide(.0028, -.0065), wide(.0028, .0065), wide(.0012, .0085), wide(-.003, .0085)], opts(() => '#22282b'));
  const disc = (x, r) => ellipse([X + x, y, 0], [0, r, 0], [0, 0, r], 36);
  S.kind = METAL; S.loft([disc(.0165, .0155), disc(.0195, .0168), disc(.0255, .0168), disc(.0272, .0158), disc(.0272, .0144), disc(.026, .0138)], opts(() => '#b9bec1'));
  S.loft([[.0165, .0018], [.0185, .0026], [.0212, .0026], [.0222, .0018]].map(([z, r]) => ellipse([X + .0225, y, -z], [r, 0, 0], [0, r, 0], 10)), opts(() => '#c9cdcf'));
  S.kind = GLOSS; S.loft([disc(.0255, .0142), disc(.0264, .014)], opts(() => '#0f1a20'));
  const bar = (a, r0, r1, w, x, c) => { const u = [Math.cos(a), Math.sin(a)], q = [-u[1], u[0]], at = (r, k) => [X + x, y + u[0] * r + q[0] * k, u[1] * r + q[1] * k]; const face = (dx) => [at(r0, -w), at(r1, -w), at(r1, w), at(r0, w)].map((p) => [p[0] + dx, p[1], p[2]]); S.loft([face(0), face(.0004)], opts(() => c)); };
  for (let i = 0; i < 12; i++) bar(i / 12 * TAU, i % 3 ? .0118 : .0108, .0131, i % 3 ? .0002 : .0005, .0264, '#e9ece8');
  bar(-.95, -.002, .0075, .0006, .0267, '#f4f4ef'); bar(1.05, -.002, .0112, .00042, .027, '#f4f4ef'); bar(2.6, -.003, .0118, .0002, .0273, '#f2b632');
}

function buildFigure() {
  const bones = [], id = {};
  const bone = (name, x, y, z, parent) => {
    const b = new THREE.Bone();
    b.name = name;
    const p = parent ? bones[id[parent]] : null;
    b.position.set(x, y, z);
    if (p) p.add(b);
    id[name] = bones.push(b) - 1;
    return b;
  };
  bone('hips', 0, .95, 0);
  bone('chest', 0, CHEST_Y, 0);
  for (const [s, k] of [[1, 'R'], [-1, 'L']]) {
    bone('thigh' + k, HIP.x * s, HIP.y, 0);
    bone('shin' + k, HIP.x * s, KNEE, 0);
    bone('foot' + k, HIP.x * s, ANKLE, 0);
    bone('toe' + k, 0, -ANKLE + .02, BALL, 'foot' + k);
    bone('upper' + k, SHOULDER.x * s, SHOULDER.y, 0);
    bone('fore' + k, SHOULDER.x * s, ELBOW, 0);
    bone('hand' + k, SHOULDER.x * s, WRIST, 0);
    FINGERS.forEach(([z, y, len], f) => {
      bone(`f${f}0${k}`, 0, y, z, 'hand' + k).rotation.x = SPLAY[f];
      bone(`f${f}1${k}`, 0, -len[0], 0, `f${f}0${k}`);
      bone(`f${f}2${k}`, 0, -len[1], 0, `f${f}1${k}`);
    });
    bone('t0' + k, THUMB[0][0] * s, THUMB[0][1], THUMB[0][2], 'hand' + k);
    for (const i of [1, 2]) bone(`t${i}${k}`, (THUMB[i][0] - THUMB[i - 1][0]) * s, THUMB[i][1] - THUMB[i - 1][1], THUMB[i][2] - THUMB[i - 1][2], `t${i - 1}${k}`);
  }
  const mix2 = (a, b, k) => [[id[a], 1 - k], [id[b], k]];

  const S = new Shape();
  const torsoSkin = p => mix2('hips', 'chest', smoothstep(p[1], .95, 1.2));

  // Худі: резинка знизу, легкі складки, комір і капюшон позаду.
  S.loft([...range(.845, .905, 4), ...range(.918, 1.44, 52), 1.46, 1.475, 1.49].map(y => {
    const [rx, rz, cz] = sample(TORSO, y);
    const pts = ellipse([0, y, cz], [rx, 0, 0], [0, 0, rz], 44, TORSO_E);
    const fold = smoothstep(y, .915, .95) * (1 - smoothstep(y, 1.12, 1.24));
    return pts.map(([x, py, z], j) => {
      const a = j / 44 * TAU, side = Math.abs(Math.cos(a)), k = 1 + fold * .02 * (1 - 2 * Math.abs(Math.sin(y * 34 + Math.sin(a * 2 + .6) * 1.3))) * (.35 + .65 * side) + smoothstep(y, 1.14, 1.24) * (1 - smoothstep(y, 1.36, 1.42)) * .012 * Math.sin(a * 5 + y * 26) * side;
      return [x * k, py, cz + (z - cz) * k];
    });
  }), {
    skin: torsoSkin,
    tint: (p, i, j) => p[1] < .91 ? (j % 2 ? RIB : HOODIE) : p[1] > 1.47 ? '#1d2422' : shade(HOODIE, '#2c3633', smoothstep(Math.abs(p[0]), .12, .2) * .5),
  });
  const collar = range(0, TAU, 36).slice(0, -1).map(a => {
    const back = .5 + .5 * Math.sin(a);
    return { a, back, c: [Math.cos(a) * (.082 + back * .02), 1.452 - .018 * (1 - back) + back * .012, .026 + Math.sin(a) * (.076 + back * .035)] };
  });
  const torus = [], tn = 10;
  for (const { a, back, c } of [...collar, collar[0]]) torus.push(ellipse(c, [Math.cos(a) * (.017 + back * .02), 0, Math.sin(a) * (.017 + back * .02)], [0, .018 + back * .016, 0], tn));
  S.loft(torus, { skin: () => [[id.chest, 1]], tint: () => HOODIE });

  for (const s of [1, -1]) {
    const cord = range(1.425, s > 0 ? 1.215 : 1.235, 9).map(y => [.034 + (1.425 - y) * .06, y, torsoFront(.036, y) - .0045]);
    S.kind = CORD_KIND; pipe(S, cord, cord.map((_, i) => i > 7 ? .0048 : .0032), 7, { side: s, skin: torsoSkin, tint: (p, i) => i > 7 ? '#8b8f8a' : CORD }); S.kind = CLOTH;
  }

  // Кишеня-кенгуру: латка поверх поверхні торса, краї втоплені, щоб читався шов.
  {
    const nx = 18, ny = 10, base = S.pos.length / 3;
    for (let r = 0; r <= ny; r++) for (let c = 0; c <= nx; c++) {
      const v = r / ny, y = .935 + v * .155, half = lerp(.128, .078, smoothstep(v, .3, 1)), x = (c / nx * 2 - 1) * half;
      const edge = r === 0 || r === ny || c === 0 || c === nx, seam = r === 1 || r === ny - 1 || c === 1 || c === nx - 1;
      const p = [x, y, torsoFront(x, y) - (edge ? -.004 : .0095)];
      S.vertex(p, color(edge ? '#222b28' : seam ? '#35413c' : HOODIE), torsoSkin(p), 1);
    }
    for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
      const a = base + r * (nx + 1) + c, d = a + nx + 1;
      S.idx.push(a, d, a + 1, a + 1, d, d + 1);
    }
  }

  S.kind = DENIM;
  // Таз під худі, щоб між штанинами не було дірки.
  S.loft([[.79, .05, .06], [.8, .1, .095], [.83, .15, .118], [.88, .165, .122], [.95, .165, .12]].map(([y, rx, rz]) => ellipse([0, y, .006], [rx, 0, 0], [0, 0, rz], 32, .85)),
    { skin: () => [[id.hips, 1]], tint: () => JEANS });

  for (const [s, k] of [[1, 'R'], [-1, 'L']]) {
    S.kind = DENIM;
    const legSkin = p => p[1] > .8 ? mix2('thigh' + k, 'hips', smoothstep(p[1], .84, 1) * .6) : mix2('shin' + k, 'thigh' + k, smoothstep(p[1], KNEE - .065, KNEE + .065));
    S.loft([.075, .08, .085, .1, .115, .125, .13, ...range(.145, .92, 64), .94, .96].map(y => {
      const [rx, rz, cz] = sample(LEG, y);
      const knee = Math.exp(-(((y - KNEE) / .07) ** 2)), low = Math.exp(-(((y - .17) / .05) ** 2));
      return ellipse([HIP.x, y, cz], [rx, 0, 0], [0, 0, rz], 26, .95).map(([x, py, z], j) => {
        const a = j / 26 * TAU, w = 1 + knee * .03 * (1 - 2 * Math.abs(Math.sin(y * 72 + Math.cos(a) * .8))) + low * .05 * (1 - 2 * Math.abs(Math.sin(y * 82 + Math.sin(a + 1) * .9))) + .008 * Math.sin(y * 33 + a * 2);
        return [HIP.x + (x - HIP.x) * w, py, cz + (z - cz) * w];
      });
    }), {
      side: s, skin: legSkin,
      tint: (p, i, j) => {
        if (p[1] > .128 && p[1] < .134) return '#1c222c';
        if (j === 0) return shade(JEANS, STITCH, .28);
        const front = clamp((-(p[2]) - .02) / .06, 0, 1);
        return shade(p[1] <= .128 ? '#37424f' : JEANS, WASH, front * .75 * smoothstep(p[1], .3, .5) * (1 - smoothstep(p[1], .72, .9)));
      },
    });

    // Кросівок: підошва по контуру стопи, верх уздовж стопи.
    const footSkin = p => mix2('foot' + k, 'toe' + k, smoothstep(-p[2], -BALL - .025, -BALL + .025));
    const width = z => { const t = (z + .061) / .139; return sample(FOOT_W, z)[0] * Math.sqrt(Math.max(0, 1 - Math.abs(t) ** 5)); };
    const midX = z => HIP.x - .008 * smoothstep(-z, .03, .19);
    const sole = (y, g) => range(0, TAU, 44).slice(0, -1).map(a => {
      const z = -.061 + .139 * spow(Math.cos(a), .8);
      return [midX(z) + Math.sign(Math.sin(a)) * (width(z) * g + .003 * Math.abs(Math.sin(a))), y + .012 * smoothstep(-z, .13, .2) , -.061 + (z + .061) * (g * .04 + .965)];
    });
    S.kind = RUBBER;
    S.loft([sole(.002, .93), sole(.006, 1), sole(.0165, 1.02), sole(.0175, 1.03), sole(.032, 1.03), sole(.037, .97)], { side: s, skin: footSkin, tint: (p, i) => i < 3 ? GUM : '#f3f0e8' });
    const zs = [-.1965, -.192, ...range(-.184, .06, 20), .069, .074];
    S.loft(zs.map(z => {
      const w = Math.max(.006, width(z) * .95), h = sample(FOOT_H, z)[0];
      return range(0, TAU, 24).slice(0, -1).map(a => {
        const c = spow(Math.cos(a), .72), sn = Math.sin(a);
        const top = sn > 0 ? h * sn ** .8 : 0;
        return [midX(z) + w * c * (1 - .28 * clamp(top / .09, 0, 1)), .03 + top, z];
      });
    }), {
      side: s, skin: footSkin,
      tint: p => p[2] < -.15 ? SHOE_TRIM : p[2] > .045 ? '#5b6a63' : Math.abs(p[2] + .005) < .012 && p[1] > .045 && p[1] < .09 ? '#5b6a63' : SHOE,
    });
    S.kind = CLOTH;
    for (let i = 0; i < 5; i++) {
      const z = -.108 + i * .017, y = .03 + sample(FOOT_H, z)[0], w = .021 + i * .001;
      pipe(S, range(-1, 1, 6).map(t => [midX(z) + t * w, y + .0035 - .011 * t * t, z + (i % 2 ? .003 : -.003) * t]), .0033, 6, { side: s, skin: footSkin, tint: () => LACE });
    }

    // Рукав.
    S.kind = CLOTH;
    const armSkin = p => mix2('fore' + k, 'upper' + k, smoothstep(p[1], ELBOW - .055, ELBOW + .055));
    S.loft([.872, .8735, .876, .88, .886, .894, .902, .91, .917, .922, .927, ...range(.934, 1.4, 62), 1.412, 1.424, 1.434, 1.441, 1.445].map(y => {
      const [rx, rz] = sample(ARM, y), elbow = Math.exp(-(((y - ELBOW) / .055) ** 2)), stack = Math.exp(-(((y - .962) / .034) ** 2)), arm = smoothstep(y, 1.15, 1.2) * (1 - smoothstep(y, 1.32, 1.39));
      return ellipse([SHOULDER.x, y, 0], [rx, 0, 0], [0, 0, rz], 36).map(([x, py, z], j) => {
        const a = j / 36 * TAU, sag = Math.sin(a + 2.2), inner = .5 - .5 * Math.sin(a), ridge = (v) => 1 - 2 * Math.abs(Math.sin(v));
        // Складки: гармошка над манжетом, віяло на згині ліктя, довга діагональ на плечі.
        const w = 1 + stack * .062 * ridge(y * 98 + sag * 1.1) * (.6 + .4 * Math.cos(a * 2 + y * 60)) + elbow * .055 * ridge(y * 78 + Math.cos(a) * .9) * (.35 + inner) + arm * .02 * Math.sin(y * 62 + a * 2) + .006 * Math.sin(y * 41 + a * 3);
        return [SHOULDER.x + (x - SHOULDER.x) * w, py, z * w];
      });
    }), { side: s, skin: armSkin, tint: (p, i, j) => p[1] < .8755 ? '#1d2422' : p[1] < .926 ? (j % 2 ? RIB : HOODIE) : p[1] < .934 ? '#2c3633' : HOODIE });

    // Права кисть вивернута долонею до тіла, великий палець уперед.
    addHand(S, id, k, s); S.kind = CLOTH;
  }
  addWatch(S, id);
  return { geometry: S.build(true), bones, id };
}

/* ---------- Батіг ---------- */

const N = 22, LENGTH = 2.1, SEG = LENGTH / (N - 1), SUB = 5, SIDES = 7, RINGS = (N - 1) * SUB + 1, STEP = 1 / 120;
const GRIP = V(-.0245, -.074, 0), HANDLE_TOP = -.165;

function buildHandle() {
  const S = new Shape(), n = 16;
  const profile = [[.07, .008], [.066, .016], [.056, .0195], [.047, .0165], [.043, .0125], [.03, .0125], [-.05, .0135], [-.12, .0118], [-.15, .0105], [HANDLE_TOP, .009]];
  const zs = [.07, .067, .062, .056, .05, .045, .042, ...range(.038, -.145, 46), -.15, HANDLE_TOP];
  S.loft(zs.map(z => ellipse([GRIP.x, GRIP.y, z], [1, 0, 0], [0, 1, 0], n).map(([x, y], j) => {
    const a = j / n * TAU, braid = z < .04 && z > -.147 ? Math.sin(a * 4 + z * 210) * Math.sin(a * 4 - z * 210) : 0, r = sample(profile.slice().reverse(), z)[0] * (1 + braid * .07);
    return [GRIP.x + Math.cos(a) * r, GRIP.y + Math.sin(a) * r, z];
  })), { tint: (p, i, j) => p[2] > .041 || p[2] < -.147 ? '#1f1410' : (Math.floor(j / 2 + i / 2) + Math.floor(j / 2 - i / 2 + 99)) % 2 ? LEATHER[0] : '#43261a' });
  return S.build(false);
}

function createLash(material) {
  const p = new Float32Array(N * 3), o = new Float32Array(N * 3);
  const verts = new Float32Array(RINGS * SIDES * 3), norms = new Float32Array(RINGS * SIDES * 3), cols = new Float32Array(RINGS * SIDES * 3), idx = [];
  for (let i = 0; i < RINGS; i++) for (let j = 0; j < SIDES; j++) {
    const c = color(LEATHER[(j + (i >> 1)) % 3 ? 0 : 1]);
    cols.set([c.r, c.g, c.b], (i * SIDES + j) * 3);
    if (i < RINGS - 1) { const a = i * SIDES + j, b = i * SIDES + (j + 1) % SIDES; idx.push(a, b, a + SIDES, b, b + SIDES, a + SIDES); }
  }
  const geo = new THREE.BufferGeometry();
  const pa = new THREE.BufferAttribute(verts, 3).setUsage(THREE.DynamicDrawUsage), na = new THREE.BufferAttribute(norms, 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', pa); geo.setAttribute('normal', na); geo.setAttribute('color', new THREE.BufferAttribute(cols, 3)); geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true;

  const cosT = [], sinT = [];
  for (let j = 0; j < SIDES; j++) { cosT.push(Math.cos(j / SIDES * TAU)); sinT.push(Math.sin(j / SIDES * TAU)); }

  function reset(tip, dir) {
    for (let i = 0; i < N; i++) {
      const s = i * SEG, drop = Math.max(.01, tip.y - s), rest = Math.max(0, s - tip.y);
      p[i * 3] = o[i * 3] = tip.x + dir.x * (.05 + rest * .7);
      p[i * 3 + 1] = o[i * 3 + 1] = drop;
      p[i * 3 + 2] = o[i * 3 + 2] = tip.z + dir.z * (.05 + rest * .7);
    }
  }
  /** Один фіксований крок. guide(i, out) → сила притягання вузла до заданої кривої (0 = вільна фізика). */
  function step(tip, dir, bx, bz, guide, out) {
    for (let i = 2; i < N; i++) for (let k = 0; k < 3; k++) {
      const q = i * 3 + k, v = clamp((p[q] - o[q]) * .988, -.3, .3);
      o[q] = p[q];
      p[q] += v - (k === 1 ? 9.81 * STEP * STEP : 0);
    }
    if (guide) for (let i = 2; i < N; i++) {
      const w = guide(i, out);
      if (w > 0) { p[i * 3] += (out.x - p[i * 3]) * w; p[i * 3 + 1] += (out.y - p[i * 3 + 1]) * w; p[i * 3 + 2] += (out.z - p[i * 3 + 2]) * w; }
    }
    // Перші два вузли жорстко йдуть за руків'ям, тому батіг виходить із нього без зламу.
    for (let i = 0; i < 2; i++) {
      o[i * 3] = p[i * 3] = tip.x + dir.x * SEG * i; o[i * 3 + 1] = p[i * 3 + 1] = tip.y + dir.y * SEG * i; o[i * 3 + 2] = p[i * 3 + 2] = tip.z + dir.z * SEG * i;
    }
    for (let it = 0; it < 14; it++) {
      for (let i = 1; i < N - 1; i++) link(i, i + 1, SEG, i === 1 ? 0 : .46);
      if (it % 3 === 0) for (let i = 1; i < N - 2; i++) bend(i, i + 2, i === 1 ? 0 : .5, .25 * (1 - i / N));
    }
    for (let i = 2; i < N; i++) {
      const q = i * 3, r = .009;
      if (!guide) {
        const dx = p[q] - bx, dz = p[q + 2] - bz, d = Math.hypot(dx, dz);
        if (d < .2 && d > 1e-4 && p[q + 1] < 1.3) { p[q] = bx + dx / d * .2; p[q + 2] = bz + dz / d * .2; }
      }
      if (p[q + 1] < r) { // тертя об підлогу
        p[q + 1] = o[q + 1] = r;
        o[q] += (p[q] - o[q]) * .22; o[q + 2] += (p[q + 2] - o[q + 2]) * .22;
      }
    }
    // Ітерації лишають розтяг; прохід від руків'я гарантує довжину.
    for (let i = 1; i < N - 1; i++) link(i, i + 1, SEG * 1.03, 0, true);
  }
  function link(a, b, len, wa, onlyLong) {
    a *= 3; b *= 3;
    const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], d = Math.sqrt(x * x + y * y + z * z);
    if (d < 1e-6 || (onlyLong && d <= len)) return;
    const k = (d - len) / d, ka = k * wa, kb = k * (1 - wa);
    p[a] += x * ka; p[a + 1] += y * ka; p[a + 2] += z * ka;
    p[b] -= x * kb; p[b + 1] -= y * kb; p[b + 2] -= z * kb;
  }
  // Опір згину: лише розштовхує вузли, що склалися надто гостро.
  function bend(a, b, wa, stiff) {
    a *= 3; b *= 3;
    const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], d = Math.sqrt(x * x + y * y + z * z), len = SEG * 1.85;
    if (d < 1e-6 || d > len) return;
    const k = (d - len) / d * stiff, ka = k * wa, kb = k * (1 - wa);
    p[a] += x * ka; p[a + 1] += y * ka; p[a + 2] += z * ka;
    p[b] -= x * kb; p[b + 1] -= y * kb; p[b + 2] -= z * kb;
  }
  const calm = k => { for (let q = 0; q < N * 3; q++) o[q] = p[q] - (p[q] - o[q]) * k; };
  const healthy = () => { let s = 0; for (let q = 0; q < N * 3; q++) s += p[q]; return Number.isFinite(s) && Math.abs(s) < 1e6; };

  const cr = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  function draw() {
    let ux = 1, uy = 0, uz = 0;
    for (let i = 0; i < RINGS; i++) {
      const s = Math.min(N - 2, Math.floor(i / SUB)), t = i / SUB - s, a = Math.max(0, s - 1) * 3, b = s * 3, c = b + 3, d = Math.min(N - 1, s + 2) * 3;
      const x = cr(p[a], p[b], p[c], p[d], t), y = cr(p[a + 1], p[b + 1], p[c + 1], p[d + 1], t), z = cr(p[a + 2], p[b + 2], p[c + 2], p[d + 2], t);
      const e = .02, x2 = cr(p[a], p[b], p[c], p[d], t + e), y2 = cr(p[a + 1], p[b + 1], p[c + 1], p[d + 1], t + e), z2 = cr(p[a + 2], p[b + 2], p[c + 2], p[d + 2], t + e);
      let tx = x2 - x, ty = y2 - y, tz = z2 - z;
      const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      // Паралельне перенесення рамки: трубка не перекручується на згинах.
      let k = ux * tx + uy * ty + uz * tz; ux -= tx * k; uy -= ty * k; uz -= tz * k;
      let ul = Math.hypot(ux, uy, uz);
      if (ul < 1e-3) { ux = ty; uy = -tx; uz = 0; ul = Math.hypot(ux, uy); if (ul < 1e-3) { ux = 1; uy = uz = 0; ul = 1; } }
      ux /= ul; uy /= ul; uz /= ul;
      const wx = ty * uz - tz * uy, wy = tz * ux - tx * uz, wz = tx * uy - ty * ux;
      const f = i / (RINGS - 1), r = (.0092 - .0068 * f) * (1 + (i % 2 ? .05 : -.05));
      for (let j = 0; j < SIDES; j++) {
        const q = (i * SIDES + j) * 3, nx = ux * cosT[j] + wx * sinT[j], ny = uy * cosT[j] + wy * sinT[j], nz = uz * cosT[j] + wz * sinT[j];
        verts[q] = x + nx * r; verts[q + 1] = y + ny * r; verts[q + 2] = z + nz * r;
        norms[q] = nx; norms[q + 1] = ny; norms[q + 2] = nz;
      }
    }
    pa.needsUpdate = na.needsUpdate = true;
  }
  return { mesh, reset, step, calm, healthy, draw };
}

/* ---------- Пиво ---------- */

// Вісь пляшки йде вздовж великого пальця: шийка дивиться в −z кисті.
const HOLD = V(-.046, -.066, 0), BOTTLE_BASE = .078, BOTTLE_LEN = .232, BOTTLE_R = .0305;
const PINT = [[0, 0], [.026, 0], [.0298, .003], [.0305, .009], [.0305, .128], [.0296, .14], [.0262, .153], [.0205, .166], [.016, .178], [.0138, .192], [.0131, .214], [.0133, .2165], [.0148, .218], [.0148, .2245], [.0132, .2262], [.0128, .23], [.0102, .2305]];
const WHISKY = [[0, 0], [.027, 0], [.0305, .004], [.0308, .012], [.0308, .148], [.0298, .157], [.026, .1645], [.0195, .1695], [.0152, .174], [.0137, .181], [.0131, .2], [.0131, .214], ...PINT.slice(12)];
function createBottle(whisky = false) {
  const form = whisky ? WHISKY : PINT;
  const group = new THREE.Group(), lathe = (pts, seg = 40) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
  group.position.set(HOLD.x, HOLD.y, BOTTLE_BASE); group.rotation.x = -Math.PI / 2;
  const add = (geo, mat, order = 0) => { const q = new THREE.Mesh(geo, mat); q.frustumCulled = false; q.castShadow = !mat.transparent; q.receiveShadow = true; q.renderOrder = order; group.add(q); return q; };
  const level = { value: 0 };
  // Рідина зрізається горизонтальною площиною у світі, тому не нахиляється разом із пляшкою.
  const beer = new THREE.MeshStandardMaterial({ color: '#a8560f', emissive: '#5a2503', emissiveIntensity: .55, roughness: .25, side: THREE.DoubleSide });
  beer.onBeforeCompile = (q) => {
    q.uniforms.uLevel = level;
    q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying float vHigh;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHigh = (modelMatrix * vec4(position, 1.)).y;');
    q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHigh; uniform float uLevel;')
      .replace('#include <color_fragment>', '#include <color_fragment>\nif (vHigh > uLevel) discard; float foam = gl_FrontFacing ? smoothstep(uLevel - .0075, uLevel - .0055, vHigh) : 1.; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.93, .84, .66), foam);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= 1. - foam;');
  };
  beer.customProgramCacheKey = () => 'beer-liquid';
  add(lathe([[0, .004], ...form.slice(1, 13).map(([x, y]) => [x - .0022, Math.max(.004, y)]), [0, .2165]], 30), beer);
  const glass = add(lathe(form), new THREE.MeshStandardMaterial({ color: whisky ? '#efe6d2' : '#4a2207', roughness: .07, metalness: 0, transparent: true, opacity: whisky ? .2 : .58, envMapIntensity: 1.5, side: THREE.DoubleSide, depthWrite: false }), 2);
  glass.layers.set(1); glass.receiveShadow = false;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 384; const g = c.getContext('2d');
  g.fillStyle = '#f1e7cf'; g.fillRect(0, 0, 1024, 384); g.fillStyle = '#23372f'; g.fillRect(0, 0, 1024, 34); g.fillRect(0, 350, 1024, 34); g.fillStyle = '#d99a2b'; g.fillRect(0, 40, 1024, 7); g.fillRect(0, 337, 1024, 7);
  g.textAlign = 'center';
  for (const x of [256, 768]) { // шишка хмелю над назвою
    for (let row = 0; row < 4; row++) for (let i = 0; i <= 3 - Math.abs(row - 1); i++) { g.fillStyle = (row + i) % 2 ? '#5d7d3c' : '#769a4b'; g.beginPath(); g.ellipse(x + (i - (3 - Math.abs(row - 1)) / 2) * 24, 88 + row * 20, 16, 19, 0, 0, 7); g.fill(); }
    g.fillStyle = '#23372f'; g.font = '800 104px "Avenir Next", system-ui, sans-serif'; g.fillText('ХМІЛЬ', x, 262); g.fillStyle = '#a2571a'; g.font = '600 34px "Avenir Next", system-ui, sans-serif'; g.fillText('СВІТЛЕ 0,5 Л', x, 316);
  }
  if (whisky) { g.fillStyle = '#17130f'; g.fillRect(0, 0, 1024, 384); g.strokeStyle = '#c9a04f'; g.lineWidth = 5; for (const x of [256, 768]) { g.strokeRect(x - 236, 22, 472, 340); g.fillStyle = '#e6cf98'; g.font = '700 112px Georgia, serif'; g.fillText('ДУБ', x, 176); g.font = '600 40px Georgia, serif'; g.fillText('ВІСКІ, 12 РОКІВ', x, 246); g.fillStyle = '#c9a04f'; g.fillText('40 %', x, 316); } beer.color.set('#7d3503'); beer.emissive.set('#2e1000'); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const paper = new THREE.MeshStandardMaterial({ map: tex, roughness: .7 });
  add(new THREE.CylinderGeometry(.0309, .0309, .066, 48, 1, true).translate(0, .073, 0), paper, 3);
  add(lathe([[.0152, .1825], [.0145, .189], [.0137, .2]], 32), new THREE.MeshStandardMaterial({ color: '#d99a2b', roughness: .38, metalness: .55, side: THREE.DoubleSide }), 3);
  const teeth = 21, crown = new THREE.CylinderGeometry(.0138, .0163, .0062, teeth * 4, 1), cp = crown.attributes.position;
  for (let i = 0; i < cp.count; i++) if (cp.getY(i) < 0) { const x = cp.getX(i), z = cp.getZ(i), k = 1 + .045 * Math.cos(Math.atan2(z, x) * teeth); cp.setX(i, x * k); cp.setZ(i, z * k); }
  crown.computeVertexNormals();
  const cap = add(crown.translate(0, .2295, 0), new THREE.MeshStandardMaterial({ color: '#c9902c', roughness: .3, metalness: .8 }), 3);
  if (whisky) { cap.geometry = new THREE.CylinderGeometry(.0152, .0145, .02, 32).translate(0, .236, 0); cap.material = new THREE.MeshStandardMaterial({ color: '#221a14', roughness: .5 }); }
  const base = V(), top = V();
  return {
    group, cap,
    /** Рівень рідини 0..1 за поточним нахилом. */
    fill(v) {
      group.updateWorldMatrix(true, false); base.set(0, .004, 0).applyMatrix4(group.matrixWorld); top.set(0, 1.004, 0).applyMatrix4(group.matrixWorld);
      const lean = clamp(top.y - base.y, 0, 1), along = base.y + (top.y - base.y) * .085;
      level.value = v < .015 ? -99 : lerp(along + (v - .5) * BOTTLE_R * 1.9, base.y + v * .186 * lean, lean);
    },
  };
}

/* ---------- Сигарети ---------- */

const CIG = { r: .0039, filter: .024, paper: .06, drags: 8 }, DRAG = 2.6, LIGHT = 6;
/** Сигарета вздовж +y: фільтр від нуля, далі папір, жар і попіл. */
function createCigarette() {
  const group = new THREE.Group(), add = (geo, mat) => { const q = new THREE.Mesh(geo, mat); q.castShadow = true; q.receiveShadow = true; q.frustumCulled = false; group.add(q); return q; };
  const tube = (r) => new THREE.CylinderGeometry(r, r, 1, 18).translate(0, .5, 0), R = CIG.r;
  const filter = add(tube(R * 1.015), new THREE.MeshStandardMaterial({ color: '#c98a4b', roughness: .8 })); filter.scale.y = CIG.filter;
  const end = add(new THREE.CircleGeometry(R * .93, 18).rotateX(Math.PI / 2).translate(0, -.0002, 0), new THREE.MeshStandardMaterial({ color: '#eee4d0', roughness: 1 }));
  const band = add(tube(R * 1.03), new THREE.MeshStandardMaterial({ color: '#b8924a', roughness: .4, metalness: .5 })); band.scale.y = .0012; band.position.y = CIG.filter - .0014;
  const paper = add(tube(R), new THREE.MeshStandardMaterial({ color: '#f6f4ee', roughness: .9 })); paper.position.y = CIG.filter;
  const char = add(tube(R * 1.004), new THREE.MeshStandardMaterial({ color: '#4a3a2e', roughness: 1 })); char.scale.y = .0014;
  const hot = new THREE.MeshStandardMaterial({ color: '#2a1410', emissive: '#ff4a12', emissiveIntensity: 0, roughness: 1 }), ember = add(tube(R * .97), hot); ember.scale.y = .0022;
  const ashGeo = new THREE.CylinderGeometry(R * .72, R * .96, 1, 14, 6).translate(0, .5, 0), p = ashGeo.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = 1 + .16 * Math.sin(i * 7.3) * Math.sin(p.getY(i) * 11 + i); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  ashGeo.computeVertexNormals();
  const ash = add(ashGeo, new THREE.MeshStandardMaterial({ color: '#a9a7a2', roughness: 1 }));
  let tip = CIG.filter + CIG.paper;
  return {
    group,
    /** Сигара: товща, у коричневому листі, з паперовим кільцем. */
    style(cigar) { group.scale.set(cigar ? 2.3 : 1, cigar ? 1.3 : 1, cigar ? 2.3 : 1); paper.material.color.set(cigar ? '#5b3a20' : '#f6f4ee'); filter.material.color.set(cigar ? '#52331b' : '#c98a4b'); end.material.color.set(cigar ? '#3a2413' : '#eee4d0'); band.material.color.set(cigar ? '#b5452c' : '#b8924a'); band.scale.y = cigar ? .007 : .0012; band.position.y = cigar ? .013 : CIG.filter - .0014; },
    /** burnt 0..1, heat 0..1, grey: довжина попелу в метрах. */
    set(burnt, heat, grey) {
      const length = CIG.paper * (1 - burnt * .86), y = CIG.filter + length; paper.scale.y = length; char.visible = ember.visible = heat > .01; char.position.y = y - .0007; ember.position.y = y;
      hot.emissiveIntensity = heat * 7; ash.visible = grey > .0004; ash.scale.y = Math.max(.0004, grey); ash.position.y = y + .0018; tip = y + .002 + grey;
    },
    get tip() { return tip; },
  };
}
/** Пачка: шийка вздовж +y, лице в +z, кришка відкидається назад. */
function createPack() {
  const group = new THREE.Group(), W = .055, H = .087, D = .0215, LID = .026, c = document.createElement('canvas'); c.width = 440; c.height = 696; const g = c.getContext('2d');
  g.fillStyle = '#ece7dc'; g.fillRect(0, 0, 440, 696); g.fillStyle = '#1f4a4d'; g.fillRect(0, 0, 440, 200); g.fillStyle = '#d99a2b'; g.fillRect(0, 214, 440, 8);
  g.fillStyle = '#1f4a4d'; [60, 110, 84, 150, 96, 170, 120, 74, 134, 92].forEach((h, i) => g.fillRect(i * 44 + 3, 500 - h, 38, h));
  g.textAlign = 'center'; g.font = '700 76px "Avenir Next", system-ui, sans-serif'; g.fillText('ТЕРАСА', 220, 312);
  g.fillStyle = '#121518'; g.fillRect(0, 500, 440, 196); g.fillStyle = '#f4f3ee'; g.font = '700 54px "Avenir Next", system-ui, sans-serif'; g.fillText('КУРІННЯ', 220, 584); g.fillText('ШКОДИТЬ', 220, 650);
  const front = new THREE.CanvasTexture(c); front.colorSpace = THREE.SRGBColorSpace; front.anisotropy = 8;
  const card = (color) => new THREE.MeshStandardMaterial({ color, roughness: .55 }), cream = card('#ece7dc'), teal = card('#1f4a4d'), inside = card('#d8d2c4'), face = new THREE.MeshStandardMaterial({ map: front, roughness: .45 });
  const slab = (h, y0, side) => { // частина коробки з тим самим малюнком по висоті
    const q = new THREE.BoxGeometry(W, h, D), uv = q.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, (y0 + uv.getY(i) * h) / H);
    return new THREE.Mesh(q, [side, side, teal, inside, face, face]);
  };
  const put = (m, parent) => { m.traverse((q) => { if (q.isMesh) { q.castShadow = q.receiveShadow = true; q.frustumCulled = false; } }); parent.add(m); return m; };
  const body = put(slab(H - LID, 0, cream), group); body.position.y = (H - LID) / 2 - H / 2;
  const foil = put(new THREE.Mesh(new THREE.BoxGeometry(W - .004, .012, D - .004), new THREE.MeshStandardMaterial({ color: '#c9ccd0', roughness: .35, metalness: .7 })), group); foil.position.y = H / 2 - LID + .003;
  const row = []; for (let j = 0; j < 2; j++) for (let i = 0; i < 6; i++) { const q = put(new THREE.Mesh(new THREE.CylinderGeometry(CIG.r, CIG.r, .016, 12), card('#c98a4b')), group); q.position.set((i - 2.5) * .0083, H / 2 - LID + .013, (j - .5) * -.0085); row.push(q); }
  const lid = new THREE.Group(); lid.position.set(0, H / 2 - LID, -D / 2); group.add(lid); put(slab(LID, H - LID, teal), lid).position.set(0, LID / 2, D / 2);
  return { group, lid, taken: row[3], at: row[3].position };
}
/** Запальничка: +y угору, полум'я над соплом. */
function createLighter() {
  const group = new THREE.Group(), add = (geo, mat, y = 0, x = 0) => { const q = new THREE.Mesh(geo, mat); q.position.set(x, y, 0); q.castShadow = q.receiveShadow = true; q.frustumCulled = false; group.add(q); return q; };
  const steel = new THREE.MeshStandardMaterial({ color: '#c4c8ca', roughness: .28, metalness: .95 }), dark = new THREE.MeshStandardMaterial({ color: '#2b2f32', roughness: .5, metalness: .6 });
  add(new THREE.CylinderGeometry(.0118, .0118, .062, 28).scale(1, 1, .62), new THREE.MeshPhysicalMaterial({ color: '#c2412c', roughness: .25, clearcoat: .6 }));
  add(new THREE.CylinderGeometry(.0116, .0116, .012, 28).scale(1, 1, .6), steel, .037);
  add(new THREE.CylinderGeometry(.0042, .0042, .0085, 20).rotateX(Math.PI / 2), dark, .0445, .005); add(new THREE.BoxGeometry(.007, .003, .008), dark, .0435, -.0065);
  const drop = (r, h) => new THREE.LatheGeometry([[0, 0], [.55, .1], [1, .28], [.82, .5], [.42, .76], [.12, .94], [0, 1]].map(([x, y]) => new THREE.Vector2(x * r, y * h)), 16);
  const flame = new THREE.Group(); flame.position.set(-.001, .044, 0); group.add(flame);
  const glow = (geo, color, k, opacity) => { const q = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending })); q.layers.set(1); q.renderOrder = 4; q.frustumCulled = false; flame.add(q); };
  glow(drop(.0052, .027), '#ff8a1e', 1.5, .75); glow(drop(.0031, .017), '#ffe9b0', 2.2, .9); glow(drop(.0036, .006), '#3c74ff', 1.2, .6);
  return { group, flame, top: .044 };
}

/* ---------- Тіло ---------- */

// Пози правої кисті: зап'ясток, напрям пальців, напрям великого пальця. Ліва дзеркалить.
const pose = (p, d, f) => ({ p: V(...p), d: V(...d).normalize(), f: V(...f).normalize() });
const POSES = {
  relax: pose([.21, 1.345, -.35], [-.3, -.02, -1], [-.72, .68, 0]),
  relaxDown: pose([.29, 1.0, -.08], [-.12, -.75, -.6], [-.5, .3, -.7]),
  whip: pose([.2, 1.345, -.36], [-.16, -.22, -1], [-.12, .8, -.6]),
  whipDown: pose([.29, 1.03, -.17], [-.1, -.6, -.8], [-.1, .6, -.7]),
  // Два різновиди удару: згори через плече та збоку навскіс.
  wind0: pose([.27, 1.65, -.25], [.1, 1, .05], [.05, -.1, 1]),
  snap0: pose([.17, 1.42, -.37], [-.06, -.7, -.7], [-.03, .5, -.86]),
  after0: pose([.1, 1.2, -.36], [-.2, -.9, -.4], [-.1, -.1, -1]),
  wind1: pose([.31, 1.52, -.34], [.6, .75, .05], [.35, -.1, 1]),
  snap1: pose([.13, 1.4, -.38], [-.5, -.55, -.7], [.05, .4, -.9]),
  after1: pose([-.04, 1.25, -.33], [-.85, -.4, -.35], [-.5, -.05, -.9]),
  slapWind: pose([.37, 1.52, -.33], [.75, .5, -.45], [-.15, 1, .35]),
  slapHit: pose([.03, 1.5, -.47], [-.3, .28, -1], [-.05, 1, .1]),
  slapAfter: pose([-.2, 1.4, -.36], [-1, .05, -.4], [.1, 1, .2]),
  hold: pose([.235, 1.43, -.4], [-.12, .62, -.78], [-.9, .2, .1]),
  carry: pose([.2, 1.4, -.41], [-.06, .1, -1], [-.12, 1, .05]),
  beer: pose([.215, 1.375, -.375], [-.42, .02, -1], [-.06, 1, .08]),
  beerDown: pose([.25, 1.12, -.24], [-.3, -.1, -1], [-.05, 1, -.1]),
  cig: pose([.2, 1.365, -.365], [-.45, .3, -1], [-.45, .9, .1]),
  cigDown: pose([.24, 1.1, -.24], [-.35, -.1, -1], [-.5, .8, 0]),
  pee: pose([.088, .9, .045], [-.42, -.5, -.76], [-.4, .7, -.55]),
  gun: pose([.105, 1.44, -.46], [-.02, .02, -1], [0, 1, .02]),
  gunDown: pose([.24, 1.08, -.26], [-.05, -.5, -.85], [0, .85, -.5]),
  hidden: pose([.27, .9, .02], [0, -1, -.2], [-.3, 0, -1]),
};
const WIND = .25, CRACK = .37, FOLLOW = .5, WHIP_END = .76, SLAP_WIND = .24, SLAP_HIT = .34, SLAP_FOLLOW = .46, SLAP_END = .8, TOSS = .35, SIP = 2.2, OPEN = 1;
const CURLED = [.72, .95, .5];
// Згин фаланг і великого пальця: руків'я батога тонке, пляшка товста.
const GRIPS = { mag: { f: [.95, 1.05, .55], t: [[-.15, .25, .55], [-.08, 0, .25], [-.05, 0, .25]] }, rack: { f: [.9, 1.15, .6], t: [[-.1, .1, .5], [-.05, 0, .3], [-.05, 0, .3]] }, gun: { f: [1.25, 1.5, .9], per: [[.12, .3, .2], [1.2, 1.5, .9], [1.25, 1.5, .9], [1.28, 1.5, .9]], t: [[-.05, .3, .05], [-.05, 0, .1], [-.05, 0, .1]] }, fore: { f: [1.05, 1.2, .7], t: [[-.1, .1, .1], [-.05, 0, .15], [-.05, 0, .15]] }, support: { f: [.95, 1.15, .6], per: [[.85, 1.1, .6], [.95, 1.15, .6], [1, 1.2, .6], [1.05, 1.2, .6]], t: [[0, .2, 0], [-.04, 0, .05], [-.04, 0, .05]] }, pee: { f: [.75, 1.05, .6], t: [[-.2, .35, .75], [-.1, 0, .3], [-.1, 0, .3]] }, whip: { f: [1.28, 1.5, .85], t: [[-.1, .75, 0], [-.1, 0, .55], [-.1, 0, .7]] }, beer: { f: [.62, .95, .6], t: [[-.25, .2, 1.05], [-.1, 0, .35], [-.1, 0, .35]] },
  cig: { per: [[.16, .3, .18], [.2, .36, .22], CURLED, [.85, 1, .55]], x: [.2, .01, .02, 0], t: [[.05, 0, .35], [-.12, 0, .3], [-.1, 0, .3]] },
  pack: { f: [1.2, 1.15, .45], t: [[-.12, .1, .75], [-.1, 0, .35], [-.1, 0, .2]] },
  lighter: { f: [1.25, 1.45, .85], t: [[-.3, .3, .2], [-.15, 0, .45], [-.1, 0, .5]] } };

const SILENT = new Proxy({}, { get: () => () => {} });

export function createBody(camera, sound = SILENT, smoke = null) {
  const root = new THREE.Group(), figure = new THREE.Group();
  root.add(figure);
  const { geometry, bones, id } = buildFigure();
  for (const b of bones) if (!b.parent) figure.add(b);
  const skin = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .82, visible: false }));
  // Це викрійка: її бачить лише вивіз у Unity (export.js). У грі тіло вдягає doll.js, на тих самих кістках.
  skin.frustumCulled = false;
  figure.add(skin);
  figure.updateMatrixWorld(true);
  skin.bind(new THREE.Skeleton(bones));
  const doll = createDoll({ figure, geometry, bones, id, surface: { CLOTH, SKINNED, GLOSS, CORD: CORD_KIND } });

  // Голови гравець не бачить, але без неї тінь була б безголова. Камера всередині сфери, задні грані відсікаються.
  const head = new THREE.Mesh(new THREE.SphereGeometry(.19, 20, 14).scale(1, 1.08, .95), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  head.position.set(0, 1.63, .05); head.castShadow = true;
  figure.add(head);
  const spare = new THREE.Group(); for (let i = 0; i < 16; i++) spare.add(new THREE.Bone()); figure.add(spare); // на місці старої голови: тримає імена x146–x162 і наступні для вивозу в Unity

  const leather = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: 0 });
  const handle = new THREE.Mesh(buildHandle(), leather);
  handle.castShadow = true; handle.visible = false; handle.frustumCulled = false;
  const cig = createCigarette(), butt = createCigarette(), pack = createPack(), lighter = createLighter();
  for (const o of [cig, butt, pack, lighter]) o.group.visible = false;
  figure.add(cig.group); root.add(butt.group);
  const lash = createLash(leather);
  lash.mesh.visible = false;
  const B = name => bones[id[name]];
  B('handR').add(handle);
  const drinks = { beer: createBottle(), whisky: createBottle(true) }; let bottle = drinks.beer; for (const o of Object.values(drinks)) { o.group.visible = false; B('handR').add(o.group); } const arms = { gun: createPistol(GRIP), ak: createRifle(GRIP) }; let pistol = arms.gun, spec = GUNS.gun; for (const o of Object.values(arms)) { o.group.visible = false; B('handR').add(o.group); } let recoil = 0, reload = 0, aiming = false, ads = 0; const gunAt = new THREE.Vector3(), gunDir = new THREE.Vector3(), gunUp = new THREE.Vector3(), gunPose = pose([0, 0, 0], [0, 0, -1], [0, 1, 0]);
  // У лівій кисті: вісь речі вздовж великого пальця (−z), лице від долоні (+x).
  const upright = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, 1, 0), V(0, 0, -1), V(-1, 0, 0)));
  pack.group.position.set(.0295, -.064, -.012); pack.group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, -1, 0), V(0, 0, -1), V(1, 0, 0)));
  lighter.group.position.set(.0265, -.07, -.012); lighter.group.quaternion.copy(upright); B('handL').add(pack.group, lighter.group);
  root.add(lash.mesh);

  const strikes = [];
  const sides = [[1, 'R'], [-1, 'L']].map(([s, k], i) => ({
    s, k, i, thigh: B('thigh' + k), shin: B('shin' + k), foot: B('foot' + k), toe: B('toe' + k), upper: B('upper' + k), fore: B('fore' + k), hand: B('hand' + k),
    fingers: FINGERS.map((_, f) => [0, 1, 2].map(j => B(`f${f}${j}${k}`))), thumb: [0, 1, 2].map(i => B(`t${i}${k}`)),
    // Стопа живе у світі: поки стоїть, вона справді не ковзає.
    x: 0, z: 0, y: 0, yaw: 0, tilt: 0, fx: 0, fz: 0, fyaw: 0, ftilt: 0, t: -1, t0: 0, byTime: false,
  }));

  let ready = false, px = 0, pz = 0, yaw = 0, vx = 0, vz = 0, speed = 0, phase = 0, moving = false, twist = 0, down = 0, run = 0;
  let item = null, want = null, raise = 1, swingT = -1, swingItem = null, cooldown = 0, struck = false, variant = 1, wound = 0, thrown = 0, bank = 0, fresh = false;
  const hipQ = new THREE.Quaternion(), chestQ = new THREE.Quaternion(), chestP = V(), e = new THREE.Euler(0, 0, 0, 'YXZ');
  const a = V(), b = V(), c = V(), pole = V(), hx = V(), hy = V(), hz = V(), m = new THREE.Matrix4();
  const wrist = V(), hd = V(), hf = V(), pt = V(), dt3 = V(), ft = V();
  const tip = V(), tipDir = V(0, 1, 0), tipOld = V(), tipDirOld = V(), tipNow = V(), dirNow = V(), eye = V(), view = V(), out = V(), end = V(), away = V();

  /** Кістка дивиться вздовж dir своєю −y, а front тримає її −z. */
  function orient(bone, dir, front) {
    hy.copy(dir).negate().normalize();
    hz.copy(front).negate(); hz.addScaledVector(hy, -hz.dot(hy));
    if (hz.lengthSq() < 1e-6) hz.set(0, 0, 1).addScaledVector(hy, -hy.z);
    hz.normalize(); hx.crossVectors(hy, hz);
    bone.quaternion.setFromRotationMatrix(m.makeBasis(hx, hy, hz));
  }
  /** Двокісткова IK: повертає середній суглоб у out, ціль поза досяжністю підтягує. */
  function solve(from, target, l1, l2, bendTo, mid) {
    hd.copy(target).sub(from);
    const max = (l1 + l2) * .999, d = clamp(hd.length(), .08, max);
    hd.normalize(); target.copy(from).addScaledVector(hd, d);
    const x = (d * d + l1 * l1 - l2 * l2) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    hf.copy(bendTo).addScaledVector(hd, -bendTo.dot(hd)).normalize();
    mid.copy(from).addScaledVector(hd, x).addScaledVector(hf, h);
  }

  const homeX = (f, y) => px + Math.cos(y) * (HIP.x + .008) * f.s + Math.sin(y) * BACK;
  const homeZ = (f, y) => pz - Math.sin(y) * (HIP.x + .008) * f.s + Math.cos(y) * BACK;
  function resetFeet() {
    for (const f of sides) { f.x = homeX(f, yaw); f.z = homeZ(f, yaw); f.y = 0; f.yaw = yaw; f.tilt = 0; f.t = -1; }
    vx = vz = speed = 0; moving = false; fresh = true;
  }

  const landed = f => sound.step(null, { kind: 'player', run: moving ? run : 0, surface: f.z < -8.5 ? 'deck' : 'wood' });
  function stepFeet(dt) {
    const v = speed, hipYaw = yaw + twist;
    const stance = lerp(.62, .36, smoothstep(v, 1.2, 4.6));
    const lx = Math.cos(yaw) * vx - Math.sin(yaw) * vz, lateral = v > .05 ? Math.abs(lx) / v : 0;
    const cycle = (.75 + .42 * v) * (1 - .35 * lateral);
    const was = moving;
    moving = v > (was ? .12 : .22);
    if (moving && !was) phase = Math.abs(wrap(sides[0].yaw - hipYaw)) > Math.abs(wrap(sides[1].yaw - hipYaw)) ? 0 : .5;
    if (moving) phase = frac(phase + v * dt / cycle);
    const ux = v > .01 ? vx / v : 0, uz = v > .01 ? vz / v : 0, swing = 1 - stance;
    for (const f of sides) {
      const other = sides[1 - f.i], toe = hipYaw - f.s * .1;
      let hxw = homeX(f, hipYaw), hzw = homeZ(f, hipYaw);
      const start = (t0, byTime) => { f.fx = f.x; f.fz = f.z; f.fyaw = f.yaw; f.ftilt = f.tilt; f.t = 0; f.t0 = t0; f.byTime = byTime; };
      if (moving) {
        const ph = frac(phase + f.i * .5);
        if (ph < swing) {
          const t = ph / swing;
          if (f.t < 0 || f.byTime) start(Math.min(t, .8), false);
          f.t = clamp((t - f.t0) / (1 - f.t0), 0, 1);
          const reach = stance * cycle * .5;
          hxw += ux * reach; hzw += uz * reach;
        } else {
          if (f.t >= 0) landed(f);
          f.t = -1;
          const q = (ph - swing) / stance, fwd = -(Math.sin(hipYaw) * ux + Math.cos(hipYaw) * uz);
          f.tilt = lerp(f.tilt, smoothstep(q, .5, 1) * lerp(.35, .75, run) * Math.max(.25, fwd), 1 - Math.exp(-30 * dt));
          if (Math.hypot(f.x - hxw, f.z - hzw) > .8) { f.x = hxw; f.z = hzw; }
        }
      } else if (f.t >= 0) {
        if (!f.byTime) start(0, true);
        f.t = Math.min(1, f.t + dt / .24);
      } else {
        f.tilt *= Math.exp(-14 * dt);
        const off = Math.hypot(f.x - hxw, f.z - hzw), turn = Math.abs(wrap(f.yaw - toe));
        if (other.t < 0 && (off > .07 || turn > .45)) start(0, true);
      }
      if (f.t >= 0) {
        const k = f.t * f.t * (3 - 2 * f.t);
        f.x = lerp(f.fx, hxw, k); f.z = lerp(f.fz, hzw, k);
        f.yaw = f.fyaw + wrap(toe - f.fyaw) * k;
        f.y = Math.sin(Math.PI * Math.min(1, f.t * 1.05)) * (f.byTime ? .035 : lerp(.05, .2, run));
        f.y = Math.max(0, f.y);
        f.tilt = lerp(f.ftilt, moving ? -.22 : 0, smoothstep(f.t, .1, .8)) * (1 - smoothstep(f.t, .85, 1) * .7) + (moving ? Math.sin(Math.PI * f.t) * .5 * run : 0);
        if (f.t >= 1) { if (f.byTime) landed(f); f.t = f.byTime ? -1 : 1; f.y = 0; }
      } else f.y = 0;
    }
  }

  function placeLegs(hipY, hipZ) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    for (const f of sides) {
      const dx = f.x - px, dz = f.z - pz, lx = cy * dx - sy * dz, lz = sy * dx + cy * dz, fy = f.yaw - yaw;
      // Стопа котиться через подушечку: п'ята йде вгору, носок лишається на підлозі.
      const roll = Math.max(0, f.tilt), ct = Math.cos(f.tilt), st = Math.sin(f.tilt), py = ANKLE - .015;
      const az = roll > 0 ? BALL - BALL * ct + py * -st : 0, ay = roll > 0 ? .015 + py * ct - BALL * st : ANKLE;
      b.set(lx + Math.sin(fy) * az, f.y + ay, lz + Math.cos(fy) * az);
      a.set(HIP.x * f.s, 0, 0).applyQuaternion(hipQ); a.y += hipY; a.z += hipZ;
      pole.set(-Math.sin(fy) + .06 * f.s, 0, -Math.cos(fy));
      solve(a, b, THIGH, SHIN, pole, c);
      f.thigh.position.copy(a); f.shin.position.copy(c); f.foot.position.copy(b);
      hf.copy(pole); orient(f.thigh, a.sub(c).negate(), hf);
      hf.copy(pole); orient(f.shin, a.copy(b).sub(c), hf);
      f.foot.quaternion.setFromEuler(e.set(-f.tilt, fy, 0));
      f.toe.rotation.x = roll;
    }
  }

  const blend = (target, src, k) => { target.p.lerp(src.p, k); target.d.lerp(src.d, k).normalize(); target.f.lerp(src.f, k).normalize(); };
  let relief = 0, reliefGoal = 0; const groin = V();
  let hold = 0, sunk = 0, pitchNow = 0, carried = 0, carryWidth = .4, tossT = -1, equipped = null, beer = null, shownBeer = 1, sipT = -1, gulps = 0, openT = -1, opening = false;
  const cur = pose([0, 0, 0], [0, -1, 0], [0, 0, -1]);

  // Пляшка поступається місцем книжці й речам у двох руках, потім повертається.
  function choose() { const free = carried < .02 && hold < .02; want = smokeOn && free ? 'smoke' : beer !== null && carried < .02 && hold < .02 ? 'beer' : equipped; if (want !== item && !struck) swingT = -1; }
  const capAt = V();
  /** Кисть, що підносить шийку до рота; lean: 0 пляшка стоїть, π/2 лежить. Тримається погляду. */
  function drinkPose(lean, pitch) {
    const c = Math.cos(lean), n = Math.sin(lean), rim = BOTTLE_LEN - BOTTLE_BASE, k = clamp(pitch, -.7, .7), cp = Math.cos(k), sp = Math.sin(k);
    const y = -.078 + HOLD.y * n - rim * c, z = -.082 - HOLD.y * c - rim * n * 1; // d = (0, n, −c), f = (0, c, n)
    const turn = (v, a, b) => v.set(v.x, a * cp - b * sp, a * sp + b * cp);
    const q = SIP_POSE; q.p.x = -HOLD.x; turn(q.p, y, z); q.p.y += EYE; q.d.x = q.f.x = 0; turn(q.d, n, -c); turn(q.f, c, n); return q;
  }
  const SIP_POSE = pose([0, 0, 0], [0, 0, -1], [0, 1, 0]);

  /* Куріння. Час lightT веде всю сцену: пачка → сигарета → губи → запальничка → пальці. */
  let smokeOn = false, lightT = -1, dragT = -1, burnt = 0, drags = 0, heat = 0, ash = 0, wisp = 0, breathOut = 0, yawOff = 0, cues = 0, spentT = -1, puffs = CIG.drags;
  const span = (x, a, b) => smoothstep(x, a, b), seg = (a, b) => smoothstep(lightT, a, b);
  const X1 = V(), Y1 = V(), Z1 = V(), goal = V(), inv = new THREE.Matrix4(), rel = new THREE.Matrix4(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), UP = V(0, 1, 0);
  const handPose = pose([0, 0, 0], [0, 0, -1], [0, 1, 0]), pinchAt = V(-.05, -.095, -.045), cigAt = V(-.02, -.12, -.02), packTop = V(), packUp = V(0, 1, 0), spentV = V(), air = V(), airV = V();
  /** Вектор із простору камери в простір фігури; point додає положення очей. */
  function fromHead(v, point = false) {
    const k = clamp(pitchNow, -1.1, 1.1), cp = Math.cos(k), sp = Math.sin(k), y = v.y * cp - v.z * sp, z = v.y * sp + v.z * cp, cy = Math.cos(yawOff), sy = Math.sin(yawOff);
    v.set(v.x * cy + z * sy, y, -v.x * sy + z * cy); if (point) v.y += EYE - sunk; return v;
  }
  /** Поза кисті, у якій локальна точка at лежить у target. Ліва рахується дзеркально (s = −1). */
  function reachFor(d, back, at, target, s = 1) {
    Y1.set(d.x * s, d.y, d.z).negate().normalize(); X1.set(back.x * s, back.y, back.z); X1.addScaledVector(Y1, -X1.dot(Y1)).normalize(); Z1.crossVectors(X1, Y1);
    handPose.d.copy(Y1).negate(); handPose.f.copy(Z1).negate();
    handPose.p.set(target.x * s, target.y + sunk, target.z).addScaledVector(X1, -at.x).addScaledVector(Y1, -at.y).addScaledVector(Z1, -at.z); return handPose;
  }
  const LIPS = [0, -.076, -.088], lips = () => fromHead(goal.set(...LIPS), true), lipDir = (o) => fromHead(o.set(0, .1, -1)).normalize();
  const D2 = V(), B2 = V();
  function dragPose() { // сигарета між пальцями дивиться вперед, фільтр на губах
    const th = .46, c = Math.cos(th), n = Math.sin(th);
    D2.set(-.78 * c, .62 * c, -n); B2.set(.78 * n, -.62 * n, -c); fromHead(D2); fromHead(B2); return reachFor(D2, B2, cigAt, lips());
  }
  function smokeRight() {
    if (lightT < 0) { if (dragT >= 0) blend(cur, dragPose(), span(dragT, 0, .6) * (1 - span(dragT, 1.4, 2))); return 0; }
    const away = 1 - seg(2.5, 3), lift = seg(1.45, 1.78) * .075;
    goal.copy(packTop).addScaledVector(packUp, .012 + lift + (1 - seg(1.1, 1.38)) * .05); D2.set(-.5, -.72, -.3); B2.set(.42, .28, -.85);
    blend(cur, reachFor(D2, B2, pinchAt, goal), seg(.8, 1.32) * away);
    lips(); lipDir(airV); goal.addScaledVector(airV, .02); D2.set(-.7, .42, .1); B2.set(.35, .3, -.9); fromHead(D2); fromHead(B2);
    blend(cur, reachFor(D2, B2, pinchAt, goal), seg(1.8, 2.36) * away);
    blend(cur, dragPose(), seg(4, 4.65) * (1 - seg(4.9, 5.6)));
    return seg(.9, 1.3) * (1 - seg(2.45, 2.65));
  }
  function smokeLeft() {
    blend(cur, POSES.hidden, seg(0, .3) * (1 - seg(4.8, 5.3)));
    fromHead(goal.set(-.035, -.165, -.33), true); D2.set(.86, .12, -.5); B2.set(-.35, .1, -.93); air.set(pack.group.position.x * -1, pack.group.position.y, pack.group.position.z);
    blend(cur, reachFor(D2, B2, air, goal, -1), seg(.3, .75) * (1 - seg(1.85, 2.3)));
    lips(); lipDir(airV); goal.addScaledVector(airV, cig.tip + .001); goal.y -= .017; D2.set(.88, .1, -.38); B2.set(-.4, .1, -.9);
    air.set(-lighter.group.position.x, lighter.group.position.y, lighter.group.position.z - lighter.top);
    blend(cur, reachFor(D2, B2, air, goal, -1), seg(2.35, 2.9) * (1 - seg(4.4, 4.8)));
  }
  /** Де сигарета зараз: у пачці, у щипку, на губах чи між пальцями. Кути й точки в просторі фігури. */
  function placeCigarette() {
    const R = sides[0], L = sides[1]; R.hand.updateWorldMatrix(true, true); L.hand.updateWorldMatrix(true, true); inv.copy(figure.matrixWorld).invert();
    rel.multiplyMatrices(inv, pack.group.matrixWorld); packTop.copy(pack.at); packTop.y += .008; packTop.applyMatrix4(rel); packUp.set(0, 1, 0).transformDirection(rel);
    X1.set(-.003, -.017, 0).applyMatrix4(R.fingers[0][2].matrixWorld); Y1.set(THUMB_TIP[0] - THUMB[2][0], (THUMB_TIP[1] - THUMB[2][1]) * .8, THUMB_TIP[2] - THUMB[2][2]).applyMatrix4(R.thumb[2].matrixWorld);
    const pin = X1.lerp(Y1, .5).applyMatrix4(inv); air.copy(pin).sub(R.hand.position).applyQuaternion(Q1.copy(R.hand.quaternion).invert()); if (lightT > .8 && lightT < 2.6) pinchAt.lerp(air, .5);
    // Між вказівним і середнім: вісь упоперек пальців, тліючий кінець з тильного боку.
    rel.multiplyMatrices(inv, R.fingers[0][1].matrixWorld); const from = Y1.set(-.0195, -.009, .0122).applyMatrix4(rel), axis = Z1.set(1, 0, 0).transformDirection(rel);
    cigAt.copy(from).sub(R.hand.position).applyQuaternion(Q1.copy(R.hand.quaternion).invert());
    const at = cig.group.position, q = cig.group.quaternion; Q1.setFromUnitVectors(UP, axis);
    if (lightT < 0) { at.copy(from); q.copy(Q1); return; }
    const lip = lips(), forward = lipDir(airV);
    q.setFromUnitVectors(UP, air.copy(packUp).negate()).slerp(Q2.setFromUnitVectors(UP, forward), seg(1.7, 2.3));
    air.set(0, .012 + .008 * seg(1.8, 2.3), 0).applyQuaternion(q); at.copy(pin).sub(air).lerp(lip, seg(2.3, 2.42)); const k = seg(4.62, 4.74); at.lerp(from, k); q.slerp(Q1, k);
  }
  function exhale(dt, power) {
    breathOut += dt * 13 * power; const c = figure.matrixWorld;
    while (breathOut > 1) { breathOut--; air.copy(eye); air.y -= .07; air.addScaledVector(view, .1); airV.copy(view).multiplyScalar(.75 + Math.random() * .5); airV.x += (Math.random() - .5) * .22 + vx * .8; airV.y += (Math.random() - .5) * .16 - .06; airV.z += (Math.random() - .5) * .22 + vz * .8; smoke?.puff(air, airV, .3 + Math.random() * .22, 2 + Math.random() * 1.2, .26); }
  }
  const CUES = [[.85, () => sound.pack?.(null)], [3, () => sound.lighter?.(null)], [3.35, () => sound.inhale?.(null)], [5.1, () => sound.exhale?.(null)]];
  function smokeTime(dt, yawNow) {
    yawOff = wrap(yawNow - yaw); const here = item === 'smoke' && want === 'smoke';
    if (!here) { // перервали: незапалену починаємо з пачки, запалена просто повертається в пальці
      if (lightT >= 0) { if (lightT > 3.6) { lightT = -1; heat = Math.max(heat, .35); } else { lightT = 0; cues = 0; } }
      dragT = -1; return;
    }
    if (lightT >= 0) {
      lightT += dt; while (cues < CUES.length && lightT >= CUES[cues][0]) CUES[cues++][1]();
      heat = lightT < 3.35 ? 0 : lerp(.35, 1, span(lightT, 3.35, 3.7) * (1 - span(lightT, 4.2, 4.6))); burnt = .04 * span(lightT, 3.35, 4.2); ash = 0;
      if (lightT > 5.1 && lightT < 5.8) exhale(dt, .8); if (lightT >= LIGHT) lightT = -1;
    } else if (dragT >= 0) {
      const t0 = dragT; dragT += dt; const cue = (t) => t0 < t && dragT >= t, pull = span(dragT, .62, .85) * (1 - span(dragT, 1.25, 1.5)); heat = .35 + pull * .9;
      if (cue(.62)) sound.inhale?.(null); if (cue(1.75)) sound.exhale?.(null);
      const goalBurn = .04 + .96 * (drags + span(dragT, .62, 1.35)) / puffs, more = Math.max(0, goalBurn - burnt); burnt += more; ash = Math.min(.0085, ash + more * CIG.paper * .75);
      if (dragT > 1.75 && dragT < 2.45) exhale(dt, 1);
      if (dragT >= DRAG) { dragT = -1; if (drags % 2) ash = .001; if (++drags >= puffs) flick(); }
    } else heat = .3 + .06 * Math.sin(performance.now() / 700);
  }
  /** Недопалок летить уперед, падає й дотліває на підлозі. */
  function flick() {
    if (lightT < 0 || lightT > 2.4) {
      if (cig.group.visible) {
        cig.group.updateWorldMatrix(true, false); cig.group.matrixWorld.decompose(butt.group.position, butt.group.quaternion, X1); butt.set(burnt, heat, 0); butt.group.visible = true; spentT = 0;
        spentV.copy(away).multiplyScalar(1.7).setY(1.1); spentV.x += vx; spentV.z += vz;
      }
    }
    smokeOn = false; lightT = dragT = -1; choose();
  }
  function smokeDraw(dt, time) {
    const on = item === 'smoke', stage = lightT; pack.group.visible = on && stage >= .28 && stage < 2.3; lighter.group.visible = on && stage >= 2.3 && stage < 4.82;
    cig.group.visible = on && smokeOn && (stage < 0 || stage >= 1.4); pack.taken.visible = stage < 1.4; pack.lid.rotation.x = -2.1 * seg(.85, 1.08) * (1 - seg(1.9, 2.1));
    const burn = stage > 3.04 && stage < 4.36; lighter.flame.visible = burn;
    if (burn) { const k = span(stage, 3.04, 3.14) * (1 - span(stage, 4.28, 4.36)), w = Math.sin(time * 31) * .07 + Math.sin(time * 47 + 1) * .05; lighter.flame.scale.set(.95 + w, k * (1 + w * 1.6), .95 - w); lighter.flame.rotation.set(Math.sin(time * 9) * .07, 0, Math.sin(time * 13) * .08 - .05); }
    if (on) placeCigarette();
    if (cig.group.visible) {
      cig.set(burnt, heat, ash);
      if (heat > .1 && (wisp += dt * (9 + speed * 3)) > 1) {
        wisp %= 1; cig.group.updateWorldMatrix(true, false); air.set(0, cig.tip, 0).applyMatrix4(cig.group.matrixWorld); smoke?.puff(air, airV.set((Math.random() - .5) * .03 + vx * .25, .13, (Math.random() - .5) * .03 + vz * .25), .06 + Math.random() * .04, 1.7, .2);
      }
    }
    if (spentT >= 0) {
      spentT += dt; const o = butt.group; spentV.y -= 9.8 * dt; o.position.addScaledVector(spentV, dt);
      if (o.position.y < CIG.r) { o.position.y = CIG.r; if (Math.abs(spentV.y) > .5) { spentV.y *= -.3; spentV.x *= .5; spentV.z *= .5; } else { spentV.y = 0; spentV.multiplyScalar(Math.exp(-6 * dt)); X1.set(0, 1, 0).applyQuaternion(o.quaternion).setY(0).normalize(); o.quaternion.slerp(Q1.setFromUnitVectors(UP, X1), 1 - Math.exp(-14 * dt)); } }
      else o.rotateX(dt * 11 * (spentT < 1 ? 1 : 0));
      butt.set(burnt, .3 * (1 - span(spentT, 3, 7)), 0); if (spentT > 30) { spentT = -1; o.visible = false; }
    }
  }

  // ---------- зброя ----------
  // Усе рахується в просторі погляду. Права рука веде зброю, ліва прив'язана до точок на самій зброї, тому не відривається.
  const spring = () => ({ x: 0, v: 0 }), kickBack = spring(), kickUp = spring(), kickRoll = spring(), kickSide = spring(), settle = spring();
  const pull = (s, k, c, dt) => { for (let i = 0, h = dt / 3; i < 3; i++) { s.v += (-k * s.x - c * s.v) * h; s.x += s.v * h; } };
  const gF = new THREE.Vector3(), gU = new THREE.Vector3(), gX = new THREE.Vector3(), gP = new THREE.Vector3(), key = { p: [0, 0, 0], d: [0, 0, 0], t: [0, 0, 0] }, lay = { hold: 1, mag: 0, rack: 0 };
  let lagX = 0, lagY = 0, wasYaw = null, wasPitch = 0, near = 0, nearTo = 0, strafe = 0, squeeze = 0;
  function gunFeel(dt, look, tilt) {
    pull(kickBack, 330, 23, dt); pull(kickUp, 260, 21, dt); pull(kickRoll, 210, 15, dt); pull(kickSide, 210, 17, dt); pull(settle, 170, 14, dt);
    if (wasYaw !== null && dt > 0) { lagX = clamp(lagX + wrap(look - wasYaw), -.16, .16); lagY = clamp(lagY + tilt - wasPitch, -.12, .12); } wasYaw = look; wasPitch = tilt; const k = Math.exp(-10 * dt); lagX *= k; lagY *= k;
    near = lerp(near, nearTo, 1 - Math.exp(-11 * dt)); strafe = lerp(strafe, clamp((Math.cos(yaw) * vx - Math.sin(yaw) * vz) / 3, -1, 1), 1 - Math.exp(-7 * dt)); squeeze = Math.max(aiming ? .75 : 0, squeeze * Math.exp(-3.5 * dt));
  }
  function gunFrame(time) {
    const t = reload > 0 ? 1 - reload : -1, busy = t < 0 ? 0 : smoothstep(t, 0, .12) * (1 - smoothstep(t, .88, 1)), chamber = t < 0 || !pistol.empty ? 0 : smoothstep(t, .6, .7) * (1 - smoothstep(t, .88, .96)), feed = busy * (1 - chamber), long = !!spec.auto;
    const free = 1 - ads * .86, stride = smoothstep(speed, .1, 1.4), low = run * smoothstep(speed, .5, 2.5) * (1 - ads) * (1 - busy), arc = Math.sin(ads * Math.PI), wall = near * (1 - low * .6), enter = 1 - smoothstep(raise, 0, 1);
    // Крок малює вісімку, дихання повільно підіймає ствол, ривок погляду лишає зброю позаду.
    const bobX = Math.sin(phase * TAU) * .0095 * stride * free * (1 + run * .9), bobY = -Math.abs(Math.cos(phase * TAU)) * .011 * stride * free * (1 + run * .8), air = Math.sin(time * 1.35) * free, tremble = Math.sin(time * 7.3) * Math.sin(time * 2.9) * free;
    const seat = t < 0 ? 0 : smoothstep(t, .54, .57) * (1 - smoothstep(t, .57, .66)); // долоня забиває магазин
    gP.set(lerp(spec.hip[0], .0245, ads) + bobX + kickSide.x * .3 - lagX * .11 * free + arc * .012 - low * (long ? .03 : .02) - feed * (long ? .02 : .035) + strafe * .006 * free,
      lerp(spec.hip[1], -spec.sight, ads) + bobY + air * .0026 + kickUp.x * .035 - lagY * .07 * free - arc * .014 - low * (long ? .02 : .06) + feed * (long ? .035 : .06) + seat * .012 - wall * .03 - enter * .1,
      lerp(spec.hip[2], spec.ads, ads) + kickBack.x + feed * .075 + chamber * .05 + wall * (long ? .13 : .1) + low * .04);
    const up = kickUp.x * lerp(1, .5, ads) + air * .006 + tremble * .0016 - lagY * .5 * free - low * (long ? .3 : .75) + feed * (long ? .2 : .34) + chamber * .1 + wall * .95 - enter * .5 + settle.x;
    const turn = -.02 * (1 - ads) - lagX * .55 * free + kickSide.x - low * (long ? .85 : .3) - feed * (long ? .06 : .16) + chamber * .1 - wall * .2 + bobX * .8;
    const roll = kickRoll.x - .035 * (1 - ads) - arc * .09 - strafe * .06 * free + lagX * .4 * free + feed * (long ? .42 : -.3) - chamber * (long ? .5 : .32) - low * (long ? .35 : .1) - wall * .15;
    gF.set(turn, up, -1).normalize(); gU.set(0, 1, 0).applyAxisAngle(gF, roll); gX.crossVectors(gF, gU).normalize(); gU.crossVectors(gX, gF);
    // Ліва: цівка → пояс → магазин → затвор → цівка.
    const L = pistol.left, belt = t < 0 ? 0 : smoothstep(t, .07, .22) * (1 - smoothstep(t, .27, .4)), take = t < 0 ? 0 : smoothstep(t, .2, .3) * (1 - smoothstep(t, .61, .71)); lay.rack = pistol.empty && t > 0 ? smoothstep(t, .61, .71) * (1 - smoothstep(t, .87, .98)) : 0; lay.mag = take; lay.hold = Math.max(0, 1 - Math.max(take, belt) - lay.rack);
    const sum = lay.hold + lay.mag + lay.rack, way = pistol.mag.position, slip = pistol.rack; for (let i = 0; i < 3; i++) { key.p[i] = (L.hold[i] * lay.hold + (L.mag[i] + (i === 1 ? -way.y : i === 2 ? -way.z : 0)) * lay.mag + (L.rack[i] + (i === 1 ? pistol.rackWay * slip : 0)) * lay.rack) / sum; key.d[i] = (L.hold[3][i] * lay.hold + L.mag[3][i] * lay.mag + L.rack[3][i] * lay.rack) / sum; key.t[i] = (L.hold[4][i] * lay.hold + L.mag[4][i] * lay.mag + L.rack[4][i] * lay.rack) / sum; }
    key.p[1] -= belt * .12; key.p[2] -= belt * .16; key.p[0] -= belt * .06; lay.hold /= sum; lay.mag /= sum; lay.rack /= sum;
  }
  const onGun = (v, [x, f, u]) => v.set(0, 0, 0).addScaledVector(gX, x).addScaledVector(gF, f).addScaledVector(gU, u);
  function holdGun(right) {
    if (right) { gunAt.copy(gP); gunDir.copy(gF); gunUp.copy(gU); }
    else { onGun(gunAt, [key.p[0] - .0245, key.p[1] + .074, key.p[2] - .012 + pistol.lift]).add(gP); onGun(gunDir, key.d).normalize(); onGun(gunUp, key.t); }
    fromHead(gunAt, true); fromHead(gunDir); fromHead(gunUp); const s = right ? 1 : -1; gunPose.p.set(gunAt.x * s, gunAt.y + sunk, gunAt.z); gunPose.d.set(gunDir.x * s, gunDir.y, gunDir.z); gunPose.f.set(gunUp.x * s, gunUp.y, gunUp.z);
  }

  // Хвати змішуються плавно: пальці не перестрибують між цівкою, магазином і затвором.
  const mixed = { per: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]], t: [[0, 0, 0], [0, 0, 0], [0, 0, 0]] }, drawn = { f: GRIPS.gun.f, per: GRIPS.gun.per.map((r) => [...r]), t: GRIPS.gun.t };
  function braced() { const a = GRIPS[spec.auto ? 'fore' : 'support'], b = GRIPS.mag, c = GRIPS.rack; for (let n = 0; n < 4; n++) for (let j = 0; j < 3; j++) mixed.per[n][j] = (a.per?.[n] ?? a.f)[j] * lay.hold + b.f[j] * lay.mag + c.f[j] * lay.rack; for (let n = 0; n < 3; n++) for (let j = 0; j < 3; j++) mixed.t[n][j] = a.t[n][j] * lay.hold + b.t[n][j] * lay.mag + c.t[n][j] * lay.rack; return mixed; }
  /** Вказівний лежить уздовж рамки, на гачок лягає лише перед пострілом. */
  function trigger() { const k = Math.min(1, squeeze) * (reload > 0 ? 0 : 1), a = GRIPS.gun.per[0], b = [.42, .82, .5]; for (let j = 0; j < 3; j++) drawn.per[0][j] = lerp(a[j], b[j], k); return drawn; }
  function placeArms(time, dt) {
    const walk = Math.sin(phase * TAU + .6) * smoothstep(speed, .1, 1.2), breath = Math.sin(time * 1.5);
    for (const f of sides) {
      const right = f.s > 0, whip = right && item === 'whip', pint = right && item === 'beer', gun = right && !!GUNS[item], base = whip ? 'whip' : gun ? 'gun' : pint ? 'beer' : 'relax', smoking = item === 'smoke', fag = right && smoking ? (lightT < 0 ? 1 : seg(3.7, 4.2)) : 0;
      cur.p.copy(POSES[base].p); cur.d.copy(POSES[base].d); cur.f.copy(POSES[base].f);
      blend(cur, POSES[base + 'Down'], down);
      if (fag) { blend(cur, POSES.cig, fag); blend(cur, POSES.cigDown, fag * down); }
      const amp = (whip || pint || gun || smoking ? .5 : 1) * lerp(.035, .075, run), w = walk * -f.s;
      cur.p.z -= w * amp; cur.p.y += Math.abs(w) * amp * .35 + breath * .003 + Math.sin(phase * 2 * TAU) * .008 * smoothstep(speed, .1, 1.5);
      cur.p.x += Math.sin(time * .7 + f.i * 2) * .002 - Math.abs(w) * amp * .2;
      let open = 0;
      if (right && swingT >= 0) {
        if (swingItem === 'whip') {
          const rest = smoothstep(swingT, FOLLOW - .02, WHIP_END), hold = 1 - rest;
          blend(cur, POSES['wind' + variant], smoothstep(swingT, 0, WIND * .92) * (thrown < 1 ? 1 : 0));
          blend(cur, POSES['snap' + variant], thrown * hold);
          blend(cur, POSES['after' + variant], smoothstep(swingT, CRACK, FOLLOW) * .75 * hold);
          cur.p.y += view.y * .25 * thrown * hold;
        } else {
          const hold = 1 - smoothstep(swingT, SLAP_FOLLOW, SLAP_END), fling = clamp((swingT - SLAP_WIND) / (SLAP_HIT - SLAP_WIND), 0, 1) ** 2;
          open = smoothstep(swingT, 0, SLAP_WIND) * hold;
          blend(cur, POSES.slapWind, smoothstep(swingT, 0, SLAP_WIND) * (fling < 1 ? 1 : 0));
          blend(cur, POSES.slapHit, fling * hold);
          blend(cur, POSES.slapAfter, smoothstep(swingT, SLAP_HIT, SLAP_FOLLOW) * .85 * hold);
          cur.p.y += view.y * .3 * fling * hold;
        }
      }
      if (!right) { cur.p.z += (thrown * .09 - wound * .06); cur.p.y -= thrown * .03; }
      if (!!GUNS[item]) { if (right) gunFrame(time); holdGun(right); blend(cur, gunPose, right ? 1 : raise * (1 - carried)); }
      blend(cur, POSES.hold, hold);
      // Дві руки тримають річ перед грудьми; кидок: короткий замах до себе й поштовх уперед.
      const thrust = tossT < 0 ? 0 : smoothstep(tossT, .1, .18) * (1 - smoothstep(tossT, .22, TOSS)), back = tossT < 0 ? 0 : smoothstep(tossT, 0, .09) * (1 - smoothstep(tossT, .1, .16));
      const both = Math.max(carried, tossT < 0 ? 0 : 1 - smoothstep(tossT, .2, TOSS));
      if (both > 0) {
        blend(cur, POSES.carry, both); const x = carryWidth / 2 + .012 + thrust * .03;
        cur.p.x += (x - cur.p.x) * both; cur.p.y += (view.y * .3 + thrust * .1 - back * .03) * both; cur.p.z += (Math.max(0, Math.abs(view.y) - .3) * .12 + back * .13 - thrust * .06) * both;
        cur.d.y += view.y * .6 * both + thrust * .5; cur.d.normalize(); open = Math.max(open, both * .55 + thrust * .4);
      }
      if (right) blend(cur, POSES.hidden, 1 - raise * raise * (3 - 2 * raise));

      // Біля пісуара: вільна права лишається з сигаретою чи пивом, ліва тримає.
      const holds = relief > .001 && !(right && (pint || smoking || whip || gun)); if (holds) { blend(cur, POSES.pee, relief); if (!right) { cur.p.z -= .02 * relief; cur.p.y -= .022 * relief; } cur.p.y += Math.sin(time * 1.5 + f.i) * .002; }
      let pinch = 0;
      if (smoking) { if (right) pinch = smokeRight(); else if (lightT >= 0) smokeLeft(); }
      if (pint && sipT >= 0) {
        const near = smoothstep(sipT, 0, .55) * (1 - smoothstep(sipT, 1.6, SIP)), lean = .55 + (1.12 + (1 - shownBeer) * .35) * smoothstep(sipT, .4, .78) * (1 - smoothstep(sipT, 1.45, 1.8)) + .1 * smoothstep(sipT, .9, 1.4) * (1 - smoothstep(sipT, 1.45, 1.6));
        blend(cur, drinkPose(lean, pitchNow), near);
      }
      if (pint && openT >= 0) cur.p.x -= .05 * smoothstep(openT, 0, .3) * (1 - smoothstep(openT, .7, OPEN));
      if (!right && openT >= 0) { // ліва лягає на кришку, крутить і забирає її
        const near = smoothstep(openT, .05, .35) * (1 - smoothstep(openT, .68, OPEN)), twist = -.55 + 1.2 * smoothstep(openT, .36, .62), off = smoothstep(openT, .6, .72);
        const q = SIP_POSE; q.p.set(-(capAt.x - .098), capAt.y + sunk + .066 + off * .05, capAt.z + .046); q.d.set(-.84, -.3, -.42).normalize(); q.f.set(-Math.sin(twist) * .6, -.1, 1).normalize();
        blend(cur, q, near); pinch = near;
      }
      a.set(SHOULDER.x * f.s, SHOULDER.y - CHEST_Y, 0).applyQuaternion(chestQ).add(chestP);
      wrist.set(cur.p.x * f.s, cur.p.y - sunk, cur.p.z);
      pole.set(.32 * f.s, -1, .2);
      solve(a, wrist, UPPER, FORE, pole, c);
      f.upper.position.copy(a); f.fore.position.copy(c); f.hand.position.copy(wrist);
      dt3.copy(wrist).sub(c).normalize();
      pt.set(cur.d.x * f.s, cur.d.y, cur.d.z); ft.set(cur.f.x * f.s, cur.f.y, cur.f.z);
      orient(f.hand, pt, ft);
      // Передпліччя бере частину скруту кисті, інакше манжет перекручується «цукеркою».
      a.copy(c).sub(f.upper.position).normalize(); hf.set(0, 1, -.35); orient(f.upper, a, hf);
      hf.set(0, 1, -.35).lerp(ft, .5); orient(f.fore, dt3, hf);

      const g = whip || gun ? 1 - both : pint ? 1 : 0, left = !right && smoking && lightT >= 0, gripPee = holds && !left, brace = !right && !!GUNS[item], shape = brace ? braced() : gun && !both ? trigger() : GRIPS[gripPee ? 'pee' : fag ? 'cig' : left ? lightT < 2.3 ? 'pack' : 'lighter' : pint ? 'beer' : gun ? 'gun' : 'whip'];
      const grip = brace ? raise * (1 - carried) : gripPee ? relief : right ? fag || g : left ? seg(.12, .3) * (1 - seg(4.75, 5)) : 0;
      f.fingers.forEach((chain, n) => {
        const soft = .3 + n * .085 + Math.sin(time * .9 + n + f.i) * .015, stretch = Math.min(1, open) * .8;
        chain[0].rotation.z = -f.s * lerp(soft * (1 - stretch) + pinch * .55, (shape.per?.[n] ?? shape.f)[0], grip);
        chain[1].rotation.z = -f.s * lerp((soft + .2) * (1 - stretch) + pinch * .4, (shape.per?.[n] ?? shape.f)[1], grip);
        chain[2].rotation.z = -f.s * lerp((soft - .06) * (1 - stretch) + pinch * .2, (shape.per?.[n] ?? shape.f)[2], grip);
        chain[0].rotation.x = lerp((1.5 - n) * (.05 + open * .08), shape.x?.[n] ?? 0, grip);
      });
      f.thumb.forEach((t, n) => { const [x, y, z] = [[.1, 0, pinch * .5], [-.12, 0, .08 + pinch * .25], [-.1, 0, .1 + pinch * .2]][n], to = shape.t[n]; t.rotation.set(lerp(x, to[0], grip), f.s * lerp(y, to[1], grip), -f.s * lerp(z, to[2], grip)); });
      if (pint) capAt.set(HOLD.x, HOLD.y, BOTTLE_BASE - BOTTLE_LEN).applyQuaternion(f.hand.quaternion).add(f.hand.position);
    }
  }

  function readTip() {
    const h = sides[0].hand, cy = Math.cos(yaw), sy = Math.sin(yaw);
    a.set(GRIP.x, GRIP.y, HANDLE_TOP + .004).applyQuaternion(h.quaternion).add(h.position);
    tip.set(px + cy * a.x + sy * a.z, a.y, pz - sy * a.x + cy * a.z);
    a.set(0, 0, -1).applyQuaternion(h.quaternion);
    tipDir.set(cy * a.x + sy * a.z, a.y, -sy * a.x + cy * a.z);
  }

  // Удар веде задана крива: петля котиться вперед по лінії до цілі. Чиста фізика тут не дає повторюваної довжини.
  let guideT = 0;
  function guide(i, o) {
    const s = i / (N - 1), cy = Math.cos(yaw), sy = Math.sin(yaw), side = variant ? .75 : .3;
    if (guideT < WIND) {
      o.copy(tipNow).addScaledVector(away, -s * LENGTH * .72);
      o.x += cy * side * s; o.z -= sy * side * s;
      o.y += (variant ? .1 : .25) * Math.sin(s * Math.PI) - .5 * s * s;
      return .16 * smoothstep(guideT, .03, WIND);
    }
    // Плавне зрушення, далі хвиля прискорюється до кінчика: звідси й хлопок.
    const q = clamp((guideT - WIND) / (CRACK - .012 - WIND), 0, 1), u = q ** 1.35, k = Math.min(s, u), over = Math.max(0, s - u) * LENGTH;
    o.lerpVectors(tipNow, end, k);
    const loop = Math.sin(k * Math.PI) * .05 + .28 * (1 - Math.exp(-over / .11)), lateral = loop * (variant ? 1 : .15);
    o.y += loop * (variant ? .45 : 1); o.x += cy * lateral; o.z -= sy * lateral;
    o.addScaledVector(away, -over * .85);
    return guideT < CRACK + .02 ? .65 : .65 * (1 - smoothstep(guideT, CRACK + .02, FOLLOW));
  }

  function strike() {
    struck = true;
    const points = [], dir = view.clone();
    if (swingItem === 'whip') {
      sound.crack();
      out.copy(eye).addScaledVector(view, 2.8);
      const near = clamp((tip.x - eye.x) * view.x + (tip.y - eye.y) * view.y + (tip.z - eye.z) * view.z, 0, .78);
      for (let d = .8; d < 2.85; d += .4) points.push(new THREE.Vector3().lerpVectors(tip, out, (d - near) / (2.8 - near)));
    } else {
      for (const d of [.5, .8, 1.1, 1.4]) points.push(V(eye.x, eye.y - .16 * (1 - d / 1.1), eye.z).addScaledVector(view, d));
    }
    for (const cb of strikes) cb({ points, dir, kind: swingItem === 'whip' ? 'whip' : 'slap' });
  }

  function update(dt, time, s) {
    dt = clamp(Number.isFinite(dt) ? dt : 0, 0, .1);
    if (![s.x, s.z, s.yaw, s.pitch].every(Number.isFinite)) return;
    const jump = !ready || Math.hypot(s.x - px, s.z - pz) > 2;
    const dx = jump ? 0 : s.x - px, dz = jump ? 0 : s.z - pz;
    px = s.x; pz = s.z;
    if (jump) { yaw = s.yaw; resetFeet(); ready = true; }

    yaw = s.yaw - clamp(wrap(s.yaw - yaw) * Math.exp(-13 * dt), -.3, .3);
    if (dt > 0) { const k = 1 - Math.exp(-16 * dt); vx += (dx / dt - vx) * k; vz += (dz / dt - vz) * k; }
    speed = Math.min(6, Math.hypot(vx, vz));
    run = smoothstep(speed, 1.6, 4.6);
    down = lerp(down, smoothstep(-s.pitch, .3, .95), 1 - Math.exp(-10 * dt));

    // Вбік: таз довертається за рухом, тому ноги менше схрещуються.
    let ang = speed > .3 ? Math.atan2(-(Math.cos(yaw) * vx - Math.sin(yaw) * vz), -(Math.sin(yaw) * vx + Math.cos(yaw) * vz)) : 0;
    if (Math.abs(ang) > Math.PI / 2 + .1) ang -= Math.sign(ang) * Math.PI;
    twist = lerp(twist, clamp(ang * .5, -.7, .7), 1 - Math.exp(-9 * dt));

    eye.set(px, camera.position.y || EYE, pz);
    view.set(-Math.sin(s.yaw) * Math.cos(s.pitch), Math.sin(s.pitch), -Math.cos(s.yaw) * Math.cos(s.pitch));
    away.set(view.x, 0, view.z).normalize();

    choose(); pitchNow = s.pitch;
    if (item !== 'beer' || want !== 'beer') { if (sipT >= 0) sipT = -1; if (openT >= 0) { openT = -1; opening = true; } }
    if (opening && item === 'beer' && raise >= .95) { opening = false; openT = 0; }
    if (openT >= 0) { openT += dt; if (openT > .64) bottle.cap.visible = false; if (openT >= OPEN) openT = -1; }
    if (sipT >= 0) {
      sipT += dt; if (gulps < 2 && sipT >= [.8, 1.18][gulps]) { gulps++; sound.gulp(null); }
      if (sipT >= SIP) sipT = -1;
    }
    recoil *= Math.exp(-11 * dt); if (reload > 0) reload = Math.max(0, reload - dt / spec.reload); ads += ((aiming && !!GUNS[item] && reload <= 0 ? 1 : 0) - ads) * (1 - Math.exp(-14 * dt)); pistol.update(dt, recoil, reload > 0 ? 1 - reload : -1); gunFeel(dt, s.yaw, s.pitch);
    cooldown = Math.max(0, cooldown - dt); if (tossT >= 0 && (tossT += dt) >= TOSS) tossT = -1;
    if (item !== want) {
      raise = Math.max(0, raise - dt / .16);
      if (raise === 0) { item = want; handle.visible = lash.mesh.visible = item === 'whip'; for (const o of Object.values(drinks)) o.group.visible = item === 'beer' && o === bottle; if (GUNS[item]) { pistol = arms[item]; spec = GUNS[item]; } for (const o of Object.values(arms)) o.group.visible = !!GUNS[item] && o === pistol; fresh = true; }
    } else raise = Math.min(1, raise + dt / (GUNS[item]?.draw ?? .22));

    const t0 = swingT;
    if (swingT >= 0) swingT += dt;

    stepFeet(dt);
    figure.position.set(px, 0, pz); figure.rotation.y = yaw;
    const amount = smoothstep(speed, .1, 1.4), bob = Math.cos(phase * 2 * TAU) * lerp(.008, .022, run) * amount;
    const drop = clamp(EYE - eye.y, 0, .8); sunk = drop;
    const hipY = HIP.y - drop * .86 - .008 - amount * .02 - run * .045 + bob, hipZ = lerp(BACK + down * .1, BACK + .02, relief) + drop * .22; groin.set(0, hipY - .035, hipZ - .085);
    hipQ.setFromEuler(e.set(0, twist + Math.sin(phase * TAU) * .09 * amount, Math.sin(phase * TAU) * .025 * amount));
    const bones0 = B('hips'); bones0.quaternion.copy(hipQ); bones0.position.set(0, hipY + .05, hipZ);
    placeLegs(hipY, hipZ);

    wound = thrown = 0;
    let hit = 0, kick = 0;
    if (swingT >= 0 && swingItem === 'whip') {
      const rest = 1 - smoothstep(swingT, FOLLOW, WHIP_END);
      thrown = clamp((swingT - WIND) / (CRACK - WIND), 0, 1) ** 2;
      wound = smoothstep(swingT, 0, WIND) * (1 - thrown);
      hit = thrown * rest * (variant ? 1.3 : 1) - wound * (variant ? 1.3 : .8);
      kick = thrown * rest - wound * .7;
    } else if (swingT >= 0) hit = -.9 * smoothstep(swingT, 0, SLAP_WIND) * (1 - smoothstep(swingT, SLAP_WIND, SLAP_HIT)) + 1.3 * smoothstep(swingT, SLAP_WIND, SLAP_HIT) * (1 - smoothstep(swingT, SLAP_FOLLOW, SLAP_END));
    chestQ.setFromEuler(e.set(-.05 * run - .03 * amount - kick * .1, twist * .15 - Math.sin(phase * TAU) * .06 * amount + hit * .22, 0));
    chestP.set(0, hipY + CHEST_Y - HIP.y + Math.sin(time * 1.5) * .0025, lerp(.115, .29, down) + run * .02);
    const chest = B('chest'); chest.quaternion.copy(chestQ); chest.position.copy(chestP);
    const br = 1 + Math.sin(time * 1.5) * .007; chest.scale.set(1, 1, br);
    head.position.y = eye.y + .035; relief += (reliefGoal - relief) * (1 - Math.exp(-7 * dt));
    smokeTime(dt, s.yaw);
    placeArms(time, dt);
    smokeDraw(dt, time);
    doll.step(dt, eye, s.yaw, s.pitch);
    if (item === 'beer') { const goal = beer ?? shownBeer; shownBeer += (goal - shownBeer) * (1 - Math.exp(-2.5 * dt)); bottle.fill(shownBeer); }

    tipOld.copy(tip); tipDirOld.copy(tipDir);
    readTip();
    if (item === 'whip') {
      if (fresh || !lash.healthy()) { lash.reset(tip, away); tipOld.copy(tip); tipDirOld.copy(tipDir); fresh = false; bank = 0; }
      bank += dt;
      const n = Math.floor(bank / STEP + 1e-6);
      bank = Math.max(0, bank - n * STEP);
      const bx = px + Math.sin(yaw) * BACK, bz = pz + Math.cos(yaw) * BACK, whipping = swingItem === 'whip' && t0 >= 0 && t0 < FOLLOW;
      end.copy(eye).addScaledVector(view, 2.72); end.y = Math.max(.03, end.y - .04);
      for (let i = 1; i <= n; i++) {
        const k = i / n;
        tipNow.lerpVectors(tipOld, tip, k); dirNow.lerpVectors(tipDirOld, tipDir, k).normalize();
        guideT = t0 + dt * k;
        lash.step(tipNow, dirNow, bx, bz, whipping ? guide : null, out);
      }
      if (whipping && swingT >= FOLLOW) lash.calm(.3);
      lash.draw();
    }

    if (swingT >= 0) {
      const at = swingItem === 'whip' ? CRACK : SLAP_HIT;
      if (!struck && swingT >= at) strike();
      if (swingT >= (swingItem === 'whip' ? WHIP_END : SLAP_END)) swingT = -1;
    }
  }

  return {
    root, update,
    /** Обидві руки (або одна ліва, якщо в правій сигарета чи пиво) опускаються вперед. */
    groin(v) { return v.copy(groin).applyMatrix4(figure.matrixWorld); },
    relieve(on) { reliefGoal = on ? 1 : 0; },
    /** Голова для дзеркала: сам гравець її не бачить. */
    face(on) { doll.face(on); },
    /** Костюм, голова й краватка; додається в сцену поруч із root. */
    doll,
    /** 0..1: обидві руки тримають книжку перед обличчям. */
    hold(k) { hold = k; },
    /** 0..1: дві руки тримають річ завширшки width перед грудьми. */
    carry(k, width = .4) { carried = clamp(k, 0, 1); carryWidth = width; },
    /** Короткий кидок двома руками вперед. */
    toss() { tossT = 0; sound.push(.06); },
    paper(kind) { sound.paper(kind); },
    equip(next) { equipped = next === 'whip' || GUNS[next] ? next : null; choose(); },
    /** 0..1: пляшка пива в правій руці з таким рівнем, null ховає її. */
    beer(level, kind = 'beer') {
      if (level === null || level === undefined) { beer = null; opening = false; } else { if (beer === null) { if (item !== 'beer') bottle = drinks[kind]; if (smokeOn) flick(); shownBeer = clamp(level, 0, 1); if (item !== 'beer') bottle.cap.visible = false; } beer = clamp(level, 0, 1); }
      choose();
    },
    /** Скручує кришку лівою рукою; якщо пляшку ще дістають, чекає. */
    openBeer() { if (beer === null) return; bottle.cap.visible = true; opening = true; },
    /** Один підхід до пляшки, близько 2.2 с. false, якщо руки зайняті. */
    sip() {
      if (item !== 'beer' || want !== 'beer' || raise < .9 || sipT >= 0 || openT >= 0 || opening) return false;
      sipT = 0; gulps = 0; return true;
    },
    /** Дістає сигарету з пачки й підпалює (близько 6 с) або викидає недопалок. */
    smoke(on, cigar = false) {
      if (!on) { if (smokeOn) flick(); return; }
      if (smokeOn) return;
      beer = null; opening = false; smokeOn = true; lightT = 0; dragT = -1; burnt = drags = heat = ash = cues = 0; puffs = cigar ? 14 : CIG.drags; cig.style(cigar); butt.style(cigar); if (cigar) { lightT = 2.3; cues = CUES.filter(([t]) => t < 2.3).length; } choose();
    },
    /** Затяжка, 2.6 с. false, якщо руки зайняті. Після восьмої недопалок летить сам. */
    drag() {
      if (item !== 'smoke' || want !== 'smoke' || raise < .9 || lightT >= 0 || dragT >= 0) return false;
      dragT = 0; return true;
    },
    get smoking() { return !smokeOn ? null : lightT >= 0 ? 'lighting' : dragT >= 0 ? 'drag' : 'ready'; },
    swing() {
      if (item === 'smoke' || item === 'beer' || !!GUNS[item] || carried > .02 || cooldown > 0 || swingT >= 0 || item !== want || raise < .8) return false;
      swingT = 0; struck = false; swingItem = item;
      cooldown = item === 'whip' ? WHIP_END + .04 : .6;
      if (item === 'whip') { variant = 1 - variant; sound.whoosh(WIND - .06); } else sound.push(SLAP_WIND - .05);
      return true;
    },
    /** Постріл: false, якщо зброя не готова. */
    fire() { if (!GUNS[item] || want !== item || raise < .9 || cooldown > 0 || reload > 0 || carried > .02) return false; cooldown = spec.rate; recoil = spec.shove; pistol.flash(); squeeze = 1.3; const soft = lerp(1, .55, ads); kickBack.v += spec.push * soft; kickUp.v += spec.flip * soft * (.85 + Math.random() * .3); kickRoll.v += (Math.random() - .35) * spec.twist * 2.2 * soft; kickSide.v += (Math.random() - .5) * spec.twist * 1.4 * soft; return true; },
    reload() { if (!GUNS[item] || reload > 0) return false; reload = 1; settle.v += .5; return true; },
    /** Зброя впирається в стіну: k від 0 до 1. */
    near(k) { nearTo = k; }, get spec() { return spec; },
    /** Копія магазина, що випадає зі зброї. */
    shed() { const m = pistol.mag; m.updateWorldMatrix(true, false); const c = m.clone(); m.matrixWorld.decompose(c.position, c.quaternion, c.scale); c.visible = true; return c; },
    aim(on) { aiming = on; }, get aimed() { return ads; }, set empty(v) { pistol.empty = v; }, muzzle: (v) => pistol.muzzle(v), port: (v) => pistol.port(v),
    onStrike(cb) { strikes.push(cb); },
    impact(point, kind) { if (kind === 'slap') sound.slap(); else sound.thunk(point.distanceTo(camera.position)); },
  };
}
