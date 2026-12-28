// Наліт: одні шахеди проходять над містом, інші пікірують на офіс із різних боків, роботи збивають їх із тераси.
// Інколи наліт великий, а окремі дрони прориваються й влучають у будівлю.
import * as THREE from 'three';
import { createStrikes } from './strikes.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PASSING = 9, MAX_ATTACK = 14, SCALE = 1.6, VOICES = 7;
const BIG = .3, BREACH = .4; // шанс великого нальоту; шанс прориву у звичайному
// Боки будівлі: нормаль, лінія фасаду, межі точок влучання вздовж нього, вага вибору.
const SIDES = [{ x: 0, z: -1, at: 8.62, lo: -9, hi: 10, weight: .46 }, { x: 1, z: 0, at: 13.12, lo: -6, hi: 5, weight: .22 }, { x: -1, z: 0, at: 13.12, lo: -6, hi: 5, weight: .22 }, { x: 0, z: 1, at: 8.72, lo: -9, hi: 9, weight: .1 }];
const FIRST = [180, 420], EVERY = [360, 840];
const DIVE_SPEED = 26, PASS_SPEED = 40, DIVE_FROM = 430, GAP = 3.6;
const RANGE = 215, BULLET = 240, LAST_LINE = 38, WRECK_LINE = 8; // відстані до будівлі: де збивають напевно й ближче чого не падають уламки
const PARTICLES = 4200, TRACERS = 150, STREET = -190;

const rand = (a, b) => a + Math.random() * (b - a);
const { clamp } = THREE.MathUtils;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---------- модель ----------
function paint(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo, n = g.attributes.position.count, c = new THREE.Color(hex), col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(col, i * 3);
  g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
}
// Корпус малюється однією картою в плані (вид згори), тому стики панелей збігаються на фюзеляжі й крилі.
const PLAN = { x: 1.35, z0: -1.5, z1: 1.9 };
function planUV(g) {
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = (p.getX(i) + PLAN.x) / (PLAN.x * 2); uv[i * 2 + 1] = (p.getZ(i) - PLAN.z0) / (PLAN.z1 - PLAN.z0); }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}
const TIP = 1.25, ROOT_Z = .84, TAIL_Z = -1.28;
const leading = (x) => x < .19 ? ROOT_Z + (.19 - x) * .5 : ROOT_Z - (x - .19) * 1.62; // злам біля фюзеляжу, далі пряма стріловидна кромка
/** Крило-дельта з товстим коренем, що плавно переходить у фюзеляж. */
function wing(side) {
  const pos = [], idx = [], nx = 14, nc = 12, w = nc * 2 + 1;
  for (let i = 0; i <= nx; i++) {
    const x = TIP * (i / nx) ** 1.25, z1 = leading(x), z0 = TAIL_Z, thick = .034 + .13 * Math.exp(-((x / .27) ** 2)) + .022 * (1 - x / TIP);
    for (let k = 0; k <= nc * 2; k++) { const c = 1 - Math.abs(k - nc) / nc, u = 1 - (1 - c) ** 1.6, h = thick * 1.9 * (Math.sqrt(1 - u) * .92 * u ** .55 + .006); pos.push(x * side, (k < nc ? -.75 : 1) * (k === nc ? 0 : h) * (k === 0 || k === nc * 2 ? .3 : 1), z0 + (z1 - z0) * u); }
  }
  for (let i = 0; i < nx; i++) for (let k = 0; k < w - 1; k++) { const p = i * w + k, q = p + w; side > 0 ? idx.push(p, p + 1, q, q, p + 1, q + 1) : idx.push(p, q, p + 1, q, q + 1, p + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return planUV(g).toNonIndexed();
}
function fin(side) {
  const shape = new THREE.Shape([[-1.42, .5], [-1.2, .5], [-.82, .03], [-.86, -.05], [-1.2, -.34], [-1.4, -.34], [-1.33, 0]].map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: .02, bevelEnabled: true, bevelSize: .008, bevelThickness: .006, bevelSegments: 1 });
  g.rotateY(-Math.PI / 2); g.translate(side * TIP + .01, 0, 0); return planUV(g.index ? g.toNonIndexed() : g);
}
function hullGeometry() {
  const nose = [[0, 1.8], [.045, 1.79], [.09, 1.755], [.135, 1.68], [.168, 1.56], [.188, 1.4], [.198, 1.22], [.2, 1.08], [.2, .5], [.198, -.3], [.185, -.9], [.15, -1.2], [.1, -1.32], [0, -1.33]];
  const body = planUV(new THREE.LatheGeometry(nose.map(([r, y]) => new THREE.Vector2(r, y)).reverse(), 26).rotateX(Math.PI / 2)).toNonIndexed();
  return mergeGeometries([body, wing(1), wing(-1), fin(1), fin(-1)]);
}
// Відкритий двигун: картер, чотири ребристі циліндри, патрубки, рама.
function engineGeometry() {
  const parts = [], steel = '#8f9496', dark = '#2c2f31', add = (g, c) => parts.push(paint(g, c));
  add(new THREE.CylinderGeometry(.075, .085, .34, 12).rotateX(Math.PI / 2).translate(0, .05, -1.46), dark);
  for (const s of [-1, 1]) for (const z of [-1.4, -1.53]) {
    add(new THREE.CylinderGeometry(.036, .036, .17, 9).rotateZ(Math.PI / 2).translate(s * .15, .05, z), steel);
    for (let i = 0; i < 3; i++) add(new THREE.CylinderGeometry(.053, .053, .012, 10).rotateZ(Math.PI / 2).translate(s * (.11 + i * .038), .05, z), dark);
    add(new THREE.CylinderGeometry(.016, .016, .13, 6).translate(s * .2, -.02, z), steel);
  }
  for (const s of [-1, 1]) add(new THREE.CylinderGeometry(.022, .026, .26, 8).rotateX(Math.PI / 2).translate(s * .2, -.085, -1.5), steel);
  return mergeGeometries(parts);
}
function propellerGeometry() {
  const parts = [paint(new THREE.ConeGeometry(.05, .15, 12).rotateX(-Math.PI / 2), '#d8d6cf')];
  for (const s of [-1, 1]) {
    const g = new THREE.BoxGeometry(.42, .075, .014, 6, 1, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const u = (p.getX(i) + .21) / .42, a = .95 - u * .65, y = p.getY(i) * (1.15 - .75 * u ** 3), z = p.getZ(i); p.setXYZ(i, p.getX(i) + .21, y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)); }
    g.computeVertexNormals(); if (s < 0) g.rotateZ(Math.PI); parts.push(paint(g, '#b9b6ae'));
  }
  return mergeGeometries(parts);
}
/** Два покриття на одній сітці: стики, люки, болти, потертості й темне кільце за носом. */
function hullMaterial(light, { base, line, wear, band, rough }) {
  const W = 1024, H = 1290, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const X = (x) => (x + PLAN.x) / (PLAN.x * 2) * W, Y = (z) => (PLAN.z1 - z) / (PLAN.z1 - PLAN.z0) * H, r = (n) => Math.random() * n;
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 260; i++) { g.globalAlpha = r(.05); g.fillStyle = i % 2 ? '#000' : '#fff'; g.beginPath(); g.ellipse(r(W), r(H), 15 + r(70), 10 + r(50), r(3), 0, 7); g.fill(); }
  g.strokeStyle = line; g.lineWidth = 3; g.globalAlpha = .8;
  const path = (...q) => { g.beginPath(); q.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](X(x), Y(z))); g.stroke(); };
  for (const s of [-1, 1]) {
    path([s * .24, .74], [s * .24, -1.28]); path([s * .24, -.45], [s * .93, -.45]); path([s * .7, 0], [s * .7, -1.06]);
    g.lineWidth = 6; path([s * .3, -1.28], [s * .3, -1.07], [s * 1.12, -1.07], [s * 1.12, -1.28]); path([s * .71, -1.07], [s * .71, -1.28]); g.lineWidth = 3;
    g.strokeRect(X(s * .48) - 34, Y(-.62), 68, 62); g.strokeRect(X(s * .93) - 24, Y(-.72), 48, 40);
    g.fillStyle = line; for (let i = 0; i < 17; i++) { g.beginPath(); g.arc(X(s * .27), Y(.6 - i * .11), 2.4, 0, 7); g.fill(); g.beginPath(); g.arc(X(s * (.3 + i * .05)), Y(-.42), 2.2, 0, 7); g.fill(); }
  }
  path([-.24, .1], [.24, .1]); path([-.24, -.75], [.24, -.75]); g.strokeRect(X(-.07), Y(-.2), X(.07) - X(-.07), 60);
  g.globalAlpha = 1; g.fillStyle = band; g.fillRect(0, Y(1.1), W, Y(1.0) - Y(1.1)); g.globalAlpha = .5; g.fillRect(X(-.05), Y(.94), X(.05) - X(-.05), 26);
  g.fillStyle = wear; for (let i = 0; i < 420; i++) { g.globalAlpha = .12 + r(.35); const s = i % 2 ? 1 : -1, x = r(1.25), edge = i % 3 ? leading(x) - r(.07) : TAIL_Z + r(.5); g.fillRect(X(s * x), Y(edge), 1 + r(7), 1 + r(4)); }
  g.fillStyle = '#17130f'; for (let i = 0; i < 26; i++) { g.globalAlpha = .06; g.beginPath(); g.ellipse(X(-.16 + r(.32)), Y(-1.15), 12 + r(20), 40 + r(60), 0, 0, 7); g.fill(); }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const mat = new THREE.MeshStandardMaterial({ map, roughness: rough, metalness: 0, side: THREE.DoubleSide });
  // Уночі силует тримають тепле світло міста знизу й тонкий контур.
  mat.onBeforeCompile = (s) => {
    s.uniforms.uLit = light.uLit;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uLit;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec3 wn = inverseTransformDirection(normal, viewMatrix); float rim = pow(1. - abs(dot(normal, normalize(vViewPosition))), 2.5);
        totalEmissiveRadiance += uLit * (vec3(.5, .3, .14) * max(-wn.y, 0.) * .16 + vec3(.3, .36, .46) * rim * .4); }`);
  };
  mat.customProgramCacheKey = () => 'raid-hull'; return mat;
}

// ---------- частинки ----------
function createParticles(light) {
  const pos = new Float32Array(PARTICLES * 3), tint = new Float32Array(PARTICLES * 3), look = new Float32Array(PARTICLES * 4);
  // Стан: швидкість, вік, тривалість, розмір від і до, непрозорість, свічення, підйом, опір.
  const S = 11, st = new Float32Array(PARTICLES * S);
  const geo = new THREE.BufferGeometry(), attrs = [['position', pos, 3], ['tint', tint, 3], ['look', look, 4]].map(([k, a, n]) => { const b = new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage); geo.setAttribute(k, b); return b; });
  geo.setDrawRange(0, 0);
  const uniforms = { uHeight: { value: 900 }, uLow: light.uLow, uSun: light.uSun };
  const mesh = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `attribute vec3 tint; attribute vec4 look; uniform float uHeight; varying vec3 vTint; varying vec4 vLook;
      void main(){ vTint = tint; vLook = look; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_PointSize = clamp(look.x * projectionMatrix[1][1] * uHeight * .5 / gl_Position.w, 1., 500.); }`,
    fragmentShader: `uniform vec3 uLow, uSun; varying vec3 vTint; varying vec4 vLook;
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
      void main(){
        vec2 q = gl_PointCoord * 2. - 1.; float r = length(q), glow = vLook.z, seed = vLook.w * 40.;
        float n = noise(q * 2.2 + seed) * .65 + noise(q * 5. + seed) * .35;
        float a = (1. - smoothstep(.35, 1., r + (n - .5) * .75)) * vLook.y; if (r > 1. || a < .004) discard;
        vec3 smoke = vTint * (uLow * .6 + uSun * .4 * (.75 - q.y * .5) + .015) * (.7 + n * .6);
        gl_FragColor = vec4(mix(smoke, vTint * (.35 + n * 1.3), glow) * a, a * (1. - glow * .85));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mesh.frustumCulled = false; mesh.layers.set(1); mesh.renderOrder = 2;
  const size = new THREE.Vector2();
  mesh.onBeforeRender = (r) => { uniforms.uHeight.value = r.getRenderTarget()?.height ?? r.getDrawingBufferSize(size).y; mesh.material.uniformsNeedUpdate = true; };
  let n = 0;
  function add(x, y, z, vx, vy, vz, life, s0, s1, alpha, glow, rise, drag, r, g, b) {
    if (n >= PARTICLES) return;
    const i = n++; pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; tint[i * 3] = r; tint[i * 3 + 1] = g; tint[i * 3 + 2] = b; look[i * 4 + 3] = Math.random();
    const o = i * S; st[o] = vx; st[o + 1] = vy; st[o + 2] = vz; st[o + 3] = 0; st[o + 4] = life; st[o + 5] = s0; st[o + 6] = s1; st[o + 7] = alpha; st[o + 8] = glow; st[o + 9] = rise; st[o + 10] = drag;
  }
  function move(from, to) {
    for (let k = 0; k < 3; k++) { pos[to * 3 + k] = pos[from * 3 + k]; tint[to * 3 + k] = tint[from * 3 + k]; }
    look[to * 4 + 3] = look[from * 4 + 3]; for (let k = 0; k < S; k++) st[to * S + k] = st[from * S + k];
  }
  function update(dt) {
    for (let i = 0; i < n; i++) {
      let o = i * S; st[o + 3] += dt;
      while (st[o + 3] >= st[o + 4]) { if (--n <= i) break; move(n, i); st[o + 3] += dt; }
      if (i >= n) break;
      const k = Math.exp(-st[o + 10] * dt), t = st[o + 3] / st[o + 4];
      st[o] *= k; st[o + 1] = st[o + 1] * k + st[o + 9] * dt; st[o + 2] *= k;
      pos[i * 3] += st[o] * dt; pos[i * 3 + 1] += st[o + 1] * dt; pos[i * 3 + 2] += st[o + 2] * dt;
      look[i * 4] = st[o + 5] + (st[o + 6] - st[o + 5]) * (1 - (1 - t) ** 2); look[i * 4 + 1] = st[o + 7] * Math.min(1, t * 12) * (1 - t) ** 1.3; look[i * 4 + 2] = st[o + 8];
    }
    geo.setDrawRange(0, n); for (const a of attrs) a.needsUpdate = true;
  }
  return { mesh, add, update, get count() { return n; } };
}

/** Відстань по горизонталі до будівлі з терасою; у out кладе напрям назовні. */
function gap(p, out) {
  const dx = Math.max(-13 - p.x, 0, p.x - 13), dz = Math.max(-12.2 - p.z, 0, p.z - 8.5), d = Math.hypot(dx, dz);
  if (out) { if (d > .01) out.set(Math.sign(p.x) * dx / d, 0, Math.sign(p.z) * dz / d); else out.set(0, 0, -1); }
  return d;
}

export function createRaid({ auto = () => false, crew, sound, city, onImpact, onShock }) {
  const group = new THREE.Group(); group.visible = false;
  const light = city.group.children.find((c) => c.material?.uniforms?.uSun)?.material.uniforms ?? { uLit: { value: 0 }, uLow: { value: new THREE.Color('#9fb6c8') }, uSun: { value: new THREE.Color(1, 1, 1) } };
  const particles = createParticles(light); group.add(particles.mesh);

  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .62, metalness: .35 }), hull = hullGeometry(), motor = engineGeometry(), blades = propellerGeometry();
  const finishes = [hullMaterial(light, { base: '#26282a', line: '#0c0d0e', wear: '#6b6c69', band: '#0a0a0b', rough: .78 }), hullMaterial(light, { base: '#a8987a', line: '#6a6458', wear: '#cfc4a8', band: '#1d1d1c', rough: .7 })];
  const exhaust = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 1.5, .35), toneMapped: false }), nozzle = new THREE.SphereGeometry(.09, 8, 6);
  const drones = Array.from({ length: PASSING + MAX_ATTACK }, (_, i) => {
    const root = new THREE.Group(), prop = new THREE.Mesh(blades, metal), body = new THREE.Mesh(hull, finishes[i % 2]); prop.position.set(0, .05, -1.72);
    root.add(body, new THREE.Mesh(motor, metal), prop); for (const s of [-1, 1]) { const m = new THREE.Mesh(nozzle, exhaust); m.position.set(s * .2, -.085, -1.64); m.scale.setScalar(.45); root.add(m); }
    root.visible = false; group.add(root);
    return { root, prop, body, attack: i >= PASSING, state: 'off', wait: 0, hp: 0, pos: V(), vel: V(), spin: V(), age: 0, puff: 0, phase: Math.random() * 9, loop: null, reach: 0 };
  });

  const bolts = Array.from({ length: TRACERS }, () => ({ on: false, pos: V(), dir: V(), left: 0, target: null }));
  const tracer = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 3.6, 1.1), toneMapped: false }), TRACERS);
  tracer.frustumCulled = false; tracer.layers.set(1); tracer.count = 0; tracer.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(tracer);
  const fires = Array.from({ length: 16 }, () => ({ left: 0, puff: 0, pos: V(), size: 1 }));

  // ---------- перешкоди ----------
  let boxes = null, near = null;
  function readCity() {
    const m = new THREE.Matrix4(), p = V(), q = new THREE.Quaternion(), s = V(); boxes = [];
    city.group.traverse((o) => {
      if (!o.isInstancedMesh) return;
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); m.decompose(p, q, s); if (s.y < 14 || Math.hypot(p.x, p.z) > 900) continue; const e = o.geometry.type === 'BoxGeometry' ? .5 : .71, own = s.x * .71 + 2, deep = s.z * .71 + 2; if (Math.abs(p.x) < own && Math.abs(p.z) < deep) continue; /* власна вежа */ boxes.push({ x0: p.x - s.x * e, x1: p.x + s.x * e, y0: p.y - s.y / 2, y1: p.y + s.y / 2, z0: p.z - s.z * e, z1: p.z + s.z * e }); }
    });
    near = boxes;
  }
  const axis = (a, d, lo, hi, range) => { if (Math.abs(d) < 1e-6) return a > lo && a < hi; let t0 = (lo - a) / d, t1 = (hi - a) / d; if (t0 > t1) [t0, t1] = [t1, t0]; range[0] = Math.max(range[0], t0); range[1] = Math.min(range[1], t1); return range[0] <= range[1]; };
  const range = [0, 1];
  function blocked(a, b, pad) {
    return near.some((o) => { range[0] = 0; range[1] = 1; return axis(a.x, b.x - a.x, o.x0 - pad, o.x1 + pad, range) && axis(a.y, b.y - a.y, o.y0 - pad, o.y1 + pad, range) && axis(a.z, b.z - a.z, o.z0 - pad, o.z1 + pad, range); });
  }
  const strikes = createStrikes({ particles, light, sound, onShock, blocked: (a, b, pad) => blocked(a, b, pad) }); group.add(strikes.group);
  const inside = (p) => near.some((o) => p.x > o.x0 && p.x < o.x1 && p.y > o.y0 && p.y < o.y1 && p.z > o.z0 && p.z < o.z1);

  // ---------- ефекти ----------
  // Спільна гра: господар розповідає про вибухи й постріли через tap, гість (replica) лише показує їх.
  let tap = null, replica = false;
  function explode(p, size, loud = true) { tap?.('boom', p, size); blow(p, size, loud); }
  function blow(p, size, loud = true) {
    const { x, y, z } = p, P = particles.add;
    P(x, y, z, 0, 0, 0, .16, 9 * size, 15 * size, 1, 1, 0, 0, 16, 11, 6);
    for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, u = rand(-.5, 1), v = rand(3, 13) * size, c = Math.sqrt(1 - u * u); P(x, y, z, Math.cos(a) * c * v, u * v, Math.sin(a) * c * v, rand(.35, .95), rand(1.2, 2.4) * size, rand(3, 5.5) * size, .9, 1, 3, 3, rand(5, 9), rand(1.5, 3), .35); }
    for (let i = 0; i < 34; i++) { const a = Math.random() * 6.28, u = rand(-.6, 1), v = rand(14, 42) * size, c = Math.sqrt(1 - u * u); P(x, y, z, Math.cos(a) * c * v, u * v, Math.sin(a) * c * v, rand(.5, 1.5), .34 * size, .1, 1, 1, -14, 1.1, 12, 6, 1.6); }
    for (let i = 0; i < 24; i++) { const a = Math.random() * 6.28, v = rand(1, 7) * size, g = rand(.12, .3); P(x + rand(-1, 1), y + rand(-1, 1), z + rand(-1, 1), Math.cos(a) * v, rand(0, 5), Math.sin(a) * v, rand(2.2, 5), 2 * size, rand(6, 11) * size, .62, 0, 1.1, 1.3, g, g * .96, g * .92); }
    if (loud) sound?.boom?.(p, size);
  }
  function sparks(p) { for (let i = 0; i < 7; i++) particles.add(p.x, p.y, p.z, rand(-9, 9), rand(-5, 9), rand(-9, 9), rand(.15, .45), .3, .08, 1, 1, -9, 1, 10, 6, 2.4); }
  function trail(d) { const g = rand(.05, .14); particles.add(d.pos.x + rand(-.4, .4), d.pos.y + rand(-.3, .3), d.pos.z + rand(-.4, .4), d.vel.x * .15, d.vel.y * .1 + 1, d.vel.z * .15, rand(1.8, 3.4), 1.3, rand(4, 6.5), .7, 0, .6, .8, g, g, g); if (Math.random() < .6) particles.add(d.pos.x, d.pos.y, d.pos.z, d.vel.x * .5, d.vel.y * .5, d.vel.z * .5, .3, 1.6, .5, .9, 1, 0, 1, 7, 2.4, .4); }
  function burn(p, size = 1) { const f = fires.find((o) => o.left <= 0); if (f) { f.left = size < 1 ? 30 * rand(.7, 1.1) : 9; f.puff = 0; f.pos.copy(p); f.size = size; } }
  function impact(d) { // дрон долетів: вибух на фасаді, скло, слід, поштовх усім, хто поруч
    const s = d.side, p = V(s.x ? s.x * s.at : clamp(d.pos.x, s.lo - 1, s.hi + 1), clamp(d.pos.y, 1.7, 2.1), s.z ? s.z * s.at : clamp(d.pos.z, s.lo - 1, s.hi + 1));
    crash(p, s);
    for (const m of crew.members) { const dx = m.pos.x - p.x, dz = m.pos.y - p.z, r = Math.hypot(dx, dz); if (r < 7.5 && !m.rig.isDown) crew.knock(m, V(m.pos.x, 1.1, m.pos.y), V(dx, 0, dz).setLength(Math.max(1.5, 9 - r))); }
    retire(d);
  }
  function crash(p, s, kind) {
    const start = p.clone(), done = onImpact?.(p, s, kind), out = done?.at.clone() ?? p.clone(); tap?.('impact', start, SIDES.indexOf(s), done?.kind); if (done?.kind !== 'through') out.add(V(s.x * 1.2, .3, s.z * 1.2)); blow(out, done?.kind === 'through' ? 1.05 : 1.5); sound?.glass?.(p);
    for (let i = 0; i < 90; i++) { const v = rand(3, 17) * (Math.random() < .45 ? -.45 : 1), w = rand(-6, 6); particles.add(p.x, p.y + rand(-1, 1), p.z, s.x * v + (s.x ? 0 : w), rand(-1, 6), s.z * v + (s.z ? 0 : w), rand(.6, 1.7), rand(.07, .17), .05, .95, 0, -10, .5, 1.5, 1.9, 2); }
    burn(V(p.x - s.x * .5, .15, p.z - s.z * .5), .3); for (const k of [-1, 1]) burn(V(p.x - s.x * rand(.8, 2) + (s.x ? 0 : k * rand(1.2, 2.2)), .1, p.z - s.z * rand(.8, 2) + (s.z ? 0 : k * rand(1.2, 2.2))), .14); hits++;
  }

  // ---------- хід нальоту ----------
  let active = false, clock = 0, hits = 0, next = rand(...FIRST), alarm = false;
  const from = V(), to = V(); let idle = true;
  function launch(d) {
    d.body.material = finishes[Math.random() < .5 ? 0 : 1]; d.state = 'fly'; d.root.visible = true; d.age = 0; d.chased = false;
    if ((d.attack || d.voiced) && drones.filter((o) => o.loop).length < VOICES) d.loop = sound?.loop?.('shahed', d.pos) ?? null;
  }
  function pickSide() { let r = Math.random(); for (const s of SIDES) if ((r -= s.weight) <= 0) return s; return SIDES[0]; }
  const AXIS = V(0, 1, 0);
  function route(d, i, flip, heading) {
    // Перебираємо шляхи, доки не знайдемо вільний від веж; кожна спроба трохи вища.
    for (let k = 0; k < 90; k++) {
      if (d.prey) { // удар по сусідній вежі: заходить збоку, щоб було видно
        const o = d.prey.out, a = Math.atan2(o.x, o.z) + (k % 2 ? 1 : -1) * rand(.35, 1.15); to.copy(d.prey.hit).addScaledVector(o, 1.5); from.set(to.x + Math.sin(a) * 380, to.y + rand(30, 80) + k, to.z + Math.cos(a) * 380); const t = clamp(-(from.x * (to.x - from.x) + from.z * (to.z - from.z)) / (380 * 380), 0, 1); if (Math.hypot(from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t) < 45) continue;
      }
      else if (d.attack) { const s = d.side, a = Math.atan2(s.x, s.z) + rand(-.8, .8), u = rand(s.lo, s.hi); to.set(s.x ? s.x * s.at : u, 2, s.z ? s.z * s.at : u); from.set(to.x + Math.sin(a) * DIVE_FROM, rand(60, 105) + k * 1.4, to.z + Math.cos(a) * DIVE_FROM); }
      else { const z = -95 - i * 34 - rand(0, 20), y = rand(38, 62) + k * 1.6; from.set(flip * 700, y, z - 90); to.set(-flip * 700, y + rand(-6, 10), z + 40); from.applyAxisAngle(AXIS, heading); to.applyAxisAngle(AXIS, heading); }
      if (!blocked(from, to, d.prey ? .5 : d.attack ? 5 : 7)) break;
    }
    d.pos.copy(from); d.reach = from.distanceTo(to); d.vel.subVectors(to, from).setLength(d.prey ? 34 : d.attack ? DIVE_SPEED : PASS_SPEED);
  }
  function start({ big = Math.random() < BIG, breach = big || Math.random() < BREACH } = {}) {
    if (!idle) return false; idle = false;
    if (!boxes) { readCity(); strikes.survey(city); }
    active = true; next = rand(...EVERY); clock = 0; hits = 0; group.visible = true; alarm = true; crew.setAlarm(true);
    const flip = Math.random() < .5 ? 1 : -1, attackers = big ? 9 + Math.floor(Math.random() * 6) : 4 + Math.floor(Math.random() * 3), passing = big ? PASSING : 5;
    // Основний бік один, решта заходить звідусіль; дві групи прохідних летять своїми курсами.
    const main = pickSide(), headings = [rand(-1.3, 1.3), rand(-Math.PI, Math.PI)]; let strikesLeft = big ? 4 + Math.floor(Math.random() * 3) : 2 + Math.floor(Math.random() * 2); let holes = !breach ? 0 : big ? 2 + Math.floor(Math.random() * 3) : 1;
    drones.forEach((d, i) => {
      const k = d.attack ? i - PASSING : i; if (k >= (d.attack ? attackers : passing)) return; d.prey = !d.attack && strikesLeft > 0 ? strikes.prey() : null; if (d.prey) strikesLeft--;
      d.side = Math.random() < .4 ? main : pickSide(); d.breach = d.attack && holes > 0 && Math.random() < holes / (attackers - k); if (d.breach) { holes--; while (d.side.z > 0) d.side = pickSide(); } // південна стіна глуха: влучання туди не видно
      d.state = 'wait'; d.wait = d.attack ? k * (big ? 1.9 : GAP) + rand(0, 1.5) : (k % 5) * 1.7 + (k > 4 ? 6 : 0); d.hp = d.breach ? 30 : d.attack ? 9 + k % 5 : 12; d.voiced = i < 3; route(d, k % 5, flip, headings[k > 4 ? 1 : 0]);
    });
    return true;
  }
  function retire(d) { d.state = 'off'; d.root.visible = false; d.loop?.stop(); d.loop = null; }
  /** Куля гравця: найближчий шахед біля прямої. bite: скільки здоров'я знімає. */
  function snipe(from, dir, bite) {
    let best = null, near = 420; for (const d of drones) { if (d.state !== 'fly') continue; const rel = d.pos.clone().sub(from), along = rel.dot(dir); if (along < 2 || along > near) continue; if (rel.addScaledVector(dir, -along).length() < 2.1 * SCALE + along * .012) { near = along; best = d; } }
    if (!best) return null; const at = best.pos.clone(), k = drones.indexOf(best); return { at, k, dead: !replica && wound(k, bite) };
  }
  /** Знімає здоров'я шахеда k; true, якщо збито. */
  function wound(k, bite) { const d = drones[k]; if (d?.state !== 'fly') return false; d.hp -= bite; if (d.hp > 0) return false; down(d); return true; }
  function down(d) {
    d.loop?.stop(); d.loop = null; explode(d.pos, .55);
    if (d.attack && gap(d.pos) < LAST_LINE + 22) { explode(d.pos, 1); return retire(d); }
    d.state = 'fall'; d.age = 0; d.puff = 0; d.vel.multiplyScalar(.75); d.vel.x += rand(-7, 7); d.vel.y += 2; d.spin.set(rand(-1.4, 1.4), rand(-1, 1), rand(2.5, 6) * (Math.random() < .5 ? -1 : 1)); d.fuse = rand(1.8, 5.5);
  }

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), face = V(), UP = V(0, 1, 0), O = V(), Z = V(0, 0, 1), e = new THREE.Euler(), scale = V();
  function fly(d, dt, time) {
    d.age += dt; d.pos.addScaledVector(d.vel, dt); d.reach -= d.vel.length() * dt;
    face.copy(d.vel).normalize(); q.setFromRotationMatrix(m.lookAt(face, O, UP)); d.root.quaternion.copy(q).multiply(q.setFromEuler(e.set(Math.sin(time * 1.3 + d.phase) * .025, 0, Math.sin(time * .9 + d.phase) * .1)));
    d.root.position.copy(d.pos); d.root.position.y += Math.sin(time * 1.1 + d.phase) * .4;
    d.root.scale.setScalar(SCALE * clamp(d.age * 1.5, .01, 1) * (d.attack || d.prey ? 1 : clamp(d.reach / 60, .01, 1))); d.prop.rotation.z += dt * 47;
    d.loop?.move(d.pos, d.vel); if (replica) return;
    if (d.prey) { if (d.reach <= 1.5 * SCALE) { tap?.('strike', d.prey.hit, d.prey.out); strikes.strike(d.prey.hit, d.prey.out, blow); retire(d); } } else if (d.breach) { if (d.reach <= 1.6 * SCALE) impact(d); } else if (d.attack && gap(d.pos) < LAST_LINE) { d.hp = 0; down(d); } else if (!d.attack && d.reach <= 0) retire(d);
  }
  const away = V();
  function fall(d, dt) {
    d.age += dt; d.vel.y -= 11 * dt; d.vel.multiplyScalar(Math.exp(-.22 * dt)); const near = gap(d.pos, away); if (near < 33) d.vel.addScaledVector(away, 40 * dt);
    d.pos.addScaledVector(d.vel, dt); if (!replica && gap(d.pos, away) < WRECK_LINE && d.pos.y > -40) { explode(d.pos, 1); return retire(d); }
    d.root.position.copy(d.pos); d.root.rotateX(d.spin.x * dt); d.root.rotateY(d.spin.y * dt); d.root.rotateZ(d.spin.z * dt); d.prop.rotation.z += dt * 9;
    for (d.puff += dt * 26; d.puff >= 1; d.puff--) trail(d); if (replica) return;
    const ground = d.pos.y < STREET + 3 || inside(d.pos);
    if (ground || d.age > d.fuse) { explode(d.pos, 1.15); if (ground) burn(d.pos); retire(d); }
  }

  // ---------- оборона ----------
  // Чи не затуляє сам офіс: з тераси не видно того, що нижче даху з іншого боку.
  const HOME = { x0: -13.3, x1: 13.3, y0: -60, y1: 41, z0: -8.5, z1: 8.8 };
  function sees(g, p) { range[0] = 0; range[1] = 1; const y = 1.45; return !(axis(g.pos.x, p.x - g.pos.x, HOME.x0, HOME.x1, range) && axis(y, p.y - y, HOME.y0, HOME.y1, range) && axis(g.pos.y, p.z - g.pos.y, HOME.z0, HOME.z1, range)); }
  const minds = new WeakMap(), muzzle = V(), gun = V(), lead = V(), shot = V();
  const mind = (g) => { let s = minds.get(g.rig); if (!s) minds.set(g.rig, s = { target: null, rounds: 0, wait: rand(.2, .9), at: V() }); return s; };
  function choose(g, i) {
    let best = null, score = Infinity;
    for (let k = 0; k < drones.length; k++) {
      const d = drones[k]; if (d.state !== 'fly') continue;
      const dist = Math.hypot(d.pos.x - g.pos.x, d.pos.y, d.pos.z - g.pos.y); if (dist > RANGE || !sees(g, d.pos)) continue;
      const s = dist + (d.attack ? 0 : 150) + ((i + k) % 3) * 30; if (s < score) { score = s; best = d; }
    }
    return best;
  }
  function shoot(g, target) {
    const b = bolts.find((o) => !o.on); if (!b) return;
    g.rig.muzzle(muzzle, gun); const dist = muzzle.distanceTo(target.pos);
    lead.copy(target.pos).addScaledVector(target.vel, dist / BULLET);
    shot.subVectors(lead, muzzle).normalize(); if (gun.dot(shot) < .8) return;
    const hit = Math.random() < clamp((165 - dist) / 300, .015, .4);
    if (!hit) { const w = rand(.012, .04), a = Math.random() * 6.28; shot.x += Math.cos(a) * w; shot.y += Math.sin(a) * w; shot.normalize(); }
    b.on = true; b.pos.copy(muzzle); b.dir.copy(shot); b.target = hit ? target : null; b.left = hit ? muzzle.distanceTo(lead) : 330;
    tap?.('bolt', muzzle, b.dir, b.left); g.rig.fire(); sound?.shot?.(muzzle);
  }
  function defend(dt) {
    const guards = crew.guards();
    for (let i = 0; i < guards.length; i++) {
      const g = guards[i], s = mind(g); if (!g.ready) { s.target = null; continue; }
      if (s.target?.state !== 'fly' || s.rounds <= 0 || !sees(g, s.target.pos)) { const t = choose(g, i); if (t !== s.target) s.wait = Math.max(s.wait, .35); s.target = t; if (t && s.rounds <= 0) { s.rounds = 4 + Math.floor(Math.random() * 4); s.wait = Math.max(s.wait, rand(.35, .9)); } }
      if (!s.target) { g.aim(null); continue; }
      const d = Math.hypot(s.target.pos.x - g.pos.x, s.target.pos.y, s.target.pos.z - g.pos.y);
      g.aim(s.at.copy(s.target.pos).addScaledVector(s.target.vel, d / BULLET));
      if ((s.wait -= dt) <= 0) { shoot(g, s.target); s.rounds--; s.wait = .13; }
    }
  }
  let missileAt = 2;
  function flak(site, d) {
    const b = bolts.find((o) => !o.on); if (!b) return; const dist = site.distanceTo(d.pos); lead.copy(d.pos).addScaledVector(d.vel, dist / BULLET); shot.subVectors(lead, site).normalize(); const w = .03; shot.x += rand(-w, w); shot.y += rand(-w, w); shot.z += rand(-w, w); shot.normalize();
    if (blocked(site, eyeOf.copy(site).addScaledVector(shot, 60), 0)) return; const hit = Math.random() < .025; b.on = true; b.pos.copy(site); b.dir.copy(shot); b.target = hit ? d : null; b.left = hit ? dist : dist + rand(60, 260);
  }
  const eye = V(), eyeOf = V();
  function flyBolts(dt, camera) {
    let n = 0; camera?.getWorldPosition(eye);
    for (const b of bolts) {
      if (!b.on) continue;
      const step = Math.min(BULLET * dt, b.left); b.pos.addScaledVector(b.dir, step); b.left -= step;
      if (b.left <= .01) { b.on = false; const t = b.target; b.target = null; if (t?.state === 'fly') { sparks(t.pos); if (--t.hp <= 0) down(t); } continue; }
      const w = .012 + .0011 * b.pos.distanceTo(eye); m.compose(b.pos, q.setFromUnitVectors(Z, b.dir), scale.set(w, w, 3.4)); tracer.setMatrixAt(n++, m);
    }
    tracer.count = n; if (n) tracer.instanceMatrix.needsUpdate = true;
  }

  function update(dt, time, camera) {
    if (!active) { if (auto() && (next -= dt) <= 0) start(); return; }
    if (!(dt > 0)) return;
    clock += dt; let flying = 0, threat = 0;
    for (const d of drones) {
      if (d.state === 'wait' && (d.wait -= dt) <= 0) launch(d);
      if (d.state === 'fly') fly(d, dt, time); else if (d.state === 'fall') fall(d, dt);
      if (d.state !== 'off') { flying++; if (d.state !== 'fall' && (d.attack || d.state === 'wait' || Math.hypot(d.pos.x, d.pos.z) < RANGE + 40 || d.reach > 700)) threat++; }
    }
    if (alarm && !replica) { if (threat) defend(dt); else { for (const g of crew.guards()) g.aim(null); alarm = false; crew.setAlarm(false); } }
    // Оборона міста: ракети й зенітки працюють по прохідних дронах, іноді встигають збити й того, що летить у вежу.
    const sky = drones.filter((d) => d.state === 'fly' && !d.breach && d.age > 2 && Math.hypot(d.pos.x, d.pos.z) > 60);
    if (alarm && sky.length && (missileAt -= dt) < 0) { missileAt = rand(1.8, 4.5); const free = sky.filter((d) => !d.chased && (!d.prey || Math.random() < .3)); const t = free[Math.floor(Math.random() * free.length)]; if (t && strikes.launch(t)) t.chased = true; }
    strikes.update(dt, time, { targets: sky, bolt: flak, kill: (t, p) => { if (replica) blow(p, .5); else if (t) { explode(p, .9); down(t); } else explode(p, .5); } });
    flyBolts(dt, camera);
    let burning = 0;
    for (const f of fires) if (f.left > 0) {
      burning++; f.left -= dt;
      for (f.puff += dt * 7; f.puff >= 1; f.puff--) { const g = rand(.08, .18), k = f.size, j = () => rand(-2, 2) * k; particles.add(f.pos.x + j(), f.pos.y, f.pos.z + j(), rand(-1, 2) * k, rand(4, 8) * Math.sqrt(k), rand(-1, 1) * k, k < 1 ? rand(1.6, 2.8) : rand(4, 7), 3 * k, rand(10, 16) * k, k < 1 ? .3 : .55, 0, .3, .25, g, g, g); particles.add(f.pos.x + j(), f.pos.y + k, f.pos.z + j(), 0, rand(3, 6) * Math.sqrt(k), 0, .6 * Math.sqrt(k), 3 * k, k, .8, 1, 0, 1, 6, 2, .35); }
    }
    particles.update(dt);
    if (!replica && !flying && !alarm) idle = true;
    if (idle && auto() && (next -= dt) <= 0) { start(); return; }
    if (idle && !burning && !strikes.burning && !tracer.count && !particles.count) { active = false; group.visible = false; }
  }

  // ---------- спільна гра ----------
  const STATES = ['off', 'wait', 'fly', 'fall'], n1 = (v) => Math.round(v * 10) / 10;
  const snapshot = () => (idle ? null : { alarm, d: drones.flatMap((d, k) => (d.state === 'fly' || d.state === 'fall' ? [[k, STATES.indexOf(d.state), n1(d.pos.x), n1(d.pos.y), n1(d.pos.z), n1(d.vel.x), n1(d.vel.y), n1(d.vel.z), d.prey || d.attack ? 1 : 0]] : [])) });
  function follow(s) {
    replica = true; if (!s) { if (!idle) { for (const d of drones) if (d.state !== 'off') retire(d); idle = true; alarm = false; } return; }
    if (idle) { if (!boxes) { readCity(); strikes.survey(city); } idle = false; active = true; group.visible = true; } alarm = !!s.alarm;
    const seen = new Set(); for (const [k, st, x, y, z, vx, vy, vz, near] of s.d) {
      const d = drones[k]; if (!d || ![x, y, z, vx, vy, vz].every(Number.isFinite)) continue; seen.add(d); const was = d.state; if (was === 'off') { d.voiced = k < 3; d.breach = false; d.prey = near && !d.attack ? {} : null; launch(d); d.pos.set(x, y, z); } else d.pos.lerp(lead.set(x, y, z), .5);
      d.vel.set(vx, vy, vz); d.reach = 900; if (STATES[st] === 'fall' && was !== 'fall') { d.loop?.stop(); d.loop = null; d.age = 0; d.puff = 0; d.spin.set(.6, .4, 3); } d.state = STATES[st] ?? 'off';
    } for (const d of drones) if (d.state !== 'off' && !seen.has(d)) retire(d);
  }
  /** Подія від господаря. */
  function show(kind, a, b, c) {
    if (kind === 'boom') blow(a, clamp(b, .1, 2)); else if (kind === 'strike') { if (!boxes) { readCity(); strikes.survey(city); } strikes.strike(a, b, blow); } else if (kind === 'impact' && SIDES[b]) { active = true; group.visible = true; crash(a, SIDES[b], c); }
    else if (kind === 'bolt') { const o = bolts.find((x) => !x.on); if (o) { o.on = true; o.pos.copy(a); o.dir.copy(b).normalize(); o.target = null; o.left = clamp(c, 1, 400); } sound?.shot?.(a); }
  }
  return { set tap(f) { tap = f; }, snapshot, follow, show, wound, group, update, start, snipe, strikes, get hits() { return hits; }, get alarm() { return alarm; }, get active() { return !idle; }, get drones() { return drones; } };
}
