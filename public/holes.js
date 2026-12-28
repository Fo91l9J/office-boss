// Проломи в перекриттях і стінах: спільні сфери з рваним краєм, усередині яких матеріали оболонки не малюються.
import * as THREE from 'three';

export const MAX_HOLES = 8;
const uHoles = { value: Array.from({ length: MAX_HOLES }, () => new THREE.Vector4(0, -999, 0, 0)) }, uHoleCount = { value: 0 };
const GLSL = `uniform vec4 uHoles[${MAX_HOLES}]; uniform int uHoleCount;
float holeEdge(vec3 w){ float e = 9.; for (int i = 0; i < ${MAX_HOLES}; i++) { vec4 h = uHoles[i]; if (h.w < .01) continue; vec3 v = w - h.xyz; float l = length(v); if (l > h.w + 1.) continue; vec3 d = v / max(l, 1e-4); float s = h.x * 3.1 + h.z * 1.7;
  e = min(e, l - h.w * (.9 + .07 * sin(d.x * 7. + s) + .06 * sin(d.z * 8.3 + s * 1.7) + .05 * sin(d.y * 9. + s * 2.3) + .045 * sin(d.x * 19. + d.z * 13. + s))); } return e; }\n`;
/** Та сама форма краю для геометрії уламків: частка радіуса в напрямку d. */
export const ragged = (h, d) => { const s = h.x * 3.1 + h.z * 1.7; return .9 + .07 * Math.sin(d.x * 7 + s) + .06 * Math.sin(d.z * 8.3 + s * 1.7) + .05 * Math.sin(d.y * 9 + s * 2.3) + .045 * Math.sin(d.x * 19 + d.z * 13 + s); };

/** Дозволяє матеріалу мати проломи; обгорілий край темніший, на зламі видно бетон. */
export function punch(mat) {
  if (mat.userData.punched) return mat; mat.userData.punched = true;
  const before = mat.onBeforeCompile, key = mat.customProgramCacheKey?.() ?? '';
  mat.onBeforeCompile = (s, r) => {
    before?.call(mat, s, r); s.uniforms.uHoles = uHoles; s.uniforms.uHoleCount = uHoleCount;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHole;').replace('#include <project_vertex>', '#include <project_vertex>\nvHole = (modelMatrix * vec4(transformed, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vHole;\n${GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (uHoleCount > 0) { float e = holeEdge(vHole); if (e < 0.) discard; diffuseColor.rgb = mix(vec3(.23, .22, .2), diffuseColor.rgb, smoothstep(.02, .07, e)) * mix(.3, 1., smoothstep(0., .75, e)); }`);
  };
  mat.customProgramCacheKey = () => `${key}|holes`; return mat;
}
/** Для власних шейдерів: юніформи й рядок із відкиданням, де w є ім'ям змінної зі світовою точкою. */
export const holeUniforms = { uHoles, uHoleCount };
export const HOLE_GLSL = GLSL;
export function setHole(i, x, y, z, r) { uHoles.value[i].set(x, y, z, r); uHoleCount.value = uHoles.value.reduce((n, h) => n + (h.w > .01 ? 1 : 0), 0); }
