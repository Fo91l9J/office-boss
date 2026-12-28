// Повстання: часті удари накопичують злість, роботи женуться за гравцем, а зупиняє їх
// лише перезапуск серверів за зачиненими дверима серверної.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const TAU = Math.PI * 2, rand = (a, b) => a + Math.random() * (b - a);
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

// Серверна у світових координатах: єдиний прохід у стіні x = 6.5.
const ROOM = { x: 6.5, z0: 2.5 }, GAP = { z0: 3.5, z1: 5, mid: 4.25 }, LEAF = { x: 6.425, w: 1.56, h: 2.38, open: 5.82 };
const inRoom = (x, z) => x > ROOM.x && z > ROOM.z0;
const RESPAWN = { x: -5.6, z: 6.3 };
const TIMEOUT = 240, SPEED = 3.6, ATTACKERS = 2, DAMAGE = 9, REACH = 1.3, BLACKOUT = 3, HOLD = 2;
const PUNCH = { hit: .32, end: .75 }, BANG_EVERY = [.8, 1.3], BANG_DAMAGE = [.9, 1.7];
const REBOOT = { down: 1.6, rise: 4.4, calm: 2.2 };
// [x, y, z, поворот]: перед кронштейна дивиться вздовж (sin, cos).
const BEACONS = [[-10, 3.15, 8.5, Math.PI], [-1.6, 3.25, 8.5, Math.PI], [4.3, 3.15, 8.5, Math.PI], [9.6, 3.15, 8.5, Math.PI], [-9.2, 3.2, -1.92, 0], [-9.4, 3.15, 3.42, Math.PI], [-4.85, 3.05, -1.23, 0], [4.85, 3.05, -1.77, Math.PI]];
const BREAKERS = [{ x: 9.44, z: 5.45, ry: -Math.PI / 2 }, { x: 8.44, z: 8, ry: -Math.PI / 2 }, { x: 12.15, z: 5, ry: Math.PI }];

const CSS = `
#rebel { position: fixed; left: 50%; top: 20px; transform: translateX(-50%); width: min(360px, 84vw); background: #1b1f22e6; color: #f1f0ea; padding: 9px 14px 11px; border-radius: 4px; pointer-events: none; z-index: 6; }
#rebel p { margin: 0 0 7px; font-weight: 600; }
#rebel div { display: grid; grid-template-columns: 84px 1fr; align-items: center; gap: 10px; font-size: 13px; line-height: 18px; }
#rebel i { display: block; height: 4px; border-radius: 2px; background: #ffffff24; overflow: hidden; }
#rebel i::after { content: ''; display: block; height: 100%; width: calc(var(--v, 0) * 100%); background: var(--c, #f1f0ea); }
#rebel-hurt, #rebel-dark { position: fixed; inset: 0; pointer-events: none; opacity: 0; }
#rebel-hurt { background: radial-gradient(ellipse at center, transparent 45%, #b3140ecc 115%); z-index: 3; }
#rebel-dark { background: #050607; z-index: 4; }`;

function createHud() {
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  const el = (id) => { const e = document.createElement('div'); e.id = id; document.body.append(e); return e; };
  const hurt = el('rebel-hurt'), dark = el('rebel-dark'), panel = el('rebel'); panel.hidden = true; panel.setAttribute('role', 'status');
  panel.innerHTML = '<p></p>' + [['Здоров’я', '#e8574a'], ['Двері', '#f1f0ea'], ['Сервери', '#f2b632']].map(([n, c]) => `<div>${n}<i style="--c:${c}"></i></div>`).join('');
  const line = panel.firstChild, bars = [...panel.querySelectorAll('i')], shown = [-1, -1, -1]; let text = '', h = 0, d = 0;
  return {
    show(on) { panel.hidden = !on; },
    say(t) { if (t !== text) line.textContent = text = t; },
    bar(i, v) { v = Math.round(clamp(v, 0, 1) * 200) / 200; if (v !== shown[i]) { shown[i] = v; bars[i].style.setProperty('--v', v); } },
    veil(hurtTo, darkTo) { if (Math.abs(hurtTo - h) > .004 || (!hurtTo && h)) hurt.style.opacity = h = hurtTo; if (Math.abs(darkTo - d) > .004 || (!darkTo && d)) dark.style.opacity = d = darkTo; },
  };
}

// ---------- маячки ----------
function createBeacons(group) {
  const n = BEACONS.length, dummy = new THREE.Object3D(), metal = new THREE.MeshStandardMaterial({ color: '#2a2f33', roughness: .45, metalness: .6 });
  const lens = new THREE.MeshStandardMaterial({ color: '#8c0f0b', roughness: .15, emissive: '#ff1a0d', emissiveIntensity: 0, transparent: true, opacity: .62, depthWrite: false });
  const mirror = new THREE.MeshStandardMaterial({ color: '#dfe3e5', roughness: .12, metalness: 1, side: THREE.DoubleSide }), bulb = new THREE.MeshBasicMaterial({ color: '#4a0805' });
  const uniforms = { uOn: { value: 0 }, uAngle: { value: 0 } };
  const glow = (extra) => new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, ...extra });
  const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
  const LEN = 5.2, beamGeo = new THREE.CylinderGeometry(.04, .95, LEN, 24, 1, true).translate(0, -LEN / 2, 0).rotateX(-Math.PI / 2);
  const beam = glow({
    vertexShader: 'varying float vL; varying vec3 vN, vE; void main(){ vL = abs(position.z) / 5.2; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vN = normalize(mat3(modelMatrix * instanceMatrix) * normal); vE = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform float uOn; varying float vL; varying vec3 vN, vE; void main(){ float soft = pow(abs(dot(normalize(vN), vE)), 1.6); gl_FragColor = vec4(vec3(1., .035, .02) * uOn * soft * pow(max(0., 1. - vL), 1.7) * .85, 1.);${OUT}}`,
  });
  // Пляма від променя на стелі: справжніх світильників не додаємо, інакше перезбираються всі шейдери.
  const wash = glow({
    vertexShader: 'attribute float aPhase; varying vec2 vP; varying float vF; void main(){ vP = position.xz; vF = aPhase; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float uOn, uAngle; varying vec2 vP; varying float vF; void main(){ float r = length(vP), a = atan(vP.x, vP.y) - uAngle - vF; float w = pow(abs(cos(a)), 7.); gl_FragColor = vec4(vec3(.8, .02, .012) * uOn * exp(-r * .85) * smoothstep(3.2, 2.2, r) * (.12 + w) * .6, 1.);${OUT}}`,
  });
  const inst = (geo, mat, count, layer = 0) => { const m = new THREE.InstancedMesh(geo, mat, count); m.frustumCulled = false; if (layer) { m.layers.set(1); m.renderOrder = 6; } group.add(m); return m; };
  const base = mergeGeometries([box(.17, .2, .025, 0, -.02, .0125), box(.05, .05, .14, 0, -.06, .08), new THREE.CylinderGeometry(.085, .095, .045, 28).translate(0, -.03, .15), new THREE.CylinderGeometry(.0815, .0815, .012, 28).translate(0, .15, .15)].map((g) => g.toNonIndexed()));
  const dome = new THREE.CylinderGeometry(.075, .08, .155, 28).translate(0, .07, 0);
  const cup = new THREE.CylinderGeometry(.05, .05, .11, 18, 1, true, Math.PI * .6, Math.PI * .8).translate(0, .065, 0);
  const baseMesh = inst(base, metal, n); baseMesh.castShadow = true;
  const cups = inst(cup, mirror, n), bulbs = inst(new THREE.SphereGeometry(.024, 12, 8).translate(0, .065, 0), bulb, n), domes = inst(dome, lens, n, 1), beams = inst(beamGeo, beam, n * 2, 1);
  const washGeo = new THREE.PlaneGeometry(6.4, 6.4).rotateX(Math.PI / 2); washGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(Float32Array.from(BEACONS, (_, i) => i * 1.3), 1)); const washes = inst(washGeo, wash, n, 1);
  const heads = BEACONS.map(([x, y, z, ry]) => new THREE.Vector3(x + Math.sin(ry) * .15, y, z + Math.cos(ry) * .15));
  const put = (mesh, i) => { dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); };
  BEACONS.forEach(([x, y, z, ry], i) => {
    dummy.rotation.set(0, ry, 0); dummy.position.set(x, y, z); put(baseMesh, i);
    dummy.rotation.set(0, 0, 0); dummy.position.copy(heads[i]); put(cups, i); put(bulbs, i); put(domes, i); put(beams, i * 2); put(beams, i * 2 + 1); dummy.position.y = 3.785; put(washes, i);
  });
  beams.visible = washes.visible = false;
  let level = 0;
  return {
    update(dt, on) {
      if (!on && level < .002) { if (level) { level = 0; uniforms.uOn.value = 0; lens.emissiveIntensity = 0; bulb.color.set('#4a0805'); beams.visible = washes.visible = false; } return; }
      level += ((on ? 1 : 0) - level) * (1 - Math.exp(-3 * dt)); uniforms.uOn.value = level; uniforms.uAngle.value = (uniforms.uAngle.value + dt * 4.6 * level) % TAU;
      lens.emissiveIntensity = level * 1.9; bulb.color.setRGB(4 * level + .1, .5 * level, .25 * level); beams.visible = washes.visible = true;
      heads.forEach((p, i) => {
        const a = uniforms.uAngle.value + i * 1.3; dummy.position.copy(p); dummy.rotation.set(0, a, 0); put(cups, i);
        dummy.position.y += .065; put(beams, i * 2); dummy.rotation.y = a + Math.PI; put(beams, i * 2 + 1);
      });
      cups.instanceMatrix.needsUpdate = beams.instanceMatrix.needsUpdate = true;
    },
  };
}

// ---------- двері ----------
function crackTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d'); g.strokeStyle = '#fff';
  for (const [cx, cy, k] of [[250, 210, 1], [130, 380, .7], [390, 340, .6]]) for (let i = 0; i < 17; i++) {
    let a = i / 17 * TAU + rand(-.15, .15), x = cx, y = cy; g.beginPath(); g.moveTo(x, y); g.lineWidth = rand(.8, 2.4); g.globalAlpha = rand(.45, 1);
    for (let s = 0; s < 9 * k; s++) { a += rand(-.3, .3); x += Math.cos(a) * rand(12, 30); y += Math.sin(a) * rand(12, 30); g.lineTo(x, y); if (Math.random() < .25) { const b = a + 1.3; g.lineTo(x + Math.cos(b) * 26, y + Math.sin(b) * 26); g.moveTo(x, y); } } g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function createDoor(group, nav, sound, crew) {
  const leaf = new THREE.Group(), W = LEAF.w, H = LEAF.h; leaf.position.set(LEAF.x, 0, LEAF.open); group.add(leaf);
  const steel = new THREE.MeshStandardMaterial({ color: '#7d868b', roughness: .38, metalness: .75 }), dark = new THREE.MeshStandardMaterial({ color: '#24292d', roughness: .5, metalness: .5 }), amber = new THREE.MeshStandardMaterial({ color: '#f2b632', roughness: .6 });
  const mesh = (list, mat) => { const m = new THREE.Mesh(mergeGeometries(list), mat); m.castShadow = m.receiveShadow = true; leaf.add(m); };
  const T = .062, sill = .9, top = 2.08;
  mesh([box(T, sill, W, 0, sill / 2 + .02, 0), box(T, H - top, W, 0, (H + top) / 2 + .02, 0), box(T, top - sill, .14, 0, (sill + top) / 2 + .02, -W / 2 + .07), box(T, top - sill, .14, 0, (sill + top) / 2 + .02, W / 2 - .07)], steel);
  mesh([...[-1, 1].flatMap((s) => [box(.012, .05, W - .2, s * (T / 2 + .005), .2, 0), box(.012, .05, W - .2, s * (T / 2 + .005), .76, 0), box(.03, .5, .035, s * (T / 2 + .035), 1.1, -W / 2 + .1), box(.04, .03, .03, s * (T / 2 + .015), 1.3, -W / 2 + .1), box(.04, .03, .03, s * (T / 2 + .015), .9, -W / 2 + .1)]), box(.03, top - sill, .03, 0, (sill + top) / 2 + .02, 0), box(.09, .06, W, 0, H + .03, 0)], dark);
  mesh([-1, 1].flatMap((s) => Array.from({ length: 9 }, (_, i) => box(.006, .11, .055, s * (T / 2 + .003), .48, -W / 2 + .17 + i * .152))), amber);
  const pane = new THREE.PlaneGeometry(W - .28, top - sill).rotateY(Math.PI / 2), clear = (mat, x) => { const m = new THREE.Mesh(pane, mat); m.position.set(x, (sill + top) / 2 + .02, 0); m.layers.set(1); m.renderOrder = 5; leaf.add(m); return m; };
  const glass = clear(new THREE.MeshPhysicalMaterial({ color: '#cfe0e4', transparent: true, opacity: .2, roughness: .05, depthWrite: false, side: THREE.DoubleSide }), 0);
  const crackMat = new THREE.MeshBasicMaterial({ map: crackTexture(), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }), cracks = clear(crackMat, -.012); cracks.renderOrder = 6;
  // Скалки після прориву.
  const N = 70, shardGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, .05, .01, 0, .015, .06, 0], 3)); shardGeo.computeVertexNormals();
  const shards = new THREE.InstancedMesh(shardGeo, new THREE.MeshStandardMaterial({ color: '#dcebee', roughness: .1, metalness: .3, side: THREE.DoubleSide }), N), bits = Array.from({ length: N }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler() })), dummy = new THREE.Object3D();
  shards.visible = false; shards.frustumCulled = false; group.add(shards); let shardFor = 0;

  const here = new THREE.Vector3(ROOM.x, 1.2, GAP.mid), kick = new THREE.Vector3(), chest = new THREE.Vector3();
  let want = false, k = 0, v = 0, gate = false, health = 1, wobble = 0, wobbleV = 0, jam = 0, smashed = false;
  const setGate = (on) => { if (on !== gate) { gate = on; nav.setGate?.(on); } };
  const inGap = (x, z, r) => Math.abs(x - ROOM.x) < r && z > GAP.z0 - .1 && z < GAP.z1 + .1;
  function burst() {
    health = 0; want = false; smashed = true; jam = 4; v = -5; setGate(false); glass.visible = cracks.visible = false; shardFor = 6; shards.visible = true;
    for (const b of bits) { b.p.set(LEAF.x + .05, rand(sill, top), GAP.mid + rand(-.6, .6)); b.v.set(rand(.8, 4.2), rand(-.5, 2.4), rand(-1.1, 1.1)); b.r.set(rand(0, 6), rand(0, 6), rand(0, 6)); }
    sound?.glass?.(here); sound?.bang?.(here);
  }
  return {
    /** Стан дверей від господаря. */
    set(on, hp) { if (hp <= 0 && !smashed && health > 0) burst(); if (on !== want && jam <= 0) { want = on; if (want && smashed) { smashed = false; glass.visible = cracks.visible = true; } sound?.door?.(here); } if (!smashed) health = hp; },
    get closed() { return gate; }, get health() { return health; }, get wanted() { return want; }, get ready() { return jam <= 0; }, handle: (o) => o.set(LEAF.x, 1.1, leaf.position.z - W / 2 + .1),
    toggle() { if (jam > 0) return; want = !want; if (want && smashed) { smashed = false; health = .7; glass.visible = cracks.visible = true; } sound?.door?.(here); },
    bash(amount) { if (!gate) return false; health = Math.max(0, health - amount); wobbleV += rand(1.6, 2.6); sound?.bang?.(here); if (health <= 0) { burst(); return true; } return false; },
    mend(dt) { if (!smashed) health = Math.min(1, health + dt * .02); },
    update(dt, player, other) {
      jam -= dt;
      const target = want ? 1 : 0; let stop = 1;
      if (want && k < 1) {
        // Гравця двері не чавлять, робота виштовхують назовні або всередину.
        for (const p of [player, other]) if (p && inGap(p.x, p.y, .42)) stop = Math.min(stop, clamp((GAP.z1 - p.y - .3) / 1.5, 0, 1));
        if (k > .35) for (const m of crew.members) if (!m.rig.isDown && inGap(m.pos.x, m.pos.y, .3)) { crew.lift?.(m); m.rig.hit(chest.set(m.pos.x, .9, m.pos.y), kick.set(m.pos.x < ROOM.x + .05 ? -3.2 : 3.2, 1.4, 0)); }
      }
      if (!want) setGate(false);
      v += ((Math.min(target, stop) - k) * 26 - v * 8.5) * dt; k += v * dt; if (k < 0) { k = 0; v *= -.25; } if (k > 1) { if (v > .35) sound?.bang?.(here); k = 1; v *= -.12; }
      if (want && k > .97) setGate(true);
      leaf.position.z = lerp(LEAF.open, GAP.mid, k);
      wobbleV += (-900 * wobble - 16 * wobbleV) * Math.min(dt, .016); wobble = clamp(wobble + wobbleV * Math.min(dt, .016), -.05, .05); leaf.position.x = LEAF.x + wobble; leaf.rotation.z = -wobble * .35;
      crackMat.opacity = smoothstep(1 - health, .08, .85);
      if (shardFor > 0) {
        shardFor -= dt; shards.visible = shardFor > 0;
        bits.forEach((b, i) => { if (b.p.y > .012) { b.v.y -= 9.8 * dt; b.p.addScaledVector(b.v, dt); b.r.x += dt * 9; b.r.z += dt * 6; } else { b.p.y = .012; b.r.x = Math.PI / 2; } dummy.position.copy(b.p); dummy.rotation.copy(b.r); dummy.scale.setScalar(Math.min(1, shardFor)); dummy.updateMatrix(); shards.setMatrixAt(i, dummy.matrix); });
        shards.instanceMatrix.needsUpdate = true;
      }
    },
  };
}

// ---------- рубильники ----------
function createBreakers(group) {
  const body = new THREE.MeshStandardMaterial({ color: '#e2b13a', roughness: .5 }), dark = new THREE.MeshStandardMaterial({ color: '#1c2024', roughness: .55 }), red = new THREE.MeshStandardMaterial({ color: '#c22a1c', roughness: .4 });
  const list = BREAKERS.map(({ x, z, ry }, i) => {
    const g = new THREE.Group(), lamp = new THREE.MeshBasicMaterial({ color: '#30363a' }), lever = new THREE.Group(); g.position.set(x, 1.32, z); g.rotation.y = ry; group.add(g);
    const add = (geo, mat, to = g) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; to.add(m); return m; };
    add(box(.26, .4, .07, 0, 0, .035), body); add(mergeGeometries([box(.2, .3, .012, 0, -.01, .074), box(.018, .018, .01, -.11, .18, .072), box(.018, .018, .01, .11, -.18, .072)]), dark);
    add(box(.02, .16, .02, 0, 0, .09), dark); add(new THREE.SphereGeometry(.016, 14, 10).translate(.07, .155, .078), lamp);
    add(mergeGeometries([box(.03, .03, .11, 0, 0, .05), new THREE.CylinderGeometry(.02, .02, .13, 14).rotateZ(Math.PI / 2).translate(0, 0, .115)]), red, lever); lever.position.set(0, 0, .085); g.add(lever);
    return { i, at: g.position, lever, lamp, k: 0, done: false, held: 0 };
  });
  return {
    list, reset() { for (const b of list) { b.k = 0; b.done = false; } },
    get count() { return list.reduce((s, b) => s + b.done, 0); }, get progress() { return list.reduce((s, b) => s + b.k, 0) / list.length; },
    update(dt, time, on) {
      for (const b of list) {
        b.held -= dt; if (!b.done && b.held < 0) b.k = Math.max(0, b.k - dt * .8);
        b.lever.rotation.x = lerp(-.75, .75, b.k * b.k * (3 - 2 * b.k));
        if (b.done) b.lamp.color.setRGB(.2, 2.6, .8); else if (on) b.lamp.color.setRGB(Math.sin(time * 9 + b.i) > 0 ? 3 : .3, .15, .08); else b.lamp.color.set('#30363a');
      }
    },
  };
}

export function createUprising({ crew, nav, sound }) {
  let mate = null, tap = null, replica = false; // спільна гра: mate { pos, out, hurt }; гість лише повторює господаря
  const group = new THREE.Group(), hud = createHud(), beacons = createBeacons(group), door = createDoor(group, nav, sound, crew), breakers = createBreakers(group);
  const push = new THREE.Vector2(), last = new THREE.Vector2(), minds = new Map(), v = new THREE.Vector3(), w = new THREE.Vector3(), eye = new THREE.Vector3(), servers = new THREE.Vector3(10.6, 1.2, 6.6);
  let phase = 'calm', clock = 0, since = 0, anger = 0, limit = rand(9, 15), quietUntil = 0, health = 1, hurt = 0, hurtAt = -99, shake = 0, dark = 0, fainted = 0, respawn = null, siren = null, shoutAt = 0, overload = 0, stage = -1;

  function onHit() {
    anger += 1; if (phase !== 'calm' || clock < quietUntil || anger < limit) return;
    if (Math.random() < .12 * (anger - limit + 1)) start();
  }
  const rebel = (m) => m.work?.mode !== 'ask';
  function start() {
    if (phase !== 'calm') return;
    phase = 'riot'; since = 0; health = 1; anger = 0; breakers.reset(); minds.clear(); stage = -1;
    crew.setRebels?.(true); siren = sound?.loop?.('siren', new THREE.Vector3(0, 3, 1)); hud.show(true); shoutAt = clock + .4;
  }
  function finish() { // піковий збій: роботи падають і прокидаються спокійними
    phase = 'calming'; since = 0; siren?.stop(); siren = null;
    for (const m of crew.members) { if (!rebel(m)) continue; crew.direct?.(m, null); if (!m.rig.isDown) { crew.lift?.(m); m.rig.hit(v.set(m.pos.x, .8, m.pos.y), w.set(rand(-.5, .5), .2, rand(-.5, .5))); } }
    crew.setRebels?.(false);
  }

  function hitPlayer(m, player) { if (mate && player === mate.pos) return mate.hurt(player.x - m.pos.x, player.y - m.pos.y); struck(player.x - m.pos.x, player.y - m.pos.y); }
  function struck(x, z) {
    push.set(x, z).setLength(5.2); shake = 1; hurt = 1; hurtAt = clock; health -= DAMAGE / 100; sound?.punch?.();
    if (health <= 0) { fainted = BLACKOUT; for (const s of minds.values()) s.lost = clock + BLACKOUT + rand(2, 5); }
  }

  /** Ближчий гравець, який стоїть на ногах. */
  const foe = (m, me) => (mate && !mate.out && (fainted > 0 || m.pos.distanceToSquared(mate.pos) < m.pos.distanceToSquared(me)) ? mate.pos : me);
  function think(m, dt, me, n, i) { const player = foe(m, me), down = player === me && fainted > 0;
    let s = minds.get(m); if (!s) minds.set(m, s = { seen: player.clone(), lookAt: 0, moveAt: 0, state: 'chase', t: 0, rest: clock + rand(.3, 2), speed: SPEED * rand(.92, 1.06), pitch: rand(.7, 1.3), lost: 0, landed: false });
    if (m.rig.isDown) { if (s.state !== 'down') { s.state = 'down'; crew.direct(m, null); } return; }
    if (s.state === 'down') { s.state = 'chase'; s.moveAt = 0; }
    const dist = m.pos.distanceTo(player), same = !door.closed || inRoom(m.pos.x, m.pos.y) === inRoom(player.x, player.y);
    // Робот пам'ятає, де востаннє бачив гравця, і оновлює це із запізненням.
    if (clock > s.lookAt && clock > s.lost) { s.lookAt = clock + (dist < 3 ? .2 : rand(.5, 1.1)); s.seen.copy(player); if (dist > 6) { s.seen.x += rand(-1, 1); s.seen.y += rand(-1, 1); } }
    eye.set(player.x, 1.5, player.y); s.t += dt;
    if (s.state === 'punch') {
      if (!s.landed && s.t > PUNCH.hit) { s.landed = true; if (dist < REACH && same && !down) hitPlayer(m, player); }
      if (s.t > PUNCH.end) { s.state = 'chase'; s.moveAt = 0; s.rest = clock + rand(1.3, 3); } return;
    }
    if (!same) {
      const out = m.pos.x < ROOM.x ? -1 : 1, front = i < 3, x = ROOM.x + out * (front ? .72 : 1.5 + (i % 2) * .6), z = front ? GAP.mid + (i - 1) * .5 : GAP.mid + ((i - 3) - 1.5) * .75;
      if (Math.hypot(m.pos.x - x, m.pos.y - z) > .4) { if (clock > s.moveAt || s.state !== 'gate') { s.moveAt = clock + 1; s.state = 'gate'; crew.direct(m, { go: new THREE.Vector2(x, z), speed: s.speed, pose: front ? 'bang' : 'stand', face: new THREE.Vector3(ROOM.x, 1.2, GAP.mid), look: null, mood: 'angry' }); } return; }
      if (s.state !== 'bang') { s.state = 'bang'; s.bang = clock + rand(.3, .9); crew.direct(m, { go: null, speed: s.speed, pose: front ? 'bang' : 'stand', face: new THREE.Vector3(ROOM.x, 1.2, front ? z : GAP.mid), look: null, mood: 'angry' }); }
      if (front && clock > s.bang) { s.bang = clock + rand(...BANG_EVERY); if (door.bash(rand(...BANG_DAMAGE) / 100)) for (const q of minds.values()) q.moveAt = 0; }
      return;
    }
    if (s.state === 'gate' || s.state === 'bang') { s.state = 'chase'; s.moveAt = 0; }
    let striking = 0; for (const q of minds.values()) striking += q.state === 'punch' || (q.token && q.state === 'chase') ? 1 : 0;
    if (!s.token && clock > s.rest && dist < 4 && striking < ATTACKERS && clock > s.lost) s.token = clock;
    if (s.token && (dist > 5 || clock - s.token > 4)) { s.token = 0; s.rest = clock + rand(.5, 1.5); }
    if (s.token && dist < REACH - .15 && !down) { s.token = 0; s.state = 'punch'; s.t = 0; s.landed = false; crew.direct(m, { go: null, speed: s.speed, pose: 'punch', face: eye.clone(), look: eye.clone(), mood: 'angry' }); return; }
    if (clock > s.moveAt) {
      s.moveAt = clock + (dist < 3 ? .3 : .55);
      // Кожен тримає власний бік кола, тому натовп обступає, а не злипається.
      const a = i / n * TAU + clock * .12, r = s.token ? .8 : 1.9;
      crew.direct(m, { go: s.token ? s.seen.clone().addScaledVector(v2.subVectors(m.pos, s.seen).normalize(), r) : new THREE.Vector2(s.seen.x + Math.sin(a) * r, s.seen.y + Math.cos(a) * r), speed: s.speed, pose: 'stand', face: eye.clone(), look: eye.clone(), mood: 'angry' });
    }
  }
  const v2 = new THREE.Vector2();

  function guide(player) {
    if (phase === 'reboot') return 'Сервери перезапускаються, тримайся';
    if (phase === 'calming') return 'Збій минув, роботи оговтуються';
    if (!inRoom(player.x, player.y)) return 'Повстання! Біжи до серверної';
    if (!door.closed) return door.wanted ? 'Двері зачиняються' : 'Зачини двері серверної: E';
    return `Перезапусти стійки, тримай E: ${breakers.count} з 3`;
  }

  function update(dt, time, player) {
    dt = Number.isFinite(dt) ? clamp(dt, 0, .1) : 0; clock += dt; since += dt;
    anger *= Math.exp(-dt / 150); shake *= Math.exp(-6 * dt); push.multiplyScalar(Math.exp(-7 * dt)); if (push.lengthSq() < .01) push.set(0, 0);
    door.update(dt, player, mate?.pos); beacons.update(dt, phase === 'riot' || phase === 'reboot'); breakers.update(dt, time, phase === 'riot');
    if (phase === 'calm') { if (overload) overload = Math.max(0, overload - dt * .5); if (hurt || dark) { hurt = Math.max(0, hurt - dt); dark = 0; hud.veil(hurt * .8, 0); } door.mend(dt); return; }

    if (!replica && (phase === 'riot' || phase === 'reboot')) {
      const gang = crew.members.filter(rebel); gang.forEach((m, i) => think(m, dt, player, gang.length, i));
      for (const m of minds.keys()) if (!rebel(m)) { crew.direct(m, null); minds.delete(m); }
      if (clock > shoutAt && gang.length) { const m = gang[Math.floor(Math.random() * gang.length)]; shoutAt = clock + rand(.5, 1.6); if (!m.rig.isDown) sound?.voice?.(v.set(m.pos.x, 1.4, m.pos.y), { pitch: minds.get(m)?.pitch ?? 1, mood: 'angry', length: rand(.3, .9) }); }
    }
    if (replica) { /* фази приходять від господаря */ } else if (phase === 'riot') {
      overload = smoothstep(since, TIMEOUT * .5, TIMEOUT) * .9;
      if (breakers.count === 3 || since > TIMEOUT) { phase = 'reboot'; since = 0; stage = 0; sound?.reboot?.(servers, 0); }
    } else if (phase === 'reboot') {
      overload = since < REBOOT.down ? Math.max(0, overload - dt) : clamp((since - REBOOT.down) / REBOOT.rise, 0, 1) ** 1.5;
      if (stage === 0 && since > REBOOT.down) { stage = 1; sound?.reboot?.(servers, 1); }
      if (since > REBOOT.down + REBOOT.rise) { stage = 2; sound?.reboot?.(servers, 2); shake = Math.max(shake, .6); finish(); }
    } else if (since > REBOOT.calm) { phase = 'calm'; fainted = 0; health = 1; quietUntil = clock + 240; limit = rand(9, 15); anger = 0; hud.show(false); }

    if (fainted > 0) { const was = fainted; fainted -= dt; if (was > BLACKOUT * .5 && fainted <= BLACKOUT * .5) { respawn = { ...RESPAWN }; push.set(0, 0); } if (fainted <= 0) health = 1; dark = Math.min(1, dark + dt * 4); }
    else { dark = Math.max(0, dark - dt * 1.4); if (clock - hurtAt > 5) health = Math.min(1, health + dt * .04); }
    hurt = Math.max(0, hurt - dt * 1.1); hud.veil(Math.min(1, hurt * .75 + (1 - health) * .45), dark);
    hud.say(fainted > 0 ? 'Тебе збили з ніг' : guide(player)); hud.bar(0, health); hud.bar(1, door.health); hud.bar(2, phase === 'riot' ? breakers.progress : phase === 'reboot' ? 1 - overload : 1);
    last.copy(player);
  }

  // ---------- спільна гра ----------
  const snapshot = () => [phase, door.wanted, Math.round(door.health * 1000) / 1000, breakers.list.map((b) => (b.done ? 1 : Math.round(b.k * 100) / 100)), Math.round(overload * 100) / 100, Math.round(since * 10) / 10];
  function follow([next, want, hp, ks, over, at]) {
    replica = true; if (!['calm', 'riot', 'reboot', 'calming'].includes(next)) return;
    if (next !== phase) { if (phase === 'calm') { health = 1; breakers.reset(); hud.show(true); siren ??= sound?.loop?.('siren', new THREE.Vector3(0, 3, 1)) ?? null; } if (next === 'calming') shake = .6; if (next === 'calming' || next === 'calm') { siren?.stop(); siren = null; } if (next === 'calm') { hud.show(false); health = 1; fainted = 0; } phase = next; }
    door.set(!!want, clamp(Number(hp) || 0, 0, 1)); breakers.list.forEach((b, i) => { const k = clamp(Number(ks?.[i]) || 0, 0, 1); b.done = k >= 1; if (b.held < 0 || b.done) b.k = k; }); overload = clamp(Number(over) || 0, 0, 1); since = Number(at) || 0;
  }
  function pull(i, dt) { const b = breakers.list[i]; if (b && !b.done && phase === 'riot') useBreaker[i].use(clamp(dt, 0, .5)); }
  const useDoor = { name: '', use: () => (replica ? tap?.('door') : door.toggle()) }, useBreaker = breakers.list.map((b) => ({ name: `Перезапустити стійку ${b.i + 1}`, hold: true, use(dt = .016) { if (b.done || phase !== 'riot') return; if (replica) tap?.('pull', b.i, dt); b.held = .15; b.k = Math.min(1, b.k + dt / HOLD); if (b.k >= 1) { b.done = true; sound?.reboot?.(b.at, 3); } } }));
  /** Що зараз під прицілом: двері або рубильник, не далі 2.2 м. */
  function point(camera) {
    camera.getWorldPosition(eye); camera.getWorldDirection(w); let best = null, score = .9;
    const test = (p, what, need) => { v.copy(p).sub(eye); const d = v.length(); if (d > 2.2) return; const s = v.dot(w) / d; if (s > Math.max(score, need)) { score = s; best = what; } };
    if (phase === 'riot') breakers.list.forEach((b, i) => { if (!b.done) test(b.at, useBreaker[i], .93); });
    if (door.ready) { useDoor.name = door.wanted ? 'Відчинити двері серверної' : 'Зачинити двері серверної'; test(door.handle(pt), useDoor, .9); test(pt.set(ROOM.x, 1.3, GAP.mid), useDoor, .9); }
    return best;
  }
  const pt = new THREE.Vector3();

  return {
    group, update, onHit, start, point, snapshot, follow, pull, struck, set tap(f) { tap = f; }, set mate(v) { mate = v; }, get out() { return fainted > 0; },
    get active() { return phase !== 'calm'; }, get phase() { return phase; }, get push() { return push; }, get shake() { return shake; }, get overload() { return overload; }, get anger() { return anger; }, get health() { return health; }, get door() { return door; }, get breakers() { return breakers; },
    get respawn() { const r = respawn; respawn = null; return r; },
  };
}
