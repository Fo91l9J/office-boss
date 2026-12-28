import * as THREE from 'three';

// Ключові моменти доби. Сцена плавно змінюється між ними за годинником комп'ютера.
const KEYS = [
  { h: 0,    top: '#070c18', low: '#1d2a40', wall: '#141b28', sun: '#7f98c8', sunI: .25, lit: .34, amb: .32, lamp: 1 },
  { h: 6,    top: '#0d1628', low: '#33415c', wall: '#1b2435', sun: '#8fa4cf', sunI: .3,  lit: .3,  amb: .36, lamp: 1 },
  { h: 7.5,  top: '#5d7ea6', low: '#e6b796', wall: '#6d7787', sun: '#ffc592', sunI: 1.8, lit: .22, amb: .6,  lamp: .6 },
  { h: 9.5,  top: '#2f74b8', low: '#a9cbe0', wall: '#77858f', sun: '#fff1da', sunI: 3,   lit: .03, amb: .85, lamp: .2 },
  { h: 15,   top: '#3a78b4', low: '#b5cedb', wall: '#7d868b', sun: '#ffe9c8', sunI: 2.8, lit: .05, amb: .85, lamp: .25 },
  { h: 16.8, top: '#3b5580', low: '#eba377', wall: '#6a6a7a', sun: '#ff9f61', sunI: 2,   lit: .3,  amb: .55, lamp: .75 },
  { h: 18.5, top: '#0d162b', low: '#3c4766', wall: '#1d2638', sun: '#8a9fd0', sunI: .3,  lit: .4,  amb: .36, lamp: 1 },
  { h: 24,   top: '#070c18', low: '#1d2a40', wall: '#141b28', sun: '#7f98c8', sunI: .25, lit: .34, amb: .32, lamp: 1 },
];

export function timeOfDay(hour) {
  const i = Math.max(1, KEYS.findIndex((k) => k.h >= hour));
  const a = KEYS[i - 1], b = KEYS[i];
  const t = (hour - a.h) / (b.h - a.h);
  const out = {};
  for (const k in a) out[k] = typeof a[k] === 'number' ? THREE.MathUtils.lerp(a[k], b[k], t) : new THREE.Color(a[k]).lerp(new THREE.Color(b[k]), t);
  return out;
}

const KYIV = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Kyiv', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });
/** Київський час, розтягнутий за справжніми сходом і заходом: узимку темніє о 16-й, улітку о 21-й. */
export function kyivHour(now = new Date()) {
  const p = Object.fromEntries(KYIV.formatToParts(now).map((x) => [x.type, Number(x.value)])), hour = p.hour + p.minute / 60;
  const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute), zone = Math.round((wall - now.getTime()) / 9e5) / 4, day = (wall - Date.UTC(p.year, 0, 1)) / 864e5;
  const tilt = -23.44 * Math.cos((day + 10) / 365.25 * Math.PI * 2) * Math.PI / 180, half = Math.acos(-Math.tan(50.45 * Math.PI / 180) * Math.tan(tilt)) * 12 / Math.PI + .1, noon = 12 + zone - 30.52 / 15;
  const real = [0, noon - half, noon, noon + half, 24], scene = [0, 7.5, 12.3, 17, 24], i = Math.max(1, real.findIndex((r) => r >= hour));
  return scene[i - 1] + (scene[i] - scene[i - 1]) * (hour - real[i - 1]) / (real[i] - real[i - 1]);
}

export const SUN_DIR = new THREE.Vector3(.62, .42, -.66).normalize();
const STREET_Y = -190;
const BLOCK = 46, RIVER = 58, RIVER_Z = -262; // півширина річки й де вона тече
const riverZ = (x) => RIVER_Z + 62 * Math.sin(x / 205) + x * .12;

function random(seed) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function createCity() {
  const uniforms = { uTop: { value: new THREE.Color() }, uLow: { value: new THREE.Color() }, uWall: { value: new THREE.Color() }, uLit: { value: 0 }, uSun: { value: new THREE.Color() }, uSunDir: { value: SUN_DIR }, uTime: { value: 0 }, uPixel: { value: 900 } };
  const group = new THREE.Group();

  const sky = new THREE.Mesh(new THREE.SphereGeometry(1900, 24, 16), new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform vec3 uTop, uLow, uSun, uSunDir; varying vec3 vP;
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
      void main(){
        vec3 d = normalize(vP);
        vec3 col = mix(uLow, uTop, smoothstep(-.02, .5, d.y));
        float s = max(dot(d, uSunDir), 0.);
        col += uSun * (pow(s, 900.) * 3. + pow(s, 9.) * .12);
        vec2 q = d.xz / (d.y + .16) * 1.6; float n = 0., a = .5;
        for (int i = 0; i < 4; i++) { n += a * noise(q); q = q * 2.1 + 3.7; a *= .5; }
        float cloud = smoothstep(.5, .78, n) * smoothstep(.03, .3, d.y);
        col = mix(col, mix(uLow, uSun * .5 + uLow * .7, .5) * (.7 + n * .5), cloud * .6);
        gl_FragColor = vec4(col, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  }));
  group.add(sky);

  const rnd = random(77);
  // Кожна форма є окремим набором екземплярів з одним шейдером фасаду.
  const shapes = { box: [], round: [], taper: [], prism: [] }, lawns = [], trees = [], beacons = [];
  const push = (kind, x, z, w, d, h, base = 0) => shapes[kind].push({ x, z, w, d, h, base });
  const pick = (list) => list[Math.floor(rnd() * list.length)];

  function tower(x, z, w, d, h) {
    const kind = pick(['box', 'box', 'setback', 'setback', 'round', 'taper', 'prism', 'twin']); let top = h, tw = w, td = d;
    push('box', x, z, Math.min(w * 1.25, 36), Math.min(d * 1.25, 36), 9 + rnd() * 9);
    if (kind === 'setback') { let y = 0; tw = w; td = d; for (const k of [.52, .28, .2]) { push('box', x, z, tw, td, h * k, y); y += h * k; tw *= .78; td *= .78; } tw /= .78; td /= .78; }
    else if (kind === 'twin') { push('box', x - w * .27, z, w * .44, d, h); push('box', x + w * .27, z, w * .44, d * .9, h * .86); push('box', x, z, w * .3, d * .4, 7, h * .6); tw = w * .4; x -= w * .27; }
    else if (kind === 'box') push('box', x, z, w, d, h);
    else { tw = td = Math.max(w, d); push(kind, x, z, tw, td, h); if (kind === 'taper') { tw *= .62; td *= .62; } }
    push('box', x, z, tw * .5, td * .42, 5, top);
    if (h > 190 || rnd() < .3) { const mast = 14 + rnd() * 34; push('box', x, z, 1.3, 1.3, mast, top + 5); beacons.push([x, STREET_Y + top + 5 + mast, z]); }
  }
  for (let gx = -38; gx <= 38; gx++) for (let gz = -38; gz <= 18; gz++) {
    const x = gx * BLOCK, z = gz * BLOCK, far = Math.hypot(x, z);
    if (far < 62 || far > 1700 || (far > 1200 && (gx + gz) % 2)) continue;
    const bank = Math.abs(z - riverZ(x)); if (bank < RIVER + 22) continue;
    const park = rnd() < (bank < RIVER + 70 ? .3 : .06);
    if (park && far < 1100) {
      lawns.push([x, z]);
      for (let i = 0; i < (far < 600 ? 16 : 7); i++) trees.push([x + (rnd() - .5) * 33, z + (rnd() - .5) * 33, 3 + rnd() * 3.4]);
      continue;
    }
    // Діловий центр на північному сході: там вежі вищі.
    const core = Math.exp(-((x - 330) ** 2 + (z + 480) ** 2) / 90000), west = .6 * Math.exp(-((x + 520) ** 2 + (z + 330) ** 2) / 60000);
    let h = 26 + rnd() ** 2.2 * 105 + (core + west) * (60 + rnd() * 200); if (far < 170) h = Math.min(h, 128);
    if (h > 78) tower(x, z, 21 + rnd() * 11, 21 + rnd() * 11, h);
    else for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      if (rnd() < .1) continue; const lh = h * (.45 + rnd() * .65), w = 12 + rnd() * 4.5, d = 12 + rnd() * 4.5;
      push('box', x + sx * 8.7, z + sz * 8.7, w, d, lh); if (rnd() < .6) push('box', x + sx * 8.7 + 2, z + sz * 8.7, w * .3, d * .35, 3, lh);
    }
  }

  const FOG = 'float fog = 1. - exp(-pow(length(vW - cameraPosition) * .00052, 1.3)); col = mix(col, mix(uLow, uTop, .12), fog);';
  const facade = (round) => new THREE.ShaderMaterial({
    uniforms, defines: round ? { ROUND: '' } : {},
    vertexShader: `varying vec3 vW, vN, vId; varying float vU, vH; void main(){
      vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      vW = w.xyz; vN = normalize(normal / size); vId = instanceMatrix[3].xyz; vH = (position.y + .5) * size.y;
      vU = uv.x * 3.1416 * size.x; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform vec3 uTop, uLow, uWall, uSun, uSunDir; uniform float uLit; varying vec3 vW, vN, vId; varying float vU, vH;
      float hash(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      void main(){
        // Ярус вежі успадковує вигляд від місця, тож уся вежа має один фасад.
        vec3 place = floor(vec3(vId.x, 3., vId.z)), n = normalize(vN); float tone = hash(place), type = hash(place + 7.), day = 1. - smoothstep(.05, .3, uLit);
        vec3 stone = type < .22 ? vec3(1.28, 1.08, .9) : type < .36 ? vec3(1.15, .82, .68) : type < .62 ? vec3(1.3, 1.3, 1.27) : type < .82 ? vec3(.72, .86, .98) : vec3(.5, .55, .6);
        float lum = dot(uWall, vec3(.33));
        vec3 wall = mix(uWall, vec3(lum), .7) * stone * stone * (.95 + .5 * tone);
        float sunny = max(dot(n, uSunDir), 0.);
        // Нижні поверхи темніші: між будинками менше неба.
        float street = mix(.5, 1., smoothstep(${STREET_Y}., ${STREET_Y + 90}., vW.y));
        vec3 base = wall * (.8 * street + uSun * sunny * 1.15), col = base;
        if (abs(vN.y) < .5) {
          #ifdef ROUND
          float along = vU;
          #else
          float along = abs(vN.x) > .5 ? vW.z : vW.x;
          #endif
          vec2 uv = vec2(along, vW.y) / vec2(2.4 + 1.8 * tone, 3.7), f = fract(uv), px = fwidth(uv);
          bool curtain = type > .62; bool ribbon = type > .5 && !curtain;
          float win = curtain ? step(.06, f.x) * step(.15, f.y) : ribbon ? step(.34, f.y) * step(f.y, .88) : step(.17, f.x) * step(f.x, .83) * step(.22, f.y) * step(f.y, .84);
          // Далеко вікна дрібніші за піксель, тому візерунок переходить у середнє: без мерехтіння.
          float blur = smoothstep(.35, .9, max(px.x, px.y)); win = mix(win, curtain ? .8 : ribbon ? .54 : .41, blur);
          float r = hash(vec3(floor(uv), floor(vId.x + vId.z))), row = hash(vec3(floor(uv.y), place.x, place.z));
          // Офіси світять цілими поверхами, житло окремими вікнами.
          float lit = mix(step(1. - uLit, curtain || ribbon ? mix(r, row, .65) : r), uLit * .8, blur);
          vec3 glow = mix(vec3(1., .66, .34), vec3(.8, .9, 1.), curtain ? step(.35, fract(tone * 9.)) : step(.85, fract(r * 17.)));
          vec3 eye = normalize(vW - cameraPosition), ray = reflect(eye, n);
          float fres = .42 + .55 * pow(1. - abs(dot(eye, n)), 3.);
          vec3 sheen = mix(uLow, uTop, smoothstep(-.05, .55, ray.y + (r - .5) * .05 * (1. - blur))) + uSun * pow(max(dot(ray, uSunDir), 0.), 90.) * 3.;
          // У склі знизу видно темні сусідні будинки.
          sheen *= mix(.45, 1., smoothstep(-.12, .1, ray.y + (hash(vec3(floor(along / 17.), place.xz)) - .5) * .16));
          vec3 glass = mix(base * .3, sheen, fres) * (type > .82 ? .7 : 1.);
          col = mix(col, mix(glass, glow * (.35 + 1.1 * fract(r * 7.)), lit * smoothstep(0., .25, uLit)), win);
          if (tone > .55 && vId.y - ${STREET_Y}. > 60. && vH < 4.) col += vec3(1., .8, .5) * uLit * 1.2 * (1. - vH / 4.);
          if (vW.y < ${STREET_Y + 7}.) col = mix(col, vec3(1., .72, .42), .75 * uLit);
        } else {
          vec2 c = vW.xz * .28; float unit = step(.72, hash(vec3(floor(c), tone))) * step(.12, fract(c.x)) * step(.12, fract(c.y));
          col = wall * (.5 + .22 * unit) * (.55 + uSun * uSunDir.y * 1.2);
        }
        ${FOG}
        gl_FragColor = vec4(col, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const geos = { box: new THREE.BoxGeometry(1, 1, 1), round: new THREE.CylinderGeometry(.5, .5, 1, 28), taper: new THREE.CylinderGeometry(.44, .7071, 1, 4).rotateY(Math.PI / 4), prism: new THREE.CylinderGeometry(.54, .54, 1, 6) };
  geos.taper = geos.taper.toNonIndexed(); geos.prism = geos.prism.toNonIndexed(); geos.taper.computeVertexNormals(); geos.prism.computeVertexNormals();
  const m = new THREE.Matrix4(), flat = facade(false), curved = facade(true);
  const instanced = (geo, mat, list, matrix) => { const mesh = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((it, i) => mesh.setMatrixAt(i, matrix(it))); mesh.frustumCulled = false; group.add(mesh); return mesh; };
  for (const k in shapes) instanced(geos[k], k === 'box' ? flat : curved, shapes[k], (b) => m.makeScale(b.w, b.h, b.d).setPosition(b.x, STREET_Y + b.base + b.h / 2, b.z));

  // ---------- земля, річка, дороги ----------
  const RIVER_GLSL = `float river(vec2 p){ return abs(p.y - (${RIVER_Z}. + 62. * sin(p.x / 205.) + p.x * .12)); }`;
  const WORLD = 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(3700, 3700).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms, vertexShader: WORLD,
    fragmentShader: `uniform vec3 uTop, uLow, uWall, uSun, uSunDir; uniform float uLit, uTime; varying vec3 vW; ${RIVER_GLSL}
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
      void main(){
        vec2 p = vW.xz; float bank = river(p), far = length(vW - cameraPosition); vec3 col;
        if (bank < ${RIVER}.) {
          float calm = 1. - smoothstep(150., 900., far);
          vec2 q = p * .16 + vec2(uTime * .22, uTime * .09), e = vec2(.35, 0.);
          float a = noise(q) + .5 * noise(q * 2.3 - uTime * .2);
          vec3 n = normalize(vec3((a - noise(q + e) - .5 * noise((q + e) * 2.3 - uTime * .2)) * .22 * calm, 1., (a - noise(q + e.yx) - .5 * noise((q + e.yx) * 2.3 - uTime * .2)) * .22 * calm));
          vec3 eye = normalize(vW - cameraPosition), ray = reflect(eye, n); ray.y = abs(ray.y);
          float fres = .12 + .88 * pow(1. - max(dot(-eye, n), 0.), 4.);
          col = mix(uTop * vec3(.16, .34, .36) + uLow * .05, mix(uLow, uTop, smoothstep(0., .6, ray.y)), fres) + uSun * pow(max(dot(ray, uSunDir), 0.), 160.) * 5.;
          // Вогні набережної тягнуться по воді смугами.
          float wob = p.x + (a - .7) * 5., strip = pow(noise(vec2(wob / 3.2, 3.)), 3.) * (.35 + noise(vec2(p.x * .3, p.y * .9 + uTime))) * exp(-(${RIVER}. - bank) / 17.);
          col += vec3(1., .62, .28) * uLit * strip * 2.6;
        } else {
          vec2 cell = p / ${BLOCK}. + .5, d = abs(fract(cell) - .5); float across = max(d.x, d.y), px = max(fwidth(p.x), fwidth(p.y)) / ${BLOCK}.;
          float road = smoothstep(.385 - px, .385 + px, across), mid = smoothstep(.492 - px, .496, across) * step(.5, fract((d.x > d.y ? p.y : p.x) / 7.));
          float light = max(dot(vec3(0., 1., 0.), uSunDir), 0.);
          vec3 pave = uWall * (.75 + .1 * noise(p * .4)), tar = uWall * .33;
          col = mix(pave, tar, road) * (.55 + uSun * light) + vec3(.8) * uWall * mid * road * .7 * (1. - smoothstep(200., 700., far));
          col += vec3(1., .58, .24) * uLit * (.16 + road * .75);
          col = mix(col, uWall * 1.1 + vec3(1., .7, .4) * uLit, smoothstep(${RIVER + 5}., ${RIVER + 3}., bank));
        }
        ${FOG}
        gl_FragColor = vec4(col, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  ground.position.y = STREET_Y; group.add(ground);

  const plain = (colour) => new THREE.ShaderMaterial({
    uniforms, vertexShader: 'varying vec3 vW, vN; void main(){ vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vW = w.xyz; vN = normalize(normal); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform vec3 uTop, uLow, uSun, uSunDir; uniform float uLit; varying vec3 vW, vN;
      void main(){ vec3 col = vec3(${colour}) * (uLow * .55 + uTop * .15 + uSun * max(dot(vN, uSunDir), 0.) * .9 + vec3(1., .7, .4) * uLit * .12); ${FOG} gl_FragColor = vec4(col, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  });
  instanced(geos.box, plain('.24, .4, .16'), lawns, ([x, z]) => m.makeScale(35, .6, 35).setPosition(x, STREET_Y + .3, z));
  instanced(new THREE.IcosahedronGeometry(1, 1), plain('.17, .33, .13'), trees, ([x, z, r]) => m.makeScale(r, r * 1.25, r).setPosition(x, STREET_Y + r * 1.1, z));

  // ---------- мости ----------
  const steel = [];
  const bridges = [-115, 161, 529];
  for (const x of bridges) {
    const z = riverZ(x), span = RIVER + 16; steel.push([x, 5, z, 13, 1.4, span * 2]);
    for (const e of [-1, 1]) for (const side of [-1, 1]) {
      const pz = z + e * span * .52; steel.push([x + side * 6.6, 22, pz, 1.7, 46, 2.2]); if (side > 0) steel.push([x, 40, pz, 13, 1.8, 1.6]);
      // Канат провисає між пілонами, від нього йдуть підвіси.
      for (let i = 0; i <= 16; i++) { const u = i / 16, zz = z + e * span * .52 * u, y = 12 + 32 * u * u; steel.push([x + side * 6.6, y, zz, .5, .9, span * .52 / 16 + 1.4]); if (i % 2 === 0) steel.push([x + side * 6.6, (y + 5) / 2, zz, .22, y - 5, .22]); }
      for (let i = 0; i <= 8; i++) { const u = i / 8; steel.push([x + side * 6.6, 44 - 38 * u, pz + e * span * .48 * u, .5, 3.4, span * .48 / 8 + .8]); }
    }
  }
  instanced(geos.box, plain('.72, .3, .2'), steel, ([x, y, z, w, h, d]) => m.makeScale(w, h, d).setPosition(x, STREET_Y + y, z));

  // ---------- рух на дорогах і маячки ----------
  const CARS = 5200, car = new Float32Array(CARS * 4);
  for (let i = 0; i < CARS; i++) {
    const alongZ = rnd() < .5, k = Math.round((rnd() + rnd() - 1) * 20);
    car.set([(k + .5) * BLOCK, rnd() * 1700, (rnd() < .5 ? -1 : 1) * (9 + rnd() * 9), alongZ ? 1 : 0], i * 4);
  }
  const cars = new THREE.BufferGeometry(); cars.setAttribute('position', new THREE.BufferAttribute(new Float32Array(CARS * 3), 3)); cars.setAttribute('car', new THREE.BufferAttribute(car, 4));
  const traffic = new THREE.Points(cars, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 car; uniform float uTime, uPixel, uLit; varying float vDir, vTone, vFade; ${RIVER_GLSL}
      void main(){
        float side = sign(car.z), s = mod(car.y + uTime * car.z, 1700.) - 1050.; vec2 p = car.w > .5 ? vec2(car.x + side * 2.6, s) : vec2(s + 200., car.x + side * 2.6);
        vec3 w = vec3(p.x, ${STREET_Y + 1.4}, p.y); float dry = 1.;
        if (river(p) < ${RIVER + 3}.) { dry = car.w > .5 && (${bridges.map((x) => `abs(car.x - ${x}.) < 1.`).join(' || ')}) ? 1. : 0.; w.y += 5.6; }
        vec3 eye = cameraPosition - w; vDir = (car.w > .5 ? eye.z : eye.x) * side; vTone = fract(car.y * 7.13); vFade = dry * exp(-length(eye) * .0011);
        gl_Position = dry > .5 ? projectionMatrix * viewMatrix * vec4(w, 1.) : vec4(2., 2., 2., 1.); gl_PointSize = clamp(uPixel * mix(1.5, 2.6, smoothstep(.06, .25, uLit)) / gl_Position.w, 1.3, 11.);
      }`,
    fragmentShader: `uniform float uLit; uniform vec3 uSun; varying float vDir, vTone, vFade;
      void main(){ float r = length(gl_PointCoord - .5) * 2.; if (r > 1.) discard; float night = smoothstep(.06, .25, uLit);
        vec3 paint = (vTone < .3 ? vec3(.85) : vTone < .5 ? vec3(.06) : vTone < .65 ? vec3(.55, .07, .05) : vTone < .8 ? vec3(.08, .17, .4) : vec3(.85, .6, .08)) * (.35 + uSun * .8);
        vec3 lamp = vDir > 0. ? vec3(1.6, 1.4, 1.1) : vec3(1.7, .16, .08);
        gl_FragColor = vec4(mix(paint, lamp, night), vFade * mix(1. - smoothstep(.75, 1., r), exp(-r * r * 3.), night));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  traffic.frustumCulled = false; traffic.renderOrder = 1; group.add(traffic);
  const lampGeo = new THREE.BufferGeometry(); lampGeo.setAttribute('position', new THREE.Float32BufferAttribute(beacons.flat(), 3));
  const lamps = new THREE.Points(lampGeo, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'uniform float uTime, uPixel; varying float vOn; void main(){ vOn = smoothstep(.2, .9, sin(uTime * 2.2 + position.x)); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_PointSize = clamp(uPixel * 9. / gl_Position.w, 3., 16.); }',
    fragmentShader: 'uniform float uLit; varying float vOn; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vec3(1., .12, .06) * exp(-r * r * 4.) * vOn * (.25 + uLit * 3.), 1.); }',
  }));
  lamps.frustumCulled = false; lamps.renderOrder = 1; group.add(lamps);

  /** Рух машин, води й маячків; pixel = висота кадру в пікселях для розміру точок. */
  function tick(time, pixel) { uniforms.uTime.value = time % 10000; uniforms.uPixel.value = pixel; }

  function setTime(t) {
    uniforms.uTop.value.copy(t.top); uniforms.uLow.value.copy(t.low); uniforms.uWall.value.copy(t.wall); uniforms.uLit.value = t.lit; uniforms.uSun.value.copy(t.sun).multiplyScalar(t.sunI / 3);
  }
  return { group, uniforms, setTime, tick };
}
