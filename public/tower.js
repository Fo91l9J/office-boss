// Хмарочос, частиною якого є офіс: поверхи під нами до самої вулиці, технічний дах поруч із терасою, корона над нами.
// Вікна зблизька показують справжню глибину кімнат: шейдер шукає, у яку стіну кімнати влучає погляд.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HOLE_GLSL, holeUniforms } from './holes.js';
import { Batch, box, cyl, materials, soft } from './kit.js';

const STREET = -190, FLOOR = 4.12, TOP = -.36, ROOF = 4.12;
// [x0, x1, z0, z1, низ, верх]
const BODY = [-13.42, 13.42, -12.5, 14.5, -62, TOP], WAIST = [-16, 16, -15.6, 17, -128, -62], BASE = [-17.4, 17.4, -17, 18.4, STREET + 13, -128], PODIUM = [-20, 20, -19.4, 20.8, STREET, STREET + 13], CROWN = [-13.3, 13.3, -8.2, 14.4, ROOF, ROOF + FLOOR * 9];
export const TOWER_TOP = CROWN[5];

export function createTower(uniforms) {
  const group = new THREE.Group(), M = materials();
  const FOG = 'float fog = 1. - exp(-pow(length(vW - cameraPosition) * .00052, 1.3)); col = mix(col, mix(uLow, uTop, .12), fog);';
  const HEAD = `uniform vec3 uTop, uLow, uWall, uSun, uSunDir; uniform float uLit; varying vec3 vW, vN;
    float hash(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
    float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(vec3(i, 1.)), hash(vec3(i+vec2(1,0), 1.)), f.x), mix(hash(vec3(i+vec2(0,1), 1.)), hash(vec3(i+vec2(1,1), 1.)), f.x), f.y); }`;
  const VERTEX = 'varying vec3 vW, vN; void main(){ vW = position; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
  const TAIL = `${FOG} gl_FragColor = vec4(col, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`;
  const facade = new THREE.ShaderMaterial({ uniforms: { ...uniforms, ...holeUniforms }, vertexShader: VERTEX, fragmentShader: `${HEAD}
${HOLE_GLSL}
    void main(){
      if (uHoleCount > 0 && holeEdge(vW) < 0.) discard;
      vec3 n = normalize(vN), eye = normalize(vW - cameraPosition), col; float sunny = max(dot(n, uSunDir), 0.), street = mix(.55, 1., smoothstep(${STREET}., ${STREET + 90}., vW.y));
      if (n.y > .5) { // дахи ярусів: плити й смуги зелені
        vec2 c = vW.xz * .8; float green = smoothstep(.45, .6, noise(vW.xz * .35)); vec3 tile = uWall * (.9 + .15 * hash(vec3(floor(c), 2.))) * step(.04, fract(c.x)) * step(.04, fract(c.y));
        col = mix(tile, vec3(.13, .24, .09) * (.7 + .6 * noise(vW.xz * 3.)), green) * (.55 + uSun * uSunDir.y * 1.3) + vec3(1., .7, .4) * uLit * .05;
      } else if (n.y < -.5) col = uWall * .3;
      else {
        bool side = abs(n.x) > .5; float along = side ? vW.z : vW.x, y = vW.y - (${ROOF.toFixed(2)}), into = max(-dot(eye, n), .02), du = side ? eye.z : eye.x, dv = eye.y;
        vec2 room = vec2(4.4, ${FLOOR}), cell = floor(vec2(along, y) / room), at = vec2(along, y) - cell * room, px = fwidth(vec2(along, y));
        vec3 id = vec3(cell, side ? sign(n.x) * 3. : sign(n.z) * 5.); float r = hash(id), row = hash(vec3(cell.y, id.z, 4.));
        // Перетин погляду з коробкою кімнати.
        float tu = (du > 0. ? room.x - at.x : at.x) / max(abs(du), 1e-4), tv = (dv > 0. ? room.y - at.y : at.y) / max(abs(dv), 1e-4), td = 5.2 / into, t = min(td, min(tu, tv));
        vec3 q = vec3(at + vec2(du, dv) * t, into * t); // точка всередині: уздовж, угору, углиб
        vec3 paint = r < .3 ? vec3(.62, .58, .5) : r < .55 ? vec3(.42, .5, .5) : r < .8 ? vec3(.7, .68, .64) : vec3(.5, .4, .32), inner; float lamp = 0.;
        if (t == tv) { if (dv > 0.) { inner = vec3(.75); vec2 g = abs(fract(q.xz / vec2(2.2, 1.7)) - .5); lamp = step(g.x, .34) * step(g.y, .06); } else { inner = mix(vec3(.2, .22, .23), vec3(.38, .27, .18), step(.5, fract(r * 7.))); inner *= .75 + .25 * step(.45, noise(q.xz * 1.6 + r * 40.)); } }
        else { inner = paint; float desk = step(q.y, 1.15) * step(.3, fract(r * 13.)); inner = mix(inner, vec3(.24, .19, .15), desk * step(.28, fract(q.x * .7 + q.z * .5 + r))); if (t == td) inner = mix(inner, vec3(.12, .2, .24), step(abs(q.x - 2.2), .8) * step(abs(q.y - 2.), .45) * step(.5, fract(r * 31.))); }
        float on = step(1. - min(uLit * 1.7, .8), mix(r, row, .45)), day = exp(-q.z * .42);
        vec3 warm = mix(vec3(1., .76, .5), vec3(.85, .93, 1.), step(.6, fract(r * 5.)));
        vec3 inside = inner * (mix(uLow, uTop, .3) * day * .55 + uSun * sunny * day * .4 + warm * on * 1.05) + warm * lamp * (.25 + on * 3.);
        // Здалеку глибину видно погано: перехід до середнього кольору без мерехтіння.
        float far = smoothstep(.25, 1.3, max(px.x, px.y)); inside = mix(inside, vec3(.3) * uLow * .5 + warm * on * .7, far);
        vec3 ray = reflect(eye, n); float fres = .1 + .82 * pow(1. - into, 3.6);
        vec3 sheen = mix(uLow, uTop, smoothstep(-.05, .55, ray.y)) * mix(.42, 1., smoothstep(-.35, .05, ray.y + (noise(vec2(along * .12, 3.)) - .5) * .2)) + uSun * pow(max(dot(ray, uSunDir), 0.), 160.) * 4.;
        vec3 glass = mix(inside * vec3(.86, .95, .97), sheen, fres);
        vec3 metal = uWall * vec3(.42, .45, .48) * (.75 * street + uSun * sunny * 1.2) + sheen * .06;
        float pane = abs(fract(along / 1.4667) - .5) * 1.4667, w = max(px.x, .004), frame = smoothstep(.70 - w, .70 + w, pane), v = max(px.y, .004);
        float slab = 1. - smoothstep(.34, .34 + v, at.y) * (1. - smoothstep(${(FLOOR - .3).toFixed(2)} - v, ${(FLOOR - .3).toFixed(2)}, at.y)), rail = smoothstep(.03 + v, .03, abs(at.y - 1.05));
        col = mix(glass, metal, max(frame, max(slab, rail * .8)));
        if (vW.y < ${STREET + 13}.) col += vec3(1., .76, .46) * uLit * .8 * smoothstep(${STREET + 9}., ${STREET}., vW.y);
      }
      ${TAIL}` });
  const trim = new THREE.ShaderMaterial({ uniforms: { ...uniforms, ...holeUniforms }, vertexShader: VERTEX, fragmentShader: `${HEAD}
    ${HOLE_GLSL}
    void main(){ if (uHoleCount > 0 && holeEdge(vW) < 0.) discard; vec3 n = normalize(vN), col = uWall * vec3(.62, .64, .65) * (mix(uLow, uTop, .4) * (.55 + .35 * n.y) + uSun * max(dot(n, uSunDir), 0.) * 1.15) + vec3(1., .75, .5) * uLit * .035; ${TAIL}` });
  const block = ([x0, x1, z0, z1, y0, y1]) => new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const mesh = (list, mat) => { const m = new THREE.Mesh(mergeGeometries(list), mat); m.frustumCulled = false; group.add(m); return m; };
  mesh([BODY, WAIST, BASE, PODIUM, CROWN].map(block), facade);

  // Карнизи на кожному перекритті й вертикальні ребра: саме вони дають рельєф, коли дивишся вниз уздовж стіни.
  const ribs = [], out = .24, ledge = ([x0, x1, z0, z1], y, o = out, h = .24) => ribs.push(block([x0 - o, x1 + o, z0 - o, z1 + o, y - h, y]));
  for (const t of [BODY, WAIST, BASE, CROWN]) {
    for (let k = -46; k < 10; k++) { const y = ROOF + k * FLOOR; if (y > t[4] + .6 && y < t[5] - .3) ledge(t, y); }
    ledge(t, t[5] + (t === BODY ? -.12 : .5), t === BODY ? .1 : .3, t === BODY ? .3 : .7);
    const [x0, x1, z0, z1, y0, y1] = t, w = .055, d = .3, h = y1 - y0, y = (y0 + y1) / 2, top = t === BODY ? h - .4 : h;
    for (let x = Math.ceil(x0 / 2.9333) * 2.9333; x < x1; x += 2.9333) for (const z of [z0 - d / 2, z1 + d / 2]) ribs.push(new THREE.BoxGeometry(w * 2, top, d).translate(x, y - (h - top) / 2, z));
    for (let z = Math.ceil(z0 / 2.9333) * 2.9333; z < z1; z += 2.9333) for (const x of [x0 - d / 2, x1 + d / 2]) ribs.push(new THREE.BoxGeometry(d, top, w * 2).translate(x, y - (h - top) / 2, z));
  }
  ledge(PODIUM, PODIUM[5] + .4, .5, .8); mesh(ribs, trim);

  // Технічний дах поруч із терасою: гравій, вентиляція, труби, низький парапет. Освітлюється сценою, як і тераса.
  {
    const raw = new Batch(), p = raw.at(), gravel = new THREE.MeshStandardMaterial({ color: '#8f8c84', roughness: 1 }), X0 = -13.4, X1 = -5.7, Z0 = -12.45, Z1 = -8.7, mid = (X0 + X1) / 2;
    p(box(X1 - X0, .06, Z1 - Z0), gravel, mid, TOP + .05, (Z0 + Z1) / 2); p(soft(X1 - X0, .5, .16, .02), M.concrete, mid, TOP + .25, Z0 + .08); p(soft(.16, .5, Z1 - Z0, .02), M.concrete, X0 + .08, TOP + .25, (Z0 + Z1) / 2);
    let s = 3; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 130; i++) { const r = .02 + rnd() * .045; p(new THREE.DodecahedronGeometry(r, 0), rnd() < .5 ? M.stone : gravel, X0 + .3 + rnd() * (X1 - X0 - .5), TOP + .09, Z0 + .3 + rnd() * (Z1 - Z0 - .5), rnd() * 6, rnd() * 6); }
    for (const [x, z] of [[-11.9, -11.2], [-9.9, -11.2]]) { p(soft(1.5, .62, 1, .03), M.white, x, TOP + .52, z); for (const u of [-.6, .6]) p(box(.08, .16, .9), M.graphite, x + u, TOP + .14, z); for (const u of [-.36, .36]) { p(cyl(.3, .3, .02, 32), M.graphite, x + u, TOP + .835, z); p(new THREE.TorusGeometry(.3, .02, 8, 36), M.steel, x + u, TOP + .85, z, Math.PI / 2); for (let i = 0; i < 6; i++) p(box(.27, .008, .07), M.steel, x + u, TOP + .848, z, 0, i * Math.PI / 3); } for (let i = 0; i < 9; i++) p(box(1.3, .012, .01), M.graphite, x, TOP + .28 + i * .055, z + .503); }
    for (const z of [-9.5, -9.75]) p(cyl(.05, .05, 6.4, 14), M.steel, -9.7, TOP + .2, z, 0, 0, Math.PI / 2); for (let x = -12.6; x < -6.6; x += 1.5) p(box(.08, .14, .5), M.graphite, x, TOP + .12, -9.62);
    p(cyl(.17, .17, .6, 24), M.steel, -7.4, TOP + .4, -11.3); p(cyl(.27, .27, .05, 28), M.steel, -7.4, TOP + .78, -11.3); p(cyl(.05, .27, .12, 28), M.steel, -7.4, TOP + .86, -11.3);
    raw.build(group);
  }
  return { group };
}
