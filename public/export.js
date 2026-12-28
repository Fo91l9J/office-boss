// Розробницьке: вивозить моделі, рухи й розмітку в проєкт Unity. Запуск із консолі: (await import('/export.js')).run(__office).
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const TO = 'http://localhost:4849/', FPS = 30, send = (name, body) => fetch(TO + name, { method: 'POST', body }), v = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), m4 = new THREE.Matrix4();
const glb = (o, clips = []) => new GLTFExporter().parseAsync(o, { binary: true, onlyVisible: false, animations: clips, maxTextureSize: 2048 });
const nap = (ms) => new Promise((r) => setTimeout(r, ms));

/** Чиста копія без спрайтів, світла й шейдерних домішок; повторювані сітки розгорнуті. */
function plain(root, { skip = () => false } = {}) {
  root.updateWorldMatrix(true, true); const out = new THREE.Group(), mats = new Map(); let n = 0;
  const mat = (a) => { if (Array.isArray(a)) a = a[0]; if (mats.has(a)) return mats.get(a); const b = a.isMeshBasicMaterial ? new THREE.MeshBasicMaterial({ color: a.color, map: a.map }) : new THREE.MeshStandardMaterial({ color: a.color, map: a.map, roughness: a.roughness, metalness: a.metalness, emissive: a.emissive, emissiveMap: a.emissiveMap, emissiveIntensity: Math.min(1, a.emissiveIntensity ?? 1), vertexColors: a.vertexColors }); b.transparent = a.transparent; b.opacity = a.blending === THREE.AdditiveBlending ? Math.min(.18, a.opacity) : a.opacity; b.side = a.side; b.name = a.name || `m${mats.size}`; mats.set(a, b); return b; };
  const visit = (o, to) => { if (o.isSprite || o.isLight || skip(o)) return; let here = to;
    if (o.isMesh && o.geometry.attributes.position) { let g = o.geometry; if (o.isInstancedMesh) { const l = [], tint = new THREE.Color(); for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); const one = (g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(m4); if (o.instanceColor) { o.getColorAt(i, tint); const k = one.attributes.position.count, a = new Float32Array(k * 3); for (let j = 0; j < k; j++) a.set([tint.r, tint.g, tint.b], j * 3); one.setAttribute('color', new THREE.BufferAttribute(a, 3)); } l.push(one); } g = mergeGeometries(l); }
      const c = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv', 'color', 'skinIndex', 'skinWeight']) if (g.attributes[k]) c.setAttribute(k, g.attributes[k]); if (g.index) c.setIndex(g.index); if (!c.attributes.normal) c.computeVertexNormals(); here = new THREE.Mesh(c, mat(o.material)); if (o.instanceColor) here.material.vertexColors = true; } else here = new THREE.Group();
    here.name = (o.name || `n${n++}`) + (o.isMesh && !o.castShadow ? '~' : ''); o.matrixWorld.decompose(here.position, here.quaternion, here.scale); if (to !== out) { m4.copy(o.parent.matrixWorld).invert().multiply(o.matrixWorld).decompose(here.position, here.quaternion, here.scale); } here.userData = {}; to.add(here); for (const c of o.children) visit(c, here); };
  for (const c of root.children) visit(c, out); return out;
}
/** Записує рух вузлів: step(dt) грає один крок, nodes: [[ім'я, об'єкт]]. */
function bake(name, sec, step, nodes) {
  const n = Math.round(sec * FPS) + 1, times = [], data = nodes.map(() => ({ p: [], q: [], s: [] })); for (let i = 0; i < n; i++) { if (i) for (let k = 0; k < 2; k++) step(.5 / FPS); times.push(i / FPS); nodes.forEach(([, o], j) => { data[j].p.push(...o.position.toArray()); data[j].q.push(...o.quaternion.toArray()); const z = o.visible ? 1 : 1e-4; data[j].s.push(o.scale.x * z, o.scale.y * z, o.scale.z * z); }); }
  const still = (a, w) => { for (let i = w; i < a.length; i++) if (Math.abs(a[i] - a[i % w]) > 1e-5) return false; return true; }, tracks = []; nodes.forEach(([id], j) => { for (const [k, w, T, path] of [['p', 3, THREE.VectorKeyframeTrack, 'position'], ['q', 4, THREE.QuaternionKeyframeTrack, 'quaternion'], ['s', 3, THREE.VectorKeyframeTrack, 'scale']]) { const a = data[j][k], flat = still(a, w); tracks.push(new T(`${id}.${path}`, flat ? [0, times.at(-1)] : times, flat ? [...a.slice(0, w), ...a.slice(0, w)] : a)); } }); return new THREE.AnimationClip(name, sec, tracks);
}

export async function robots(O) {
  const order = O.rigs, info = [];
  for (let i = 0; i < order.length; i++) {
    const rig = order[i], inner = rig.root.children[0], bones = inner.children.filter((c) => c.isMesh).slice(0, 14), was = rig.root.position.clone(), turn = rig.root.rotation.y; rig.root.position.set(0, 0, 0); rig.root.rotation.y = 0; bones.forEach((b, k) => { b.name = `bone${k}`; }); rig.setMood(null); rig.lookAt(null);
    let t = 100; const step = (dt) => { t += dt; rig.update(dt, t); }, settle = () => { for (let k = 0; k < 90; k++) step(1 / 60); }; rig.setPose('stand', {}); settle(); rig.update(1 / 60, t); const clips = [];
    if (i === 0) {
      const nodes = bones.map((b) => [b.name, b]), H = inner.scale.x; info.push(H);
      for (const [name, pose, seat, sec, opt] of [['idle', 'stand', 0, 4], ['type', 'type', .47, 4], ['typeStand', 'type', 0, 4], ['talk', 'talk', 0, 4], ['talkSit', 'talk', .47, 4], ['read', 'read', 0, 7], ['lounge', 'lounge', .4, 4], ['drink', 'drink', 0, 5], ['smoke', 'smoke', 0, 6], ['draw', 'draw', 0, 4], ['point', 'point', 0, 4], ['peek', 'peek', 0, 4], ['aim', 'aim', 0, 3]]) { try { rig.setPose(pose, { seatY: seat }); settle(); clips.push(bake(name, sec, step, nodes)); } catch (e) { console.warn(name, e.message); } }
      for (const [name, v0, sec] of [['walk', 1.1, 0], ['run', 2.4, 0]]) { rig.setPose('walk', {}); const go = (dt) => { rig.root.position.z += v0 * dt; step(dt); }; for (let k = 0; k < 120; k++) go(1 / 60); const stride = 2 * Math.min(.42, .2 + v0 / H * .115) * H / v0; clips.push(bake(name, Math.round(stride * FPS) / FPS, go, nodes)); info.push([name, v0, stride]); rig.root.position.set(0, 0, 0); }
      rig.setPose('stand', {}); settle(); rig.hit(new THREE.Vector3(0, .8 * H, .1), new THREE.Vector3(0, .8, -3.2)); clips.push(bake('fall', 2, step, nodes)); clips.push(bake('rise', 4, step, nodes)); settle(); settle(); settle();
    }
    const skipDeep = plain(rig.root, { skip: (o) => !o.visible }); skipDeep.name = `robot${i}`; await send(`robot${i}.glb`, await glb(skipDeep, clips)); rig.root.position.copy(was); rig.root.rotation.y = turn; await nap(30);
  }
  return info;
}
export async function body(O, file = 'player.glb') {
  const B = O.body, root = B.root; let t = 5000; const step = (dt) => { t += dt; B.update(dt, t, { x: 0, z: 0, yaw: 0, pitch: 0, speed: 0 }); }, hold = (n) => { for (let i = 0; i < n * 60; i++) step(1 / 60); }; O.camera.position.set(0, 1.62, 0); B.beer?.(null); hold(1);
  const at = { x: 0, z: 0 }, going = (v, crouch) => (dt) => { t += dt; at.z -= v * dt; O.camera.position.set(at.x, crouch ? .98 : 1.62, at.z); B.update(dt, t, { x: at.x, z: at.z, yaw: 0, pitch: 0, speed: v }); };
  const loops = [], nodes = [], seen = new Set(); // імена реквізиту: у грі їх міряє й фарбує код
  const tag = (g, id, names) => { g.name = id; g.children.forEach((c, i) => { c.name = id + (names[i] ?? i); }); }, CIG = ['Filter', 'End', 'Band', 'Paper', 'Char', 'Ember', 'Ash'], drinks = []; root.traverse((o) => { const n = o.children.length, flat = n && o.children.every((c) => c.isMesh); if (n === 7 && flat && !o.isMesh && o.children[1].geometry.type === 'CircleGeometry') tag(o, o.parent === root ? 'butt' : 'cig', CIG); else if (n === 5 && flat && Math.abs(o.rotation.x + Math.PI / 2) < .01) drinks.push(o); else if (n === 3 && flat && o.children.every((c) => c.material.blending === THREE.AdditiveBlending) && o.parent.children.length > 4) { o.name = 'flame'; o.parent.name = 'lighter'; } }); drinks.forEach((o, i) => tag(o, ['beer', 'whisky'][i], ['Liquid', 'Glass', 'Label', 'Collar', 'Cap'])); loops.push(['tags', drinks.length]);
  root.traverse((o) => { if (o === root || o.isSprite || o.isLight || !(o.isBone || o.children.length || o.isMesh)) return; let nm = o.name || `x${nodes.length}`; while (seen.has(nm)) nm += '_'; o.name = nm; seen.add(nm); nodes.push([nm, o]); }); const clips = [], add = (n, sec) => clips.push(bake(n, sec, step, nodes));
  B.equip(null); hold(1.5); add('hands', 4);
  for (const [n, v, c, sec] of [['walk', 2.6, false, 6], ['run', 4.8, false, 5], ['crouch', 0, true, 2], ['crouchWalk', 1.43, true, 6]]) { const go = going(v, c); for (let i = 0; i < 120; i++) go(1 / 60); const clip = bake(n, sec, go, nodes);
    // Гравець під час запису йде, а в Unity його несе сам об'єкт; довжину беремо таку, де ноги повертаються в те саме положення.
    const home = clip.tracks.find((k) => k.name === 'x0.position'); for (let i = 0; i < home.values.length; i++) if (i % 3 !== 1) home.values[i] = 0;
    let best = 1e9, end = Math.round(sec * FPS); if (v) { const feet = clip.tracks.filter((k) => /^(foot|shin)[RL]\.quaternion$/.test(k.name)); for (let f = 12; f < sec * FPS; f++) { let d = f * 2e-5; for (const k of feet) for (let j = 0; j < 4; j++) for (const g of [0, 3]) if ((f + g) * 4 + j < k.values.length) d += Math.abs(k.values[(f + g) * 4 + j] - k.values[g * 4 + j]); if (d < best) { best = d; end = f; } } }
    for (const k of clip.tracks) { const w = k.values.length / k.times.length; if (k.times.length > 2) { k.times = k.times.slice(0, end + 1); k.values = k.values.slice(0, (end + 1) * w); } else k.times[1] = end / FPS; } clip.duration = end / FPS; loops.push([n, end / FPS, best]); clips.push(clip); }
  at.z = 0; O.camera.position.set(0, 1.62, 0); hold(1);
  for (const k of ['gun', 'ak']) { B.equip(k); hold(.05); add(k + 'Draw', .7); hold(1); add(k + 'Idle', 4.6); B.fire(); add(k + 'Fire', .5); B.aim(true); hold(1); add(k + 'Aim', 2); B.fire(); add(k + 'AimFire', .5); B.aim(false); hold(1); B.empty = false; B.reload(); add(k + 'Reload', B.spec.reload); hold(.5); B.empty = true; B.reload(); add(k + 'ReloadDry', B.spec.reload); B.empty = false; hold(1); }
  // Річ у двох руках: чотири ширини замість плавної, бо кліп не вміє розводити долоні.
  B.equip(null); hold(1.5); for (const w of [16, 22, 38, 42]) { B.carry(1, w / 100); hold(1); add('carry' + w, 2); B.toss(); let up = 1; clips.push(bake('toss' + w, .5, (dt) => { up *= Math.exp(-12 * dt); B.carry(up < .01 ? 0 : up, w / 100); step(dt); }, nodes)); B.carry(0, .4); hold(.6); }
  B.equip('whip'); hold(1.5); add('whipIdle', 4); B.swing?.(); add('whipSwing', .8); B.equip(null); hold(1.5); B.swing?.(); add('slap', .8); hold(1);
  // Пиво, куріння й туалет: дивиться вниз на .98 рад, очі на 1.58 м, як у грі.
  const low = (dt) => { t += dt; O.camera.position.set(0, 1.58, 0); B.update(dt, t, { x: 0, z: 0, yaw: 0, pitch: -.98, speed: 0 }); }, pee = (on) => { B.relieve(on); O.camera.position.set(0, 1.62, 0); for (let i = 0; i < 150; i++) (on ? low : step)(1 / 60); }, deep = (n, sec) => clips.push(bake(n, sec, low, nodes));
  B.beer(1); B.openBeer(); add('beerOpen', 1.5); hold(.3); add('beer', 4); B.beer(.6); hold(2); B.sip(); add('sip', 2.2); hold(.2); pee(true); loops.push(['groin', ...B.groin(new THREE.Vector3()).toArray()]); deep('peeBeer', 4); B.sip(); deep('peeSip', 2.2); pee(false); B.beer(null); hold(1);
  pee(true); deep('pee', 4); pee(false); B.smoke(true); add('smokeLight', 6.4); hold(1); add('smoke', 9); B.drag(); add('drag', 2.6); hold(.3); pee(true); deep('peeSmoke', 4); B.drag(); deep('peeDrag', 2.6); pee(false); B.smoke(false); hold(1); B.smoke(true, true); add('cigarLight', 4.2); B.smoke(false); hold(1);
  await send(file, await glb(root, clips)); return loops;
}
export async function place(O, corridor, city, tower) {
  const f = O.floor, doors = [...f.doors, ...O.corridor.doors].map((d) => ({ kind: d.kind, name: d.name, look: d.look ?? (d.frost ? 'frost' : 'glass'), x: d.x, y: d.y ?? 0, z: d.z, w: d.w, h: d.h, ry: d.ry ?? 0, turn: d.turn ?? 0, tx: d.to?.x ?? d.x, tz: d.to?.z ?? d.z, stall: !!d.stall })), lights = []; for (const g of [f.group, corridor]) { g.updateWorldMatrix(true, true); g.traverse((o) => { if (o.isPointLight || o.isSpotLight) { const p = o.getWorldPosition(new THREE.Vector3()); lights.push({ type: o.isSpotLight ? 'spot' : 'point', x: p.x, y: p.y, z: p.z, color: o.color.getHexString(), power: o.userData.power ?? o.intensity, range: o.distance, angle: o.angle ?? 0 }); } }); }
  await send('office.json', JSON.stringify({ slots: f.slots.map((k) => ({ id: k.id, kind: k.kind, x: k.x, z: k.z, ry: k.ry ?? 0, pose: k.pose ?? '', seatY: k.seatY ?? 0 })), blocks: f.blockers.map((b) => ({ x: b.x, z: b.z, w: b.w, d: b.d, h: b.h ?? 3 })), doors, lights })); const size = {};
  for (const [n, g] of Object.entries({ office: f.group, corridor, tower, city })) { if (!g) continue; const b = await glb(plain(g)); size[n] = b.byteLength; await send(n + '.glb', b); await nap(50); } return { size, lights: lights.length, doors: doors.length };
}
/** Речі, які можна взяти: шорсткість і металевість лежать у uv. */
export async function things(O) {
  const { createGrab } = await import('./grab.js'), g = createGrab({ camera: O.camera, nav: { hits: () => false, resolve() {} }, crew: null }), info = [];
  for (const [i, o] of g.props.entries()) { const geo = o.mesh.geometry.clone(); geo.setAttribute('uv', geo.attributes.surf.clone()); geo.deleteAttribute('surf'); const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true })); m.name = 'thing' + i; const r = new THREE.Group(); r.add(m); await send(`thing${i}.glb`, await glb(r)); info.push([o.name, o.pos.x, o.pos.z, geo.attributes.position.count]); }
  return info;
}
/** Поза навпочіпки в осях моделі: з неї робот підводиться після падіння. */
export async function squat(O) {
  const rig = O.rigs[0], inner = rig.root.children[0], bones = inner.children.filter((c) => c.isMesh).slice(0, 14); rig.setPose('crouch', {}); for (let i = 0; i < 120; i++) rig.update(1 / 60, 100 + i / 60);
  const p = bones.map((b) => b.position.toArray()).flat(), q = bones.map((b) => b.quaternion.toArray()).flat(), cut = (l) => l.map((x) => +x.toFixed(4)); rig.setPose('stand', {}); await send('crouch.json', JSON.stringify({ p: cut(p), q: cut(q) })); return cut(p);
}
/** Сам офіс разом із книжками бібліотеки, які у грі живуть окремо. */
export async function hall(O) { const g = O.corridor.group ?? O.scene.children.find((c) => c.children.includes(O.corridor.doors[0]?.group)); const b = await glb(plain(g, { skip: (o) => !o.visible })); await send('corridor.glb', b); return b.byteLength; }
export async function office(O) { const books = O.scene.children.find((o) => o.isInstancedMesh && o.geometry.parameters?.depth === .19), g = plain(O.floor.group, { skip: (o) => !o.visible }); if (books) { const h = new THREE.Group(); h.add(books.clone()); g.add(...plain(h).children); } const b = await glb(g); await send('office.glb', b); return [b.byteLength, !!books]; }
/** Синтезовані звуки у WAV: три варіанти кожного, бо кожен виклик трохи інший. */
export async function sounds() {
  const { createSound } = await import('./sound.js'), at = new THREE.Vector3(), R = 44100, done = [];
  const list = { shot: 1.2, spark: .6, click: .4, latch: .6, step: .6, ding: 1.8, punch: .7, slap: .6, crack: 1, whoosh: .6, fall: 1.2, bump: .6, paper: .8, thunk: .6, key: .3, mouse: .3, beep: .6, open: .8, glass: 1.2, bang: .8, lighter: .7, inhale: 1.2, exhale: 1.6, cheer: 0, voice: 1.6, scuffle: .8, grab: .5, toss: .6, gulp: .7, fridge: 1.4, door: 1.4, boom: 4, flush: 5, switch: .6, trickle: 1.4 };
  for (const [name, sec] of Object.entries(list)) for (let i = 0; i < (sec ? 3 : 0); i++) {
    const c = new OfflineAudioContext(2, Math.ceil(R * sec), R), s = createSound({ context: c }); try { const moods = ['happy', 'angry', 'curious']; if (name === 'step') s.step(at, { kind: i ? 'player' : 'robot' }); else if (name === 'voice') s.voice(at, { mood: moods[i], length: 5 }); else if (['whoosh', 'thunk'].includes(name)) s[name](0); else if (name === 'crack' || name === 'slap' || name === 'punch' || name === 'grab' || name === 'toss') s[name](); else s[name](at); } catch (e) { done.push(name + e.message); continue; }
    const b = await c.startRendering(), n = b.length, d = new DataView(new ArrayBuffer(44 + n * 4)), w = (o, t) => [...t].forEach((x, k) => d.setUint8(o + k, x.charCodeAt(0))); let peak = 0; w(0, 'RIFF'); d.setUint32(4, 36 + n * 4, true); w(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 2, true); d.setUint32(24, R, true); d.setUint32(28, R * 4, true); d.setUint16(32, 4, true); d.setUint16(34, 16, true); w(36, 'data'); d.setUint32(40, n * 4, true);
    const L = b.getChannelData(0), Q = b.getChannelData(1); for (let k = 0; k < n; k++) { peak = Math.max(peak, Math.abs(L[k])); d.setInt16(44 + k * 4, Math.max(-1, Math.min(1, L[k])) * 32767, true); d.setInt16(46 + k * 4, Math.max(-1, Math.min(1, Q[k])) * 32767, true); } await send(`${name}${i}.wav`, d.buffer); done.push(`${name}${i}:${peak.toFixed(2)}`);
  } return done.join(' ');
}
