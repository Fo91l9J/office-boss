// Руйнування після влучання: вибите скло, зірвані рами, проламана стеля, поламані меблі, лампи на дротах, завал, кіптява.
// Меблі злиті в спільні сітки, тож кожна деталь рухається зміною своїх вершин. Лагодить усе бригада з repair.js через fix().
import * as THREE from 'three';
import { createBreach } from './breach.js';
import { punch } from './holes.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const SLOTS = 4, CHUNKS = 220, LIMIT = 420, H = 3.8; // LIMIT: якщо бригада не впоралась, усе лагодиться само
const CRACK_R = 8.5, CRACKS = 6;
const FLY = .65;
// Різні прильоти ламають різне. panes: скільки шибок і в якому радіусі; frame, hang, room: радіуси зриву рам, стелі й меблів; inset: як глибоко центр руйнувань.
const KINDS_OF_HIT = {
  facade: { weight: .28, panes: [9, 5.4], frame: 4.6, hang: 2.6, room: 4.6, inset: [0, .4], y: [1.4, 2.2], rim: 1, cables: 2 },          // вибух на стіні: фасад вирвано, край плити обкушено
  ceiling: { weight: .28, panes: [4, 2.6], frame: 2, hang: 5.6, room: 3.8, inset: [2, 3.8], y: [3.1, 3.5], rim: .5, cables: 6 },          // удар у край даху: стеля впала
  floor: { weight: .22, panes: [5, 3.2], frame: 2.6, hang: 1.6, room: 4.8, inset: [1.2, 2], y: [.4, .8], rim: .6, cables: 0 },            // удар у низ: провалена підлога
  through: { weight: .22, panes: [2, 1.4], frame: 1.4, hang: 4.4, room: 6.4, inset: [4.4, 6.6], y: [1.6, 2], rim: 0, cables: 4 },         // пробив скло й вибухнув у залі
};
const rand = (a, b) => a + Math.random() * (b - a);
const { clamp } = THREE.MathUtils;

function canvas(size, draw) { const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); g.translate(size / 2, size / 2); draw(g, size / 2); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
const crackTexture = () => canvas(512, (g, R) => {
  g.strokeStyle = 'rgba(236,245,247,.85)'; g.lineJoin = 'round';
  for (let i = 0; i < 19; i++) { let a = i / 19 * 6.28 + rand(-.14, .14), r = rand(2, 14); g.lineWidth = rand(1, 2.6); g.beginPath(); g.moveTo(Math.cos(a) * r, Math.sin(a) * r); const end = rand(R * .5, R * 1.3); while (r < end) { r += rand(18, 44); a += rand(-.09, .09); g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.stroke(); }
  for (const r of [26, 58, 100, 150, 205]) { g.lineWidth = 1.1; for (let a = 0; a < 6.28; a += .33) if (Math.random() < .6) { g.beginPath(); g.moveTo(Math.cos(a) * r, Math.sin(a) * r); g.lineTo(Math.cos(a + .33) * (r + rand(-10, 10)), Math.sin(a + .33) * (r + rand(-10, 10))); g.stroke(); } }
});
const sootTexture = () => canvas(512, (g, R) => {
  for (let i = 0; i < 90; i++) { const a = rand(0, 6.28), d = R * .62 * Math.random() ** .8, r = R * rand(.1, .36), x = Math.cos(a) * d, y = Math.sin(a) * d, k = g.createRadialGradient(x, y, 0, x, y, r); k.addColorStop(0, `rgba(12,10,9,${.34 * (1 - d / R)})`); k.addColorStop(1, 'rgba(12,10,9,0)'); g.fillStyle = k; g.fillRect(-R, -R, R * 2, R * 2); }
  for (let i = 0; i < 60; i++) { const a = rand(0, 6.28), r = R * rand(.25, .5); g.strokeStyle = `rgba(10,8,7,${rand(.08, .3)})`; g.lineWidth = rand(2, 9); g.beginPath(); g.moveTo(Math.cos(a) * r * .4, Math.sin(a) * r * .4); g.lineTo(Math.cos(a) * r * 1.7, Math.sin(a) * r * 1.7); g.stroke(); }
});

/** Іскри з обірваних дротів. */
function createSparks() {
  const N = 90, pos = new Float32Array(N * 3).fill(-99), list = [], geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mesh = new THREE.Points(geo, new THREE.PointsMaterial({ color: new THREE.Color(7, 4, 1.4), size: .022, transparent: true, depthWrite: false, toneMapped: false })); mesh.layers.set(1); mesh.frustumCulled = false; mesh.raycast = () => {};
  return { mesh, burst(p, n = 12) { for (let i = 0; i < n && list.length < N; i++) list.push({ p: p.clone(), v: new THREE.Vector3(rand(-1.4, 1.4), rand(-.4, 1.8), rand(-1.4, 1.4)), t: rand(.3, .8) }); },
    update(dt) { mesh.visible = list.length > 0; for (let i = list.length - 1; i >= 0; i--) { const o = list[i]; o.v.y -= 9 * dt; o.p.addScaledVector(o.v, dt); if ((o.t -= dt) < 0) list.splice(i, 1); } for (let i = 0; i < N; i++) { const p = list[i]?.p; pos[i * 3] = p?.x ?? 0; pos[i * 3 + 1] = p?.y ?? -99; pos[i * 3 + 2] = p?.z ?? 0; } geo.attributes.position.needsUpdate = true; } };
}

export function createDamage({ floor, grab, sound, nav, smoke }) {
  const group = new THREE.Group(), glass = floor.glass, position = glass.mesh.geometry.attributes.position, intact = position.array.slice();
  const crackMap = crackTexture(), sootMap = sootTexture();
  const breaches = createBreach({ group, nav, smoke });
  const decal = (map) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), punch(new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide }))); m.layers.set(1); m.renderOrder = 3; m.visible = false; m.raycast = () => {}; group.add(m); return m; };
  const shardMat = new THREE.MeshStandardMaterial({ color: '#cfe3e4', roughness: .08, metalness: .1, transparent: true, opacity: .3, side: THREE.DoubleSide, depthWrite: false });
  const chunkMat = new THREE.MeshStandardMaterial({ roughness: .85, metalness: .05 });
  const chunkMat2 = new THREE.MeshStandardMaterial({ roughness: .9, vertexColors: true });
  const chunkGeo = new THREE.DodecahedronGeometry(.5, 0), KINDS = [['#8d8a84', .85], ['#b9b4aa', .85], ['#55524e', .9], ['#23282a', .5], ['#cfe6e8', .1]].map(([c]) => new THREE.Color(c));

  const extra = () => { const m = new THREE.Mesh(new THREE.BufferGeometry(), chunkMat2); m.castShadow = m.receiveShadow = true; m.visible = false; m.raycast = () => {}; group.add(m); return m; };
  // Обірвані дроти зі стелі; на деяких досі висить лампочка.
  const wireMat = new THREE.MeshStandardMaterial({ color: '#15181a', roughness: .7 }), bulbGeo = new THREE.SphereGeometry(.05, 16, 12), socketGeo = new THREE.CylinderGeometry(.022, .026, .06, 12);
  function cables() {
    return Array.from({ length: 6 }, (_, i) => {
      const pivot = new THREE.Group(), len = rand(.6, 1.7), pts = [0, .33, .66, 1].map((t) => new THREE.Vector3(t && rand(-.05, .05), -t * len, t && rand(-.05, .05))), bulb = i < 3;
      const wire = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, .009, 6), wireMat); wire.castShadow = true; pivot.add(wire);
      let glow = null; if (bulb) { glow = new THREE.MeshStandardMaterial({ color: '#fff2dc', emissive: '#ffcf8a', emissiveIntensity: 3, roughness: .3 }); const s = new THREE.Mesh(socketGeo, wireMat), b = new THREE.Mesh(bulbGeo, glow); s.position.copy(pts[3]); b.position.copy(pts[3]); b.position.y -= .06; pivot.add(s, b); }
      pivot.visible = false; group.add(pivot); return { pivot, glow, len, swing: 0, phase: rand(0, 6), axis: rand(0, 3.14), tip: pts[3].clone(), spark: rand(1, 5) };
    });
  }
  const sparks = createSparks(); group.add(sparks.mesh);

  const slots = Array.from({ length: SLOTS }, () => {
    const chunks = new THREE.InstancedMesh(chunkGeo, chunkMat, CHUNKS); chunks.castShadow = chunks.receiveShadow = true; chunks.frustumCulled = false; chunks.visible = false; group.add(chunks);
    const jag = new THREE.Mesh(new THREE.BufferGeometry(), shardMat); jag.layers.set(1); jag.renderOrder = 6; jag.visible = false; jag.frustumCulled = false; jag.raycast = () => {}; group.add(jag);
    return { left: 0, panes: [], chunks, jag, moving: 0, cracks: Array.from({ length: CRACKS }, () => decal(crackMap)), soot: [decal(sootMap), decal(sootMap)], holes: [], debris: extra(), rim: extra(), cables: cables(), jobs: [], total: 1, bits: Array.from({ length: CHUNKS }, () => ({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), rot: new THREE.Euler(), spin: new THREE.Vector3(), size: new THREE.Vector3(), rest: false, gone: false })) };
  });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s3 = new THREE.Vector3();
  // ---------- меблі ----------
  // Деталі одного предмета мають спільну опору на підлозі; речі на столах і полицях стоять окремо.
  const clusters = new Map(), shell = [];
  for (const p of floor.pieces) { p.c = p.min.clone().add(p.max).multiplyScalar(.5); p.s = p.max.clone().sub(p.min); }
  const key = (q, y) => `${q.x.toFixed(1)}|${y ? q.y.toFixed(1) : 0}|${q.z.toFixed(1)}`, bases = new Set(floor.pieces.filter((p) => p.place && p.place.y < .3).map((p) => key(p.place)));
  for (const p of floor.pieces) {
    if (!p.place) { if (!p.screen) shell.push(p); continue; }
    const base = p.place.y < .3 || bases.has(key(p.place)), id = key(p.place, !base); if (!clusters.has(id)) clusters.set(id, { base, pieces: [] }); clusters.get(id).pieces.push(p);
  }
  const things = [...clusters.values()];
  const measure = (t) => { t.min = new THREE.Vector3(1e9, 1e9, 1e9); t.max = t.min.clone().negate(); for (const p of t.pieces) { t.min.min(p.min); t.max.max(p.max); } t.c = t.min.clone().add(t.max).multiplyScalar(.5); t.s = t.max.clone().sub(t.min); };
  things.forEach(measure);
  // Екран монітора їде разом зі своїм монітором.
  for (const p of floor.pieces) if (p.screen) { let best = null; for (const t of things) if (p.c.x > t.min.x - .08 && p.c.x < t.max.x + .08 && p.c.y > t.min.y - .08 && p.c.y < t.max.y + .08 && p.c.z > t.min.z - .08 && p.c.z < t.max.z + .08 && (!best || t.s.x * t.s.z < best.s.x * best.s.z)) best = t; if (best) { best.pieces.push(p); best.screen = true; } }
  for (const t of things) {
    const wide = Math.max(t.s.x, t.s.z), server = t.c.x > 6.5 && t.c.z > 2.3;
    t.kind = server || t.c.z > 7.9 ? 'fixed' : t.max.y > 3.2 && t.min.y > 1.2 ? 'hang' : !t.base ? 'loose' : wide > 3.4 || (t.max.y > 1.9 && wide > 1) ? 'heavy' : 'floor';
  }

  const v3 = new THREE.Vector3(), n3 = new THREE.Vector3(), rot = new THREE.Matrix3(), ONE = new THREE.Vector3(1, 1, 1), motions = [];
  function store(p) { if (p.pos) return; const { position: a, normal: b } = p.mesh.geometry.attributes; p.pos = a.array.slice(p.start * 3, (p.start + p.count) * 3); p.nor = b.array.slice(p.start * 3, (p.start + p.count) * 3); }
  function flush(p) { for (const a of [p.mesh.geometry.attributes.position, p.mesh.geometry.attributes.normal]) { a.addUpdateRange(p.start * 3, p.count * 3); a.needsUpdate = true; } }
  function pose(p, m) {
    store(p); const a = p.mesh.geometry.attributes.position.array, b = p.mesh.geometry.attributes.normal.array; rot.getNormalMatrix(m);
    for (let i = 0, o = p.start * 3; i < p.count * 3; i += 3, o += 3) { v3.fromArray(p.pos, i).applyMatrix4(m).toArray(a, o); n3.fromArray(p.nor, i).applyMatrix3(rot).normalize().toArray(b, o); }
    flush(p);
  }
  function restore(p) { p.busy = false; if (!p.pos) return; p.mesh.geometry.attributes.position.array.set(p.pos, p.start * 3); p.mesh.geometry.attributes.normal.array.set(p.nor, p.start * 3); flush(p); p.pos = p.nor = null; }
  function lowest(pieces, m) { let y = Infinity; for (const p of pieces) { store(p); for (let i = 0; i < p.pos.length; i += 3) y = Math.min(y, v3.fromArray(p.pos, i).applyMatrix4(m).y); } return y; }

  /** Кидає набір деталей у нове положення: поворот turn навколо pivot, зсув shift, далі опора на підлогу. */
  function toss(slot, pieces, pivot, turn, shift, { ground = true, arc = .5, y = null } = {}) {
    pieces = pieces.filter((p) => !p.busy); if (!pieces.length) return; for (const p of pieces) p.busy = true;
    const back = new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z), at = (k, lift = 0) => m4.compose(s3.copy(pivot).addScaledVector(shift, k).setY(pivot.y + shift.y * k + lift), q.identity().slerp(turn, k), ONE).multiply(back);
    const drop = ground ? -lowest(pieces, at(1)) : 0, motion = { pieces, t: 0, run(k) { const e = 1 - (1 - k) ** 2; return at(e, drop * e + arc * 4 * k * (1 - k)); } };
    motions.push(motion); job(slot, pivot.x + shift.x * .5, y ?? .6, pivot.z + shift.z * .5, () => { motion.dead = true; pieces.forEach(restore); });
  }
  /** Підвішене: обірваний кінець провисає й гойдається навколо того, що вцілів. */
  function dangle(slot, pieces, pivot, axis, angle, sway) {
    pieces = pieces.filter((p) => !p.busy); if (!pieces.length) return; for (const p of pieces) p.busy = true;
    const back = new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z), phase = rand(5, 7), motion = { pieces, t: 0, length: 9, run(k, t) { const fall = Math.min(1, t / .5) ** 2; return m4.compose(s3.copy(pivot), q.setFromAxisAngle(axis, angle * fall + sway * Math.exp(-t * .45) * Math.sin(t * phase * .5)), ONE).multiply(back); } };
    motions.push(motion); job(slot, pieces[0].c.x, 2, pieces[0].c.z, () => { motion.dead = true; pieces.forEach(restore); });
  }
  function job(slot, x, y, z, undo) { slot.jobs.push({ x: clamp(x, -12.2, 12.2), y, z: clamp(z, -11.4, 7.6), undo }); }
  const inside = (x, z, terrace) => new THREE.Vector3(clamp(x, -12.4, 12.4), 0, terrace ? clamp(z, -11.7, -8.9) : clamp(z, -8, 7.8));

  function wreck(slot, at, side, cfg, p) { // at: точка на фасаді, p: центр руйнувань
    const ROOM_R = cfg.room, HANG_R = cfg.hang, FRAME_R = cfg.frame, wall = (c) => Math.hypot(c.x - at.x, c.z - at.z), flat = (c) => Math.hypot(c.x - p.x, c.z - p.z), away = new THREE.Vector3(), UPQ = new THREE.Quaternion(), tip = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
    const scatter = (pieces, c, d) => { // упало й лежить як попало
      away.set(c.x - p.x, 0, c.z - p.z); if (away.lengthSq() < .01) away.set(-side.x, 0, -side.z); away.normalize(); const far = rand(.3, 2.2) * (1 - d / (ROOM_R * 1.3)), to = inside(c.x + away.x * far + rand(-.5, .5), c.z + away.z * far + rand(-.5, .5), c.z < -8.6);
      tip.setFromEuler(new THREE.Euler(rand(-1.7, 1.7), rand(-3, 3), rand(-1.7, 1.7))); toss(slot, pieces, c.clone(), tip.clone(), new THREE.Vector3(to.x - c.x, 0, to.z - c.z), { arc: rand(.2, .9) });
    };
    for (const t of things) {
      const d = flat(t.c); if (t.kind === 'fixed') continue;
      if (t.kind === 'hang') {
        if (d > HANG_R) continue; const long = Math.max(t.s.x, t.s.z);
        if (long > 1) { const alongX = t.s.x > t.s.z, end = Math.random() < .5 ? -1 : 1, pivot = t.c.clone(); pivot.y = t.min.y; if (alongX) pivot.x += end * (long / 2 - .2); else pivot.z += end * (long / 2 - .2); const max = Math.asin(clamp((t.min.y - .5) / long, .1, .98)), a = rand(.35, .95) * max; dangle(slot, t.pieces, pivot, alongX ? new THREE.Vector3(0, 0, end) : new THREE.Vector3(-end, 0, 0), a, .12); }
        else { const pivot = new THREE.Vector3(t.c.x, H, t.c.z), a = rand(0, 6.28); dangle(slot, t.pieces, pivot, new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), rand(-.12, .12), .6); }
        continue;
      }
      if (d > ROOM_R) continue;
      if (t.kind === 'loose') { if (Math.random() < 1.15 - d / ROOM_R * .5) scatter(t.pieces, t.c, d); continue; }
      if (t.kind === 'heavy') { for (const q2 of t.pieces) if (d < 9 && !q2.screen && Math.max(q2.s.x, q2.s.y, q2.s.z) < .6 && flat(q2.c) < 3.4 && Math.random() < .4) scatter([q2], q2.c, flat(q2.c)); continue; }
      // Легке перекидається, важке перекошує, від обох відлітають деталі.
      const k = 1 - d / (ROOM_R * 1.25), light = Math.max(t.s.x, t.s.z) < 1.15 && t.s.y < 1.3;
      const odd = t.pieces.filter((q2) => !q2.screen && Math.max(q2.s.x, q2.s.y, q2.s.z) < .95 && (!t.screen || q2.max.y < .72) && Math.random() < (light ? .1 : .3) * k * 1.4);
      for (const q2 of odd) scatter([q2], q2.c, d);
      away.set(t.c.x - p.x, 0, t.c.z - p.z).normalize(); const axis = new THREE.Vector3(away.z, 0, -away.x), angle = light && Math.random() < .35 + k ? rand(1.35, 1.75) : rand(.1, .26) + k * .12, far = (light ? 1.5 : .55) * k * rand(.6, 1.2), to = inside(t.c.x + away.x * far, t.c.z + away.z * far, t.c.z < -8.6);
      tip.setFromAxisAngle(axis, angle).multiply(UPQ.setFromAxisAngle(UP, rand(-.6, .6) * (light ? 1.6 : .6)));
      const shift = new THREE.Vector3(to.x - t.c.x, 0, to.z - t.c.z), seats = floor.slots.filter((o) => !o.broken && Math.hypot(o.x - t.c.x, o.z - t.c.z) < .8);
      toss(slot, t.pieces, new THREE.Vector3(t.c.x, 0, t.c.z), tip.clone(), shift, { arc: light ? .6 : .2 });
      if (seats.length) { for (const o of seats) o.broken = true; job(slot, t.c.x, .6, t.c.z, () => { for (const o of seats) o.broken = false; }); }
    }
    // Оболонка: рами фасаду зірвані, ламелі стелі висять на одному кінці, дрібне падає.
    for (const o of shell) {
      if (o.busy || o.c.z > 7.9) continue; const d = flat(o.c), long = Math.max(o.s.x, o.s.y, o.s.z), thin = [o.s.x, o.s.y, o.s.z].sort((a, b) => a - b)[1]; 
      const front = side.x ? Math.abs(o.c.x - side.x * 13) < .2 : Math.abs(o.c.z - side.z * 8.5) < .25;
      if (d > HANG_R && !(front && wall(o.c) < FRAME_R)) continue;
      if (front && long > 1.5 && long < 5 && thin < .25 && wall(o.c) < FRAME_R) {
        if (o.s.y > 1.5) { const top = Math.random() < .6, cut = rand(.3, .6), pivot = new THREE.Vector3(o.c.x, top ? o.max.y : o.min.y, o.c.z), a = rand(.15, .5) * (Math.random() < .5 ? -1 : 1), bend = new THREE.Quaternion().setFromAxisAngle(side.x ? new THREE.Vector3(rand(-.6, .6), 0, 1).normalize() : new THREE.Vector3(1, 0, rand(-.6, .6)).normalize(), a);
          o.busy = true; const m = new THREE.Matrix4().compose(pivot, bend, new THREE.Vector3(1, cut, 1)).multiply(new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z)); pose(o, m); job(slot, o.c.x, 1.4, o.c.z, () => restore(o)); }
        else if (o.c.y > 1) dangle(slot, [o], (side.x ? new THREE.Vector3(o.c.x, o.c.y, o.min.z) : new THREE.Vector3(o.min.x, o.c.y, o.c.z)), side.x ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, -1), rand(.3, .8), .1);
      } else if (o.min.y > 3.1 && long > 1 && long < 9 && thin < .35) {
        const alongX = o.s.x > o.s.z, end = (alongX ? p.x > o.c.x : p.z > o.c.z) ? -1 : 1, near = Math.abs(alongX ? o.c.z - p.z : o.c.x - p.x); if (near > HANG_R * .62 || Math.random() > .8) continue; // вільний кінець той, що ближче до вибуху
        const pivot = o.c.clone(); if (alongX) pivot.x += end * long / 2; else pivot.z += end * long / 2; dangle(slot, [o], pivot, alongX ? new THREE.Vector3(0, 0, end) : new THREE.Vector3(-end, 0, 0), Math.asin(clamp(2.6 / long, .08, .9)) * rand(.3, .9), .05);
      } else if (long < .7 && o.min.y > .05 && d < 4 && Math.random() < .7) scatter([o], o.c, d);
    }
  }
  /** Зламаний край перекриття: шматки бетону й погнута арматура вздовж фасаду. */
  function rimGeometry(p, side, k = 1) {
    const list = [], add = (g, colour, x, y, z, rx, ry, rz) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const c = new THREE.Color(colour), a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) c.toArray(a, i); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.applyMatrix4(m4.makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z)); list.push(g); };
    for (let i = 0; i < 64 * k; i++) {
      const u = (Math.random() + Math.random() - 1) * 3.6 * k, top = i % 3 !== 0, r = rand(.09, .3) * (1 - Math.abs(u) / 5), inw = rand(-.15, .5), g = new THREE.DodecahedronGeometry(r, 0).scale(rand(.8, 1.6), rand(.5, .9), rand(.8, 1.5));
      add(g, ['#8f8b84', '#77736c', '#a9a49a'][i % 3], p.x + (side.x ? -side.x * inw : u), top ? H - rand(0, .14) : rand(0, .1), p.z + (side.z ? -side.z * inw : u), rand(0, 6), rand(0, 6), rand(0, 6));
    }
    for (let i = 0; i < 20 * k; i++) { const u = rand(-2.8, 2.8) * k, l = rand(.35, 1.1), bend = rand(-.4, .4), top = i % 4 !== 0, c = new THREE.CatmullRomCurve3([new THREE.Vector3(), new THREE.Vector3(bend * .3, -l * .5, rand(-.1, .1)), new THREE.Vector3(bend, -l, rand(-.2, .2))]); add(new THREE.TubeGeometry(c, 7, .011, 5), '#5a3f31', p.x + (side.x ? -side.x * rand(0, .3) : u), top ? H : 0, p.z + (side.z ? -side.z * rand(0, .3) : u), top ? 0 : Math.PI, rand(0, 6), 0); }
    return mergeGeometries(list);
  }

  const uses = new Map(); // скло -> скільки влучань його вибило
  let blink = 0;

  function setPane(i, whole) {
    const { start, count } = glass.panes[i]; for (let k = 0; k < count; k++) { const o = (start + k) * 3, r = whole ? o : start * 3; position.array[o] = intact[r]; position.array[o + 1] = intact[r + 1]; position.array[o + 2] = intact[r + 2]; }
    position.needsUpdate = true;
  }
  /** Гострі рештки скла, що стирчать із рами. */
  function jagged(panes, p) {
    const v = [];
    for (const { min, max, alongZ } of panes) {
      const u0 = alongZ ? min.z : min.x, u1 = alongZ ? max.z : max.x, at = alongZ ? min.x : min.z, w = u1 - u0, h = max.y - min.y;
      const put = (u, y) => (alongZ ? v.push(at, min.y + clamp(y, 0, h), u0 + clamp(u, 0, w)) : v.push(u0 + clamp(u, 0, w), min.y + clamp(y, 0, h), at));
      const edge = (len, f) => { let a = 0; while (a < len) { const b = Math.min(len, a + rand(.1, .42)), tip = Math.random() < .2 ? 0 : rand(.06, .3) * (Math.random() < .22 ? 2.6 : 1); if (tip) { put(...f(a, 0)); put(...f(b, 0)); put(...f(rand(a, b), tip)); } a = b; } };
      edge(w, (a, d) => [a, d]); edge(w, (a, d) => [a, h - d]); edge(h, (a, d) => [d, a]); edge(h, (a, d) => [w - d, a]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return g;
  }

  function mend(slot, i) { const n = (uses.get(i) ?? 1) - 1; if (n > 0) uses.set(i, n); else { uses.delete(i); setPane(i, true); } }
  function repair(slot) {
    for (const j of slot.jobs) j.undo(); slot.jobs = []; slot.left = 0; slot.moving = 0;
    slot.chunks.visible = slot.jag.visible = slot.rim.visible = slot.debris.visible = false; for (const h of slot.holes) breaches.close(h); slot.holes = []; for (const d of [...slot.cracks, ...slot.soot]) d.visible = false; for (const c of slot.cables) c.pivot.visible = false;
  }
  /** Лагодить усе в радіусі r від точки; повертає, скільки лишилось. */
  function fix(slot, x, z, r = 1.9) {
    slot.jobs = slot.jobs.filter((j) => { if (Math.hypot(j.x - x, j.z - z) > r) return true; j.undo(); return false; });
    for (const b of slot.bits) if (!b.gone && Math.hypot(b.pos.x - x, b.pos.z - z) < r + .3) b.gone = true; place(slot, 1);
    const k = clamp(slot.jobs.length / slot.total, 0, 1); for (const d of slot.soot) d.material.opacity = k; return slot.jobs.length;
  }
  /** Точки, які має обійти бригада: від найближчої до from. */
  function route(slot, from) {
    const cells = new Map(); for (const j of slot.jobs) { const id = `${Math.round(j.x / 2.1)}|${Math.round(j.z / 2.1)}`, c = cells.get(id) ?? { x: 0, y: 0, z: 0, n: 0 }; c.x += j.x; c.y += j.y; c.z += j.z; c.n++; cells.set(id, c); }
    const left = [...cells.values()].map((c) => new THREE.Vector3(c.x / c.n, c.y / c.n, c.z / c.n)), out = []; let at = from; while (left.length) { left.sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z)); out.push(at = left.shift()); } return out;
  }

  // Дві внутрішні стіни, які може пробити вибух у залі.
  const WALLS = [{ z: -2, x0: -12.3, x1: -6.2 }, { z: 3.5, x0: -12.3, x1: -8.2 }];
  let last = '';
  function pickKind() { let r = Math.random() * Object.entries(KINDS_OF_HIT).reduce((n, [k, o]) => n + (k === last ? 0 : o.weight), 0); for (const [k, o] of Object.entries(KINDS_OF_HIT)) if (k !== last && (r -= o.weight) <= 0) return k; return 'facade'; }
  /** p: точка на фасаді, side: { x, z } нормаль назовні. Повертає { kind, at }: де саме вибухнуло. */
  function hit(p, side, kind = pickKind()) {
    last = kind; const cfg = KINDS_OF_HIT[kind], inset = rand(...cfg.inset), BREAK_R = cfg.panes[1], MAX_BROKEN = cfg.panes[0];
    const c = new THREE.Vector3(clamp(p.x - side.x * inset, -12.6, 12.6), rand(...cfg.y), clamp(p.z - side.z * inset, -8.3, 7.4));
    const slot = slots.reduce((a, b) => (b.left < a.left ? b : a)); if (slot.left > 0) repair(slot); slot.left = LIMIT; blink = 3.2; slot.p = c.clone().setY(0); slot.side = side; slot.kind = kind;
    // Скло: ближнє вилітає, далі лишаються тріщини.
    const near = glass.panes.map((g, i) => ({ g, i, d: Math.hypot(Math.max(g.min.x - p.x, 0, p.x - g.max.x), Math.max(g.min.z - p.z, 0, p.z - g.max.z)) })).filter((o) => o.g.facade && o.d < CRACK_R).sort((a, b) => a.d - b.d), inner = kind === 'through' ? glass.panes.map((g, i) => ({ g, i, d: Math.hypot(Math.max(g.min.x - c.x, 0, c.x - g.max.x), Math.max(g.min.z - c.z, 0, c.z - g.max.z)) })).filter((o) => !o.g.facade && o.g.min.z > -8.6 && o.d < 4.6) : [];
    const out = near.filter((o) => o.d < BREAK_R).slice(0, MAX_BROKEN).concat(inner), whole = near.filter((o) => !out.includes(o) && !uses.has(o.i) && o.g.max.y - o.g.min.y > 1.5);
    for (const { i } of out) { setPane(i, false); uses.set(i, (uses.get(i) ?? 0) + 1); job(slot, clamp((glass.panes[i].min.x + glass.panes[i].max.x) / 2, -12, 12), 1.4, (glass.panes[i].min.z + glass.panes[i].max.z) / 2, () => mend(slot, i)); }
    slot.jag.geometry.dispose(); slot.jag.geometry = jagged(out.map((o) => o.g), p); slot.jag.visible = out.length > 0;
    slot.cracks.forEach((m, k) => { const o = whole[k]; m.visible = !!o; if (!o) return; m.material.opacity = 1; job(slot, (o.g.min.x + o.g.max.x) / 2, 1.4, (o.g.min.z + o.g.max.z) / 2, () => { m.visible = false; }); const { min, max, alongZ } = o.g; m.position.set((min.x + max.x) / 2 - (alongZ ? side.x * .02 : 0), (min.y + max.y) / 2, (min.z + max.z) / 2 - (alongZ ? 0 : side.z * .02)); m.rotation.set(0, alongZ ? Math.PI / 2 : 0, 0); m.scale.set(alongZ ? max.z - min.z : max.x - min.x, max.y - min.y, 1); });
    // Кіптява на підлозі й стелі, з внутрішнього боку фасаду.
    slot.soot.forEach((m, k) => { const w = (kind === 'ceiling' ? [4.6, 7.6] : kind === 'floor' ? [7.6, 4] : kind === 'through' ? [8, 6.4] : [6.4, 4.4])[k], x = clamp(c.x, w / 2 - 13.05, 13.05 - w / 2), z = clamp(c.z, w / 2 - 8.55, 8.55 - w / 2); m.visible = true; m.material.opacity = 1; m.position.set(x, k ? H - .015 : .032, z); m.rotation.set(-Math.PI / 2, 0, Math.floor(rand(0, 4)) * Math.PI / 2); m.scale.set(w, w, 1); });
    // Проломи: у кожного типу влучання свої.
    const breach = (type, x, z, r, y) => { const h = breaches.open(type, x, z, r, y); if (!h) return; slot.holes.push(h); job(slot, x, type === 'up' ? 2.4 : 1, z, () => { breaches.close(h); slot.holes = slot.holes.filter((o) => o !== h); }); };
    const edgeX = side.x ? side.x * 13 : p.x, edgeZ = side.z ? side.z * 8.4 : p.z;
    if (kind === 'facade') { if (Math.random() < .55) breach('up', edgeX, edgeZ, rand(.9, 1.5)); else breach('down', edgeX, edgeZ, rand(.8, 1.2)); }
    if (kind === 'ceiling') { breach('up', c.x, c.z, rand(1.5, 2.2)); if (Math.random() < .5) breach('up', c.x + (side.x ? -side.x * 1.4 : rand(-2.6, 2.6)), c.z + (side.z ? -side.z * 1.4 : rand(-2.6, 2.6)), rand(.5, .85)); }
    if (kind === 'floor') { breach('down', c.x, c.z, rand(1.25, 1.75)); if (Math.random() < .4) breach('up', edgeX, edgeZ, rand(.6, .9)); }
    if (kind === 'through') { const w = WALLS.find((o) => Math.abs(o.z - c.z) < 3.4 && c.x > o.x0 - 2 && c.x < o.x1 + 2); if (w) breach('wall', clamp(c.x, w.x0 + 1, w.x1 - 1), w.z, rand(1.1, 1.5), rand(1.3, 1.9)); if (!w || Math.random() < .5) breach(Math.random() < .6 ? 'up' : 'down', c.x, c.z, rand(.75, 1.15)); }
    { const w = kind === 'ceiling' ? 1.6 : 1; slot.cables.forEach((o, i) => { o.pivot.visible = i < cfg.cables; if (i >= cfg.cables) return; const a = i / cfg.cables * 6.28 + rand(-.4, .4), r = rand(.7, 1.7) * w; o.pivot.position.set(clamp(c.x + Math.cos(a) * r, -12.7, 12.7), H, clamp(c.z + Math.sin(a) * r, -8.2, 8)); o.swing = rand(.5, .9); }); if (cfg.cables) job(slot, c.x, 2.2, c.z, () => { for (const o of slot.cables) o.pivot.visible = false; }); }
    slot.rim.visible = cfg.rim > 0; if (cfg.rim) { slot.rim.geometry.dispose(); slot.rim.geometry = rimGeometry(p, side, cfg.rim); }
    job(slot, p.x, 1.6, p.z, () => { slot.rim.visible = slot.jag.visible = false; });
    wreck(slot, p, side, cfg, c); slot.total = slot.jobs.length;
    if (smoke) for (let i = 0; i < 26; i++) smoke.puff(new THREE.Vector3(c.x + rand(-1, 1), rand(.4, 3.2), c.z + rand(-1, 1)), new THREE.Vector3(rand(-3, 3), rand(-.4, .8), rand(-3, 3)), rand(1.8, 3.6), rand(3, 8), .3);
    // Завал: бетон, рами, скло. Більшість летить усередину.
    slot.chunks.visible = true; slot.moving = 1;
    slot.bits.forEach((b, i) => {
      const beam = i < 12, shard = i > 124, inward = Math.random() < .8 ? -1 : 1, along = rand(-3, 3), v = beam ? rand(1, 3.4) : rand(1, 7.5), w = rand(-2.4, 2.4);
      const from = kind === 'ceiling' ? i % 5 > 0 : kind === 'through' || kind === 'floor' ? i % 3 > 0 : false; // звідки летить: з фасаду чи з центру пролому
      b.pos.set(p.x + (side.x ? inward * side.x * .2 : along), rand(.4, 3.3), p.z + (side.z ? inward * side.z * .2 : along)); b.rest = b.gone = false;
      b.vel.set(side.x ? inward * side.x * v : w, rand(-1, 3.6), side.z ? inward * side.z * v : w); if (from) { const a = rand(0, 6.28), d = kind === 'ceiling' ? 1.8 * Math.sqrt(Math.random()) : rand(.2, 1), u = kind === 'ceiling' ? rand(0, 1.3) : rand(1.5, 6.5); b.pos.set(c.x + Math.cos(a) * d, kind === 'ceiling' ? rand(3.3, 5.6) : rand(.2, 1.4), c.z + Math.sin(a) * d); b.vel.set(Math.cos(a) * u, kind === 'ceiling' ? 0 : rand(1, 5), Math.sin(a) * u); }
      b.rot.set(rand(0, 6), rand(0, 6), rand(0, 6)); b.spin.set(rand(-9, 9), rand(-9, 9), rand(-9, 9));
      if (beam) b.size.set(rand(.9, 2), .06, .06); else if (shard) b.size.set(rand(.05, .22), .012, rand(.05, .2)); else { const r = rand(.05, .16) * (Math.random() < .16 ? 2.9 : 1); b.size.set(r * rand(.8, 1.5), r * rand(.6, 1), r * rand(.8, 1.4)); }
      slot.chunks.setColorAt(i, beam ? KINDS[3] : shard ? KINDS[4] : KINDS[Math.floor(rand(0, 3))]);
    });
    slot.chunks.instanceColor.needsUpdate = true;
    // Речі поруч розлітаються.
    for (const o of grab.props) { const dx = o.pos.x - c.x, dz = o.pos.z - c.z, d = Math.hypot(dx, dz); if (d > 8) continue; const k = 8.5 * (1 - d / 9); o.vel.set(dx / (d || 1) * k, rand(2, 4.5), dz / (d || 1) * k); o.spin.set(rand(-6, 6), rand(-6, 6), rand(-6, 6)); o.sleep = false; o.still = 0; }
    return { kind, at: c };
  }

  // Уламок лежить на підлозі поверху чи тераси, за їх межами падає вниз.
  const inHole = (x, z) => slots.some((s) => s.holes.some((h) => h.kind === 'down' && Math.hypot(h.x - x, h.z - z) < h.r * .85));
  const ground = (x, z) => !inHole(x, z) && ( Math.abs(x) < 13 && Math.abs(z) < 8.5 || (x > -5.5 && x < 13 && z > -12.2 && z < 0));
  function settle(slot, dt) {
    let moving = 0;
    slot.bits.forEach((b, i) => {
      if (!b.rest && !b.gone) {
        moving++; b.vel.y -= 9.8 * dt; b.pos.addScaledVector(b.vel, dt); b.rot.x += b.spin.x * dt; b.rot.y += b.spin.y * dt; b.rot.z += b.spin.z * dt;
        const low = b.size.y * .5; if (b.pos.y < low && ground(b.pos.x, b.pos.z) && b.pos.y > -1) { b.pos.y = low; if (Math.abs(b.vel.y) > 1.6) { b.vel.y *= -.24; b.vel.x *= .6; b.vel.z *= .6; b.spin.multiplyScalar(.5); } else { b.rest = true; b.rot.x = b.rot.z = 0; b.pos.y = low + Math.random() * .02; } } else if (b.pos.y < -45) b.gone = true;
      }
    });
    slot.moving = moving;
  }
  function place(slot, k) { slot.bits.forEach((b, i) => { s3.copy(b.size).multiplyScalar(b.gone ? 0 : k); slot.chunks.setMatrixAt(i, m4.compose(b.pos, q.setFromEuler(b.rot), s3)); }); slot.chunks.instanceMatrix.needsUpdate = true; }

  const tipAt = new THREE.Vector3(), axis3 = new THREE.Vector3(); let clock = 0;
  function update(dt) {
    clock += dt; sparks.update(dt); breaches.update(dt);
    if (blink > 0) { blink -= dt; floor.dim(blink <= 0 ? 1 : Math.random() < .5 ? rand(.05, .4) : 1); }
    for (let i = motions.length - 1; i >= 0; i--) { const o = motions[i], end = o.length ?? FLY; if (o.dead) { motions.splice(i, 1); continue; } o.t = Math.min(end, o.t + dt); const m = o.run(o.t / end, o.t).clone(); for (const p of o.pieces) pose(p, m); if (o.t >= end) motions.splice(i, 1); }
    for (const slot of slots) {
      if (slot.left <= 0) continue; slot.left -= dt; if (slot.left <= 0) { repair(slot); continue; }
      if (slot.moving) { settle(slot, dt); place(slot, 1); }
      for (const c of slot.cables) if (c.pivot.visible) {
        c.swing = .07 + (c.swing - .07) * Math.exp(-.3 * dt); c.pivot.quaternion.setFromAxisAngle(axis3.set(Math.cos(c.axis), 0, Math.sin(c.axis)), Math.sin(clock * 3.1 / Math.sqrt(c.len) + c.phase) * c.swing);
        if (c.glow) c.glow.emissiveIntensity = Math.sin(clock * 23 + c.phase * 9) + Math.sin(clock * 7.3 + c.phase * 4) > -.5 ? 3.4 : .15;
        else if ((c.spark -= dt) < 0) { c.spark = rand(1.2, 6); c.pivot.updateMatrixWorld(); sparks.burst(tipAt.copy(c.tip).applyMatrix4(c.pivot.matrixWorld), 14); sound?.spark?.(tipAt); }
      }
    }
  }
  return { group, sparks, hit, update, fix, route, repair, get sites() { return slots.filter((o) => o.left > 0); }, get broken() { return uses.size; } };
}
