// Прострілений корпус: наскрізний отвір у моделі (шейдер), рваний метал, тунель, кабелі, що звисають та іскрять.
import * as THREE from 'three';

const MAX = 4, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rand = (a, b) => a + Math.random() * (b - a);
const DECL = `varying vec3 vHole; uniform vec4 uHole[${MAX}]; uniform vec3 uHoleDir[${MAX}];
float holeAt(int i, out float ring) { vec3 q = vHole - uHole[i].xyz, d = uHoleDir[i]; q -= d * dot(q, d); vec3 a = normalize(abs(d.y) < .9 ? cross(d, vec3(0., 1., 0.)) : vec3(1., 0., 0.)), b = cross(d, a); float t = atan(dot(q, b), dot(q, a));
  float r = uHole[i].w * (1. + .16 * sin(t * 3. + float(i)) + .1 * sin(t * 7. + 2.) + .06 * sin(t * 13.)); ring = length(q) / max(r, 1e-4); return length(q) - r; }`;
const CUT = `for (int i = 0; i < ${MAX}; i++) if (uHole[i].w > 0.) { float ring; if (holeAt(i, ring) < 0.) discard;`;
const uniforms = () => ({ uHole: { value: Array.from({ length: MAX }, () => new THREE.Vector4(0, 0, 0, 0)) }, uHoleDir: { value: Array.from({ length: MAX }, () => V(0, 0, 1)) } });

/** Копія матеріалу корпусу, у якій можна робити отвори. */
function holey(base) {
  const m = base.clone(), u = uniforms(), inner = base.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    inner.call(m, s, r); Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHole;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHole = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${DECL}`).replace('#include <color_fragment>', `#include <color_fragment>\n${CUT} float burn = smoothstep(2.3, 1.05, ring); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.018, .016, .015), burn * .92); }`);
  };
  m.customProgramCacheKey = () => 'rig-skin-holes'; m.userData.holes = u; return m;
}
export const FACE_HOLE = { vertex: 'varying vec3 vHole;', fragment: DECL, cut: `${CUT} }`, uniforms };

const steel = new THREE.MeshStandardMaterial({ color: '#9aa1a3', roughness: .34, metalness: .9, side: THREE.DoubleSide }), dark = new THREE.MeshStandardMaterial({ color: '#15181a', roughness: .55, metalness: .5, side: THREE.DoubleSide });
const WIRES = ['#d8432f', '#f2b632', '#3f8ff0', '#3fbf6b', '#e9e4d8'].map((color) => new THREE.MeshStandardMaterial({ color, roughness: .45 })), copper = new THREE.MeshStandardMaterial({ color: '#d98a4e', roughness: .25, metalness: .9, emissive: '#ff8a3a', emissiveIntensity: 0 });

export function createWounds({ bones, skin, face }) {
  const data = [], list = [], ray = new THREE.Raycaster(), q = new THREE.Quaternion(), a = V(), b = V(); ray.layers.enable(1); ray.layers.enable(9); /* SPARE із rig.js */

  /** Рваний край: пелюстки металу, відігнуті назовні вздовж out. */
  function rim(group, at, out, r) {
    const pos = [], n = 11, u = V().crossVectors(out, Math.abs(out.y) < .9 ? V(0, 1, 0) : V(1, 0, 0)).normalize(), w = V().crossVectors(out, u);
    for (let i = 0; i < n; i++) { const t = i / n * Math.PI * 2, h = Math.PI / n * .95, k = rand(1.15, 1.75), p = (ang, rad, up) => a.copy(at).addScaledVector(u, Math.cos(ang) * rad).addScaledVector(w, Math.sin(ang) * rad).addScaledVector(out, up).toArray(); pos.push(...p(t - h, r * .97, -.001), ...p(t + h, r * .97, -.001), ...p(t + rand(-h, h) * .5, r * k, r * rand(.35, .8))); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, steel); m.castShadow = true; group.add(m);
  }
  function cables(group, at, out, r, n, tips) {
    for (let i = 0; i < n; i++) {
      const s = V(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(r * .5), long = rand(.05, .12), p0 = at.clone().addScaledVector(out, -r * 1.2).add(s), p1 = at.clone().addScaledVector(out, r * .9).add(s), p2 = p1.clone().addScaledVector(out, rand(.012, .034)).add(V(rand(-.02, .02), -long * .4, rand(-.01, .01))), p3 = p2.clone().add(V(rand(-.022, .022), -long * .6, 0)).addScaledVector(out, rand(-.006, .018));
      const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([p0, p1, p2, p3]), 14, rand(.0034, .0052), 6), WIRES[Math.floor(rand(0, WIRES.length))]); m.castShadow = true;
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(.0012, .0028, .013, 6), copper); tip.position.copy(p3).add(V(0, -.005, 0)); group.add(m, tip); tips.push(tip);
    }
  }
  /** Постріл уздовж променя. Повертає точку влучання у світі або null; hole = false лише перевіряє. */
  function shoot(origin, dir, hole = true) {
    for (const o of bones) o.updateWorldMatrix(true, false); ray.set(origin, dir); const [first] = ray.intersectObjects(bones, false); if (!first) return null;
    const point = first.point.clone(), bone = first.object, i = bones.indexOf(bone); if (!hole) return { point, distance: first.distance };
    bone.getWorldQuaternion(q).invert(); const d = dir.clone().applyQuaternion(q).normalize(), p = bone.worldToLocal(point.clone()), core = i < 2, r = core ? .036 : .02;
    ray.set(a.copy(point).addScaledVector(dir, 1.2), b.copy(dir).negate()); const [back] = ray.intersectObject(bone, false), exit = back ? bone.worldToLocal(back.point.clone()) : p.clone().addScaledVector(d, r * 3), len = Math.max(r, exit.distanceTo(p));
    if (list.length < MAX) mark(i, p, d, len); return { point, distance: first.distance, exit: back?.point };
  }
  /** Отвір у кістці i: точка p і напрям d у її координатах. */
  function mark(i, p, d, len) {
    const bone = bones[i], core = i < 2, r = core ? .036 : .02, exit = p.clone().addScaledVector(d, len); data.push([i, ...p.toArray(), ...d.toArray(), len].map((v, n) => (n ? Math.round(v * 1e4) / 1e4 : v)));
    if (!bone.userData.holey) { bone.userData.holey = holey(skin); bone.userData.count = 0; } bone.material = bone.userData.holey; const k = bone.userData.count++, u = bone.material.userData.holes; u.uHole.value[k].set(p.x, p.y, p.z, r); u.uHoleDir.value[k].copy(d);
    if (i === 1) { face.material.uniforms.uHole.value[k].copy(u.uHole.value[k]); face.material.uniforms.uHoleDir.value[k].copy(d); }
    const group = new THREE.Group(), tips = []; const tube = new THREE.Mesh(new THREE.CylinderGeometry(r * .98, r * .98, len, 18, 3, true), dark); tube.position.copy(p).addScaledVector(d, len / 2); tube.quaternion.setFromUnitVectors(V(0, 1, 0), d); group.add(tube);
    rim(group, p, d.clone().negate(), r); rim(group, exit, d, r * 1.1); cables(group, p, d.clone().negate(), r, core ? 4 : 2, tips); cables(group, exit, d, r, core ? 3 : 1, tips);
    bone.add(group); list.push({ bone, group, tips, next: .1, burst: 9 });
  }
  function heal() {
    for (const w of list) { w.bone.remove(w.group); w.group.traverse((o) => o.geometry?.dispose()); w.bone.material = skin; w.bone.userData.count = 0; w.bone.userData.holey?.userData.holes.uHole.value.forEach((v) => v.set(0, 0, 0, 0)); }
    face.material.uniforms.uHole.value.forEach((v) => v.set(0, 0, 0, 0)); list.length = data.length = 0;
  }
  /** Отвори з іншого комп'ютера: той самий список дає ті самі дірки. */
  function load(l) { heal(); for (const [i, x, y, z, a1, b1, c1, len] of l.slice(0, MAX)) if (bones[i] && [x, y, z, a1, b1, c1, len].every(Number.isFinite)) mark(i, V(x, y, z), V(a1, b1, c1).normalize(), Math.min(1, Math.max(.01, len))); }
  function update(dt, world) {
    for (const w of list) { if ((w.next -= dt) > 0) continue; const fresh = w.burst-- > 0; w.next = fresh ? rand(.05, .25) : rand(.7, 4.5); const tip = w.tips[Math.floor(rand(0, w.tips.length))]; tip.getWorldPosition(a); world?.sparks?.burst(a, fresh ? 12 : 7); if (fresh || Math.random() < .5) world?.sound?.spark?.(a); if (Math.random() < .5) world?.smoke?.puff(a, b.set(0, .25, 0), .16, 1.8, .22); }
  }
  return { shoot, heal, update, load, data, get count() { return list.length; } };
}
