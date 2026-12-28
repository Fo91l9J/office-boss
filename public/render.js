import { HOLE_GLSL, holeUniforms } from './holes.js';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { Reflector } from 'three/addons/objects/Reflector.js';

// Сходинки якості: спершу падає роздільність, потім AO, останнім відбиття.
// Лампа, яка не дістає до пікселя, вимкнена чи затулена, світла не додає: рахувати її матеріал зайве. Картинка та сама, а це була більша частина кадру.
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replaceAll('RE_Direct( directLight,', 'if ( directLight.color != vec3( 0.0 ) ) RE_Direct( directLight,');
const STEPS = [
  { name: 'high', ratio: 1.5, ao: true, mirror: true },
  { name: 'medium', ratio: 1.25, ao: true, mirror: true },
  { name: 'low', ratio: 1, ao: true, mirror: true, lazy: true },
  { name: 'low', ratio: 1, ao: false, mirror: true, lazy: true, samples: 2 },
  { name: 'low', ratio: 1, ao: false, mirror: false, lazy: true, samples: 2 },
  { name: 'low', ratio: .75, ao: false, mirror: false, lazy: true, samples: 2 },
  { name: 'low', ratio: .55, ao: false, mirror: false, lazy: true, samples: 2 }, // для найслабших відеокарт
];
// lazy: тіні малюються через кадр, самі тіні ті самі. samples: згладжування країв (звично 4).
const LOCKED = { high: 0, medium: 1, low: STEPS.length - 3 };

const FLOOR_W = 26, FLOOR_D = 17, FLOOR_Y = .006;
// Окрема близька дальня площина: у глибини вистачає точності, а місто за вікном AO не бачить.
const AO_FAR = 46;
const BOUNCES = 3;

const FULLSCREEN = 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }';

const AO_COMMON = `
  precision highp float; precision highp sampler2D;
  uniform sampler2D tDepth, tNormal; uniform vec2 uInvProj, uRange;
  float viewZ(float d){ return uRange.x * uRange.y / (uRange.y - d * (uRange.y - uRange.x)); }
  vec3 viewPos(vec2 uv, float z){ return vec3((uv * 2. - 1.) * uInvProj * z, -z); }
  vec3 normalAt(ivec2 p){ return normalize(texelFetch(tNormal, p, 0).xyz * 2. - 1.); }
`;

// Горизонтний AO (GTAO): два зрізи по два боки. Шум має період 4×4, і розмиття знімає його рівно.
const AO_FRAG = `${AO_COMMON}
  uniform float uRadius, uProjY;
  const float PI = 3.14159265; const int SLICES = 2, STEPS = 4;
  void main(){
    ivec2 full = textureSize(tDepth, 0);
    ivec2 p = min(ivec2(gl_FragCoord.xy) * 2, full - 1);
    float d = texelFetch(tDepth, p, 0).x;
    if (d >= 1.) { gl_FragColor = vec4(1., 100., 0., 1.); return; }
    vec2 size = vec2(full), uv = (vec2(p) + .5) / size;
    float z = viewZ(d);
    vec3 N = normalAt(p), P = viewPos(uv, z);
    vec3 V = normalize(-P);
    P += N * (.002 + z * .0008);
    float px = min(uRadius * uProjY * .5 * size.y / z, size.y * .22);
    float worldR = px * z / (uProjY * .5 * size.y);
    ivec2 c = ivec2(gl_FragCoord.xy) & 3;
    float turn = float(((c.x + c.y) & 3) * 4 + (c.x & 3)) / 16.;
    float jitter = (float((c.y * 2 + c.x * 3) & 3) + .5) / 4.;
    float vis = 0.;
    for (int s = 0; s < SLICES; s++) {
      float phi = (float(s) + turn) * PI / float(SLICES);
      vec2 w = vec2(cos(phi), sin(phi));
      vec3 dir = vec3(w, 0.), ortho = dir - dot(dir, V) * V, axis = normalize(cross(ortho, V));
      vec3 pn = N - axis * dot(N, axis);
      float len = max(length(pn), 1e-4);
      float n = sign(dot(ortho, pn)) * acos(clamp(dot(pn, V) / len, -1., 1.));
      float low0 = cos(n + PI * .5), low1 = cos(n - PI * .5), h0 = low0, h1 = low1;
      for (int i = 0; i < STEPS; i++) {
        float t = (float(i) + jitter) / float(STEPS);
        vec2 off = w * (1.5 + t * t * px);
        for (int side = 0; side < 2; side++) {
          ivec2 q = ivec2(uv * size + (side == 0 ? off : -off));
          if (q.x < 0 || q.y < 0 || q.x >= full.x || q.y >= full.y) continue;
          vec3 D = viewPos((vec2(q) + .5) / size, viewZ(texelFetch(tDepth, q, 0).x)) - P;
          float dist = length(D), near = clamp(1.4 - 1.4 * dist * dist / (worldR * worldR), 0., 1.);
          float hc = dot(D / max(dist, 1e-4), V);
          if (side == 0) h0 = max(h0, mix(low0, hc, near)); else h1 = max(h1, mix(low1, hc, near));
        }
      }
      float a0 = -acos(clamp(h1, -1., 1.)), a1 = acos(clamp(h0, -1., 1.));
      float cn = cos(n), sn = sin(n);
      vis += len * .25 * ((cn + 2. * a0 * sn - cos(2. * a0 - n)) + (cn + 2. * a1 * sn - cos(2. * a1 - n)));
    }
    gl_FragColor = vec4(clamp(vis / float(SLICES), 0., 1.), z, 0., 1.);
  }`;

// Вага за відстанню до площини, а не за різницею глибин: підлога під гострим кутом розмивається, краї ні.
const AO_BLUR = `${AO_COMMON}
  uniform sampler2D tAO;
  void main(){
    ivec2 half_ = textureSize(tAO, 0), full = textureSize(tDepth, 0), c = ivec2(gl_FragCoord.xy);
    vec2 mid = texelFetch(tAO, c, 0).xy;
    if (mid.y > 90.) { gl_FragColor = vec4(1., 100., 0., 1.); return; }
    vec2 size = vec2(full);
    vec3 N = normalAt(min(c * 2, full - 1)), P = viewPos((vec2(c * 2) + .5) / size, mid.y);
    float k = 1. / (.02 + mid.y * .004), sum = 0., total = 0.;
    for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
      ivec2 q = clamp(c + ivec2(x, y), ivec2(0), half_ - 1);
      vec2 s = texelFetch(tAO, q, 0).xy;
      float w = (abs(x) == 2 ? .5 : 1.) * (abs(y) == 2 ? .5 : 1.);
      w *= max(0., 1. - abs(dot(N, viewPos((vec2(q * 2) + .5) / size, s.y) - P)) * k);
      sum += s.x * w; total += w;
    }
    gl_FragColor = vec4(total > 0. ? sum / total : mid.x, mid.y, 0., 1.);
  }`;

const AO_APPLY = `${AO_COMMON}
  uniform sampler2D tAO; uniform float uPower;
  void main(){
    ivec2 c = ivec2(gl_FragCoord.xy), half_ = textureSize(tAO, 0);
    float d = texelFetch(tDepth, c, 0).x;
    if (d >= 1.) discard;
    float z = viewZ(d);
    vec2 size = vec2(textureSize(tDepth, 0));
    vec3 N = normalAt(c), P = viewPos((vec2(c) + .5) / size, z);
    ivec2 base = c / 2; vec2 f = vec2(c & 1) * .5;
    float k = 1. / (.02 + z * .004), sum = 0., total = 0.;
    for (int i = 0; i < 4; i++) {
      ivec2 o = ivec2(i & 1, i >> 1), q = min(base + o, half_ - 1);
      vec2 s = texelFetch(tAO, q, 0).xy;
      vec2 b = mix(1. - f, f, vec2(o));
      float w = (b.x * b.y + .001) * (max(0., 1. - abs(dot(N, viewPos((vec2(q * 2) + .5) / size, s.y) - P)) * k) + .0001);
      sum += s.x * w; total += w;
    }
    float ao = mix(pow(sum / total, uPower), 1., smoothstep(26., 41., z));
    // Легкий теплий відтінок у тінях: світло, відбите від дерева, не дає кутам стати брудно-сірими.
    gl_FragColor = vec4(mix(vec3(.07, .055, .045), vec3(1.), ao), 1.);
  }`;

const FLOOR_SHADER = {
  name: 'FloorReflection',
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, tDepth: { value: null }, uUnproject: { value: null } },
  vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW;
    void main(){ vUv = textureMatrix * vec4(position, 1.); vW = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform highp sampler2D tDepth; uniform mat4 uUnproject; varying vec4 vUv; varying vec3 vW;
    ${HOLE_GLSL}
    void main(){
      if (uHoleCount > 0 && holeEdge(vW) < 0.) discard;
      vec2 uv = vUv.xy / vUv.w, size = vec2(textureSize(tDiffuse, 0));
      vec3 V = cameraPosition - vW;
      float eye = length(V), facing = clamp(V.y / eye, 0., 1.);
      // Що ближче предмет до підлоги, то чіткіше відбиття. Це ж не дає небу просочитися з-під стін.
      vec4 hit = uUnproject * vec4(vec3(uv, textureLod(tDepth, uv, 0.).x) * 2. - 1., 1.);
      float reach = abs(hit.w) < 1e-6 ? 1e4 : min(distance(hit.xyz / hit.w, vW), 1e4);
      float spread = reach / (reach + eye);
      // Лак розтягує відблиск по вертикалі, тому розмиття вище, ніж ширше.
      vec2 r = vec2(.007 * size.y / size.x, .017);
      vec3 sum = vec3(0.); float total = 0.;
      for (int i = 0; i < 14; i++) {
        float t = (float(i) + .5) / 14., a = float(i) * 2.39996;
        float w = exp(-2. * t);
        // Обрізаємо пік, щоб сонце чи лампа не давали зернистих плям.
        sum += min(textureLod(tDiffuse, uv + vec2(cos(a), sin(a)) * sqrt(t) * r * spread, min(2., 4. * spread)).rgb, vec3(6.)) * w; total += w;
      }
      float fresnel = .04 + .5 * pow(1. - facing, 3.5);
      gl_FragColor = vec4(sum / total, fresnel);
    }`,
};

export function createView(scene, camera) {
  // Згладжування робить MSAA у HDR-цілі, тому екранному буферу глибина й antialias не потрібні.
  const renderer = new THREE.WebGLRenderer({ antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  renderer.debug.checkShaderErrors = new URLSearchParams(location.search).has('debug'); // запит журналу змушує чекати відеокарту
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // Тіні рахує лише перший прохід кадру, решта бере готові.
  renderer.shadowMap.autoUpdate = false;
  // Neutral: на відміну від ACES не жовтить дерево, а на відміну від AgX не знебарвлює місто.
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.info.autoReset = false;
  camera.layers.enable(1);

  // --- AO ---
  const prepassCamera = new THREE.PerspectiveCamera();
  prepassCamera.matrixAutoUpdate = prepassCamera.matrixWorldAutoUpdate = false;
  const normalMaterial = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
  const normalTarget = new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
  const aoOptions = { type: THREE.HalfFloatType, format: THREE.RGFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false };
  const aoRaw = new THREE.WebGLRenderTarget(1, 1, aoOptions), aoSmooth = new THREE.WebGLRenderTarget(1, 1, aoOptions);
  const shared = { tDepth: { value: normalTarget.depthTexture }, tNormal: { value: normalTarget.texture }, uInvProj: { value: new THREE.Vector2() }, uRange: { value: new THREE.Vector2() } };
  const projY = { value: 1 };
  const screenPass = (fragmentShader, uniforms) => new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { ...shared, ...uniforms }, vertexShader: FULLSCREEN, fragmentShader, depthTest: false, depthWrite: false, blending: THREE.NoBlending }));
  const aoPass = screenPass(AO_FRAG, { uRadius: { value: .6 }, uProjY: projY });
  const blurPass = screenPass(AO_BLUR, { tAO: { value: aoRaw.texture } });

  // AO множиться квадом усередині сцени: після непрозорого, але перед склом, підписами й відбиттям.
  const aoQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { ...shared, tAO: { value: aoSmooth.texture }, uPower: { value: 1.25 } }, vertexShader: FULLSCREEN, fragmentShader: AO_APPLY,
    transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  }));
  aoQuad.name = 'ao'; aoQuad.layers.set(1); aoQuad.renderOrder = -1000; aoQuad.frustumCulled = false; aoQuad.raycast = () => {};
  scene.add(aoQuad);

  // --- Відбиття підлоги ---
  const mirrorCamera = new THREE.PerspectiveCamera();
  const mirror = new Reflector(new THREE.PlaneGeometry(FLOOR_W, FLOOR_D), { shader: FLOOR_SHADER, textureWidth: 1, textureHeight: 1, multisample: 0, clipBias: .001 });
  mirror.name = 'floor-reflection'; mirror.rotation.x = -Math.PI / 2; mirror.position.y = FLOOR_Y;
  mirror.layers.set(1); mirror.renderOrder = -999; mirror.raycast = () => {};
  Object.assign(mirror.material.uniforms, holeUniforms); mirror.material.transparent = true; mirror.material.depthWrite = false;
  const mirrorTarget = mirror.getRenderTarget();
  mirrorTarget.texture.generateMipmaps = true; mirrorTarget.texture.minFilter = THREE.LinearMipmapLinearFilter;
  mirrorTarget.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
  const mirrorView = mirror.getReflectionCamera(mirrorCamera), unproject = new THREE.Matrix4();
  mirror.material.uniforms.tDepth.value = mirrorTarget.depthTexture; mirror.material.uniforms.uUnproject.value = unproject;
  // Малюємо відбиття самі до основного проходу: інакше воно розірвало б MSAA-прохід посередині й спрацьовувало б у чужих камерах.
  const drawMirror = mirror.onBeforeRender;
  mirror.onBeforeRender = () => {};
  scene.add(mirror);

  // --- Ланцюжок HDR ---
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  // Розміри передаємо вже в пікселях: AO читає текселі напряму, дробові розміри зсунули б його.
  composer.setPixelRatio(1);
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), .22, .55, 1.25);
  bloom.highPassUniforms.smoothWidth.value = 1.2;
  composer.addPass(new RenderPass(scene, camera)); composer.addPass(bloom); composer.addPass(new OutputPass());
  // Сп'яніння: зображення пливе, двоїться й темніє по краях. Прохід вимкнений, поки гравець тверезий.
  const tipsy = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uK: { value: 0 }, uTime: { value: 0 } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uK, uTime; varying vec2 vUv;
      vec3 tap(vec2 p){ return texture2D(tDiffuse, clamp(p, .002, .998)).rgb; }
      void main(){
        vec2 c = vUv - .5; float r = length(c), k = uK;
        vec2 p = .5 + c * (1. - .035 * k * (1. + sin(uTime * .9)));
        p += k * vec2(sin(p.y * 7. + uTime * 1.3) * .009, cos(p.x * 6. + uTime * 1.05) * .008);
        vec2 split = k * k * vec2(.022 * sin(uTime * .7), .008 * cos(uTime * .53)), soft = c * r * .03 * k;
        vec3 col = tap(p) * .34 + tap(p + split) * .26 + tap(p - split) * .2 + tap(p + soft) * .1 + tap(p - soft) * .1;
        col.r = mix(col.r, tap(p + split * .5 + soft).r, .5 * k); col.b = mix(col.b, tap(p - split * .5 - soft).b, .5 * k);
        float grey = dot(col, vec3(.3, .59, .11)); col = mix(vec3(grey), col, 1. + .3 * k) * mix(vec3(1.), vec3(1.05, 1., .9), k);
        gl_FragColor = vec4(col * (1. - smoothstep(.35, .8, r) * .65 * k), 1.);
      }` });
  tipsy.enabled = false; composer.addPass(tipsy);
  function setDrunk(k, time) { tipsy.enabled = k > .01; tipsy.uniforms.uK.value = k; tipsy.uniforms.uTime.value = time % 1000; }

  const forced = LOCKED[new URLSearchParams(location.search).get('quality')];
  // Знайдену якість пам'ятаємо, щоб наступна гра не починалася з лагів. Скидається за добу або з ?quality.
  const KEY = 'office-boss-quality', saved = () => { try { const [n, at] = JSON.parse(localStorage.getItem(KEY)) ?? []; return Date.now() - at < 864e5 && STEPS[n] ? n : 0; } catch { return 0; } };
  let step = forced ?? saved(), width = 0, height = 0, shade = false;

  function resize() {
    width = Math.max(1, innerWidth); height = Math.max(1, innerHeight);
    camera.aspect = width / height; camera.updateProjectionMatrix();
    applyStep();
  }

  function applyStep() {
    const s = STEPS[step], ratio = Math.min(devicePixelRatio, s.ratio);
    renderer.setPixelRatio(ratio); renderer.setSize(width, height);
    const w = Math.max(1, Math.floor(width * ratio)), h = Math.max(1, Math.floor(height * ratio));
    composer.renderTarget1.samples = composer.renderTarget2.samples = s.samples ?? 4; composer.setSize(w, h); composer.renderTarget1.dispose(); composer.renderTarget2.dispose(); shade = true;
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    aoQuad.visible = s.ao; mirror.visible = s.mirror;
    // Вимкнений ефект не тримає пам'ять відеокарти.
    normalTarget.setSize(s.ao ? w : 1, s.ao ? h : 1);
    aoRaw.setSize(s.ao ? hw : 1, s.ao ? hh : 1); aoSmooth.setSize(aoRaw.width, aoRaw.height);
    mirrorTarget.setSize(s.mirror ? hw : 1, s.mirror ? hh : 1);
  }

  // Прохід глибини малює все одним матеріалом, тож прозоре й невидиме (дим, промені, голова гравця для тіні) закрило б у ньому кімнату.
  let ghosts = [], ghostsAt = -1;
  function findGhosts() {
    ghosts = []; ghostsAt = rendered;
    scene.traverse((o) => { if (o.material && o.layers.mask & 1 && [].concat(o.material).every((m) => !m.depthWrite)) ghosts.push(o); });
  }

  function renderAO() {
    if (ghostsAt < 0 || rendered - ghostsAt > 60) findGhosts();
    const hidden = ghosts.filter((o) => o.visible); for (const o of hidden) o.visible = false;
    // Карту тіней малює наступний прохід: тут частину предметів сховано.
    renderer.shadowMap.needsUpdate = false;
    prepassCamera.fov = camera.fov; prepassCamera.zoom = camera.zoom; prepassCamera.aspect = camera.aspect;
    prepassCamera.near = camera.near; prepassCamera.far = AO_FAR; prepassCamera.updateProjectionMatrix();
    prepassCamera.matrixWorld.copy(camera.matrixWorld); prepassCamera.matrixWorldInverse.copy(camera.matrixWorldInverse);
    const e = prepassCamera.projectionMatrix.elements;
    shared.uInvProj.value.set(1 / e[0], 1 / e[5]); shared.uRange.value.set(camera.near, AO_FAR); projY.value = e[5];
    const { background, overrideMaterial } = scene;
    scene.background = null; scene.overrideMaterial = normalMaterial;
    renderer.setRenderTarget(normalTarget); renderer.render(scene, prepassCamera);
    scene.background = background; scene.overrideMaterial = overrideMaterial;
    for (const o of hidden) o.visible = true;
    renderer.shadowMap.needsUpdate = shade;
    renderer.setRenderTarget(aoRaw); aoPass.render(renderer);
    renderer.setRenderTarget(aoSmooth); blurPass.render(renderer);
    renderer.setRenderTarget(null);
  }

  /** Готує всі шейдери до початку гри: інакше перший удар чи постріл завмирав би на їх збірці. */
  async function warm(kits = []) {
    const was = renderer.getRenderTarget(); renderer.setRenderTarget(composer.renderTarget1); const done = renderer.compileAsync(scene, camera); renderer.setRenderTarget(was); await done;
    // Речі, сховані до першого вибору, малюємо раз повз екран: їхні сітки й текстури вже будуть у відеокарті.
    const hidden = []; for (const k of kits) k.traverse((o) => { if (!o.visible && !o.isLight) { o.visible = true; hidden.push(o); } });
    const fresh = renderer.shadowMap.needsUpdate; renderer.shadowMap.needsUpdate = false; renderer.setRenderTarget(composer.renderTarget1); renderer.render(scene, camera); renderer.setRenderTarget(was); renderer.shadowMap.needsUpdate = fresh; for (const o of hidden) o.visible = false;
  }
  let rendered = 0;
  function render(dt) {
    rendered++;
    renderer.info.reset();
    // Матриці рахуємо один раз на кадр, а не в кожному з трьох проходів сцени.
    scene.updateMatrixWorld();
    if (!camera.parent) camera.updateMatrixWorld();
    const auto = scene.matrixWorldAutoUpdate;
    scene.matrixWorldAutoUpdate = false;
    shade = !shade || !STEPS[step].lazy; renderer.shadowMap.needsUpdate = shade;
    if (aoQuad.visible) renderAO();
    if (mirror.visible) {
      // Камера-посередник бачить лише шар 0, тож скло й підписи у відбиття не потрапляють.
      mirrorCamera.far = camera.far;
      mirrorCamera.matrixWorld.copy(camera.matrixWorld); mirrorCamera.projectionMatrix.copy(camera.projectionMatrix);
      drawMirror.call(mirror, renderer, scene, mirrorCamera);
      unproject.multiplyMatrices(mirrorView.projectionMatrix, mirrorView.matrixWorldInverse).invert();
    }
    composer.render(dt);
    scene.matrixWorldAutoUpdate = auto;
  }

  let powered = 1, daylight = 1;
  // Без струму вночі гасне й розсіяне світло кімнати.
  const ambient = () => { scene.environmentIntensity = THREE.MathUtils.lerp(.9, 1.7, daylight) * THREE.MathUtils.lerp(THREE.MathUtils.lerp(.16, 1, daylight), 1, powered); };
  function setPower(k) { powered = k; ambient(); }
  function setTime(t) {
    const day = daylight = THREE.MathUtils.smoothstep(t.amb, .32, .85);
    renderer.toneMappingExposure = THREE.MathUtils.lerp(1, 1.22, day); bloom.strength = THREE.MathUtils.lerp(.1, .2, day); bloom.radius = THREE.MathUtils.lerp(.35, .55, day);
    ambient();
  }

  const pmrem = new THREE.PMREMGenerator(renderer);
  let envTarget = null;
  function captureEnvironment(position, hide = []) {
    const seen = hide.map((o) => o.visible);
    hide.forEach((o) => { o.visible = false; });
    const intensity = scene.environmentIntensity;
    scene.environment = null; scene.environmentIntensity = 1;
    renderer.shadowMap.needsUpdate = true;
    let next = null;
    try {
      // Кожен наступний знімок бачить кімнату, освітлену попереднім: так денне світло доходить до стелі й кутів.
      for (let bounce = 0; bounce < BOUNCES; bounce++) {
        const target = pmrem.fromScene(scene, .02, .1, 2200, { position });
        next?.dispose();
        next = target; scene.environment = target.texture;
      }
    } finally {
      hide.forEach((o, i) => { o.visible = seen[i]; });
      scene.environmentIntensity = intensity;
      scene.environment = (next ?? envTarget)?.texture ?? null;
    }
    if (next) { envTarget?.dispose(); envTarget = next; }
  }

  // --- Авторегулювання ---
  // Міряємо власним rAF: головний цикл у спокої навмисно пропускає кадри, і dt брехав би.
  let last = 0, frames = 0, elapsed = 0, drawnAt = 0, settle = 1500, slow = 0, fast = 0, raised = false, startFps = 0, frozen = false;
  function changeStep(next) { step = next; applyStep(); try { localStorage.setItem(KEY, JSON.stringify([step, Date.now()])); } catch { /* сховище закрите */ } settle = 700; slow = fast = 0; }
  function judge(fps, busy) {
    if (fps < 40) {
      fast = 0;
      if (++slow < (fps < 20 ? 1 : fps < 28 ? 2 : 3)) return;
      if (step === 0 && !startFps) startFps = fps;
      if (step < STEPS.length - 1) changeStep(Math.min(STEPS.length - 1, step + (fps < 20 ? 4 : fps < 28 ? 2 : 1))); // що повільніше, то більший крок
      // Найлегший рівень не пришвидшив: межа не у відеокарті (режим економії, 30 Гц), тож краса безкоштовна.
      else { frozen = true; if (fps > 27 && startFps && fps < startFps * 1.1) changeStep(0); }
    } else {
      slow = 0;
      // Угору лише раз і після 20 с запасу; якщо не потягне, повернеться вниз назавжди.
      fast = fps > 56 && busy ? fast + 1 : 0;
      if (fast >= 20 && step > 0 && !raised) { raised = true; changeStep(step - 1); }
    }
  }
  function measure(now) {
    if (frozen) return;
    requestAnimationFrame(measure);
    const delta = now - last; last = now;
    if (delta > 1000 || delta <= 0) { frames = elapsed = 0; drawnAt = rendered; return; }
    if (settle > 0) { settle -= Math.min(delta, 200); drawnAt = rendered; return; }
    frames++; elapsed += delta;
    if (elapsed < 1000) return;
    const drawn = rendered - drawnAt;
    if (drawn > frames * .3) judge(frames * 1000 / elapsed, drawn > frames * .8);
    frames = elapsed = 0; drawnAt = rendered;
  }
  if (forced === undefined) requestAnimationFrame(measure);

  resize();
  return { canvas: renderer.domElement, renderer, render, resize, warm, get lazy() { return !!STEPS[step].lazy; }, get ratio() { return STEPS[step].ratio; }, setTime, setPower, setDrunk, captureEnvironment, get quality() { return STEPS[step].name; } };
}
