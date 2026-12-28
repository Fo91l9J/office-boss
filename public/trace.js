// Точний промінь по справжній геометрії: дерево коробок для кожної сітки, будується раз і перебудовується, коли сітка змінилась.
import * as THREE from 'three';

const LEAF = 6, trees = new WeakMap(), inv = new THREE.Matrix4(), o = new THREE.Vector3(), d = new THREE.Vector3(), o0 = new THREE.Vector3(), d0 = new THREE.Vector3(), im = new THREE.Matrix4(), full = new THREE.Matrix4(), sphere = new THREE.Sphere(), ray = new THREE.Ray();

function plant(geometry) {
  const p = geometry.attributes.position, ix = geometry.index, n = (ix ? ix.count : p.count) / 3 | 0, tri = new Float32Array(n * 9), mid = new Float32Array(n * 3), order = new Uint32Array(n);
  for (let t = 0; t < n; t++) { order[t] = t; for (let v = 0; v < 3; v++) { const i = ix ? ix.getX(t * 3 + v) : t * 3 + v, a = [p.getX(i), p.getY(i), p.getZ(i)]; for (let k = 0; k < 3; k++) { tri[t * 9 + v * 3 + k] = a[k]; mid[t * 3 + k] += a[k] / 3; } } }
  const nodes = []; // [minx..maxz, ліва дитина або −початок−1, права дитина або кількість]
  const grow = (from, to) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity, 0, 0], me = nodes.push(b) - 1, c = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = from; i < to; i++) { const t = order[i]; for (let k = 0; k < 9; k++) { const v = tri[t * 9 + k], a = k % 3; if (v < b[a]) b[a] = v; if (v > b[a + 3]) b[a + 3] = v; } for (let a = 0; a < 3; a++) { const v = mid[t * 3 + a]; if (v < c[a]) c[a] = v; if (v > c[a + 3]) c[a + 3] = v; } }
    const s = [c[3] - c[0], c[4] - c[1], c[5] - c[2]], a = s[0] > s[1] ? s[0] > s[2] ? 0 : 2 : s[1] > s[2] ? 1 : 2; if (to - from <= LEAF || s[a] < 1e-6) { b[6] = -from - 1; b[7] = to - from; return me; }
    const cut = (c[a] + c[a + 3]) / 2; let i = from, j = to - 1; while (i <= j) { if (mid[order[i] * 3 + a] < cut) i++; else { const x = order[i]; order[i] = order[j]; order[j--] = x; } } if (i === from || i === to) i = (from + to) >> 1;
    b[6] = grow(from, i); b[7] = grow(i, to); return me; };
  if (n) grow(0, n); return { nodes, order, tri, version: p.version };
}
function tree(g) { let t = trees.get(g); if (!t || t.version !== g.attributes.position.version) trees.set(g, t = plant(g)); return t; }

/** Найближчий трикутник: { d, t } у просторі сітки або null. Обидва боки рахуються. */
function strike(g, far) {
  const { nodes, order, tri } = tree(g); if (!nodes.length) return null; let best = far, hit = -1; const stack = [0], ix = 1 / d.x, iy = 1 / d.y, iz = 1 / d.z;
  while (stack.length) { const b = nodes[stack.pop()], x0 = (b[0] - o.x) * ix, x1 = (b[3] - o.x) * ix, y0 = (b[1] - o.y) * iy, y1 = (b[4] - o.y) * iy, z0 = (b[2] - o.z) * iz, z1 = (b[5] - o.z) * iz, near = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0), end = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)); if (!(near <= end) || near > best) continue;
    if (b[6] >= 0) { stack.push(b[6], b[7]); continue; }
    for (let i = -b[6] - 1, e = i + b[7]; i < e; i++) { const q = order[i] * 9, ax = tri[q], ay = tri[q + 1], az = tri[q + 2], ux = tri[q + 3] - ax, uy = tri[q + 4] - ay, uz = tri[q + 5] - az, vx = tri[q + 6] - ax, vy = tri[q + 7] - ay, vz = tri[q + 8] - az, px = d.y * vz - d.z * vy, py = d.z * vx - d.x * vz, pz = d.x * vy - d.y * vx, det = ux * px + uy * py + uz * pz; if (Math.abs(det) < 1e-12) continue; const f = 1 / det, sx = o.x - ax, sy = o.y - ay, sz = o.z - az, u = (sx * px + sy * py + sz * pz) * f; if (u < 0 || u > 1) continue; const cx = sy * uz - sz * uy, cy = sz * ux - sx * uz, cz = sx * uy - sy * ux, v = (d.x * cx + d.y * cy + d.z * cz) * f; if (v < 0 || u + v > 1) continue; const t = (vx * cx + vy * cy + vz * cz) * f; if (t > 1e-4 && t < best) { best = t; hit = q; } } }
  return hit < 0 ? null : { t: best, n: new THREE.Vector3(tri[hit + 3] - tri[hit], tri[hit + 4] - tri[hit + 1], tri[hit + 5] - tri[hit + 2]).cross(new THREE.Vector3(tri[hit + 6] - tri[hit], tri[hit + 7] - tri[hit + 1], tri[hit + 8] - tri[hit + 2])) };
}

export function createTracer(groups) {
  const all = []; const gather = (x) => { if (!x.visible) return; if (x.isMesh && !x.isSkinnedMesh && !x.userData.ghost && x.raycast === (x.isInstancedMesh ? THREE.InstancedMesh.prototype.raycast : THREE.Mesh.prototype.raycast)) all.push(x); for (const c of x.children) gather(c); };
  /** Перше влучання від from у бік dir: { d, point, normal, object } або null. */
  function cast(from, dir, far = 60, skip = null) {
    all.length = 0; for (const g of groups) gather(g); let best = null; ray.set(from, dir);
    for (const m of all) { if (skip?.(m)) continue; const g = m.geometry; if (!g.attributes.position) continue; g.boundingSphere ?? g.computeBoundingSphere();
      for (let i = 0, n = m.isInstancedMesh ? m.count : 1; i < n; i++) { full.copy(m.matrixWorld); if (m.isInstancedMesh) { m.getMatrixAt(i, im); full.multiply(im); }
        if (!ray.intersectsSphere(sphere.copy(g.boundingSphere).applyMatrix4(full))) continue; inv.copy(full).invert(); o.copy(from).applyMatrix4(inv); d.copy(dir).transformDirection(inv); o0.copy(from).add(dir).applyMatrix4(inv); d.copy(o0).sub(o); // довжина збережена, тож t у метрах світу
        const h = strike(g, best?.d ?? far); if (h) best = { d: h.t, normal: h.n.applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(full)).normalize(), object: m }; } }
    if (best) { best.point = from.clone().addScaledVector(dir, best.d); if (best.normal.dot(dir) > 0) best.normal.negate(); } return best;
  }
  /** Дерева наперед, частинами, щоб перший постріл не смикав кадр. */
  function warm() { all.length = 0; for (const g of groups) gather(g); const list = [...new Set(all.map((m) => m.geometry))]; const step = () => { const t = performance.now(); while (list.length && performance.now() - t < 6) { const g = list.pop(); if (g.attributes.position) tree(g); } if (list.length) setTimeout(step, 20); }; setTimeout(step, 1500); }
  return { cast, warm };
}
/** З чого зроблено поверхню. */
export function substance(object) {
  const m = [].concat(object.material)[0], known = { floorWood: 'wood', wood: 'wood', deck: 'wood', walnut: 'wood', concrete: 'plaster', plaster: 'plaster', stone: 'stone', white: 'stone', pot: 'stone', soil: 'cloth', graphite: 'metal', black: 'plastic', steel: 'metal', brass: 'metal', moss: 'cloth', felt: 'cloth', cream: 'cloth', rust: 'cloth', carpet: 'cloth', rug: 'cloth', leaf: 'leaf', yellow: 'plastic', lamp: 'glass' }[m.name];
  if (known) return known; if (m.isMeshBasicMaterial) return m.map ? 'screen' : 'plastic'; if (m.transparent || m.transmission) return 'glass'; if (m.emissiveMap) return 'screen'; if (m.metalness > .5) return 'metal'; if (m.side === THREE.DoubleSide || /^(2c5240|6d8f4e)$/.test(m.color.getHexString())) return 'leaf'; return 'plastic';
}
