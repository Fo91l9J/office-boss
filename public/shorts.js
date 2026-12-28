// Комп'ютери, які закоротила вода: екран сипле перешкодами й гасне, корпус іскрить, доки гравець не перебере кабелі.
import * as THREE from 'three';

const CHANCE = .4, MAX = 4, DELAY = [1.5, 7];
const rand = (a, b) => a + Math.random() * (b - a);

export function createShorts({ auto = () => true, onFix = () => {}, pcs, slots, sprinklers, smoke, sound, say, sparks }) {
  const group = new THREE.Group(), geo = new THREE.PlaneGeometry(1, 1);
  const list = pcs.map((pc) => {
    const u = { uT: { value: 0 }, uSeed: { value: Math.random() * 9 }, uOn: { value: 1 } };
    const mat = new THREE.ShaderMaterial({ uniforms: u, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, vertexShader: 'varying vec2 q; void main(){ q = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 q; uniform float uT, uSeed, uOn; float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
        void main(){ float t = floor(uT * 14.) + uSeed, row = floor(q.y * 26.), bar = step(.72, h(vec2(row, t))), grain = h(floor(q * vec2(150., 80.)) + t), alive = max(1. - smoothstep(1.4, 2.2, uT), step(.93, h(vec2(floor(uT * 9.), uSeed))) * .6) * uOn;
          vec3 col = mix(vec3(grain * .55), vec3(h(vec2(row, t + 1.)), h(vec2(row, t + 2.)), 1.) * .9, bar) * alive; float line = step(abs(q.y - .5), .012) * step(abs(q.x - .5), .3 * fract(uT * .7)) * (1. - alive) * uOn; col += vec3(1.4, .25, .12) * line + vec3(.006, .008, .01); gl_FragColor = vec4(col, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` });
    const planes = pc.screens.map((s) => { const m = new THREE.Mesh(geo, mat); m.position.set(s.x + Math.sin(s.ry) * .004, s.y, s.z + Math.cos(s.ry) * .004); m.rotation.y = s.ry; m.scale.set(s.w, s.h, 1); m.visible = false; m.raycast = () => {}; group.add(m); return m; });
    const mid = pc.screens.reduce((v, s) => v.add(new THREE.Vector3(s.x, s.y, s.z)), new THREE.Vector3()).divideScalar(pc.screens.length);
    return { x: pc.x, z: pc.z, mid, u, planes, slot: slots.find((s) => s.kind === 'desk' && Math.hypot(s.x - pc.x, s.z - pc.z) < .05) ?? null, own: false, dead: false, fuse: -1, asked: false, spark: 1 };
  });
  const dead = () => list.filter((o) => o.dead);
  function kill(o) {
    if (o.dead) return; o.dead = true; o.fuse = -1; o.u.uT.value = 0; o.spark = .1; for (const p of o.planes) p.visible = true; if (o.slot && !o.slot.broken) { o.slot.broken = true; o.own = true; }
    sound?.spark?.(o.mid); say(`Вода закоротила комп'ютери: ${dead().length}. Підійди до столу й полагодь.`);
  }
  function fix(o) { o.dead = false; for (const p of o.planes) p.visible = false; if (o.own) o.slot.broken = false; o.own = false; sound?.powerUp?.(o.mid); const left = dead().length; say(left ? `Працює. Ще зламано: ${left}.` : 'Усі комп’ютери працюють.'); }
  /** Вибух поруч ламає стіл цілком: далі ним займається ремонтна бригада. */
  function clear(x, z, r) { for (const o of list) if (o.dead && Math.hypot(o.x - x, o.z - z) < r) { o.dead = false; for (const p of o.planes) p.visible = false; if (o.own) o.slot.broken = false; o.own = false; } }
  const at = new THREE.Vector3(), v = new THREE.Vector3(), ray = new THREE.Vector3();
  function update(dt, powered) {
    for (const o of list) {
      if (o.dead) {
        o.u.uT.value += dt; o.u.uOn.value = powered ? 1 : 0; if ((o.spark -= dt) > 0 || !powered) continue; o.spark = o.u.uT.value < 4 ? rand(.15, .6) : rand(2, 7);
        at.copy(o.mid).add(v.set(rand(-.25, .25), -.18, rand(-.05, .05))); sparks.burst(at, o.u.uT.value < 4 ? 22 : 10); sound?.spark?.(at); smoke.puff(at, v.set(0, .35, 0), .45, 2.6, .3); continue;
      }
      // Рішення про кожен комп'ютер одне на весь полив.
      const wet = sprinklers.wetAt(o.mid.x, o.mid.z); if (!wet) { if (!sprinklers.pouring) o.asked = false; } else if (!o.asked) { o.asked = true; if (Math.random() < CHANCE) o.fuse = rand(...DELAY); }
      if (o.fuse > 0 && (o.fuse -= dt) <= 0) { o.fuse = -1; if (powered && auto() && dead().length < MAX) kill(o); }
    }
  }
  function point(camera, open) {
    let best = null, score = .8; camera.getWorldDirection(ray); for (const o of list) { if (!o.dead) continue; v.subVectors(o.mid, camera.position); const d = v.length(), k = v.divideScalar(d).dot(ray); if (d < 2.3 && k > score) { score = k; best = o; } }
    return best && { name: 'Закоротило комп’ютер: полагодити', use: () => open(() => { onFix(list.indexOf(best)); fix(best); }) };
  }
  /** Які комп'ютери зламано в господаря. */
  function set(ids) { list.forEach((o, i) => { if (ids.includes(i) !== o.dead) o.dead ? fix(o) : kill(o); }); }
  return { group, update, point, clear, set, fix: (i) => list[i]?.dead && fix(list[i]), get ids() { return list.flatMap((o, i) => (o.dead ? [i] : [])); }, kill: (i) => kill(list[i]), get dead() { return dead().length; }, list };
}
