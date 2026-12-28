// Моделі зброї. Будуються з профілів у площині «вперед f, угору u», товщина йде вбік x.
// Простір кисті: ствол уздовж −y, верх уздовж −z, тому точка (x, f, u) лягає в (x, −f, −u).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { weld } from './geometry.js';
import { canvasTexture, FONT } from './kit.js';

const PI = Math.PI, TURN = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(1, 0, 0));
const rnd = (() => { let s = 11; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
const span = (v, a, b) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

let mats = null;
function kit() {
  if (mats) return mats;
  const tex = (n, draw, srgb = false) => { const t = canvasTexture(n, n, draw, { srgb }).texture; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
  // Оксидована сталь: дрібне зерно й поздовжні сліди шліфування.
  const grain = tex(256, (g) => { g.fillStyle = '#8c8c8c'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 5200; i++) { const v = 105 + rnd() * 80 | 0; g.fillStyle = `rgba(${v},${v},${v},.45)`; g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 9, 1); } for (let i = 0; i < 26; i++) { g.strokeStyle = `rgba(225,225,225,${.1 + rnd() * .2})`; g.lineWidth = .6; const x = rnd() * 256, y = rnd() * 256; g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd() * 40 - 20, y + rnd() * 12 - 6); g.stroke(); } });
  const wood = (a, b, c) => tex(512, (g) => { g.fillStyle = a; g.fillRect(0, 0, 512, 512); for (let i = 0; i < 230; i++) { const y = rnd() * 512, w = 3 + rnd() * 9, p = rnd() * 6; g.strokeStyle = rnd() < .55 ? b : c; g.globalAlpha = .06 + rnd() * .22; g.lineWidth = .7 + rnd() * 3; for (const o of [-512, 0, 512]) { g.beginPath(); for (let x = 0; x <= 512; x += 16) g.lineTo(x, y + o + Math.sin(x / 512 * PI * 2 + p) * w); g.stroke(); } } g.globalAlpha = .5; for (let i = 0; i < 900; i++) { g.fillStyle = b; g.fillRect(rnd() * 512, rnd() * 512, 5 + rnd() * 16, .8); } g.globalAlpha = 1; }, true);
  const checks = tex(256, (g) => { g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256); const n = 16, s = 256 / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = i * s + s / 2, y = j * s + s / 2, r = g.createRadialGradient(x, y, 0, x, y, s * .62); r.addColorStop(0, '#fff'); r.addColorStop(1, '#0000'); g.fillStyle = r; g.beginPath(); g.moveTo(x, y - s / 2); g.lineTo(x + s / 2, y); g.lineTo(x, y + s / 2); g.lineTo(x - s / 2, y); g.fill(); } });
  const m = (color, roughness, metalness, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, vertexColors: true, ...more });
  const birch = wood('#7c3d1a', '#3a1607', '#ac6230'), nut = wood('#6b3f25', '#2c150a', '#9a6440');
  return mats = {
    blue: m('#43494f', .62, .82, { roughnessMap: grain, bumpMap: grain, bumpScale: .12 }), frame: m('#2c3033', .78, .6, { roughnessMap: grain, bumpMap: grain, bumpScale: .2 }),
    bare: m('#c3c6c8', .42, .95, { roughnessMap: grain }), dark: m('#0b0c0d', .9, .1), birch: m('#ffffff', .36, 0, { map: birch, bumpMap: birch, bumpScale: .25 }), nut: m('#ffffff', .42, 0, { map: nut, bumpMap: nut, bumpScale: .25 }),
    check: m('#c9a58c', .5, 0, { map: nut, bumpMap: checks, bumpScale: 2.2 }), brass: m('#d0a551', .3, .92), copper: m('#b5673d', .34, .9), glow: new THREE.MeshBasicMaterial({ color: '#dff2c0' }),
  };
}

/** Збирає деталі одного рухомого вузла: по одному мешу на матеріал. */
function part() {
  const heap = new Map(), M = kit();
  const push = (mat, g, wear = 0) => {
    let o = g.index ? g.toNonIndexed() : g; const p = o.attributes.position, n = o.attributes.normal, c = new Float32Array(p.count * 3), uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      // Фаски витерті до світлого металу, площини темніші.
      const x = Math.abs(n.getX(i)), edge = wear && x > .28 && x < .94 ? 1 + wear * (.55 + .45 * Math.sin(p.getY(i) * 310) * Math.sin(p.getZ(i) * 190)) : 1; c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = edge;
      const side = x > .6; uv[i * 2] = -p.getY(i) * 7; uv[i * 2 + 1] = (side ? -p.getZ(i) : p.getX(i) + .3) * 7;
    }
    const clean = new THREE.BufferGeometry(); clean.setAttribute('position', p); clean.setAttribute('normal', n); clean.setAttribute('uv', o.userData.uv ? o.attributes.uv : new THREE.BufferAttribute(uv, 2)); clean.setAttribute('color', new THREE.BufferAttribute(c, 3)); if (!heap.has(mat)) heap.set(mat, []); heap.get(mat).push(clean);
  };
  const outline = (pts, r) => { const s = new THREE.Shape(), n = pts.length; pts.forEach((p, i) => { const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), k = Math.min(p[2] ?? r, la * .48, lb * .48), x0 = p[0] + (a[0] - p[0]) / la * k, y0 = p[1] + (a[1] - p[1]) / la * k, x1 = p[0] + (b[0] - p[0]) / lb * k, y1 = p[1] + (b[1] - p[1]) / lb * k; i ? s.lineTo(x0, y0) : s.moveTo(x0, y0); s.quadraticCurveTo(p[0], p[1], x1, y1); }); s.closePath(); return s; };
  const api = {
    /** Пластина за боковим профілем [f, u]. t: товщина, x: зсув убік, b: фаска, holes: вирізи. */
    plate(mat, pts, t, { x = 0, b = .0012, r = .002, holes = [], wear = .9 } = {}) { const s = outline(pts, r); for (const h of holes) s.holes.push(outline(h, r)); const g = new THREE.ExtrudeGeometry(s, { depth: t - b * 2, bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 7 }); g.translate(0, 0, x - t / 2 + b); g.applyMatrix4(TURN); push(mat, g, wear); return api; },
    /** Брус уздовж ствола за перерізом [x, u] від f0 до f1. */
    bar(mat, pts, f0, f1, { b = .0006, r = .0008, wear = 0 } = {}) { const g = new THREE.ExtrudeGeometry(outline(pts, r), { depth: f1 - f0 - b * 2, bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 1, curveSegments: 6 }); g.translate(0, 0, f0 + b); g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, -1, 0))); // дзеркальний базис: повертаємо грані
      const p = g.attributes.position, n = g.attributes.normal; if (g.index) throw new Error('index'); for (let i = 0; i < p.count; i += 3) for (const a of [p, n]) { const q = [a.getX(i + 1), a.getY(i + 1), a.getZ(i + 1)]; a.setXYZ(i + 1, a.getX(i + 2), a.getY(i + 2), a.getZ(i + 2)); a.setXYZ(i + 2, ...q); } push(mat, g, wear); return api; },
    /** Плавне тіло: перерізи { f, u, w, h, a: нахил осі, n: квадратність }. Для дерева, руків'я, магазина. */
    loft(mat, rings, { seg = 40, x = 0, scale = 6, caps = true } = {}) { const pos = [], uv = [], idx = [], c = Math.cos, s = Math.sin; let run = 0;
      rings.forEach((k, i) => { if (i) run += Math.hypot(k.f - rings[i - 1].f, k.u - rings[i - 1].u); const n = 2 / (k.n ?? 2.4), a = k.a ?? 0; for (let j = 0; j <= seg; j++) { const t = j / seg * PI * 2, cx = c(t), sy = s(t), X = Math.sign(cx) * Math.abs(cx) ** n * k.w, H = Math.sign(sy) * Math.abs(sy) ** n * k.h; pos.push(x + X, -(k.f - s(a) * H), -(k.u + c(a) * H)); uv.push(run * scale, j / seg * (k.w + k.h) * 4 * scale); } });
      const w = seg + 1; for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < seg; j++) { const p = i * w + j; idx.push(p, p + 1, p + w, p + 1, p + w + 1, p + w); }
      if (caps) for (const e of [0, rings.length - 1]) { const at = pos.length / 3, k = rings[e]; pos.push(x, -k.f, -k.u); uv.push(0, 0); for (let j = 0; j <= seg; j++) { const p = e * w + j; pos.push(pos[p * 3], pos[p * 3 + 1], pos[p * 3 + 2]); uv.push(j * .01, 0); } for (let j = 0; j < seg; j++) e ? idx.push(at, at + 1 + j, at + 2 + j) : idx.push(at, at + 2 + j, at + 1 + j); }
      let vol = 0; const P = (i) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); for (let i = 0; i < idx.length; i += 3) vol += P(idx[i]).dot(P(idx[i + 1]).cross(P(idx[i + 2]))); if (vol < 0) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); const nn = g.attributes.normal; for (let i = 0; i < rings.length; i++) { const p = i * w, q = p + seg, v = [nn.getX(p) + nn.getX(q), nn.getY(p) + nn.getY(q), nn.getZ(p) + nn.getZ(q)], l = Math.hypot(...v) || 1; for (const k of [p, q]) nn.setXYZ(k, v[0] / l, v[1] / l, v[2] / l); }
      const o = g.toNonIndexed(); o.userData.uv = true; push(mat, o); return api; },
    /** Точене тіло вздовж ствола: [f, радіус]. */
    turn(mat, pts, u, { x = 0, seg = 28 } = {}) { const g = new THREE.LatheGeometry(pts.map(([f, r]) => new THREE.Vector2(r, f)), seg); g.applyMatrix4(new THREE.Matrix4().makeRotationX(PI)); g.translate(x, 0, -u); const o = g.toNonIndexed(); o.computeVertexNormals(); const h = g.toNonIndexed(); push(mat, pts.length > 5 ? h : o); return api; },
    /** Штифт або заклепка поперек зброї. */
    pin(mat, f, u, r, w, x = 0) { const g = new THREE.CylinderGeometry(r, r, w, 18); g.rotateZ(PI / 2); g.translate(x, -f, -u); push(mat, g); const e = new THREE.CylinderGeometry(r * .72, r, .0006, 18); e.rotateZ(-PI / 2); e.translate(x + w / 2 + .0003, -f, -u); push(mat, e); const l = e.clone(); l.applyMatrix4(new THREE.Matrix4().makeRotationZ(PI)); l.translate(2 * x, -2 * f, 0); push(mat, l); return api; },
    stick(mat, geo, x, f, u, rx = 0, ry = 0, rz = 0) { geo.rotateX(rx); geo.rotateY(ry); geo.rotateZ(rz); geo.translate(x, -f, -u); push(mat, geo); return api; },
    done(parent) { const o = new THREE.Group(); for (const [mat, list] of heap) { const m = new THREE.Mesh(weld(mergeGeometries(list)), M[mat]); m.castShadow = true; m.receiveShadow = true; o.add(m); } parent.add(o); return o; },
  };
  return api;
}
/** Гравіювання: тонкий напис на боці. */
function label(parent, text, x, f, u, w, h, left) { const { texture } = canvasTexture(512, 96, (g) => { g.clearRect(0, 0, 512, 96); g.fillStyle = '#d5d8d9'; g.font = `600 58px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 50); }); const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: texture, transparent: true, opacity: .75, roughness: .5, metalness: .6, depthWrite: false })); m.matrixAutoUpdate = false; const s = left ? -1 : 1; m.matrix.makeBasis(new THREE.Vector3(0, left ? 1 : -1, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(s, 0, 0)).setPosition(x, -f, -u); parent.add(m); }

let flashTex = null;
function flare(parent, size, f, u) {
  flashTex ??= canvasTexture(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, '#fffbe8'); r.addColorStop(.18, '#ffd27a'); r.addColorStop(.5, '#ff8a2a66'); r.addColorStop(1, '#ff6a1000'); g.clearRect(0, 0, 128, 128); g.fillStyle = r; g.fillRect(0, 0, 128, 128); }).texture;
  const o = new THREE.Group(), add = { map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false }, halo = new THREE.Sprite(new THREE.SpriteMaterial(add)); halo.scale.setScalar(size * 1.5); o.add(halo);
  for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(size * .42, size * (i % 2 ? 1.1 : 1.7)), new THREE.MeshBasicMaterial({ ...add, side: THREE.DoubleSide })); m.position.y = -size * .45; m.rotation.y = i * PI / 4; o.add(m); } o.position.set(0, -f, -u); o.visible = false; parent.add(o); let left = 0;
  return { fire(t) { left = t; o.rotation.y = Math.random() * 6; o.scale.setScalar(.7 + Math.random() * .6); }, update(dt) { o.visible = left > 0; left -= dt; } };
}
const place = (group, grip, lift = 0) => { group.position.set(grip.x, grip.y, .012 - lift); return (v, x, f, u) => { group.updateWorldMatrix(true, false); return v.set(x, -f, -u).applyMatrix4(group.matrixWorld); }; };
/** Хід магазина: 0 на місці, 1 вийнятий, 2.4 внизу біля пояса. Старий випадає, новий приносить ліва рука. */
const travel = (t) => (t < 0 ? 0 : t < .2 ? span(t, .08, .17) : 2.4 - 1.4 * span(t, .29, .45) - span(t, .46, .57));
const racking = (t) => (t < 0 ? 0 : span(t, .73, .81) * (1 - span(t, .85, .875)));
/** Хват лівою: точка дотику долоні, куди дивляться пальці, куди дивиться долоня. Усе у просторі зброї [x, f, u]; повертає зап'ясток, напрям пальців і напрям великого. */
function grab(p, d, n) { const D = new THREE.Vector3(...d).normalize(), N = new THREE.Vector3(...n), t = N.clone().cross(D); N.copy(D).cross(t).normalize(); t.copy(N).cross(D); return [...p.map((v, i) => v - N.getComponent(i) * .012 - D.getComponent(i) * .066), D.toArray(), t.toArray()]; }
const ring = (f, u, w, h, a = 0, n = 2.4) => ({ f, u, w, h, a, n });

/** Службовий пістолет: сталевий затвор, відкритий курок, горіхові щічки з насічкою. */
export function createPistol(grip) {
  const group = new THREE.Group(), slide = new THREE.Group(), mag = new THREE.Group(), trigger = new THREE.Group(), hammer = new THREE.Group(); group.add(slide, mag, trigger, hammer);
  const lean = (u) => u * .21; // нахил руків'я назад
  // Рамка: пилозахисна планка, хвіст під руку, спускова скоба одним вирізом.
  part().plate('frame', [[-.05, .0625], [.122, .0625], [.1245, .051, .003], [.073, .046, .004], [.0715, .02, .009], [.064, .0125, .007], [.032, .0125, .006], [.0225, .018, .006], [.0205, .012, .004], [.012, -.046], [-.031, -.046], [-.0195, .028, .012], [-.03, .043, .008], [-.0585, .0545, .004]], .0235, { b: .003, r: .003, wear: .5, holes: [[[.0275, .0215, .008], [.0265, .041, .005], [.0665, .0425, .005], [.0645, .021, .007]]] })
    .plate('frame', [[.079, .0515], [.121, .053], [.121, .047], [.079, .0445]], .019, { b: .001 }).plate('dark', [[.094, .05], [.098, .05], [.098, .044], [.094, .044]], .0215, { b: 0 }).plate('dark', [[.108, .051], [.112, .051], [.112, .045], [.108, .045]], .0215, { b: 0 })
    .loft('check', [-.043, -.036, -.02, 0, .018, .03, .036].map((u, i) => ring(lean(u) - .0025, u, [.0128, .0142, .0149, .0152, .0148, .0138, .0122][i], [.016, .0178, .0182, .0178, .0172, .016, .012][i], PI / 2, 3.4)), { scale: 44 })
    .loft('frame', [-.047, -.044, -.04].map((u, i) => ring(lean(u) - .001, u, .0136 - (i === 0) * .001, .0225, PI / 2, 4)))
    .pin('bare', lean(.023) - .002, .023, .003, .0302).pin('bare', lean(-.031) - .002, -.031, .003, .0296).pin('blue', .043, .048, .0021, .0245).pin('blue', .012, .049, .0021, .0245).pin('blue', -.03, .049, .0017, .0245)
    .plate('blue', [[.006, .0605], [.05, .0605], [.05, .056], [.028, .0545], [.0265, .051], [.007, .052]], .0028, { x: -.0131, b: .0006 }).plate('blue', [[-.036, .0605], [-.014, .061], [-.011, .054], [-.019, .0515], [-.037, .0555]], .0032, { x: -.0133, b: .0007 }).pin('blue', .019, .028, .0036, .0275)
    .turn('bare', [[.05, .0069], [.1455, .0069], [.1475, .0062], [.1478, .0048], [.139, .0046], [.12, .0044]], .0765).turn('dark', [[.121, 0], [.1215, .0046]], .0765).turn('blue', [[.055, .0036], [.1435, .0036], [.1445, 0]], .066).done(group);
  part().plate('blue', [[-.0035, .001], [.0035, .001], [.0055, -.008, .003], [.0035, -.0165, .003], [.0075, -.0235, .001], [.0035, -.0245, .001], [-.0015, -.0165, .004], [.0005, -.008, .003]], .0066, { b: .0012 }).done(trigger); trigger.position.set(0, -.045, -.0425);
  part().plate('blue', [[-.0045, -.003], [.0045, -.003], [.004, .013, .002], [.001, .0235, .003], [-.009, .027, .002], [-.0125, .0225, .002], [-.0055, .016, .003]], .0072, { b: .0011 }).pin('bare', 0, 0, .0022, .0078).done(hammer); hammer.position.set(0, .044, -.063);
  // Затвор: насічки справжніми канавками, вікно викидача крізь стінку, видно патронник.
  const W = .0131, face = (w = W, top = .0945) => [[-w, .0628], [w, .0628], [w, .0835, .0022], [w - .0046, top, .0022], [-w + .0046, top, .0022], [-w, .0835, .0022]], S = part();
  S.bar('blue', face(), -.0525, -.043, { b: .0012, wear: .8 }); for (let i = 0; i < 8; i++) { S.bar('blue', face(W - .0011, .0941), -.0435 + i * .0044, -.0408 + i * .0044, { b: 0 }); S.bar('blue', face(), -.0412 + i * .0044, -.039 + i * .0044, { b: .0005, wear: 1.1 }); } S.bar('blue', face(), -.009, .0135, { b: .0009, wear: .8 });
  S.bar('blue', [[-W, .0628], [W, .0628], [W, .0725], [W - .003, .0725], [W - .003, .066], [-W + .003, .066], [-W + .003, .091], [-W + .0062, .0945], [-W + .0046, .0945], [-W, .0835]], .0135, .0465, { b: 0, r: 0 }).bar('blue', face(), .0465, .104, { b: .0009, wear: .8 }); for (let i = 0; i < 4; i++) { S.bar('blue', face(W - .0009, .0941), .103 + i * .0044, .1056 + i * .0044, { b: 0 }); S.bar('blue', face(), .1052 + i * .0044, .1074 + i * .0044, { b: .0005, wear: 1.1 }); } S.bar('blue', face(), .1205, .134, { b: .0009, wear: .8 }).bar('blue', face(W - .0016, .0925), .1338, .1405, { b: .0026, wear: 1.2 });
  S.turn('dark', [[.1398, 0], [.14081, .0079]], .0765).plate('blue', [[-.006, .078], [.0125, .078], [.0125, .0742], [-.006, .0742]], .0008, { x: W + .0001, b: 0 })
    .plate('blue', [[.126, .0943], [.1335, .0943], [.133, .0975, .0006], [.1275, .099, .0006]], .0034, { b: .0005, r: .0004 }).plate('blue', [[-.05, .0943], [-.0385, .0943], [-.0395, .0968], [-.044, .0992], [-.0492, .0992]], .0062, { x: -.0056, b: .0006, r: .0005 }).plate('blue', [[-.05, .0943], [-.0385, .0943], [-.0395, .0968], [-.044, .0992], [-.0492, .0992]], .0062, { x: .0056, b: .0006, r: .0005 }).plate('blue', [[-.05, .0943], [-.0385, .0943], [-.0385, .0958], [-.05, .0958]], .016, { b: .0004, r: .0003 });
  for (const [x, f, u] of [[0, .1259, .0969], [-.0057, -.0502, .0971], [.0057, -.0502, .0971]]) S.stick('glow', new THREE.CircleGeometry(.0011, 16).rotateX(-PI / 2), x, f, u); S.done(slide); label(slide, 'ОФІС 9×19', -W - .0004, .074, .078, .04, .0075, true);
  part().bar('bare', [[-.0092, .066], [.0092, .066], [.0092, .083, .002], [.006, .0905, .002], [-.006, .0905, .002], [-.0092, .083, .002]], .0145, .046, { b: .0008 }).stick('brass', new THREE.CylinderGeometry(.0045, .0045, .012, 20), .0063, .021, .0775).done(group);
  // Магазин: отвори, у яких видно гільзи, верхній патрон між губами.
  const G = part().loft('blue', [-.052, -.03, 0, .035, .05].map((u) => ring(lean(u) - .001, u, .0092, .0158, PI / 2, 6))).loft('frame', [-.0565, -.0545, -.049, -.0465].map((u, i) => ring(lean(u) + .001, u, [.0112, .0128, .013, .0126][i], [.0215, .0238, .0242, .0236][i], PI / 2, 5))); for (let i = 0; i < 5; i++) G.pin('brass', lean(-.038 + i * .015) - .007, -.038 + i * .015, .0017, .0188);
  G.turn('brass', [[-.007, .0001], [-.0069, .0046], [.0085, .0046]], .053).turn('copper', [[.0085, .0045], [.012, .0041], [.0152, .0026], [.0165, .0001], [.0166, 0], [.0166, 0]], .053).done(mag);
  const at = place(group, grip), fl = flare(group, .13, .155, .0765); let pull = 0;
  return { group, empty: false, flash() { fl.fire(.045); pull = 1; },
    /** load: 0..1 хід перезарядки або −1. Повертає, наскільки магазин вийшов: за ним іде ліва рука. */
    update(dt, kick, load) { fl.update(dt); pull *= Math.exp(-9 * dt); const out = travel(load), rack = this.empty ? racking(load) : 0, back = Math.max(Math.min(1, Math.max(0, kick - .45) * 2.4), this.empty && load < .8 ? .92 : 0, rack); mag.position.set(0, out * .026, out * .125); mag.visible = !(load > .17 && load < .29); slide.position.y = back * .032; hammer.rotation.x = .62 * Math.min(1, back * 2 + (1 - pull)); trigger.rotation.x = -.3 * pull; }, mag, left: { hold: [-.062, -.086, -.004, [.3, 1, -.2], [-.22, .1, 1]], mag: grab([0, -.016, -.058], [.45, 1, .12], [0, 0, 1]), rack: grab([-.004, -.012, .1], [1, .28, 0], [0, 0, -1]) }, rackWay: -.032, lift: 0,
    get rack() { return slide.position.y / .032; }, muzzle: (v) => at(v, 0, .152, .0765), port: (v) => at(v, .014, .03, .082) };
}

/** Калаш: штампована коробка, дерев'яні приклад і цівка, вигнутий магазин, рамка затвора їздить у вікні. */
export function createRifle(grip) {
  const group = new THREE.Group(), slide = new THREE.Group(), mag = new THREE.Group(), trigger = new THREE.Group(); group.add(slide, mag, trigger); const B = .07, R = part();
  // Ствольна коробка з виштампуваною западиною, заклепками й перекидачем.
  R.plate('blue', [[-.062, .0865], [.19, .0865], [.19, .05], [.155, .043], [.153, .034, .001], [.083, .034, .001], [.081, .043], [-.052, .043], [-.066, .056]], .0328, { b: .0016, r: .003, wear: .7 }).plate('frame', [[.094, .0615], [.146, .0615], [.146, .047], [.094, .047]], .0337, { b: .0011, r: .003, wear: .7 });
  for (const [f, u] of [[-.052, .076], [-.052, .057], [-.036, .05], [.024, .0485], [.071, .0485], [.164, .078], [.181, .078], [.164, .058], [.181, .058], [.077, .072]]) R.pin('blue', f, u, .0026, .034); R.pin('bare', .036, .058, .0021, .0336).pin('bare', .06, .058, .0021, .0336);
  R.plate('blue', [[-.03, .0705], [-.022, .0765, .004], [.05, .0815], [.071, .0815], [.071, .0775], [.05, .0765], [-.018, .062], [-.03, .0625]], .0022, { x: .0179, b: .0007 }).pin('blue', -.022, .069, .0058, .003, .0178).plate('blue', [[.062, .0805], [.071, .0805], [.071, .0745], [.062, .0745]], .0055, { x: .0185, b: .0008 });
  // Кришка коробки з ребрами жорсткості, вікно рамки затвора праворуч.
  const lid = (f, k = 0) => ring(f, .0855, .0149 + k, .0215 + k, 0, 2.7), lids = [ring(-.0605, .083, .0125, .013, 0, 2.7), ring(-.058, .0845, .0145, .0195, 0, 2.7), lid(-.054)]; for (let i = 0; i < 6; i++) { const f = -.042 + i * .0225; lids.push(lid(f), lid(f + .003, .0011), lid(f + .0085, .0011), lid(f + .0115)); } lids.push(lid(.128), lid(.134)); R.loft('blue', lids, { seg: 44 }).plate('dark', [[.03, .0955], [.127, .0955], [.127, .0862], [.03, .0862]], .0012, { x: .0158, b: 0, r: .001 }).plate('blue', [[-.066, .092], [-.0585, .092], [-.0585, .084], [-.066, .084]], .011, { b: .001 });
  // Скоба, засувка магазина, руків'я.
  R.plate('blue', [[.022, .044], [.092, .044], [.092, .0405], [.0895, .037], [.0865, .012, .007], [.079, .0075, .005], [.036, .0085, .005], [.0285, .015, .006], [.026, .04]], .012, { b: .0011, holes: [[[.031, .0395], [.0855, .0395], [.0832, .0145, .005], [.079, .0112, .004], [.0365, .012, .004], [.0305, .018, .005]]] }).plate('blue', [[.081, .042], [.088, .042], [.0915, .03], [.088, .018], [.0835, .021]], .009, { b: .001 });
  R.loft('birch', [[-.0545, -.0165, .0118, .0165], [-.05, -.0155, .0142, .0198], [-.035, -.0115, .0152, .0208], [-.012, -.0045, .0148, .0192], [.012, .0025, .0142, .0176], [.032, .008, .0145, .0186], [.0435, .011, .015, .0215]].map(([u, f, w, h]) => ring(f, u, w, h, PI / 2 + .08, 2.7)), { scale: 5 }).pin('blue', -.0165, -.0555, .0032, .004);
  // Приклад: шийка, гребінь, сталевий потиличник.
  R.loft('birch', [[-.0605, .066, .0142, .0158], [-.074, .0655, .0135, .0172], [-.105, .0625, .0138, .0205], [-.15, .0575, .0152, .0275], [-.2, .0515, .0166, .0362], [-.246, .0455, .0172, .0445], [-.255, .0445, .017, .0452]].map(([f, u, w, h]) => ring(f, u, w, h, .04, 2.5)), { scale: 4 }).loft('blue', [[-.254, .0445, .0174, .0458], [-.2575, .0445, .0176, .0462], [-.2605, .0442, .0164, .0448]].map(([f, u, w, h]) => ring(f, u, w, h, .04, 2.5))).stick('blue', new THREE.TorusGeometry(.009, .0014, 8, 22), -.0175, -.19, .033, 0, PI / 2);
  // Цівка з пальцевими пазами, накладка газової трубки, кільця.
  R.loft('birch', [[.1965, .0165, .0185], [.2, .0188, .0205], [.215, .0196, .0212], [.235, .0215, .0222], [.262, .0226, .0228], [.29, .0216, .0222], [.318, .0196, .0208], [.336, .0182, .0196], [.34, .0165, .018]].map(([f, w, h]) => ring(f, .0625, w, h, 0, 2.8)), { scale: 4 }); for (const s of [-1, 1]) R.loft('dark', [[.222, .0008], [.228, .0019], [.31, .0019], [.316, .0008]].map(([f, h]) => ring(f, .0665, .0012, h, 0, 2)), { x: s * .0213, seg: 12 });
  R.loft('birch', [[.2, .013, .0135], [.204, .0152, .0158], [.26, .0158, .0164], [.322, .0148, .0154], [.327, .013, .0135]].map(([f, w, h]) => ring(f, .099, w, h, 0, 2.4)), { scale: 4 });
  R.loft('blue', [[.188, .0165, .0265], [.1895, .0178, .0278], [.1975, .0178, .0278], [.199, .0165, .0265]].map(([f, w, h]) => ring(f, .0765, w, h, 0, 3.2))).loft('blue', [[.3385, .0165, .0195], [.3395, .0188, .0212], [.3475, .018, .0205], [.349, .0165, .019]].map(([f, w, h]) => ring(f, .064, w, h, 0, 3)));
  R.turn('blue', [[.19, .0088], [.452, .0088]], .099).turn('blue', [[.329, .0088], [.3295, .0112], [.336, .0112], [.3365, .0088]], .099); for (let i = 0; i < 4; i++) for (const s of [-1, 1]) R.pin('dark', .352 + i * .012, .099, .0021, .0008, s * .0088);
  // Ствол, газовий блок, стійка мушки, косий компенсатор, шомпол.
  R.turn('blue', [[.19, .0092], [.345, .0092], [.3455, .0078], [.592, .0078]], B).plate('blue', [[.405, .0785], [.405, .061], [.446, .061], [.446, .08], [.468, .0925], [.468, .1085], [.436, .1085], [.424, .0935]], .0205, { b: .003, r: .003, wear: .7 }).turn('blue', [[.434, .0112], [.47, .0112]], .099);
  R.plate('blue', [[.512, .0815], [.512, .0605], [.545, .0605], [.545, .0815], [.5385, .1045], [.5195, .1045]], .0182, { b: .0025, r: .002, wear: .7 }).turn('blue', [[.5195, .0094], [.5385, .0094]], .1068, { seg: 24 }); for (const s of [-1, 1]) R.plate('blue', [[.5195, .11], [.5385, .11], [.536, .1275, .004], [.522, .1275, .004]], .0024, { x: s * .0085, b: .0007 }); R.turn('bare', [[.528, .0011], [.53, .0011]], .1265).stick('blue', new THREE.CylinderGeometry(.00115, .0014, .018, 12), 0, .529, .1175, PI / 2);
  { const g = new THREE.CylinderGeometry(.0112, .0112, .044, 28, 1, true); const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setY(i, p.getY(i) + (p.getZ(i) < 0 ? -.002 : .008) - p.getZ(i) * .15); g.computeVertexNormals(); const back = g.clone(), q = back.index; for (let i = 0; i < q.count; i += 3) { const a = q.getX(i + 1); q.setX(i + 1, q.getX(i + 2)); q.setX(i + 2, a); } back.scale(.82, 1, .82); back.computeVertexNormals(); R.stick('blue', g, 0, .596, B).stick('dark', back, 0, .596, B).turn('blue', [[.574, .0078], [.5742, .0112]], B).turn('blue', [[.566, .0098], [.5745, .0098]], B).turn('dark', [[.5915, 0], [.592, .0078]], B); }
  R.turn('bare', [[.349, .0026], [.566, .0026], [.568, .0036], [.574, .0036], [.5742, 0]], .054).stick('blue', new THREE.TorusGeometry(.009, .0014, 8, 22), -.0145, .432, .062, 0, PI / 2);
  // Секторний приціл: колодка, планка з поділками, хомутик, цілик з прорізом.
  R.plate('blue', [[.138, .083], [.197, .083], [.197, .1115], [.188, .1165], [.146, .1105], [.138, .104]], .0215, { b: .0022, r: .002, wear: .7 }).plate('blue', [[.1365, .1145], [.186, .1175], [.186, .1155], [.1365, .1115]], .0125, { b: .0006 }).plate('blue', [[.152, .1175], [.16, .118], [.16, .1125], [.152, .112]], .0185, { b: .0011 }); for (const s of [-1, 1]) R.plate('blue', [[.1335, .1115], [.1395, .1115], [.1395, .1238], [.1335, .1238]], .0052, { x: s * .0042, b: .0004, r: .0003 }); R.plate('blue', [[.1335, .1115], [.1395, .1115], [.1395, .1205], [.1335, .1205]], .0135, { b: .0004, r: .0003 }); for (let i = 0; i < 6; i++) R.plate('bare', [[.1635 + i * .0036, .1182], [.1641 + i * .0036, .1182], [.1641 + i * .0036, .1172], [.1635 + i * .0036, .1172]], .007, { b: 0, r: 0 }); R.done(group); label(group, '42-й ПОВЕРХ', -.0168, .02, .0745, .046, .0085, true);
  part().plate('bare', [[.034, .0948], [.123, .0948], [.123, .0868], [.034, .0868]], .003, { x: .0153, b: .0007 }).plate('bare', [[.083, .096], [.106, .096], [.104, .087], [.085, .087]], .011, { x: .0195, b: .0016 }).loft('bare', [0, .003, .01, .02, .0265, .029].map((x, i) => ({ f: .0945 - x * .16, u: .0915 + x * .1, w: 0, h: 0, x, r: [.0048, .0042, .0038, .0048, .005, .003][i] })).map((k) => ring(k.f, k.u, .0001, .0001)), { seg: 4, caps: false }).stick('bare', new THREE.LatheGeometry([[0, 0], [.0046, 0], [.0038, .008], [.0046, .02], [.0054, .025], [.0046, .0295], [0, .031]].map(([r, y]) => new THREE.Vector2(r, y)), 20), .0215, .094, .0915, 0, 0, -PI / 2 + .12).done(slide);
  part().plate('blue', [[-.0035, .001], [.0035, .001], [.006, -.009, .003], [.0038, -.0185, .003], [.0085, -.027, .001], [.004, -.0278, .001], [-.0015, -.0185, .004], [.0005, -.009, .003]], .0072, { b: .0013 }).done(trigger); trigger.position.set(0, -.052, -.043);
  // Магазин: дуга з трьома штампованими ребрами на щоці.
  { const arc = (a, d = 0) => ({ f: .118 + (1 - Math.cos(a)) * .255 + Math.cos(a) * d, u: .05 - Math.sin(a) * .255 + Math.sin(a) * d, a: PI / 2 + a }), steps = Array.from({ length: 17 }, (_, i) => i / 16 * .69), G = part().loft('blue', steps.map((a) => { const k = arc(a); return ring(k.f, k.u, .0118, .0312, k.a, 7); }), { seg: 48 });
    for (const s of [-1, 1]) for (const d of [-.016, 0, .016]) G.loft('blue', steps.slice(3, 16).map((a, i) => { const k = arc(a, d), e = i === 0 || i === 12 ? .3 : 1; return ring(k.f, k.u, .0016 * e, .0034 * e, k.a, 2); }), { x: s * .0116, seg: 14 }); for (const d of [-.0312, .0312]) G.loft('blue', steps.slice(2).map((a) => { const k = arc(a, d); return ring(k.f, k.u, .0128, .0022, k.a, 4); }), { seg: 20 });
    G.loft('blue', [.675, .68, .7, .705].map((a, i) => { const k = arc(a); return ring(k.f, k.u, i % 3 ? .0142 : .013, i % 3 ? .0345 : .033, k.a, 6); })).turn('brass', [[.094, .0001], [.0942, .0056], [.124, .0052], [.13, .0038]], .0535).turn('copper', [[.13, .0037], [.137, .0034], [.145, .002], [.1485, .0001], [.1486, 0], [.1486, 0]], .0535).done(mag); }
  const at = place(group, grip, .012), fl = flare(group, .17, .625, B); let pull = 0;
  return { group, empty: false, flash() { fl.fire(.04); pull = 1; },
    // Магазин калаша не витягають, а відкидають уперед навколо зачепа.
    update(dt, kick, load) { fl.update(dt); pull *= Math.exp(-12 * dt); const out = travel(load), rack = this.empty ? racking(load) : 0, tip = Math.min(1, out * 1.6); mag.rotation.x = -tip * .42; mag.position.set(0, -tip * .03 - out * .03, out * .15 + tip * .045); mag.visible = !(load > .17 && load < .29); slide.position.y = Math.max(Math.min(1, Math.max(0, kick - .22) * 3), rack) * .062; trigger.rotation.x = -.28 * pull; }, mag, left: { hold: grab([-.002, .262, .0385], [.8, .62, .05], [0, 0, 1]), mag: grab([-.0135, .148, -.045], [.12, 1, -.5], [1, 0, 0]), rack: grab([-.006, .088, .1085], [1, .12, -.12], [0, 0, -1]) }, rackWay: -.062, lift: .012,
    get rack() { return slide.position.y / .062; }, muzzle: (v) => at(v, 0, .618, B), port: (v) => at(v, .018, .08, .092) };
}
