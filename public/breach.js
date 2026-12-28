// Проламане перекриття або стіна: справжня діра, рваний бетон, погнута арматура, плита, що висить, і сусідній поверх за нею.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MAX_HOLES, ragged, setHole } from './holes.js';

const H = 3.8, SLAB = .32, X = 13.15, Z0 = -8.15, Z1 = 8.3;
const rand = (a, b) => a + Math.random() * (b - a), { clamp } = THREE.MathUtils, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const CONCRETE = ['#8f8b84', '#77736c', '#a9a49a', '#655f58'], RUST = '#6a4230';

function collect() {
  const list = [], m = new THREE.Matrix4();
  return { list, add(g, colour, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    g.applyMatrix4(m.makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z)); g.computeVertexNormals();
    const c = new THREE.Color(colour), a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) c.toArray(a, i); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); list.push(g);
  }, build() { const g = mergeGeometries(list); list.forEach((x) => x.dispose()); return g; } };
}
const rod = (pts, r = .011) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, r, 5);
/** Неправильний шматок плити з товщиною. */
function plate(w, d, h) {
  const n = 8, s = new THREE.Shape(); for (let i = 0; i < n; i++) { const a = i / n * 6.283 + rand(-.2, .2), k = rand(.75, 1.08) / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) ** .8; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * w / 2 * k, Math.sin(a) * d / 2 * k); } s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, h / 2, 0);
}

export function createBreach({ group, nav, smoke }) {
  const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, side: THREE.DoubleSide }), cave = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.BackSide });
  const holes = Array.from({ length: MAX_HOLES }, (_, i) => {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), solid), room = new THREE.Mesh(new THREE.BufferGeometry(), cave), sway = new THREE.Mesh(new THREE.BufferGeometry(), solid);
    for (const m of [mesh, room, sway]) { m.visible = false; m.raycast = () => {}; group.add(m); } mesh.castShadow = sway.castShadow = true; mesh.receiveShadow = room.receiveShadow = sway.receiveShadow = true;
    return { i, on: false, r: 0, want: 0, x: 0, y: 0, z: 0, mesh, room, sway, dust: 0, kind: '', block: null, t: 0 };
  });
  const within = (x, z) => Math.abs(x) < X && z > Z0 && z < Z1;

  /** kind: 'up' стеля, 'down' підлога, 'wall' стіна. */
  function open(kind, x, z, r, y = 1.7) {
    const h = holes.find((o) => !o.on); if (!h) return null;
    Object.assign(h, { on: true, kind, x, z, r, want: r, t: 0, dust: 3.2, y: kind === 'up' ? H + .1 : kind === 'down' ? -.12 : y });
    const up = kind === 'up', c = collect(), hang = collect();
    if (kind !== 'wall') {
      const top = up ? H + SLAB : -.02, low = up ? H : -.36, dir = V();
      const edge = (a, y0) => { dir.set(Math.cos(a), 0, Math.sin(a)); const dy = y0 - h.y, flat = Math.sqrt(Math.max(.05, (r * ragged(h, dir)) ** 2 - dy * dy)); return [x + dir.x * flat, z + dir.z * flat]; };
      // Злам плити по колу діри.
      const pos = [], idx = [], N = 72, R = 4; for (let k = 0; k <= R; k++) for (let j = 0; j <= N; j++) { const yy = low + (top - low) * k / R, [ex, ez] = edge(j % N / N * 6.283, yy), w = k % R ? .05 * Math.sin(j * 5.3 + k * 9) + .03 * Math.sin(j * 11.7 + k) : 0; pos.push(clamp(ex + (x - ex) * w, -X - .2, X + .2), yy, ez + (z - ez) * w); }
      for (let k = 0; k < R; k++) for (let j = 0; j < N; j++) { const a = k * (N + 1) + j; idx.push(a, a + 1, a + N + 1, a + 1, a + N + 2, a + N + 1); }
      const ring = new THREE.BufferGeometry(); ring.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); ring.setIndex(idx); c.add(ring, CONCRETE[1]);
      for (let i = 0; i < 46; i++) { const a = rand(0, 6.283), [ex, ez] = edge(a, h.y), s = rand(.05, .2); if (!within(ex, ez)) continue; c.add(new THREE.DodecahedronGeometry(s, 0).scale(rand(.8, 1.5), rand(.5, .9), rand(.8, 1.4)), CONCRETE[i % 4], ex + (x - ex) * rand(0, .12), up ? rand(low + .02, top) : rand(low, top - .06), ez + (z - ez) * rand(0, .12), rand(0, 6), rand(0, 6)); }
      // Арматура стирчить із краю й гнеться вниз.
      for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283 + rand(-.1, .1), [ex, ez] = edge(a, h.y), l = rand(.25, .85) * Math.min(1, r), nx = -Math.cos(a), nz = -Math.sin(a), s = rand(.15, 1); if (!within(ex, ez)) continue; const p = V(ex - nx * .1, h.y + rand(-.08, .08), ez - nz * .1); c.add(rod([p, p.clone().add(V(nx * l * .5, -.04 * s, nz * l * .5)), p.clone().add(V(nx * l * .85, -l * .45 * s, nz * l * .85)), p.clone().add(V(nx * l * (1 - s * .1), -l * s, nz * l * (1 - s * .1)))]), RUST); }
      // Великі шматки плити тримаються лише на арматурі.
      for (let i = 0; i < (up ? 3 : 2); i++) {
        const a = rand(0, 6.283), [ex, ez] = edge(a, h.y); if (!within(ex, ez)) continue; const w = rand(.6, 1.15) * Math.min(1.2, r * .75), tilt = up ? rand(.75, 1.35) : rand(.5, .95), nx = -Math.cos(a), nz = -Math.sin(a), reach = w * .5, ya = Math.atan2(nx, nz);
        const cx = ex + nx * Math.cos(tilt) * reach, cy = (up ? low : low + .1) - Math.sin(tilt) * reach, cz = ez + nz * Math.cos(tilt) * reach, g = plate(w, w * rand(.8, 1.1), .17); c.add(g, CONCRETE[i], cx, cy, cz, tilt, ya, 0);
        for (const k of [-.3, .05, .32]) c.add(rod([V(ex + nz * k * w - nx * .1, h.y, ez - nx * k * w - nz * .1), V(ex + nz * k * w + nx * .05, h.y - .06, ez - nx * k * w + nz * .05), V(cx + nz * k * w, cy + .02, cz - nx * k * w)], .013), RUST);
      }
      // Сусідній поверх за дірою.
      const pad = r + 1.5, x0 = Math.max(-X, x - pad), x1 = Math.min(X, x + pad), z0 = Math.max(Z0, z - pad), z1 = Math.min(Z1 + 1.6, z + pad), y0 = up ? H + .3 : -3.95, y1 = up ? H + 3.4 : -.04, rc = collect(), yf = up ? y0 : y0;
      rc.add(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), up ? '#6f6a62' : '#5d605e', (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); h.room.geometry.dispose(); h.room.geometry = rc.build(); h.room.visible = true;
      for (let q = Math.ceil(x0 / .9) * .9; q < x1; q += .9) c.add(new THREE.BoxGeometry(.09, .16, z1 - z0), '#3a3c3d', q, y1 - .1, (z0 + z1) / 2);
      if (up) { // стіл і крісло верхнього поверху нависають над краєм
        const a = rand(0, 6.283), [ex, ez] = edge(a, top), ya = Math.atan2(-Math.cos(a), -Math.sin(a)), t = .5;
        if (within(ex, ez)) { const o = collect(), wood = '#a5794f', dark = '#24282b'; o.add(new THREE.BoxGeometry(1.4, .035, .7), wood, 0, .72, 0); for (const u of [-.62, .62]) for (const v of [-.28, .28]) o.add(new THREE.BoxGeometry(.045, .7, .045), dark, u, .36, v); o.add(new THREE.BoxGeometry(.6, .36, .025), dark, .1, .98, -.12, .1); o.add(new THREE.BoxGeometry(.05, .1, .04), dark, .1, .78, -.12);
          const g = o.build(); g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(t, ya, 0, 'YXZ')).setPosition(ex, top - .12, ez)); c.list.push(g); }
        // Світильник верхнього поверху звисає на кабелі крізь діру.
        const l = rand(1.2, 2), q = V(rand(-.3, .3) * r, 0, rand(-.3, .3) * r); hang.add(rod([V(0, 0, 0), V(.02, -l * .5, 0), V(0, -l, 0)], .008), '#14171a'); hang.add(new THREE.BoxGeometry(.9, .06, .09), '#23272b', .3, -l - .12, 0, 0, rand(0, 3), .5); h.sway.geometry.dispose(); h.sway.geometry = hang.build(); h.sway.position.set(x + q.x, top + 1.2, z + q.z); h.sway.visible = true;
      } else { // купа бетону поверхом нижче
        for (let i = 0; i < 34; i++) { const a = rand(0, 6.283), d = r * Math.sqrt(Math.random()) * 1.1, s = rand(.1, .36); c.add(new THREE.DodecahedronGeometry(s, 0).scale(1.2, .7, 1), CONCRETE[i % 4], clamp(x + Math.cos(a) * d, x0, x1), yf + .1 + rand(0, .5) * (1 - d / r / 1.2), clamp(z + Math.sin(a) * d, z0, z1), rand(0, 6), rand(0, 6)); }
        h.block = { x, z, w: r * 1.55, d: r * 1.55, h: .4 }; nav.addBlock(h.block);
      }
    } else { // стіна: цегла й каркас по краю
      for (let i = 0; i < 60; i++) { const a = i / 60 * 6.283, d = V(Math.cos(a), Math.sin(a), 0), R = r * ragged(h, d), yy = h.y + d.y * R; if (yy < .03 || yy > H) continue; c.add(new THREE.BoxGeometry(rand(.12, .25), .085, .15), i % 3 ? '#a4593f' : '#8b4a35', x + d.x * R, yy, z + rand(-.03, .03), rand(-.2, .2), rand(-.3, .3), rand(-.25, .25)); }
      for (let i = 0; i < 40; i++) { const u = rand(-1, 1) * r * 1.2; c.add(new THREE.BoxGeometry(rand(.1, .23), .08, .12), i % 3 ? '#a4593f' : '#cfcabf', x + u, .045 + (Math.random() < .3 ? .08 : 0), z + rand(-.9, .9), 0, rand(0, 6)); }
      for (const u of [-.5, .1, .6]) c.add(rod([V(x + u * r, H, z), V(x + u * r + .05, H - .6, z + .04), V(x + u * r + rand(-.3, .3), h.y + r * .55, z + rand(-.3, .3))], .012), RUST);
    }
    h.mesh.geometry.dispose(); h.mesh.geometry = c.build(); h.mesh.visible = true; setHole(h.i, h.x, h.y, h.z, h.r); return h;
  }
  /** Затягує діру: бетон і дошки повертаються за частку секунди. */
  function close(h) { if (!h?.on) return; h.want = 0; h.mesh.visible = h.sway.visible = false; if (h.block) { nav.removeBlock(h.block); h.block = null; } }
  const p = V(), v = V();
  function update(dt) {
    for (const h of holes) {
      if (!h.on) continue; h.t += dt;
      if (h.want === 0) { h.r = Math.max(0, h.r - dt * 4.5); setHole(h.i, h.x, h.y, h.z, h.r); if (h.r === 0) { h.on = false; h.room.visible = false; setHole(h.i, 0, -999, 0, 0); } continue; }
      if (h.sway.visible) h.sway.rotation.set(Math.sin(h.t * 1.7) * (.05 + .3 * Math.exp(-h.t * .3)), 0, Math.sin(h.t * 1.3 + 1) * (.04 + .25 * Math.exp(-h.t * .3)));
      if ((h.dust -= dt) < 0) { h.dust = rand(.5, 2.6); p.set(h.x + rand(-.6, .6) * h.r, h.kind === 'up' ? H - .05 : .2, h.z + rand(-.6, .6) * h.r); smoke?.puff(p, v.set(rand(-.1, .1), h.kind === 'up' ? -1.1 : .3, rand(-.1, .1)), rand(.5, 1), 2.4, .16); }
    }
  }
  return { open, close, update };
}
