// Мультяшна «хмара бійки»: клуби з чорним контуром, з яких вискакують кулаки, черевики, інструменти, зірки й вигуки.
// Рухається «по двійках» (12 поз за секунду), як мальована анімація.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PUFFS = 44, FLYING = 12, DUST = 14, CURLS = 26, LIMBS = 12, STARS = 14, STEP = 1 / 12;
const rand = (a, b) => a + Math.random() * (b - a);
const WORDS = [['БАХ!', '#ffd23c'], ['ТУК!', '#ff7a4a'], ['ДЗЕНЬ!', '#6fd3ff'], ['ВЖУХ!', '#b6f06a'], ['БУМ!', '#ff5a5a'], ['ХРЯСЬ!', '#ffb0e0']];
const INK = '#2b211c';

function wordTexture([text, colour]) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 320; const g = c.getContext('2d'); g.translate(256, 160); g.lineJoin = 'round';
  g.beginPath(); for (let i = 0; i < 28; i++) { const a = i / 28 * 6.283, k = i % 2 ? .72 : rand(.9, 1); g.lineTo(Math.cos(a) * 246 * k, Math.sin(a) * 150 * k); } g.closePath(); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 9; g.strokeStyle = INK; g.stroke();
  g.rotate(-.1); g.font = `900 ${text.length > 4 ? 92 : 118}px "Arial Black", Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 20; g.strokeText(text, 0, 4); g.fillStyle = colour; g.fillText(text, 0, 4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** Предмет із простих форм; e = товщина контуру, бо обводка це та сама форма, трохи більша. */
function build(parts, e = 0) {
  return mergeGeometries(parts.map(([make, colour, at = [0, 0, 0], rot = [0, 0, 0]]) => {
    let g = make(e); g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)).setPosition(...at));
    const c = new THREE.Color(e ? INK : colour), a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) c.toArray(a, i); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
  }));
}
const ball = (r, x = 1, y = 1, z = 1) => (e) => new THREE.SphereGeometry(1, 18, 12).scale(r * x + e, r * y + e, r * z + e), bar = (r0, r1, h) => (e) => new THREE.CylinderGeometry(r0 + e, r1 + e, h + e * 2, 16), box = (x, y, z) => (e) => new THREE.BoxGeometry(x + e * 2, y + e * 2, z + e * 2);
const BLUE = '#2f5f9e', WHITE = '#fbf7ee', STEEL = '#c3ccd2', RED = '#d8483f', WOOD = '#c98a4b', BOOT = '#7a4526';
// Усі ростуть уздовж +y: від хмари назовні.
const FIST = [[bar(.075, .095, .5), BLUE, [0, .2, 0]], [bar(.105, .105, .07), WHITE, [0, .47, 0]], [ball(.14, 1, .95, .9), WHITE, [0, .6, 0]], ...[-.09, -.03, .03, .09].map((x) => [ball(.045, .8, 1.2, 1.2), WHITE, [x, .67, .085]]), [ball(.05, 1.6, .8, .8), WHITE, [.02, .57, .125]]];
const SHOE = [[bar(.085, .1, .46), BLUE, [0, .18, 0]], [bar(.1, .1, .07), '#d9b46a', [0, .42, 0]], [ball(.12, 1, 1.1, 1), BOOT, [0, .52, 0]], [ball(.15, .82, .72, 1.25), BOOT, [0, .57, .15]], [box(.2, .05, .4), INK, [0, .69, .09]]];
const WRENCH = [[box(.07, .56, .035), STEEL, [0, .3, 0]], [box(.2, .09, .04), STEEL, [0, .6, 0]], [box(.055, .15, .04), STEEL, [-.075, .69, 0]], [box(.055, .15, .04), STEEL, [.075, .69, 0]]];
const HAMMER = [[bar(.028, .033, .6), WOOD, [0, .3, 0]], [bar(.06, .06, .3), STEEL, [0, .62, 0], [0, 0, Math.PI / 2]], [bar(.072, .072, .07), RED, [.14, .62, 0], [0, 0, Math.PI / 2]]];
const BRUSH = [[bar(.028, .035, .4), WOOD, [0, .2, 0]], [box(.2, .09, .06), STEEL, [0, .43, 0]], [box(.19, .16, .05), '#f2b21f', [0, .55, 0]]];
const HELMET = [[bar(.02, .02, .4), INK, [0, .15, 0]], [ball(.19, 1, .72, 1), '#f2b21f', [0, .46, 0]], [bar(.24, .24, .025), '#f2b21f', [0, .42, .03]]];
// Голова майстра, яка на мить вистромлюється з бійки: каска, екран замість обличчя й ошелешені очі.
const HEAD = [[bar(.05, .07, .4), INK, [0, .15, 0]], [ball(.19, 1.08, .92, 1), WHITE, [0, .5, 0]], [ball(.15, 1.05, .78, .6), '#20262b', [0, .49, .115]], [box(.045, .1, .02), '#ffe27a', [-.06, .5, .2], [0, 0, .5]], [box(.045, .1, .02), '#ffe27a', [.06, .5, .2], [0, 0, -.5]], [ball(.03, 1.4, 1, .6), '#ff7a6b', [0, .425, .195]], [ball(.2, 1.06, .62, 1.06), '#f2b21f', [0, .6, -.01]], [bar(.24, .24, .025), '#f2b21f', [0, .595, .03]], [box(.05, .05, .38), '#ffd766', [0, .715, -.01]]];
const DRILL = [[bar(.05, .05, .22), RED, [0, .3, 0]], [box(.07, .1, .2), INK, [0, .22, .1]], [bar(.03, .045, .08), STEEL, [0, .45, 0]], [bar(.006, .014, .2), STEEL, [0, .59, 0]]];
const BRICK = [[box(.19, .085, .095), '#b4583e']], BOLT = [[bar(.028, .028, .13), STEEL], [bar(.055, .055, .035), STEEL, [0, .075, 0]]], PLANK = [[box(.05, .34, .022), WOOD]];
function starGeometry(e = 0) { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283 + Math.PI / 2, r = (i % 2 ? .045 : .1) + e * (i % 2 ? 1.2 : 2); s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } s.closePath(); return new THREE.ExtrudeGeometry(s, { depth: .025 + e * 2, bevelEnabled: false }).translate(0, 0, -.0125 - e); }

export function createCloud({ sound } = {}) {
  const group = new THREE.Group(), core = new THREE.Group(); group.visible = false; group.name = 'cloud'; group.add(core);
  const ramp = new THREE.DataTexture(new Uint8Array([150, 205, 255, 255]), 4, 1, THREE.RedFormat); ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
  const toon = (o) => new THREE.MeshToonMaterial({ gradientMap: ramp, ...o }), ink = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
  const round = new THREE.IcosahedronGeometry(1, 3), total = PUFFS + FLYING + DUST, body = new THREE.InstancedMesh(round, toon({ color: '#ffffff', emissive: '#6b5d4c', emissiveIntensity: .3 }), total), line = new THREE.InstancedMesh(round, ink, total);
  for (const m of [body, line]) { m.frustumCulled = false; m.raycast = () => {}; core.add(m); } body.castShadow = true;
  const cream = ['#efe2c8', '#e4d3b4', '#f6ecd8'].map((c) => new THREE.Color(c)); for (let i = 0; i < total; i++) body.setColorAt(i, cream[i % 3]);
  // Клуби розкидані по кулі рівномірно, нижні ширші: хмара стоїть на підлозі.
  const puffs = Array.from({ length: PUFFS }, (_, i) => { const y = 1 - (i + .5) / PUFFS * 2, a = i * 2.39996, r = Math.sqrt(1 - y * y), deep = i % 4 === 0 ? .45 : 1; return { home: new THREE.Vector3(Math.cos(a) * r * .82 * deep, y * .62 * deep, Math.sin(a) * r * .82 * deep), r: i % 3 === 1 ? rand(.17, .27) : rand(.3, .45), out: i % 3 === 1 ? 1.22 : 1, phase: rand(0, 6.28), pace: rand(7, 13) }; });
  // Мальовані завитки на клубах: дугами чорнила, як у коміксі.
  const curl = new THREE.InstancedMesh(new THREE.TorusGeometry(1, .075, 6, 20, 3.7), new THREE.MeshBasicMaterial({ color: '#8d7355' }), CURLS); curl.frustumCulled = false; core.add(curl); const outer = puffs.map((o, i) => i).filter((i) => i % 4 && i % 3 !== 1), FRONT = new THREE.Vector3(0, 0, 1), turnQ = new THREE.Quaternion();
  const dust = Array.from({ length: DUST }, (_, i) => ({ a: i / DUST * 6.283, t: Math.random(), pace: rand(1, 1.9), r: rand(.12, .22) }));
  const flying = Array.from({ length: FLYING }, () => ({ t: rand(0, 1), life: 1, dir: new THREE.Vector3(0, 1, 0) }));

  const skin = toon({ color: '#ffffff', vertexColors: true }), inkSkin = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
  const kinds = [FIST, SHOE, WRENCH, HAMMER, BRUSH, HELMET, HEAD, DRILL].map((p) => [build(p), build(p, .014)]);
  const limbs = Array.from({ length: LIMBS }, (_, i) => { const g = new THREE.Group(), [a, b] = kinds[[0, 1, 6, 2, 0, 3, 1, 4, 7, 0, 5, 6][i]]; g.add(new THREE.Mesh(a, skin), new THREE.Mesh(b, inkSkin)); g.visible = false; core.add(g); return { g, wait: rand(0, .7), t: 0, hold: 0 }; });
  const starSkin = toon({ color: '#ffd23c', emissive: '#c98a00', emissiveIntensity: .5 }), starA = starGeometry(), starB = starGeometry(.011);
  const scrap = [BRICK, BOLT, PLANK].map((p) => [build(p), build(p, .011)]);
  const stars = Array.from({ length: STARS }, (_, i) => { const g = new THREE.Group(), junk = i % 2 ? scrap[(i >> 1) % 3] : null; g.add(junk ? new THREE.Mesh(junk[0], skin) : new THREE.Mesh(starA, starSkin), junk ? new THREE.Mesh(junk[1], inkSkin) : new THREE.Mesh(starB, ink)); core.add(g); return { g, t: 0, life: 0, v: new THREE.Vector3(), spin: 0 }; });
  const textures = WORDS.map(wordTexture), word = new THREE.Sprite(new THREE.SpriteMaterial({ map: textures[0], transparent: true, depthWrite: false, toneMapped: false })); word.layers.set(1); word.renderOrder = 30; word.raycast = () => {}; core.add(word);
  group.traverse((o) => { o.raycast = () => {}; });

  const m = new THREE.Matrix4(), p = new THREE.Vector3(), s = new THREE.Vector3(), q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
  let clock = 0, beat = 0, size = 0, want = 0, wordAt = 0, noiseAt = 0;
  const outward = (v, low = -.1) => { const a = rand(0, 6.283), y = rand(low, .95), r = Math.sqrt(1 - y * y); return v.set(Math.cos(a) * r, y, Math.sin(a) * r); };
  const blob = (i, at, r) => { body.setMatrixAt(i, m.compose(at, q.identity(), s.setScalar(Math.max(r, .0001)))); line.setMatrixAt(i, m.compose(at, q, s.setScalar(r > .01 ? r + .024 : .0001))); };

  function draw() {
    const wobble = .06;
    puffs.forEach((o, i) => { const beatK = Math.sin(clock * o.pace + o.phase); p.copy(o.home).multiplyScalar(o.out + beatK * .1); p.x += rand(-wobble, wobble); p.y += rand(-wobble, wobble); p.z += rand(-wobble, wobble); blob(i, p, o.r * (1 + Math.cos(clock * o.pace * 1.3 + o.phase) * .16)); });
    flying.forEach((o, i) => { o.t += STEP / o.life; if (o.t >= 1) { o.t = 0; o.life = rand(.4, .8); outward(o.dir, .05); } p.copy(o.dir).multiplyScalar(.85 + o.t * 1.05); p.y *= .85; blob(PUFFS + i, p, .19 * Math.sin(Math.min(1, o.t * 1.25) * Math.PI) ** .7 || 0); });
    // Пил котиться від хмари по підлозі.
    dust.forEach((o, i) => { o.t += STEP * o.pace; if (o.t >= 1) { o.t = 0; o.a = rand(0, 6.283); } const d = .85 + o.t * .85; p.set(Math.cos(o.a) * d, -.8 + Math.sin(o.t * 3.14) * .1, Math.sin(o.a) * d); blob(PUFFS + FLYING + i, p, o.r * Math.sin(Math.min(1, o.t * 1.15 + .08) * Math.PI) ** .6 || 0); });
    for (let k = 0; k < CURLS; k++) { const i = outer[k % outer.length], o = puffs[i]; body.getMatrixAt(i, m); p.setFromMatrixPosition(m); const r = o.r * (.42 + .1 * Math.sin(k * 5)); dir.copy(o.home).normalize(); if (k >= outer.length) dir.applyAxisAngle(UP, .7); p.addScaledVector(dir, o.r * .93); q.setFromUnitVectors(FRONT, dir).multiply(turnQ.setFromAxisAngle(FRONT, k * 2.1 + Math.sin(clock * 5 + k) * .5)); curl.setMatrixAt(k, m.compose(p, q, s.setScalar(r))); } curl.instanceMatrix.needsUpdate = true;
    body.instanceMatrix.needsUpdate = line.instanceMatrix.needsUpdate = true;
    for (const o of limbs) {
      if (!o.g.visible) { if ((o.wait -= STEP) <= 0) { o.g.visible = true; o.t = 0; o.hold = rand(.25, .55); outward(dir, -.25); o.g.quaternion.setFromUnitVectors(UP, dir); o.g.rotateY(rand(0, 6.28)); o.g.position.copy(dir).multiplyScalar(.55); o.g.position.y *= .8; } continue; }
      o.t += STEP; const k = Math.min(1, o.t / .1) * (o.t > o.hold ? Math.max(0, 1 - (o.t - o.hold) / .12) : 1); o.g.scale.set(1, Math.max(.05, k), 1).multiplyScalar(1.15); o.g.rotateZ(Math.sin(o.t * 38) * .12); if (o.t > o.hold + .12) { o.g.visible = false; o.wait = rand(.05, .6); }
    }
    for (const o of stars) { if ((o.t += STEP) > o.life) { o.t = 0; o.life = rand(.45, .95); outward(o.v, .1).multiplyScalar(rand(1.8, 3)); o.g.position.copy(o.v).multiplyScalar(.3); o.spin = rand(-9, 9); } o.v.y -= 3.2 * STEP; o.g.position.addScaledVector(o.v, STEP); o.g.rotation.set(0, o.t * o.spin, o.t * o.spin * .7); o.g.scale.setScalar(1.35 * (1 - (o.t / o.life) ** 3)); }
    if (clock > wordAt) { const i = Math.floor(rand(0, WORDS.length)); word.material.map = textures[i]; wordAt = clock + rand(.7, 1.2); word.userData.from = clock; word.position.set(rand(-.8, .8), rand(.75, 1.2), rand(-.8, .8)); }
    { const t = clock - (word.userData.from ?? 0), k = t < .55 ? Math.min(1, t / .09) * (1 + .12 * Math.sin(t * 40) * Math.exp(-t * 9)) : 0; word.visible = k > 0; word.scale.set(1.0 * k, .625 * k, 1); }
  }
  /** Ставить хмару в точку (центр низу) і задає розмір: 0 ховає. */
  function show(k) { want = k; }
  function update(dt) {
    size += (want - size) * (1 - Math.exp(-9 * dt)); group.visible = size > .02; if (!group.visible) return;
    clock += dt; { const hop = Math.sin(clock * 9), v = 1 + hop * .055; core.scale.set(size / Math.sqrt(v), size * v, size / Math.sqrt(v)); core.position.y = (.92 * v + Math.max(0, hop) * .07) * size; }
    if (clock - beat > STEP) { beat = clock; core.rotation.y += rand(-.12, .2); core.rotation.z = rand(-.05, .05); draw(); }
    if (want && clock > noiseAt) { noiseAt = clock + rand(.14, .42); sound?.scuffle?.(group.position); }
  }
  return { group, show, update, get size() { return size; } };
}
