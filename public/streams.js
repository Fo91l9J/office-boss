// Струмені в туалеті: крива трубка з шейдером, що дрижить і наприкінці рветься на краплі, та дрібні бризки.
import * as THREE from 'three';

const SEG = 26, SIDES = 7, DROPS = 7;
export function createStreams(max = 4) {
  const group = new THREE.Group(), geo = new THREE.CylinderGeometry(1, 1, 1, SIDES, SEG, true).translate(0, .5, 0), dropGeo = new THREE.SphereGeometry(.0042, 8, 6), dummy = new THREE.Object3D(), used = new Set();
  const make = () => {
    const uniforms = { uA: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector3() }, uT: { value: Math.random() * 9 }, uFrom: { value: 0 }, uTo: { value: 0 }, uLight: { value: 1 } };
    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, vertexShader: `uniform vec3 uA, uB; uniform float uT; varying float vK; varying vec3 vN, vV;
        vec3 at(float k){ vec3 p = mix(uA, uB, k); p.y = uA.y + (uB.y - uA.y) * k * k + .05 * k * (1. - k); p.x += sin(k * 9. - uT * 7.) * .004 * k; return p; }
        void main(){ float k = position.y; vec3 p = at(k), d = normalize(at(k + .02) - at(k - .02)), s = normalize(cross(d, vec3(0., 1., .13))), u = cross(s, d); float r = .0058 * (1. - .3 * k) * (1. + .3 * sin(k * 46. - uT * 34.) * k);
          vec3 n = s * position.x + u * position.z; vec4 v = viewMatrix * vec4(p + n * r, 1.); vK = k; vN = (viewMatrix * vec4(n, 0.)).xyz; vV = -v.xyz; gl_Position = projectionMatrix * v; }`,
      fragmentShader: `uniform float uT, uFrom, uTo, uLight; varying float vK; varying vec3 vN, vV; void main(){ if (vK < uFrom || vK > uTo) discard; if (vK > .72 && sin(vK * 95. - uT * 40.) > 1.9 - vK * 1.6) discard;
          vec3 n = normalize(vN), v = normalize(vV); float rim = 1. - abs(dot(n, v)), shine = pow(max(0., dot(n, normalize(vec3(.3, 1., .5)))), 22.); gl_FragColor = vec4((mix(vec3(1., .86, .38), vec3(.86, .6, .12), rim) + shine * .8) * uLight, .62 + .3 * rim);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` }));
    mesh.frustumCulled = false; mesh.layers.set(1); mesh.renderOrder = 6; mesh.visible = false; mesh.raycast = () => {};
    const drops = new THREE.InstancedMesh(dropGeo, new THREE.MeshBasicMaterial({ color: '#f3d784', transparent: true, opacity: .8 }), DROPS); drops.frustumCulled = false; drops.layers.set(1); drops.visible = false; drops.raycast = () => {}; group.add(mesh, drops); return { mesh, drops, uniforms, key: null, on: false, k: 0, tail: 0 };
  };
  const pool = Array.from({ length: max }, make);
  /** Щокадру, поки ллється: key — власник, from і to — початок і місце падіння. */
  function pour(key, from, to) {
    let s = pool.find((o) => o.key === key) ?? pool.find((o) => o.key === null); if (!s) return; if (s.key === null) { s.key = key; s.k = s.tail = 0; } s.uniforms.uA.value.copy(from); s.uniforms.uB.value.copy(to); used.add(s);
  }
  function update(dt, light = 1) {
    for (const s of pool) {
      if (s.key === null) continue; const on = used.has(s); if (on) { s.k = Math.min(1, s.k + dt * 3.4); s.tail = 0; } else s.tail += dt * 3; if (s.tail >= 1) { s.key = null; s.mesh.visible = s.drops.visible = false; continue; }
      const u = s.uniforms, b = u.uB.value, t = u.uT.value += dt; u.uFrom.value = s.tail; u.uTo.value = s.k; u.uLight.value = light; s.mesh.visible = true; s.drops.visible = s.k >= 1;
      for (let i = 0; i < DROPS; i++) { const k = (t * 2.6 + i / DROPS) % 1, a = i * 2.4 + Math.floor(t * 2.6 + i / DROPS) * 1.7; dummy.position.set(b.x + Math.cos(a) * .035 * k, b.y + .07 * k - .11 * k * k, b.z + Math.sin(a) * .035 * k); dummy.scale.setScalar(1 - k * .6); dummy.updateMatrix(); s.drops.setMatrixAt(i, dummy.matrix); } s.drops.instanceMatrix.needsUpdate = true;
    }
    used.clear();
  }
  return { group, pour, update };
}
