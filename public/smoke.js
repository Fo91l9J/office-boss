// Тютюновий дим: легкі прозорі клуби, спільні для гравця й роботів.
import * as THREE from 'three';
const MAX = 220;
export function createSmoke() {
  const pos = new Float32Array(MAX * 3), look = new Float32Array(MAX * 3), list = [], geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('aLook', new THREE.BufferAttribute(look, 3).setUsage(THREE.DynamicDrawUsage)); geo.setDrawRange(0, 0);
  const uniforms = { uHeight: { value: 800 }, uLight: { value: 1 } }, size = new THREE.Vector2();
  const mesh = new THREE.Points(geo, new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false,
    vertexShader: 'attribute vec3 aLook; uniform float uHeight; varying vec2 vA; void main(){ vA = aLook.yz; vec4 v = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * v; gl_PointSize = aLook.x * uHeight * projectionMatrix[1][1] * .5 / max(.05, -v.z); }',
    fragmentShader: `varying vec2 vA; uniform float uLight; float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      void main(){ vec2 q = gl_PointCoord * 2. - 1.; float r = length(q), m = n(q * 2.1 + vA.y * 37.) * .6 + n(q * 4.6 + vA.y * 91.) * .4; float a = (1. - smoothstep(.1, 1., r + (m - .5) * .8)) * vA.x; if (a < .003) discard; gl_FragColor = vec4(vec3(.78, .8, .83) * uLight * (.75 + m * .4), a); }` }));
  mesh.frustumCulled = false; mesh.layers.set(1); mesh.renderOrder = 8; mesh.raycast = () => {};
  mesh.onBeforeRender = (r) => { uniforms.uHeight.value = r.getRenderTarget()?.height ?? r.getDrawingBufferSize(size).y; mesh.material.uniformsNeedUpdate = true; };
  /** pos, vel: Vector3 у світі; size: діаметр наприкінці, м; life: с; alpha: 0..1. */
  function puff(p, v, big = .3, life = 2.5, alpha = .35) { if (list.length >= MAX) list.shift(); list.push({ x: p.x, y: p.y, z: p.z, vx: v?.x ?? 0, vy: v?.y ?? 0, vz: v?.z ?? 0, big, life, alpha, t: 0, seed: Math.random() }); }
  function update(dt, light = 1) {
    uniforms.uLight.value = light; for (let i = list.length - 1; i >= 0; i--) if ((list[i].t += dt) >= list[i].life) list.splice(i, 1);
    list.forEach((o, i) => {
      const k = Math.exp(-1.7 * dt), e = o.t / o.life; o.vx = o.vx * k + (Math.sin(o.t * 2.3 + o.seed * 20) * .05) * dt; o.vz = o.vz * k + (Math.cos(o.t * 1.9 + o.seed * 31) * .05) * dt; o.vy = o.vy * k + .16 * dt;
      o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; pos[i * 3] = o.x; pos[i * 3 + 1] = o.y; pos[i * 3 + 2] = o.z;
      look[i * 3] = o.big * (.16 + .84 * (1 - (1 - e) ** 2)); look[i * 3 + 1] = o.alpha * Math.min(1, e * 9) * (1 - e) ** 1.4; look[i * 3 + 2] = o.seed;
    });
    geo.setDrawRange(0, list.length); geo.attributes.position.needsUpdate = geo.attributes.aLook.needsUpdate = true; mesh.visible = list.length > 0;
  }
  return { mesh, puff, update };
}
