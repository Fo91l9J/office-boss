// Ремонтна бригада: після нальоту приїжджає ліфтом, іде до кожного пролому, зникає в мультяшній хмарі й лагодить усе, потім їде.
import * as THREE from 'three';
import { createCloud } from './cloud.js';
import { CREW } from './accessories.js';

const SPEED = 1.75, CALM = 7, DWELL = [1.5, 2.3], LEG = 30;
const rand = (a, b) => a + Math.random() * (b - a);

export function createRepair({ createRig, floor, nav, damage, raid, sound }) {
  const group = new THREE.Group(), cloud = createCloud({ sound }), lift = floor.lift, inCabin = lift.z + 1.05, out = lift.z - 1.3; group.add(cloud.group);
  const crew = [1.2, 1.3, 1.13].map((height, i) => {
    const rig = createRig({ ...CREW[i], height }); rig.setBadge({ model: 'Майстер', kind: 'Ремонтна бригада', chat: 'Полагодимо все' }); rig.setWorld({ resolve: nav.resolve, sound }); rig.root.visible = false; group.add(rig.root);
    return { rig, i, pos: new THREE.Vector2(lift.x + (i - 1) * .42, inCabin), yaw: Math.PI, path: [], wait: 0, inside: true };
  });
  let phase = 'idle', t = 0, clock = 0, door = 0, doorWant = 0, site = null, route = [], stop = 0, calm = 0;
  const v = new THREE.Vector2(), at = new THREE.Vector3();

  const visible = (on) => { for (const w of crew) w.rig.root.visible = on; };
  const go = (to) => { phase = to; t = 0; };
  function send(w, x, z) { const p = nav.path(w.pos, v.set(x, z)); w.path = p ? (p.length > 1 ? p.slice(1) : p) : [new THREE.Vector2(x, z)]; }
  function walk(w, dt) {
    if ((w.wait -= dt) > 0 || !w.path.length || w.rig.isDown) { w.rig.setPose(phase === 'done' ? 'wave' : 'stand', {}); return !w.path.length; }
    w.rig.setPose('walk', {}); const to = w.path[0], dx = to.x - w.pos.x, dz = to.y - w.pos.y, d = Math.hypot(dx, dz), step = SPEED * dt;
    if (d <= step) { w.pos.copy(to); w.path.shift(); } else { w.pos.x += dx / d * step; w.pos.y += dz / d * step; const want = Math.atan2(dx, dz); w.yaw += Math.atan2(Math.sin(want - w.yaw), Math.cos(want - w.yaw)) * (1 - Math.exp(-9 * dt)); }
    return !w.path.length;
  }
  const place = (w) => { w.rig.root.position.set(w.pos.x, 0, w.pos.y); w.rig.root.rotation.y = w.yaw; };
  const slide = () => { doorWant = 1; sound?.ding?.(at.set(lift.x, 2.2, lift.z)); sound?.door?.(at); };
  /** Точка, де бригада збирається перед проломом. */
  function meet() { route = damage.route(site, crew[0].pos).map((p) => new THREE.Vector3(p.x, p.y, p.z)); const p = route[0] ?? at.set(site.p.x, 0, site.p.z); for (const w of crew) send(w, p.x + (w.i - 1) * .7, p.z + 1.1); }
  function next() { site = damage.sites.sort((a, b) => Math.hypot(a.p.x - crew[0].pos.x, a.p.z - crew[0].pos.y) - Math.hypot(b.p.x - crew[0].pos.x, b.p.z - crew[0].pos.y))[0] ?? null; return site; }

  function update(dt, time) {
    clock += dt; t += dt; door += (doorWant - door) * (1 - Math.exp(-3.2 * dt)); lift.open(door); cloud.update(dt);
    if (phase === 'idle') { calm = damage.sites.length && !raid.alarm ? calm + dt : 0; if (calm > CALM) { calm = 0; visible(true); slide(); for (const w of crew) { w.pos.set(lift.x + (w.i - 1) * .42, inCabin - (w.i === 1 ? .25 : 0)); w.yaw = Math.PI; w.path = []; w.wait = 0; } go('arrive'); } else return; }

    if (phase === 'arrive') {
      if (t > 1.3 && !crew[0].out) for (const w of crew) { w.out = true; w.wait = [.5, 0, 1][w.i]; w.path = [new THREE.Vector2(lift.x, lift.z - .4), new THREE.Vector2(lift.x + (w.i - 1) * .6, out - (w.i === 1 ? .7 : 0))]; }
      const there = crew.map((w) => walk(w, dt)).every(Boolean); if (crew[0].out && (there || t > 9)) { doorWant = 0; for (const w of crew) w.out = false; if (next()) { meet(); go('travel'); } else home(); }
    } else if (phase === 'travel') {
      const there = crew.map((w) => walk(w, dt)).every(Boolean); if (!site || site.left <= 0) { if (next()) { meet(); go('travel'); } else home(); }
      else if (there || t > LEG) { go('work'); stop = 0; const p = route[0] ?? site.p; cloud.group.position.set(p.x, 0, p.z); cloud.show(1.25); sound?.toss?.(); }
    } else if (phase === 'work') {
      if (t > .25) for (const w of crew) w.rig.root.visible = false; // усі вже всередині хмари
      const p = route[stop];
      if (p) { const c = cloud.group.position, high = p.y > 1.7 ? .95 : 0, k = 1 - Math.exp(-3.4 * dt); c.x += (p.x - c.x) * k; c.z += (p.z - c.z) * k; c.y += (high + Math.abs(Math.sin(clock * 7)) * .12 - c.y) * k;
        site.wait = (site.wait ?? rand(...DWELL)) - dt; if (site.wait < .5 && !site.did) { site.did = true; damage.fix(site, p.x, p.z); } if (site.wait <= 0) { site.wait = undefined; site.did = false; stop++; } }
      if (!p || site.left <= 0) {
        damage.repair(site); const c = cloud.group.position; for (const w of crew) { const a = w.i / 3 * 6.28; let x = c.x + Math.sin(a) * .7, z = c.z + Math.cos(a) * .7; const free = nav.path(v.set(x, z).clone(), new THREE.Vector2(lift.x, out)); if (free) { x = free[0].x; z = free[0].y; } w.pos.set(x, z); w.path = []; w.yaw = a; w.rig.root.visible = true; }
        cloud.show(0); sound?.cheer?.(c); go('done'); for (const w of crew) w.rig.cheer(2.2);
      }
    } else if (phase === 'done') { crew.forEach((w) => walk(w, dt)); if (t > 2.4) { if (next()) { meet(); go('travel'); } else home(); } }
    else if (phase === 'home') {
      const there = crew.map((w) => walk(w, dt)).every(Boolean); if (damage.sites.length && !raid.alarm && next()) { meet(); go('travel'); } else if (there || t > LEG) { slide(); for (const w of crew) { w.wait = 1 + w.i * .45; w.path = [new THREE.Vector2(lift.x, lift.z - .3), new THREE.Vector2(lift.x + (w.i - 1) * .42, inCabin)]; } go('board'); }
    } else if (phase === 'board') {
      const there = crew.map((w) => walk(w, dt)).every(Boolean); if (there || t > 10) { for (const w of crew) w.yaw += Math.atan2(Math.sin(Math.PI - w.yaw), Math.cos(Math.PI - w.yaw)) * (1 - Math.exp(-6 * dt)); if (t > 6) { doorWant = 0; go('leave'); } }
    } else if (phase === 'leave' && t > 2.5) { visible(false); door = 0; lift.open(0); go('idle'); }
    for (const w of crew) if (w.rig.root.visible) { place(w); w.rig.update(dt, time); }
  }
  function home() { for (const w of crew) send(w, lift.x + (w.i - 1) * .6, out - (w.i === 1 ? .6 : 0)); go('home'); }
  /** Викликати одразу, для перевірки. */
  function call() { calm = CALM + 1; }
  return { group, update, call, get phase() { return phase; }, get crew() { return crew; }, get rigs() { return crew.map((w) => w.rig); } };
}
