// Те, що наліт робить із містом: влучання в сусідні вежі з палаючими ранами на фасадах, ракети й черги протиповітряної оборони.
import * as THREE from 'three';

const SCARS = 7, SITES = 5, MISSILES = 5, SPEED = 125, STREET = -190;
const rand = (a, b) => a + Math.random() * (b - a), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export function createStrikes({ particles, light, sound, blocked, onShock }) {
  const group = new THREE.Group();
  // Рана фасаду: рваний обгорілий пролом, у якому видно перекриття поверхів і жар.
  const quad = new THREE.PlaneGeometry(1, 1), scars = Array.from({ length: SCARS }, () => {
    const u = { uHeat: { value: 0 }, uSeed: { value: 0 }, uSize: { value: 1 }, uTime: { value: 0 }, uLow: light.uLow, uSun: light.uSun };
    const m = new THREE.Mesh(quad, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
      vertexShader: 'varying vec2 q; void main(){ q = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 q; uniform float uHeat, uSeed, uSize, uTime; uniform vec3 uLow, uSun;
        float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
        void main(){
          vec2 p = q * uSize * .5; float n = n2(p * .55 + uSeed) * .6 + n2(p * 1.6 + uSeed) * .4, r = length(q * vec2(1., .92)), hole = smoothstep(.02, -.02, r + (n - .5) * .5 - .5);
          // Кіптява тягнеться вгору від пролому.
          float up = q.y > 0. ? .55 : 1.25, soot = (1. - smoothstep(.35, 1., length(q * vec2(1.15, up)) + (n - .5) * .55)) * .82;
          float slab = smoothstep(.22, .16, abs(fract(p.y / 3.7) - .5) * 3.7 - 1.45 + .22) , beam = 1. - smoothstep(.1, .16, abs(fract(p.y / 3.7) - .5) * 3.7);
          vec3 deep = vec3(.02) + (uLow * .16 + uSun * .1) * beam * (.6 + n); float hot = uHeat * hole * smoothstep(.42, .8, n2(p * .8 + vec2(uSeed, -uTime * .7)) * .65 + n * .5) * (.75 + .25 * sin(uTime * 11. + n * 20.));
          vec3 col = mix(vec3(.018, .016, .015), deep, hole) + vec3(5., 1.5, .28) * hot; float a = max(hole, soot); if (a < .01) discard; gl_FragColor = vec4(col, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` })); m.visible = false; m.renderOrder = 1; group.add(m); return { m, u, left: 0, size: 1, pos: V(), out: V(), puff: 0 };
  });
  const taken = []; let towers = null; const sites = [], delayed = [];
  /** Вежі, які видно з офісу: точка на грані, оберненій до нас. */
  function survey(city) {
    const m = new THREE.Matrix4(), p = V(), q = new THREE.Quaternion(), s = V(), home = V(0, 2.5, 0); towers = []; const roofs = [];
    city.group.traverse((o) => { if (!o.isInstancedMesh || o.geometry.type !== 'BoxGeometry' || !o.material.uniforms || o.material.uniforms.uWall === undefined) return;
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); m.decompose(p, q, s); const d = Math.hypot(p.x, p.z), top = p.y + s.y / 2; if (s.x < 12 || s.z < 12 || d < 85 || d > 520) continue; if (d < 330 && top > -150 && top < -70 && s.y < 70) roofs.push(V(p.x, top + 1, p.z)); if (s.y < 28 || top < -95) continue; towers.push({ x: p.x, y: p.y, z: p.z, w: s.x, h: s.y, d: s.z, top, far: d }); } });
    for (let i = 0; i < SITES; i++) { let best = null, score = -1; for (const r of roofs) { const s = Math.min(...sites.map((o) => o.distanceTo(r)), 400) + Math.random() * 40; if (s > score && !blocked(r, home, 0)) { score = s; best = r; } } if (best) sites.push(best); }
  }
  /** Обирає ціль: { hit, out } або null. Серед випадкових граней бере ту, що найкраще видно з тераси чи східних вікон. */
  function prey() {
    const home = V(); let best = null, score = -1e9; while (taken.length > 6) taken.shift();
    for (let k = 0; k < 160; k++) {
      const t = towers[Math.floor(Math.random() * towers.length)]; if (t.far > 460 || (t.z > -50 && t.x < 70) || taken.some((o) => Math.hypot(o.x - t.x, o.z - t.z) < 45)) continue;
      const alongX = t.z > -50 || Math.abs(t.x) > Math.abs(t.z) * 1.3, out = alongX ? V(-Math.sign(t.x), 0, 0) : V(0, 0, 1);
      const high = t.top - 7, low = Math.max(t.y - t.h / 2 + 6, high - 45); if (high < low) continue;
      const hit = V(alongX ? t.x + out.x * t.w / 2 : t.x + rand(-.25, .25) * t.w, rand(low, high), alongX ? t.z + rand(-.25, .25) * t.d : t.z + t.d / 2), far = hit.length();
      const s = -far / 240 + Math.min(.1, hit.y / far) * 2.2 + Math.random() * .55; if (s < score) continue;
      home.set(t.z > -50 ? 13.5 : Math.max(-5, Math.min(12, hit.x * .1)), 1.6, t.z > -50 ? 0 : -12.4); if (!blocked(hit.clone().addScaledVector(out, 1.5), home, 0)) { score = s; best = { hit, out, t }; }
    }
    if (best) taken.push(best.t);
    return best;
  }
  function strike(hit, out, explode) {
    const far = hit.length(), s = scars.find((o) => o.left <= 0) ?? scars.reduce((a, b) => (b.left < a.left ? b : a)), size = rand(17, 25);
    s.left = rand(170, 260); s.size = size; s.pos.copy(hit); s.out.copy(out); s.m.visible = true; s.m.position.copy(hit).addScaledVector(out, .12); s.m.rotation.set(0, Math.atan2(out.x, out.z), 0); s.m.scale.set(size, size, 1); s.u.uSeed.value = Math.random() * 50; s.u.uSize.value = size;
    const c = hit.clone().addScaledVector(out, 3); explode(c, 3.4, false); sound?.boom?.(c, 2.6); explode(c.clone().add(V(rand(-3, 3), rand(1, 4), rand(-3, 3))), 2.4, false);
    // Уламки фасаду й скло сиплються на вулицю.
    for (let i = 0; i < 120; i++) { const v = rand(4, 26), a = rand(-1.3, 1.3), cx = Math.cos(a), sx = Math.sin(a), shiny = i % 3 === 0, g = shiny ? 1.5 : rand(.08, .3); particles.add(hit.x + rand(-4, 4) * Math.abs(out.z), hit.y + rand(-5, 5), hit.z + rand(-4, 4) * Math.abs(out.x), (out.x * cx + out.z * sx) * v, rand(-3, 13), (out.z * cx - out.x * sx) * v, rand(2.5, 6), rand(.35, 1.3), .3, .95, shiny ? .8 : 0, -12, .22, g, g, g * 1.05); }
    for (let i = 0; i < 14; i++) { const g = rand(.2, .4); particles.add(hit.x + out.x * 3, hit.y - rand(0, 26), hit.z + out.z * 3, out.x * rand(2, 7) + rand(-3, 3), rand(-9, -2), out.z * rand(2, 7) + rand(-3, 3), rand(5, 9), 5, rand(14, 24), .42, 0, .2, .5, g, g * .95, g * .88); }
    delayed.push({ t: far / 343, far }); // ударна хвиля приходить пізніше за спалах, як і звук
  }

  const missiles = Array.from({ length: MISSILES }, () => ({ on: false, pos: V(), vel: V(), target: null, puff: 0, age: 0 })), to = V();
  function launch(target) { const m = missiles.find((o) => !o.on), from = sites[Math.floor(Math.random() * sites.length)]; if (!m || !from) return false; m.on = true; m.target = target; m.age = 0; m.pos.copy(from); m.vel.set(rand(-8, 8), 60, rand(-8, 8)); for (let i = 0; i < 16; i++) particles.add(from.x, from.y, from.z, rand(-14, 14), rand(0, 5), rand(-14, 14), rand(1.5, 3), 2, 9, .6, 0, .6, 1.5, .4, .4, .4); return true; }
  function update(dt, time, { kill, bolt, targets }) {
    for (let i = delayed.length - 1; i >= 0; i--) { const d = delayed[i]; if ((d.t -= dt) > 0) continue; delayed.splice(i, 1); onShock?.(Math.min(1, 90 / d.far)); }
    for (const s of scars) {
      if (s.left <= 0) continue; s.left -= dt; const k = Math.min(1, s.left / 30); s.u.uHeat.value = k; s.u.uTime.value = time % 1000; if (s.left <= 0) { s.m.visible = false; continue; }
      for (s.puff += dt * (2.2 + 1.8 * k); s.puff >= 1; s.puff--) { const g = rand(.05, .13), w = s.size * .22, side = rand(-w, w), x = s.pos.x + s.out.x * 1.5 + side * Math.abs(s.out.z), z = s.pos.z + s.out.z * 1.5 + side * Math.abs(s.out.x); particles.add(x, s.pos.y + rand(-w, w) * .6, z, s.out.x * 3 + 3.2, rand(5, 8), s.out.z * 3 + 1, rand(9, 14), rand(3, 5), rand(18, 28), .6 * k + .1, 0, .15, .12, g, g, g); if (k > .5) particles.add(x, s.pos.y + rand(-w, w) * .7, z, s.out.x * 2, rand(3, 7), s.out.z * 2, rand(.5, 1), rand(2, 4), .8, .9, 1, 1, .8, 6, 2, .35); }
    }
    for (const m of missiles) if (m.on) {
      m.age += dt; const t = m.target; if (t.state !== 'fly' || m.age > 9) { m.on = false; kill(null, m.pos); continue; }
      to.copy(t.pos).addScaledVector(t.vel, m.pos.distanceTo(t.pos) / SPEED).sub(m.pos).setLength(SPEED); m.vel.lerp(to, 1 - Math.exp(-2.6 * dt * Math.min(1.6, m.age))); m.pos.addScaledVector(m.vel, dt);
      for (m.puff += dt * 34; m.puff >= 1; m.puff--) { const b = Math.random() * dt; particles.add(m.pos.x - m.vel.x * b, m.pos.y - m.vel.y * b, m.pos.z - m.vel.z * b, rand(-1, 1), rand(-1, 1), rand(-1, 1), rand(2.5, 4.5), .9, rand(3, 5), .5, 0, .1, .6, .55, .55, .56); } particles.add(m.pos.x, m.pos.y, m.pos.z, 0, 0, 0, .07, 3, 1.5, 1, 1, 0, 0, 14, 7, 2.5);
      if (m.pos.distanceTo(t.pos) < SPEED * dt + 4) { m.on = false; kill(t, m.pos); }
    }
    // Зенітні черги з дахів: ланцюжки трасерів, що прошивають небо.
    for (const s of sites) { s.wait = (s.wait ?? rand(0, 3)) - dt; if (!targets.length) continue; if (s.wait > 0) continue; s.rounds = s.rounds > 0 ? s.rounds - 1 : 9; if (s.rounds === 9) s.aim = targets[Math.floor(Math.random() * targets.length)]; s.wait = s.rounds ? .11 : rand(.8, 2.6); if (s.aim?.state === 'fly') bolt(s, s.aim); }
  }
  return { group, scars, survey, prey, strike, launch, update, get ready() { return !!towers; }, get burning() { return scars.some((s) => s.left > 0) || delayed.length > 0; } };
}
