// Лялька-бос 1А: фетрова голова, верх якої відкидається, мов кришка, коли герой говорить; костюм, краватка на фізиці, вставна щелепа.
// Числа голови ті самі, що в Unity (Doll.cs): x праворуч, y вгору, z УПЕРЕД. На осі three їх переводить вузол зі scale.z = −1.
import * as THREE from 'three';

const { clamp, lerp, smoothstep } = THREE.MathUtils, DEG = Math.PI / 180, TAU = Math.PI * 2;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), hex = (s) => new THREE.Color(s), mix = (a, b, k) => a.clone().lerp(b, k);
const turn = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x * DEG, y * DEG, z * DEG, 'YXZ')); // порядок кутів Unity
const FELT = 0, SUIT = 1, SHINE = 2;

/* ---------- Матеріал: ворс, м'який край, намальований крій піджака ---------- */
function feltMaterial(side = THREE.FrontSide) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .96, metalness: 0, side });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 rest; varying vec4 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = rest;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vRest;
      float fh(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float fn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); vec2 e = vec2(1., 0.);
        return mix(mix(mix(fh(i), fh(i + e.xyy), f.x), mix(fh(i + e.yxy), fh(i + e.xxy), f.x), f.y), mix(mix(fh(i + e.yyx), fh(i + e.xyx), f.x), mix(fh(i + e.yxx), fh(i + e.xxx), f.x), f.y), f.z); }
      float fuzz(vec3 p){ return fn(p * 130.) * .45 + fn(p * vec3(420., 170., 420.)) * .55; }
      float seam(float d, float w){ return 1. - smoothstep(w * .4, w, abs(d)); }
      float slot(vec2 p, vec2 b, float r){ vec2 d = abs(p) - b + r; return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r; }
      // Сорочка клином, лацкани, хустинка, кишені, один ґудзик, під ним поли розходяться.
      vec3 suit(vec3 p, vec3 c){
        float x = abs(p.x); const float soft = .0015; vec3 white = vec3(.86, .82, .73), cloth = c;
        float k = saturate((p.y - .985) / .46), e = .118 * pow(k, .85), lap = e + .048 * smoothstep(0., .35, k) * (1. - .35 * step(.74, k) * step(k, .8)), gap = max(0., .935 - p.y) * .5;
        float pocket = slot(vec2(x - .172, p.y - .965), vec2(.05, .012), .006); c = mix(c, c * .72, 1. - smoothstep(-soft, soft, pocket)); c *= 1. - .55 * seam(pocket, .003);
        float chest = slot(p.xy - vec2(.118, 1.3), vec2(.032, .007), .003);
        if (p.y > .985) { c = mix(c, c * .62, 1. - smoothstep(lap - soft, lap + soft, x)); c *= 1. - .5 * seam(x - lap, .004); }
        c = mix(c, c * .7, 1. - smoothstep(-soft, soft, chest)); vec2 h = p.xy - vec2(.118, 1.307); float kerchief = max(abs(h.x) * 1.15 + h.y - .034 + .008 * step(0., h.x), -h.y); c = mix(c, white, 1. - smoothstep(-soft, soft, kerchief));
        vec2 b = p.xy - vec2(0., .965); float ray = seam(b.y - b.x * .55, .005) + seam(b.y + b.x * .55, .005) + seam(b.y, .004); c *= 1. - .4 * saturate(ray) * (1. - smoothstep(.02, .095, x)) * smoothstep(.012, .02, x);
        float open = p.y > .985 ? e : gap; c = mix(c, white, (1. - smoothstep(open - soft, open + soft, x)) * step(.0005, open)); if (p.y < .945) c *= 1. - .5 * seam(x - gap, .004);
        c = mix(c, cloth * .25, 1. - smoothstep(.0135, .0155, length(b))); return mix(c, cloth * .6, seam(length(b) - .01, .002)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      bool shiny = vRest.w > 1.5; float feltNear = saturate(1.6 - length(vViewPosition) * .18), nap = shiny ? .5 : fuzz(vRest.xyz);
      if (vRest.w > .5 && !shiny && vRest.z > .01) diffuseColor.rgb = suit(vRest.xyz, diffuseColor.rgb);
      if (!shiny) diffuseColor.rgb *= .8 + .4 * mix(.5, nap, feltNear);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = shiny ? .16 : .96;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (!shiny) { vec2 e = vec2(.0012, 0.); vec3 q = vRest.xyz; normal = normalize(normal - (vec3(fuzz(q + e.xyy), fuzz(q + e.yxy), fuzz(q + e.yyx)) - nap) * .55 * feltNear);
        diffuseColor.rgb = min(vec3(1.), diffuseColor.rgb * (1. + .7 * pow(1. - saturate(dot(normal, normalize(vViewPosition))), 3.))); }`);
  };
  mat.customProgramCacheKey = () => 'felt';
  return mat;
}
let felt = null, cloth = null; const Felt = () => (felt ??= feltMaterial()), Cloth = () => (cloth ??= feltMaterial(THREE.DoubleSide));

/* ---------- Збирач форм: кулі, заокруглені кубики, чаші й трубки з кольором у вершинах ---------- */
class Clay {
  P = []; N = []; C = []; U = []; T = [];
  add(p, n, c, kind) { this.P.push(p.x, p.y, p.z); this.N.push(n.x, n.y, n.z); this.C.push(c.r, c.g, c.b); this.U.push(p.x, p.y, p.z, kind); }
  get count() { return this.P.length / 3; }
  grid(s, rows, cols, flip = false) { for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = s + i * (cols + 1) + j, b = a + cols + 1; if (flip) this.T.push(b, a, a + 1, b, a + 1, b + 1); else this.T.push(a, b, a + 1, a + 1, b, b + 1); } }
  /** e = 1 куля, менше 1 заокруглений кубик. */
  ball(at, r, c, q = new THREE.Quaternion(), kind = FELT, e = 1, seg = 12) {
    const s = this.count, w = seg * 2, pow = (v, k) => Math.sign(v) * Math.abs(v) ** k, p = V(), n = V();
    for (let i = 0; i <= seg; i++) for (let j = 0; j <= w; j++) {
      const a = Math.PI * i / seg - Math.PI / 2, b = TAU * j / w, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      p.set(pow(ca, e) * pow(cb, e) * r.x, pow(sa, e) * r.y, pow(ca, e) * pow(sb, e) * r.z).applyQuaternion(q).add(at);
      n.set(pow(ca, 2 - e) * pow(cb, 2 - e) / r.x, pow(sa, 2 - e) / r.y, pow(ca, 2 - e) * pow(sb, 2 - e) / r.z); if (n.lengthSq() < 1e-8) n.set(0, sa, 0); this.add(p, n.applyQuaternion(q).normalize(), c, kind);
    }
    this.grid(s, seg, w); return this;
  }
  tube(path, r, c, kind = FELT, ring = false) {
    const M = 10, s = this.count, n = path.length; let up = V(0, 1, 0);
    for (let i = 0; i < n; i++) {
      const a = path[ring ? (i + n - 2) % (n - 1) : Math.max(0, i - 1)], b = path[ring ? (i + 1) % (n - 1) : Math.min(n - 1, i + 1)], d = b.clone().sub(a).normalize(); if (Math.abs(up.dot(d)) > .95) up = V(1, 0, 0);
      const x = up.clone().cross(d).normalize(), y = d.clone().cross(x); up = y;
      for (let j = 0; j <= M; j++) { const t = TAU * j / M, q = x.clone().multiplyScalar(Math.cos(t)).addScaledVector(y, Math.sin(t)); this.add(path[i].clone().addScaledVector(q, r(i / (n - 1))), q, c, kind); }
    }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < M; j++) { const a = s + i * (M + 1) + j, b = a + M + 1; this.T.push(a, a + 1, b, a + 1, b + 1, b); } return this;
  }
  /** Половина голови: зовні фетр, край закочений, усередині рот. up: кришка чи нижня щелепа. */
  bowl(r, cut, up, skin, inside) {
    const s = up ? 1 : -1, end = Math.acos(cut * s), rho = Math.sqrt(1 - cut * cut), w = .045, line = [], M = 56;
    for (let i = 0; i <= 26; i++) { const a = end * i / 26; line.push([Math.sin(a), Math.cos(a) * s, skin]); }
    for (let i = 1; i <= 7; i++) { const b = Math.PI * i / 7; line.push([rho - w + w * Math.cos(b), cut + s * w * (1 - Math.sin(b)) - s * w * .2, i < 6 ? skin : inside]); }
    const inner = rho - 2 * w, deep = up ? .5 : .46; for (let i = 1; i <= 14; i++) { const k = 1 - i / 14; line.push([inner * k, cut + s * (w + deep * Math.sqrt(1 - k * k)), inside]); }
    const at = this.count, first = this.T.length; line.forEach(([q, y, c], row) => { for (let j = 0; j <= M; j++) {
      const b = TAU * j / M, p = V(r.x * q * Math.cos(b), r.y * y, r.z * q * Math.sin(b));
      if (!up && y < cut && q > .02 && row < 26 && p.z > -.05) p.addScaledVector(p.clone().normalize(), .02 * Math.exp(-((p.x / .062) ** 2) - ((p.y + .112) / .034) ** 2) * clamp(p.z / .06, 0, 1) + .012 * Math.exp(-((p.x / .1) ** 2) - ((p.y + .182) / .02) ** 2 - ((p.z - .05) / .06) ** 2)); // підборіддя
      this.add(p, V(), c, FELT); } });
    this.grid(at, line.length - 1, M, up);
    const { P, N, T } = this, a = V(), b = V(), c = V(), get = (v, i) => v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    for (let i = first; i < T.length; i += 3) { get(a, T[i]); get(b, T[i + 1]).sub(a); get(c, T[i + 2]).sub(a); b.cross(c); for (let k = 0; k < 3; k++) { const o = T[i + k] * 3; N[o] += b.x; N[o + 1] += b.y; N[o + 2] += b.z; } }
    for (let k = 0; k < line.length; k++) { const i = (at + k * (M + 1)) * 3, j = i + M * 3; for (let q = 0; q < 3; q++) N[i + q] = N[j + q] = N[i + q] + N[j + q]; }
    for (let i = at; i < this.count; i++) { a.set(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]); if (a.lengthSq() > 0) a.normalize(); else a.set(0, i - at <= M ? s : -s, 0); N[i * 3] = a.x; N[i * 3 + 1] = a.y; N[i * 3 + 2] = a.z; } return this;
  }
  mesh(mat = Felt()) {
    const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', this.P, 3], ['normal', this.N, 3], ['color', this.C, 3], ['rest', this.U, 4]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); g.setIndex(this.T);
    const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; return m;
  }
}

/* ---------- Вигляди: 0 бос, 1 його друг ---------- */
export const HEROES = [
  { name: 'Бос', skin: '#eda27c', dark: '#3d2f3a', suit: '#7a3f4e', tie: '#f2b632', hair: '#4a2c1c' },
  { name: 'Партнер', skin: '#8fc7b4', dark: '#24394a', suit: '#2f5d7c', tie: '#e0562f', hair: '#e8e2d2' },
];
const R = V(.19, .205, .18), MID = V(0, .035, -.035), CUT = -.24, SIZE = 1.03, MOUTH = hex('#6d1f22'), TONGUE = hex('#e0716c');
const SOCKET = [V(-.056, .118, .108), V(.054, .127, .106)], EYEBALL = [.062, .052]; // очі навмисно різні
const on = (x, y, lift = 0) => V(x, y, R.z * Math.sqrt(Math.max(.02, 1 - (x / R.x) ** 2 - (y / R.y) ** 2)) + lift), arc = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));

/** Ряд зубів вставної щелепи на яснах; у кожного героя золотий свій зуб. */
function teethRow(kind, upper) {
  const c = new Clay(), gum = hex('#e58a8f'), ivory = hex('#fff3d6'), gold = hex('#e8a92c'), at = (a) => V(Math.sin(a) * .134, 0, Math.cos(a) * .137);
  for (let i = 0; i <= 18; i++) { const a = lerp(-1.5, 1.5, i / 18); c.ball(at(a).add(V(0, .02, 0)), V(.016, .012, .013), gum, turn(0, a / DEG, 0), SHINE, 1, 8); }
  for (let i = 0; i < 10; i++) { const a = lerp(-1.32, 1.32, i / 9), mid = 1 - Math.abs(a) * .25; c.ball(at(a), V(.0205 * mid, .0185, .0095), i === (kind ? 2 : 6) ? gold : ivory, turn(0, a / DEG, (i * 37 % 7 - 3) * 1.2), SHINE, .45, 10); }
  if (upper) c.ball(V(0, .027, .022), V(.126, .007, .112), gum, undefined, SHINE); return c.mesh(); // піднебіння тримає верхній ряд
}

function createHead(kind) {
  const L = HEROES[kind], skin = hex(L.skin), dark = hex(L.dark), hairC = hex(L.hair), group = new THREE.Group(), flip = new THREE.Group(), node = new THREE.Group(), lid = new THREE.Group(), jaw = new THREE.Group();
  group.add(flip); flip.scale.set(1, 1, -1); flip.add(node); node.rotation.order = 'YXZ'; node.scale.setScalar(SIZE); node.add(lid, jaw);
  const pivot = MID.clone().add(V(0, R.y * CUT, -R.z * .93)), inLid = MID.clone().sub(pivot); lid.position.copy(pivot); jaw.position.copy(MID);
  const part = (clay, parent, at = V()) => { const m = clay.mesh ? clay.mesh() : clay; m.position.copy(at); m.rotation.order = 'YXZ'; parent.add(m); return m; };
  const rosy = kind ? hex('#d99a8c') : mix(skin, hex('#d8433f'), .42), shade = mix(skin, dark, .28), thread = mix(skin, dark, .55), white = hex('#fff').multiplyScalar(.92), top = new Clay().bowl(R, CUT, true, skin, MOUTH);
  // Шов через маківку: стібки.
  for (let i = 0; i < 13; i++) { const a = lerp(.42, 2.75, i / 12), d = V(0, Math.sin(a), Math.cos(a)), f = V(1, 0, 0).cross(d).normalize(), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(d.clone().cross(f), d, f)); top.ball(d.multiply(R).multiplyScalar(1.003), V(.011, .0028, .0032), thread, q.multiply(turn(0, i % 2 * 24 - 12, 0)), FELT, 1, 6); }
  top.tube(arc(24, (k) => { const a = lerp(.4, 2.8, k); return V(0, Math.sin(a) * R.y, Math.cos(a) * R.z).multiplyScalar(1.0005); }), () => .0016, thread);
  const eyes = [], pupils = [], lids = [], brows = [];
  for (const s of [-1, 1]) {
    const k = s < 0 ? 0 : 1, at = SOCKET[k], e = EYEBALL[k], eye = eyes[k] = new THREE.Group(); lid.add(eye); eye.position.copy(at).add(inLid);
    part(new Clay().ball(V(), V(e, e, e), white, undefined, SHINE, 1, 18), eye);
    pupils[k] = part(new Clay().ball(V(), V(.36, .36, .1).multiplyScalar(e), new THREE.Color(.008, .008, .01), undefined, SHINE).ball(V(-.12, .13, .065).multiplyScalar(e), V(1, 1, 1).multiplyScalar(.085 * e), hex('#fff'), undefined, SHINE, 1, 6), eye);
    lids[k] = part(new Clay().bowl(V(1, 1, 1).multiplyScalar(e * 1.1), 0, true, shade, shade), eye);
    for (const [dy, w] of [[-.052, .046], [-.066, .036]]) top.ball(on(at.x + s * .006, at.y + dy), V(w, .0085, .011), shade, turn(0, s * 22, s * -9)); // мішки під очима
    top.ball(on(s * .108, .038, -.004), V(.034, .028, .011), rosy, turn(0, s * 34, 0)); // щоки
    const brow = new Clay(); for (let i = 0; i < 6; i++) { const t = i / 5; brow.ball(V(s * (t - .5) * .088, Math.sin(t * 2.6) * .012, -.008 * t), V(.018, .0145 - .005 * t, .014), hairC, turn(0, 0, s * (34 - 60 * t)), FELT, 1, 8); } brows[k] = part(brow, lid, at.clone().add(inLid).add(V(0, e + .012, .022)));
    // Вухо з темнішою серединою і волоссям, що стирчить.
    top.ball(V(s * .2, .04, -.03), V(.024, .05, .036), skin, turn(0, s * -24, s * -12)).ball(V(s * .214, .04, -.018), V(.014, .032, .02), rosy, turn(0, s * -24, s * -12));
    for (let i = 0; i < 7; i++) { const t = i / 6, r = kind ? 30 + 24 * (i % 3) : 8 + 16 * (i % 3); top.ball(V(s * (.2 - .012 * t), .105 - .085 * t, -.07 - .055 * Math.sin(t * 3.1)), V(kind ? .046 : .034, .015, .018), hairC, turn(0, s * 50, s * (r - 40 * t)), FELT, 1, 8); }
    if (!kind) top.tube(arc(16, (t) => on(s * .125 * t, -.004 - .024 * Math.sin(t * 2.2) + .05 * t ** 3, .012 + .014 * t)), (t) => lerp(.023, .0035, t ** .8), hairC).ball(on(s * .125, .029, .024), V(.008, .008, .008), hairC, undefined, FELT, 1, 8); // вуса кільцем догори
    else for (let i = 0; i < 6; i++) { const t = i / 5; top.ball(on(s * (.016 + .088 * t), .004 - .03 * t, .012), V(.02, .034 - .006 * t, .019), hairC, turn(0, s * 34 * t, s * (6 + 24 * t)), FELT, 1, 10); } // вуса моржа
  }
  top.ball(V(0, .045, .196), V(.043, .037, .043), rosy).ball(V(-.031, .032, .188), V(.022, .02, .028), rosy).ball(V(.031, .032, .188), V(.022, .02, .028), rosy); // ніс картоплею
  if (!kind) top.ball(on(.082, .072, .002), V(.0095, .0095, .0095), shade, undefined, FELT, 1, 8).ball(on(-.1, .19), V(.006, .006, .006), shade, undefined, FELT, 1, 6); // бородавка
  else { const gold = hex('#c99a3a'); for (const s of [-1, 1]) { top.tube(arc(28, (t) => { const x = s * .05 + .041 * Math.cos(t * TAU); return V(x, .064 + .033 * Math.sin(t * TAU), .206 - Math.abs(x) * .42); }), () => .0034, gold, SHINE, true).tube([V(s * .09, .07, .17), V(s * .165, .076, .09), V(s * .205, .07, -.02)], () => .0028, gold, SHINE); } top.tube(arc(8, (t) => V((t - .5) * .022, .07 + .008 * Math.sin(t * Math.PI), .206)), () => .0034, gold, SHINE); } // окуляри на кінчику носа
  part(top, lid, inLid);
  // Зачіска на завісі: у першого зачіс через лисину, у другого чубчик на пружинці.
  const wig = new Clay(); let root;
  if (!kind) { root = V(-.15, .15, -.03); for (let i = 0; i < 9; i++) { const z = -.085 + i * .019; wig.tube(arc(18, (t) => { const a = lerp(2.62, .5, t); return V(Math.cos(a) * R.x * 1.035, Math.sin(a) * R.y * Math.sqrt(1 - (z / R.z) ** 2) * 1.045, z + .012 * Math.sin(t * 5 + i)).sub(root); }), (t) => .0085 * Math.sqrt(Math.max(.05, 1 - t * t)), hairC); } }
  else { root = V(0, R.y * .985, -.01); wig.tube(arc(44, (t) => V(Math.cos(t * 19) * .011, t * .062, Math.sin(t * 19) * .011)), () => .0024, hex('#8d9499'), SHINE); for (let i = 0; i < 9; i++) { const a = i * 2.4, b = i / 9; wig.ball(V(Math.cos(a) * .02 * b, .076 + .016 * (1 - b), Math.sin(a) * .02 * b), V(.013, .034, .013), hairC, turn(Math.sin(a) * 48 * b, 0, -Math.cos(a) * 48 * b), FELT, 1, 8); } }
  const hair = part(wig, lid, inLid.clone().add(root));
  const uvula = part(new Clay().ball(V(-.009, -.012, 0), V(.01, .02, .01), TONGUE, undefined, SHINE).ball(V(.009, -.012, 0), V(.01, .02, .01), TONGUE, undefined, SHINE).ball(V(0, -.028, .002), V(.012, .017, .012), TONGUE, undefined, SHINE), lid, inLid.clone().add(V(0, R.y * .19, -.02)));
  part(new Clay().bowl(R, CUT, false, skin, MOUTH), jaw);
  const tongue = part(new Clay().ball(V(0, 0, .085), V(.07, .02, .078), TONGUE, undefined, SHINE, 1, 18).ball(V(0, .0165, .088), V(.004, .005, .056), TONGUE.clone().multiplyScalar(.55), undefined, SHINE, 1, 8), jaw, V(0, R.y * CUT - .045, -.045));
  part(teethRow(kind, true), lid, inLid.clone().add(V(0, R.y * CUT + .008, 0))); part(teethRow(kind, false), jaw, V(0, R.y * CUT - .008, 0)).rotation.z = Math.PI;

  let open = 8, rate = 0, blink = 2, bulge = 0, bulgeV = 0, flop = 0, flopV = 0, swing = 0, swingV = 0, hop = 0, clock = 0, fresh = true, yawWas = 0, pitchWas = 0;
  const tilt = V(), tiltV = V(), gaze = new THREE.Vector2(), gazeV = new THREE.Vector2(), last = V(), speed = V(), v = V(), kick = V(), look = V(), q = new THREE.Quaternion(), FWD = V(0, 0, 1), facing = new THREE.Euler(0, 0, 0, 'YXZ');
  /** talk: 0…1 гучність. at: очі у світі; yaw, pitch: куди дивиться гравець. */
  function step(dt, talk, at, yaw, pitch) {
    const h = Math.min(dt, .02); clock += dt; if (fresh || last.distanceToSquared(at) > 4) { fresh = false; last.copy(at); speed.set(0, 0, 0); yawWas = yaw; pitchWas = pitch; }
    // Голова на пружині: відстає від поштовхів і похитується на ходу.
    group.position.copy(at); group.quaternion.setFromEuler(facing.set(pitch * .6, yaw, 0));
    v.copy(at).sub(last).divideScalar(Math.max(dt, .001)).clampLength(0, 6); last.copy(at); kick.copy(v).sub(speed).clampLength(0, 2.5).applyQuaternion(q.copy(group.quaternion).invert()); kick.z *= -1; speed.copy(v);
    const walk = clamp(Math.hypot(v.x, v.z) / 4.8, 0, 1); hop += dt * (7 + 7 * walk);
    tiltV.x += -kick.z * 46 + Math.sin(hop * 2) * 420 * walk * h; tiltV.z += kick.x * 46 + Math.sin(hop) * 900 * walk * h; tiltV.addScaledVector(tilt, -150 * h).multiplyScalar(1 - 8 * h); tilt.addScaledVector(tiltV, h).clampLength(0, 20); node.rotation.set(tilt.x * DEG, 0, tilt.z * DEG);
    const was = rate; rate += ((8 + talk * 25 - open) * 620 - rate * 32) * h; open = clamp(open + rate * h, -2, 34); lid.rotation.x = -open * DEG; jaw.position.set(MID.x, MID.y - talk * .012, MID.z);
    // Зіниці теліпаються від поворотів.
    const dy = -Math.atan2(Math.sin(yaw - yawWas), Math.cos(yaw - yawWas)) / DEG, dp = -(pitch - pitchWas) * .6 / DEG; yawWas = yaw; pitchWas = pitch;
    gazeV.x += dy * .9 + (tiltV.z * .02 - gaze.x * 190 - gazeV.x * 9) * h; gazeV.y += -dp * .9 + (tiltV.x * .02 - gaze.y * 190 - gazeV.y * 9) * h; gaze.addScaledVector(gazeV, h).clampLength(0, 1);
    bulgeV += ((talk - bulge) * 420 - bulgeV * 13) * h; bulge = clamp(bulge + bulgeV * h, -.2, 1.5); flopV += ((talk * 30 + Math.abs(tilt.z) * 1.2 * walk - flop) * 150 - flopV * 7) * h; flop = clamp(flop + flopV * h, -4, 48);
    swingV += (-swing * 190 - swingV * 4) * h + (rate - was) * .03 + Math.sin(clock * 47) * talk * 1500 * h; swing = clamp(swing + swingV * h, -45, 45);
    if ((blink -= dt) < -.13) blink = 1.6 + Math.random() * 3.4; const shut = blink < 0 && talk < .3;
    for (let k = 0; k < 2; k++) {
      const s = k ? 1 : -1, e = EYEBALL[k]; eyes[k].scale.setScalar(1 + (k ? .42 : .3) * bulge); eyes[k].position.copy(SOCKET[k]).add(inLid).add(kick.set(0, .004, .02).multiplyScalar(bulge));
      look.set(gaze.x * .55 - s * .2, gaze.y * .5 - .04, 1).normalize(); pupils[k].position.copy(look).multiplyScalar(e * .965); pupils[k].quaternion.setFromUnitVectors(FWD, look); pupils[k].scale.setScalar(1 - .5 * clamp(bulge, 0, 1));
      lids[k].rotation.x += ((shut ? 82 : talk > .4 ? -62 : k ? -12 : 6) * DEG - lids[k].rotation.x) * (1 - Math.exp(-34 * dt));
      brows[k].position.copy(SOCKET[k]).add(inLid).add(kick.set(0, e + .008 + (k ? .012 : 0) + .03 * bulge + .004 * Math.sin(clock * 31 + k) * talk, .024 + .02 * bulge)); brows[k].rotation.set(0, s * 12 * DEG, (s * (k ? 6 : 24) + s * 12 * bulge) * DEG);
    }
    if (kind) { hair.rotation.set((tilt.x * 2.2 - flop * .3 + swing * .5) * DEG, 0, (tilt.z * 2.2 + swing) * DEG); hair.scale.y = 1 + .5 * bulge; } else hair.rotation.z = flop * DEG;
    uvula.quaternion.copy(lid.quaternion).invert().multiply(turn(swing * .7, 0, swing)); tongue.rotation.set((-talk * (16 + 12 * Math.sin(clock * 39)) + 3) * DEG, 6 * Math.sin(clock * 23) * talk * DEG, 0);
  }
  return { group, step };
}

/* ---------- Краватка: ланцюжок на Верле, що лежить на животі ---------- */
function createTie(color, figure, chest, hips, pin, belly) {
  const K = 9, GAP = .056, WIDE = [.019, .013, .017, .021, .025, .029, .033, .035, .004], H = 1 / 120, at = [], old = []; for (let i = 0; i < K; i++) { at.push(V()); old.push(V()); }
  const group = new THREE.Group(), pos = new Float32Array(K * 12), nor = new Float32Array(K * 12), col = [], rest = [], idx = [], c = hex(color); for (let i = 0; i < K * 4; i++) { col.push(c.r, c.g, c.b); rest.push((i % 4 < 2 ? -1 : 1) * WIDE[i >> 2], (i >> 2) * GAP, i % 2 * .004, FELT); }
  for (let i = 0; i < K - 1; i++) { const s = i * 4, e = s + 4; for (const [x, y] of [[0, 2], [3, 1], [2, 3], [1, 0]]) idx.push(s + x, s + y, e + x, s + y, e + y, e + x); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('rest', new THREE.Float32BufferAttribute(rest, 4)); g.setIndex(idx);
  const band = new THREE.Mesh(g, Cloth()), knot = new Clay().ball(V(), V(.026, .021, .017), c, undefined, FELT, .75).mesh(); band.frustumCulled = false; band.castShadow = band.receiveShadow = true; group.add(band, knot);
  const root = V(), was = V(), goal = V(), mid = V(), d = V(), e = V(), right = V(), fwd = V(), along = V(), x = V(), f = V(), Q = new THREE.Quaternion(), e4 = new THREE.Quaternion(), M = new THREE.Matrix4(), drift = V(), speed = V(), push = V(), here = V(), before = V(); let fresh = true, left = 0;
  // Рахуємо в системі тіла: хода й повороти самі по собі краватку не смикають, від руху лишається тільки м'яка інерція.
  const DAMP = .93, CENTRE = .012, INERTIA = .22, MAX_PUSH = 2.2;
  function step(dt) {
    figure.updateMatrixWorld(); M.copy(figure.matrixWorld).invert(); chest.localToWorld(goal.copy(pin)).applyMatrix4(M); hips.localToWorld(mid.copy(belly)).applyMatrix4(M); figure.getWorldQuaternion(Q); figure.getWorldPosition(here);
    if (fresh || here.distanceToSquared(before) > 1) { fresh = false; before.copy(here); speed.set(0, 0, 0); push.set(0, 0, 0); root.copy(goal); for (let i = 0; i < K; i++) { at[i].copy(root); at[i].z -= .06 * Math.min(i, 3); at[i].y -= GAP * i; old[i].copy(at[i]); } }
    if (dt > 0) { drift.copy(here).sub(before).divideScalar(dt).clampLength(0, 6); before.copy(here); d.copy(drift).sub(speed).multiplyScalar(-INERTIA / dt).applyQuaternion(e4.copy(Q).invert()).setY(0).clampLength(0, MAX_PUSH); speed.lerp(drift, 1 - Math.exp(-12 * dt)); push.lerp(d, 1 - Math.exp(-10 * dt)); }
    left = Math.min(left + dt, .05); const n = Math.floor(left / H); left -= n * H; was.copy(root);
    for (let k = 1; k <= n; k++) {
      at[0].copy(was).lerp(goal, k / n); if (k === n) root.copy(goal); for (let i = 1; i < K; i++) { d.copy(at[i]); at[i].addScaledVector(e.copy(d).sub(old[i]), DAMP).addScaledVector(push, H * H); at[i].y -= 9.8 * H * H; at[i].x += (at[0].x - at[i].x) * CENTRE; old[i].copy(d); }
      for (let it = 0; it < 6; it++) for (let i = 1; i < K; i++) {
        d.copy(at[i]).sub(at[i - 1]); const l = d.length(); if (l < 1e-5) continue; d.multiplyScalar((l - GAP) / l); if (i === 1) at[i].sub(d); else { at[i].addScaledVector(d, -.5); at[i - 1].addScaledVector(d, .5); }
        // Живіт: еліпсоїд, ширший донизу. Краватка сповзає на його середину.
        e.copy(at[i]).sub(mid); e.z *= -1; const rx = .235, ry = .52, rz = .222 - clamp(e.y, 0, .42) * .11, r = Math.sqrt((e.x / rx) ** 2 + (e.y / ry) ** 2 + (e.z / rz) ** 2);
        if (r < 1 && r > .01) { e.x *= .998; e.z = Math.max(e.z, .02, rz * Math.sqrt(Math.max(0, 1 - (e.x / rx) ** 2 - (e.y / ry) ** 2))); e.z *= -1; at[i].copy(e).add(mid); }
      }
    }
    right.set(1, 0, 0); fwd.set(0, 0, -1);
    const put = (i, side, h) => { const o = i * 3; pos[o] = d.x + x.x * side + f.x * h; pos[o + 1] = d.y + x.y * side + f.y * h; pos[o + 2] = d.z + x.z * side + f.z * h; const back = h < 0, nx = back ? 0 : Math.sign(side) * .3; e.copy(f).addScaledVector(x, nx).multiplyScalar(back ? -1 : 1).normalize(); nor[o] = e.x; nor[o + 1] = e.y; nor[o + 2] = e.z; };
    for (let i = 0; i < K; i++) { d.copy(at[i]); along.copy(at[Math.min(i + 1, K - 1)]).sub(at[Math.max(i - 1, 0)]).normalize(); x.copy(right).addScaledVector(along, -right.dot(along)).normalize(); f.crossVectors(along, x).normalize(); if (f.dot(fwd) < 0 && Math.abs(along.y) > .5) f.negate(); const w = WIDE[i], h = i ? .004 : .012; put(i * 4, -w, h); put(i * 4 + 1, -w, -h); put(i * 4 + 2, w, h); put(i * 4 + 3, w, -h); }
    g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true; knot.position.copy(at[0]).addScaledVector(fwd, .006); group.position.copy(here); group.quaternion.copy(Q);
  }
  return { group, step, at };
}

/* ---------- Крій: те саме тіло з тими самими кістками, перешите на костюм ---------- */
/** Гладка крива за опорними точками, як AnimationCurve зі згладженими дотичними. */
function curve(...k) { const n = k.length - 1, slope = (i) => (k[i + 1][1] - k[i][1]) / (k[i + 1][0] - k[i][0]), m = k.map((_, i) => (i === 0 ? slope(0) : i === n ? slope(n - 1) : (slope(i - 1) + slope(i)) / 2)); return (t) => { if (t <= k[0][0]) return k[0][1]; if (t >= k[n][0]) return k[n][1]; let i = 0; while (t > k[i + 1][0]) i++; const h = k[i + 1][0] - k[i][0], s = (t - k[i][0]) / h, s2 = s * s, s3 = s2 * s; return (2 * s3 - 3 * s2 + 1) * k[i][1] + (s3 - 2 * s2 + s) * h * m[i] + (3 * s2 - 2 * s3) * k[i + 1][1] + (s3 - s2) * h * m[i + 1]; }; }
const WIDTH = curve([.76, .2], [.88, .212], [1.02, .216], [1.2, .2], [1.38, .186]), FRONT = curve([.76, .158], [.88, .19], [1, .205], [1.2, .158], [1.38, .115]), BACK = curve([.76, .14], [.88, .142], [1.02, .134], [1.2, .128], [1.38, .118]);
/** Радіус торса на цій висоті в цьому напрямку; перед = −z. */
function girth(v) { const r = Math.max(.001, Math.hypot(v.x, v.z)), wz = lerp(BACK(v.y), FRONT(v.y), 1 - smoothstep(v.z, -.05, .05)); return ((Math.abs(v.x) / r / WIDTH(v.y)) ** 2.3 + (Math.abs(v.z) / r / wz) ** 2.3) ** (-1 / 2.3); }

/** source: геометрія фігури з body.js; surface: які види поверхонь там є; parts: назви кісток за номером. */
function tailor(source, names, surface, look) {
  const L = HEROES[look], skin = hex(L.skin), dark = hex(L.dark), suit = hex(L.suit), white = hex('#fbf7ec'), shoe = hex('#2a211c'), g = source.clone(); g.deleteAttribute('kind');
  const P = g.attributes.position, N = source.attributes.normal, C = g.attributes.color, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, KIND = source.attributes.kind, n = P.count, rest = new Float32Array(n * 4), hips = names.indexOf('hips'), chest = names.indexOf('chest');
  const bone = (i) => names[SW.getX(i) >= SW.getY(i) ? SI.getX(i) : SI.getY(i)], cell = (x, y, z) => Math.round(y / .03) * 100 + Math.round((Math.atan2(z, x) + Math.PI) / TAU * 24) % 24, isTorso = (b) => b === 'hips' || b === 'chest', wide = new Map();
  for (let i = 0; i < n; i++) { if (!isTorso(bone(i)) || KIND.getX(i) === surface.CORD) continue; const k = cell(P.getX(i), P.getY(i), P.getZ(i)), d = Math.hypot(P.getX(i), P.getZ(i)); if (!(wide.get(k) >= d)) wide.set(k, d); }
  const v = V(), was = V(), nn = V(), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const b = bone(i), kind = KIND.getX(i); was.fromBufferAttribute(P, i); v.copy(was); nn.fromBufferAttribute(N, i); c.fromBufferAttribute(C, i); const lum = c.r * .299 + c.g * .587 + c.b * .114; let cover = FELT;
    if (kind === surface.CORD) v.set(0, 1.2, 0); // шнурки худі сховано всередину
    else if (kind === surface.SKINNED || kind === surface.GLOSS && /^[ft]\d/.test(b)) { c.copy(skin).multiplyScalar(clamp(lum / .36, .85, 1.12)); v.addScaledVector(nn, .003); }
    else if (isTorso(b)) {
      // Торс ліпимо наново плавним профілем: валик і складки худі зникають, живіт переходить у поли піджака без пояса.
      const r = Math.hypot(v.x, v.z), w = 1 - smoothstep(v.y, 1.24, 1.37); if (r > .01 && w > 0) { const share = r / wide.get(cell(was.x, was.y, was.z)), k = lerp(1, girth(v) * (share > .72 ? .97 + .03 * share : share) / r, w); v.x *= k; v.z *= k; }
      const neck = smoothstep(was.y, 1.37, 1.47); v.x *= 1 - .18 * neck; v.z *= 1 - .18 * neck; v.y -= .02 * neck; // капюшон стає коміром
      const bend = smoothstep(v.y, .92, 1.4); SI.setXY(i, hips, chest); SW.setXY(i, 1 - bend, bend); c.copy(suit); cover = SUIT;
    } else if (/^(fore|upper)/.test(b)) { if (kind === surface.CLOTH) { const cuff = v.y < .925; c.copy(cuff ? white : suit); if (!cuff) v.addScaledVector(nn, .013); } else cover = SHINE; } // годинник
    else if (/^(foot|toe)/.test(b)) { c.copy(shoe); if (lum > .4) c.multiplyScalar(2.4); const mid = Math.sign(v.x) * .09; v.set(mid + (v.x - mid) * 1.2, v.y * 1.05, (v.z + .02) * 1.12 - .02); }
    else { c.copy(dark); v.addScaledVector(nn, .008 + .012 * clamp((v.y - .08) / .42, 0, 1)); const top = clamp((v.y - .7) / .1, 0, 1), d = Math.hypot(v.x, v.z), room = girth(v) * .84; if (top > 0 && d > room) { const k = lerp(1, room / d, top); v.x *= k; v.z *= k; } } // штани ховаються під поли
    P.setXYZ(i, v.x, v.y, v.z); C.setXYZ(i, c.r, c.g, c.b); rest.set([-v.x, v.y, -v.z, cover], i * 4); // крій рахує x від правої руки до лівої, як в Unity
  }
  g.setAttribute('rest', new THREE.BufferAttribute(rest, 4)); g.computeVertexNormals();
  // Гладимо шви торса: однакові точки мають спільну нормаль.
  const G = g.attributes.normal, sum = new Map(), key = (i) => `${Math.round(P.getX(i) * 2e4)},${Math.round(P.getY(i) * 2e4)},${Math.round(P.getZ(i) * 2e4)}`; for (let i = 0; i < n; i++) { if (rest[i * 4 + 3] !== SUIT) continue; const k = key(i), s = sum.get(k) ?? V(); sum.set(k, s.add(v.fromBufferAttribute(G, i))); }
  for (let i = 0; i < n; i++) { nn.fromBufferAttribute(N, i); if (rest[i * 4 + 3] === SUIT) { v.copy(sum.get(key(i))).normalize(); if (v.dot(nn) > .3) nn.copy(v); } G.setXYZ(i, nn.x, nn.y, nn.z); } return g;
}

/**
 * Одягає фігуру з body.js: кістки й рухи лишаються її, міняється лише вигляд.
 * group живе окремо від тіла в сцені, тому вивіз моделі в Unity (export.js) бачить тіло таким, як було.
 */
export function createDoll({ figure, geometry, bones, id, surface }) {
  const group = new THREE.Group(), skin = new THREE.SkinnedMesh(undefined, Felt()), names = bones.map((b) => b.name), made = []; skin.frustumCulled = false; skin.castShadow = skin.receiveShadow = true; group.add(skin);
  figure.updateMatrixWorld(true); skin.bind(new THREE.Skeleton(bones), new THREE.Matrix4()); const inverse = skin.skeleton.boneInverses, chest = bones[id.chest], hips = bones[id.hips], pin = V(0, 1.43, -.115).applyMatrix4(inverse[id.chest]), belly = V(0, 1.01, 0).applyMatrix4(inverse[id.hips]);
  let look = -1, head = null, tie = null, seen = false, talk = 0, until = 0, loud = 1, clock = 0, hang = 0, wave = 0, waveTo = 0; const eye = V(), a = new THREE.Quaternion(), b = new THREE.Quaternion(), q = new THREE.Quaternion(), X = V(1, 0, 0), Z = V(0, 0, 1), up = V(), elbow = V(), wrist = V(), down = V();
  function dress(next) {
    if (look === next) return; look = next; const g = made[next] ??= { body: tailor(geometry, names, surface, next), head: createHead(next), tie: createTie(HEROES[next].tie, figure, chest, hips, pin, belly) };
    if (head) group.remove(head.group, tie.group); skin.geometry = g.body; head = g.head; tie = g.tie; head.group.visible = seen; group.add(head.group, tie.group);
  }
  /** Порожні руки висять уздовж тіла: пози body.js зроблено лише для виду з очей. */
  function relax() {
    chest.updateMatrix(); for (const [s, k] of [[1, 'R'], [-1, 'L']]) {
      const w = s > 0 ? wave : 0, sway = Math.sin(clock * 1.3 + s) * 2.5; a.setFromAxisAngle(X, (4 + sway + talk * 14) * DEG).premultiply(q.setFromAxisAngle(Z, s * (13 + w * 62) * DEG)); b.copy(a).premultiply(q.setFromAxisAngle(Z, s * (-7 + w * (92 + Math.sin(clock * 9) * 20)) * DEG)).premultiply(q.setFromAxisAngle(X, (16 + talk * 30) * (1 - w) * DEG));
      up.set(s * .18, .287, 0).applyMatrix4(chest.matrix); elbow.copy(down.set(0, -.285, 0).applyQuaternion(a)).add(up); wrist.copy(down.set(0, -.25, 0).applyQuaternion(b)).add(elbow);
      for (const [name, p, r] of [['upper', up, a], ['fore', elbow, b], ['hand', wrist, b]]) { const o = bones[id[name + k]]; o.position.lerp(p, hang); o.quaternion.slerp(r, hang); }
    }
  }
  dress(0);
  return {
    group, dress, get tie() { return tie; }, get look() { return look; }, get talking() { return talk > .05; },
    /** Говорить стільки секунд: кришка голови плескає складами. */
    talk(sec, volume = 1) { until = clock + sec; loud = volume; },
    /** Власну голову видно лише в дзеркалі або збоку, на стартовому екрані. */
    face(on) { head.group.visible = on || seen; }, show(on) { seen = on; head.group.visible = on; hang = on ? 1 : 0; }, wave(on) { waveTo = on ? 1 : 0; },
    /** 0..1: наскільки руки висять уздовж тіла. */
    hang(k) { hang = k; },
    step(dt, at, yaw, pitch) {
      clock += dt; const beat = clock < until ? loud * (.25 + .75 * Math.abs(Math.sin(clock * 8.3) * Math.sin(clock * 3.1 + 1))) : 0; talk += (beat - talk) * (1 - Math.exp(-22 * dt)); wave += (waveTo - wave) * (1 - Math.exp(-7 * dt));
      if (hang) relax(); head.step(dt, talk, eye.copy(at), yaw, pitch); tie.step(dt);
    },
  };
}
