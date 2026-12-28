// Протипожежна система: датчики на стелі чують тютюновий дим у приміщенні й відкривають найближчі зрошувачі.
import * as THREE from 'three';
import { Batch, cyl, materials, soft } from './kit.js';

const REACH = 5.2, TRIP = 5, DROPS = 2200, SPRAY = 900, RINGS = 160, ACTIVE = 8, WET = 2.1, POUR = 13;
const rand = (a, b) => a + Math.random() * (b - a);
const OFFICE = []; for (const x of [-10.6, -6.2, -1.8, 2.6, 7.6, 11.4]) for (const z of [-6.6, -2.7, 1.7, 6.2]) OFFICE.push([x, 3.8, z]);
const HEADS = [...OFFICE, [-1.6, 3, 9.65], [2.2, 3, 9.65], [9.6, 3, 9.65], [6.9, 3, 12.6], [9.8, 3, 11.8], [12, 3, 11.8], [-3.4, 3, 12.4]];
/** Кімнати за південною стіною не чують диму з офісу. */
const zoneOf = (z, x) => (z < 8.65 ? 0 : z < 10.97 ? 1 : x > 5.1 ? 2 : x > .5 ? 4 : 3);

export function createSprinklers({ sound, smoke, say, player, onSoak }) {
  const group = new THREE.Group(), M = materials(), batch = new Batch(), n = HEADS.length;
  const leds = new THREE.InstancedMesh(new THREE.SphereGeometry(.011, 10, 8), new THREE.MeshBasicMaterial({ toneMapped: false }), n), m4 = new THREE.Matrix4(), tint = new THREE.Color();
  HEADS.forEach(([x, y, z], i) => {
    const p = batch.at(x, y, z); p(cyl(.018, .018, .2, 12), M.rust, 0, -.1, 0); p(cyl(.03, .02, .03, 16), M.brass, 0, -.21, 0); for (const a of [-1, 1]) p(cyl(.004, .004, .05, 6), M.brass, a * .02, -.245, 0); p(cyl(.034, .034, .005, 20), M.brass, 0, -.272, 0);
    p(cyl(.075, .085, .035, 32), M.white, .55, -.018, .1); p(cyl(.05, .062, .025, 32), M.black, .55, -.045, .1); p(cyl(.045, .03, .014, 32), M.white, .55, -.063, .1); leds.setMatrixAt(i, m4.makeTranslation(x + .59, y - .066, z + .1)); leds.setColorAt(i, tint.setRGB(.1, 1.4, .4));
  });
  for (const z of [-6.6, -2.7, 1.7, 6.2]) batch.at(0, 0, 0)(cyl(.022, .022, 22.4, 12), M.rust, .4, 3.745, z, 0, 0, Math.PI / 2);
  leds.raycast = () => {}; group.add(leds); batch.build(group, { cast: false });

  // Вода: краплі рахує шейдер, на кадр один виклик малювання.
  const heads = Array.from({ length: ACTIVE }, () => new THREE.Vector4(0, -99, 0, 0)), drawn = heads.map((h) => h.clone()), uniforms = { uHeads: { value: drawn }, uTime: { value: 0 }, uLight: { value: 1 } };
  const inst = (geo, count) => { const g = new THREE.InstancedBufferGeometry(); g.index = geo.index; g.setAttribute('position', geo.attributes.position); const seed = new Float32Array(count * 4); for (let i = 0; i < seed.length; i++) seed[i] = Math.random(); g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4)); g.instanceCount = count; return g; };
  const HEAD = `attribute vec4 aSeed; uniform vec4 uHeads[${ACTIVE}]; uniform float uTime; varying float vA;`;
  const mat = (vertexShader, alpha) => new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader, fragmentShader: `varying float vA; uniform float uLight; void main(){ if (vA < .01) discard; gl_FragColor = vec4(vec3(.8, .9, .95) * uLight, vA * ${alpha}); }` });
  const drops = new THREE.Mesh(inst(new THREE.PlaneGeometry(1, 1), DROPS), mat(`${HEAD} void main(){
    vec4 h = uHeads[int(aSeed.x * ${ACTIVE}.)]; float T = .72, k = fract(uTime / T + aSeed.y), a = aSeed.z * 6.2832 + floor(uTime / T + aSeed.y) * 2.4, r = sqrt(aSeed.w) * ${WET.toFixed(1)}, top = h.y - .28;
    vec3 c = vec3(h.x + cos(a) * r * pow(k, .72), top * (1. - k * (.35 + .65 * k)), h.z + sin(a) * r * pow(k, .72)); vec4 v = viewMatrix * vec4(c, 1.); vec3 up = normalize((viewMatrix * vec4(cos(a) * r * .5, -3.4, sin(a) * r * .5, 0.)).xyz), side = normalize(cross(up, v.xyz));
    v.xyz += up * position.y * (.05 + .16 * k) + side * position.x * (.004 + .0013 * length(v.xyz)); vA = h.w * step(.001, h.w); gl_Position = projectionMatrix * v; }`, .4));
  const rings = new THREE.Mesh(inst(new THREE.RingGeometry(.72, 1, 20).rotateX(-Math.PI / 2), RINGS), mat(`${HEAD} void main(){
    vec4 h = uHeads[int(aSeed.x * ${ACTIVE}.)]; float k = fract(uTime * 2.6 + aSeed.y), id = floor(uTime * 2.6 + aSeed.y), a = fract(aSeed.z + id * .618) * 6.2832, r = sqrt(fract(aSeed.w + id * .382)) * ${WET.toFixed(1)};
    vec3 c = vec3(h.x + cos(a) * r, .04, h.z + sin(a) * r) + position * (.012 + .06 * k); vA = h.w * (1. - k); gl_Position = projectionMatrix * viewMatrix * vec4(c, 1.); }`, .55));
  // Віяло бризок біля самої розетки: дрібні краплі розлітаються вбік і тануть у водяний пил.
  const spray = new THREE.Mesh(inst(new THREE.PlaneGeometry(1, 1), SPRAY), mat(`${HEAD} void main(){
    vec4 h = uHeads[int(aSeed.x * ${ACTIVE}.)]; float k = fract(uTime * 2.7 + aSeed.y), id = floor(uTime * 2.7 + aSeed.y), a = fract(aSeed.z + id * .618) * 6.2832, s = .7 + 1.5 * aSeed.w, y = .25 - .75 * fract(aSeed.w * 7. + id * .31);
    vec3 dir = vec3(cos(a) * s, y, sin(a) * s), c = vec3(h.x, h.y - .27, h.z) + dir * k * .62 - vec3(0., 1.15 * k * k, 0.); vec4 v = viewMatrix * vec4(c, 1.); vec3 up = normalize((viewMatrix * vec4(dir * .62 - vec3(0., 2.3 * k, 0.), 0.)).xyz), side = normalize(cross(up, v.xyz));
    v.xyz += up * position.y * (.03 + .1 * (1. - k)) + side * position.x * (.006 + .012 * k); vA = h.w * (1. - k); gl_Position = projectionMatrix * v; }`, .6));
  for (const o of [drops, spray, rings]) { o.frustumCulled = false; o.layers.set(1); o.renderOrder = 7; o.visible = false; o.raycast = () => {}; group.add(o); }
  // Калюжі ростуть, а потім висихають.
  const puddleMap = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); for (let i = 0; i < 26; i++) { const a = rand(0, 6.28), d = 74 * Math.sqrt(Math.random()), r = rand(18, 46), x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, k = g.createRadialGradient(x, y, r * .8, x, y, r); k.addColorStop(0, '#fff'); k.addColorStop(1, '#fff0'); g.fillStyle = k; g.fillRect(0, 0, 256, 256); } return new THREE.CanvasTexture(c); })();
  const puddles = Array.from({ length: ACTIVE }, () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#2b3438', roughness: .03, metalness: .35, alphaMap: puddleMap, transparent: true, opacity: 0, depthWrite: false, envMapIntensity: 1.6 })); m.layers.set(1); m.renderOrder = 2; m.visible = false; m.raycast = () => {}; group.add(m); return { m, k: 0 }; });
  // Краплі на «об'єктиві».
  const lens = document.createElement('div'); lens.className = 'wet'; lens.setAttribute('aria-hidden', 'true'); const css = document.createElement('style'); css.textContent = `.wet{position:fixed;inset:0;pointer-events:none;opacity:0;z-index:3;overflow:hidden}.wet i{position:absolute;border-radius:48% 52% 55% 45%;background:radial-gradient(circle at 35% 28%,#ffffffb0 0 9%,#ffffff24 24%,#0b1a2230 78%,#ffffff50);animation:drip 2.6s ease-in infinite}@keyframes drip{0%{transform:translateY(-12px) scale(.5);opacity:0}12%,55%{transform:none;opacity:1}100%{transform:translateY(130px) scaleY(1.5);opacity:0}}@media (prefers-reduced-motion:reduce){.wet i{animation:none}}`; document.head.append(css);
  for (let i = 0; i < 26; i++) { const d = document.createElement('i'), r = rand(7, 26); d.style.cssText = `left:${rand(0, 100)}%;top:${rand(-4, 96)}%;width:${r}px;height:${r * rand(1, 1.25)}px;animation-delay:${rand(-2.6, 0)}s`; lens.append(d); } document.body.append(lens);

  const smog = new Float32Array(n), pouring = []; let clock = 0, beepAt = 0, soaked = 0, hiss = null, wasOn = false, mistAt = 0; const mist = new THREE.Vector3(), push = new THREE.Vector3(); const centre = new THREE.Vector3();
  function open(i) { const at = HEADS[i]; let o = pouring.find((v) => v.i === i); if (o) { o.left = POUR; return; } if (pouring.length >= ACTIVE) return; const slot = heads.findIndex((h) => h.w === 0 && !pouring.some((v) => v.slot === heads.indexOf(h))); if (slot < 0) return; heads[slot].set(at[0], at[1], at[2], 0); pouring.push({ i, slot, left: POUR }); const d = puddles[slot]; d.k = 0; d.m.visible = true; d.m.position.set(at[0], .036, at[2]); d.m.rotation.y = rand(0, 6.28); }
  /** Чи ллється вода на точку. */
  const wetAt = (x, z) => heads.some((h) => h.w > .3 && Math.hypot(h.x - x, h.z - z) < WET && zoneOf(h.z, h.x) === zoneOf(z, x));
  /** sources: запалені сигарети [{ x, z }]. */
  function update(dt, time, sources, light = 1) {
    clock += dt; uniforms.uTime.value = time % 1000; uniforms.uLight.value = light; let peak = 0;
    HEADS.forEach(([x, , z], i) => {
      let gain = 0; for (const s of sources) { const d = Math.hypot(s.x - x, s.z - z); if (d < REACH && zoneOf(z, x) === zoneOf(s.z, s.x)) gain = Math.max(gain, 1.15 - d / REACH); }
      smog[i] = Math.max(0, Math.min(TRIP * 1.1, smog[i] + (gain ? gain : -.5) * dt)); peak = Math.max(peak, smog[i]);
      const alarm = pouring.some((o) => o.i === i), warn = smog[i] > 1, flash = Math.sin(clock * (alarm ? 16 : 7)) > 0; tint.setRGB(warn || alarm ? (flash ? 5 : .4) : .1, warn || alarm ? .1 : 1.4, .15); leds.setColorAt(i, tint);
    }); leds.instanceColor.needsUpdate = true;
    if (peak >= TRIP) { const src = sources.find((s) => HEADS.some(([x, , z], i) => smog[i] >= TRIP && Math.hypot(s.x - x, s.z - z) < REACH)); if (src) HEADS.map(([x, , z], i) => [i, zoneOf(z, x) === zoneOf(src.z, src.x) ? Math.hypot(src.x - x, src.z - z) : 99]).filter((o) => o[1] < 4.9).sort((a, b) => a[1] - b[1]).slice(0, 5).forEach(([i]) => open(i)); }
    else if (peak > 1 && clock > beepAt) { beepAt = clock + 1.4 - peak * .16; sound?.beep?.(null, .5); }
    if (pouring.length && !wasOn) say('Датчик почув дим: пожежна система поливає водою. Курити можна на терасі.'); wasOn = pouring.length > 0;
    if (pouring.length && clock > beepAt) { beepAt = clock + .55; sound?.beep?.(centre, 1); }
    for (let i = pouring.length - 1; i >= 0; i--) { const o = pouring[i], h = heads[o.slot]; o.left -= dt; h.w = Math.max(0, Math.min(1, h.w + (o.left > 0 ? dt * 1.6 : -dt * 1.2))); if (o.left <= 0 && h.w === 0) { smog[o.i] = 0; pouring.splice(i, 1); } }
    if (pouring.length) { centre.set(heads[pouring[0].slot].x, 1.5, heads[pouring[0].slot].z); hiss ??= sound?.loop?.('water', centre); hiss?.move?.(centre); } else if (hiss) { hiss.stop(); hiss = null; }
    // Усі краплі діляться між відкритими зрошувачами.
    if (pouring.length) drawn.forEach((d, i) => d.copy(heads[pouring[i % pouring.length].slot]));
    if (pouring.length && (mistAt -= dt) < 0) { mistAt = .07; const h = heads[pouring[Math.floor(Math.random() * pouring.length)].slot], a = rand(0, 6.28); if (h.w > .3) smoke?.puff(mist.set(h.x + Math.cos(a) * .2, h.y - .35, h.z + Math.sin(a) * .2), push.set(Math.cos(a) * 1.7, -1.3, Math.sin(a) * 1.7), rand(.9, 1.6), 1.1, .13); }
    drops.visible = spray.visible = rings.visible = pouring.length > 0;
    puddles.forEach((d, i) => { if (!d.m.visible) return; const on = heads[i].w > 0; d.k = Math.max(0, d.k + (on ? dt / 9 : -dt / 45)); d.k = Math.min(1, d.k); d.m.material.opacity = Math.min(.72, d.k * 1.6); d.m.scale.setScalar(2.2 + 2.3 * Math.sqrt(d.k)); if (d.k === 0 && !on) d.m.visible = false; });
    const here = wetAt(player.x, player.y); soaked = Math.max(0, Math.min(1, soaked + (here ? dt * 1.8 : -dt * .22))); lens.style.opacity = soaked.toFixed(2); lens.style.display = soaked > .01 ? '' : 'none'; if (here) onSoak?.();
  }
  return { group, update, wetAt, get pouring() { return pouring.length; }, trip(x, z) { HEADS.forEach(([hx, , hz], i) => { if (Math.hypot(hx - x, hz - z) < 4 && zoneOf(hz, hx) === zoneOf(z, x)) open(i); }); } };
}
