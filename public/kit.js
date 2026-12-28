// Спільний набір: матеріали, процедурні текстури й збирач статичної геометрії в кілька викликів малювання.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { punch } from './holes.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { weld } from './geometry.js';

export const PALETTE = { concrete: '#b9bcbb', plaster: '#dedfda', graphite: '#23272b', walnut: '#7a5439', moss: '#4f6352', steel: '#9aa1a5', brass: '#b8924a', leaf: '#3c6a45', pot: '#d5d3cc', yellow: '#f2b632', carpet: '#59635f', ink: '#12181b' };
export const FONT = '"Avenir Next", system-ui, sans-serif';

export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const soft = (w, h, d, r = .04, seg = 4) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3));
export const cyl = (r1, r2, h, seg = 24) => new THREE.CylinderGeometry(r1, r2, h, seg);

export function canvasTexture(w, h, draw, { srgb = true, repeat = false } = {}) {
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  const g = canvas.getContext('2d'); draw?.(g, w, h);
  const texture = new THREE.CanvasTexture(canvas);
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return { texture, g, w, h };
}

const noise = (size, lo, hi, grain = 1) => canvasTexture(size, size, (g) => {
  for (let y = 0; y < size; y += grain) for (let x = 0; x < size; x += grain) { const v = lo + Math.random() * (hi - lo); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, grain, grain); }
}, { srgb: false, repeat: true }).texture;

// Текстури лягають у метрах: Batch рахує UV зі світових координат, repeat = 1 / розмір плитки в метрах.
const scaled = (t, metres) => { t.repeat.set(1 / metres, 1 / metres); return t; };

// Періодичне поле волокон: довгі смуги вздовж x, річні кільця й дрібні пори. Одне на всі породи.
const GRAIN = 1024;
let grainField;
function grain() {
  if (grainField) return grainField;
  const lattice = (nx, ny) => { const t = Float32Array.from({ length: nx * ny }, Math.random); return (u, v) => { const x = u * nx, y = v * ny, i = Math.floor(x), j = Math.floor(y); let f = x - i, h = y - j; f = f * f * (3 - 2 * f); h = h * h * (3 - 2 * h); const a = j % ny * nx, b = (j + 1) % ny * nx, c = i % nx, d = (i + 1) % nx; return (t[a + c] * (1 - f) + t[a + d] * f) * (1 - h) + (t[b + c] * (1 - f) + t[b + d] * f) * h; }; };
  const warp = lattice(3, 5), band = lattice(5, 40), fine = lattice(18, 320), pore = lattice(46, 512);
  grainField = new Float32Array(GRAIN * GRAIN);
  for (let y = 0; y < GRAIN; y++) for (let x = 0; x < GRAIN; x++) {
    const u = x / GRAIN, v = y / GRAIN, w = warp(u, v), rings = .5 + .5 * Math.sin((v * 17 + w * 1.1) * Math.PI * 2), p = pore(u, v);
    grainField[y * GRAIN + x] = .15 * rings ** 2 + .36 * band(u, v) + .32 * fine(u, v) + (p > .8 ? (p - .8) * 1.6 : 0);
  }
  return grainField;
}
/** Деревина: volume кольорів від light до dark, rows > 0 розкладає її на дошки зі щілинами. */
export function woodTextures({ metres = 2.4, rows = 0, light, dark, rough = [.42, .62], vary = .16 }) {
  const f = grain(), S = GRAIN, A = new THREE.Color(light).convertLinearToSRGB(), B = new THREE.Color(dark).convertLinearToSRGB(), planks = Array.from({ length: Math.max(1, rows) * 2 }, () => [Math.random() * S | 0, Math.random() * S | 0, 1 + (Math.random() - .5) * 2 * vary, (Math.random() - .5) * .05]);
  const map = canvasTexture(S, S, null, { repeat: true }), surface = canvasTexture(S, S, null, { srgb: false, repeat: true }), m = map.g.createImageData(S, S), r = surface.g.createImageData(S, S), rh = S / Math.max(1, rows);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const row = rows ? Math.floor(y / rh) : 0, shift = (row * 389) % S, px = (x + shift) % S, half = rows ? (px >= S / 2 ? 1 : 0) : 0, [ox, oy, tone, warm] = planks[row * 2 + half];
    const g = rows ? f[(y + oy) % S * S + (x + ox) % S] : f[y * S + x], i = (y * S + x) * 4;
    const edge = rows ? Math.min(y - row * rh, (row + 1) * rh - y, (px % (S / 2)) * .8, (S / 2 - px % (S / 2)) * .8) : 9, gap = edge < 1.4 ? .42 : edge < 3 ? .88 : 1, k = Math.min(1, g * 1.15);
    m.data[i] = 255 * (A.r + (B.r - A.r) * k) * (rows ? tone + warm : 1) * gap; m.data[i + 1] = 255 * (A.g + (B.g - A.g) * k) * (rows ? tone : 1) * gap; m.data[i + 2] = 255 * (A.b + (B.b - A.b) * k) * (rows ? tone - warm : 1) * gap; m.data[i + 3] = 255;
    // Одна карта і для шорсткості, і для рельєфу: пори матовіші й глибші, щілини найглибші.
    const h = 255 * (rough[0] + (rough[1] - rough[0]) * (1 - k)); r.data[i] = edge < 1.4 ? 20 : h; r.data[i + 1] = edge < 1.4 ? 235 : 255 * (rough[0] + (rough[1] - rough[0]) * k); r.data[i + 2] = 0; r.data[i + 3] = 255;
  }
  map.g.putImageData(m, 0, 0); surface.g.putImageData(r, 0, 0);
  const t = scaled(surface.texture, metres); return { map: scaled(map.texture, metres), roughnessMap: t, bumpMap: t };
}
// Камінь стільниць: світла основа з дрібною крихтою.
const terrazzo = () => canvasTexture(1024, 1024, (g, w, h) => {
  g.fillStyle = '#cfceca'; g.fillRect(0, 0, w, h); const tones = ['#b3b1ab', '#8f8e8a', '#e9e7e1', '#a98f78', '#6f7573', '#dcd8cf'];
  for (let i = 0; i < 5200; i++) { g.fillStyle = tones[i % 6]; g.globalAlpha = .35 + Math.random() * .5; const x = Math.random() * w, y = Math.random() * h, r = Math.random() ** 3 * 8 + 1; for (const ox of [0, -w, w]) for (const oy of [0, -h, h]) if (x + ox > -9 && x + ox < w + 9 && y + oy > -9 && y + oy < h + 9) { g.beginPath(); g.ellipse(x + ox, y + oy, r, r * (.5 + (i % 5) / 9), i, 0, 7); g.fill(); } }
}, { repeat: true }).texture;

const std = (color, roughness = .7, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
let cached;
// Один екземпляр матеріалів на застосунок: однаковий матеріал = один виклик малювання.
export function materials() {
  if (cached) return cached;
  const fabric = scaled(noise(256, 90, 200), .16), pile = scaled(noise(256, 60, 220, 2), .5), rough = scaled(noise(512, 150, 235, 4), 2.5);
  cached = {
    floorWood: std('#ffffff', 1, 0, { ...woodTextures({ metres: 2.6, rows: 14, light: '#b98d64', dark: '#6d4526', rough: [.34, .56] }), bumpScale: .9 }),
    wood: std('#ffffff', 1, 0, { ...woodTextures({ metres: 1.3, light: '#c79f74', dark: '#8a5f3a', rough: [.42, .62] }), bumpScale: .5 }),
    deck: std('#ffffff', 1, 0, { ...woodTextures({ metres: 2, rows: 14, light: '#a88b6c', dark: '#5f4836', rough: [.6, .85] }), bumpScale: 1.4 }),
    walnut: std('#ffffff', 1, 0, { ...woodTextures({ metres: 1.1, light: '#8a5f42', dark: '#40271a', rough: [.4, .6] }), bumpScale: .5 }),
    concrete: std(PALETTE.concrete, 1, 0, { roughnessMap: rough, bumpMap: rough, bumpScale: .6 }), stone: std('#ffffff', .3, 0, { map: scaled(terrazzo(), .9) }),
    plaster: std(PALETTE.plaster, .95, 0, { bumpMap: scaled(noise(256, 110, 150), .35), bumpScale: .5 }), graphite: std(PALETTE.graphite, .45, .5), black: std('#0e1012', .3, .2),
    steel: std(PALETTE.steel, .28, .9), brass: std(PALETTE.brass, .3, .9), white: std('#eceae4', .4), pot: std(PALETTE.pot, .75), soil: std('#3a2b20', 1),
    moss: std(PALETTE.moss, 1, 0, { bumpMap: fabric, bumpScale: 1.5 }), felt: std('#8d9490', 1, 0, { bumpMap: fabric, bumpScale: 1.2 }), cream: std('#d6d0c3', 1, 0, { bumpMap: fabric, bumpScale: 1.5 }), rust: std('#a3533a', 1, 0, { bumpMap: fabric, bumpScale: 1.5 }),
    carpet: std(PALETTE.carpet, 1, 0, { bumpMap: pile, bumpScale: 3 }), rug: std('#c4bfb1', 1, 0, { bumpMap: pile, bumpScale: 4 }),
    leaf: std(PALETTE.leaf, .6, 0, { side: THREE.DoubleSide }), yellow: std(PALETTE.yellow, .45),
    lamp: std('#fff2dc', 1, 0, { emissive: '#ffe6c6', emissiveIntensity: 3 }),
  };
  for (const k in cached) cached[k].name = k; // за назвою trace.js упізнає матеріал
  for (const k in cached) if (k !== 'lamp' && k !== 'leaf') punch(cached[k]);
  return cached;
}

// Збирає статичні деталі й зливає їх за матеріалом. Деталі не рухаються після build().
export class Batch {
  #parts = new Map();
  // Повертає функцію p(geo, mat, x, y, z, rx, ry, rz), що ставить деталь у локальній системі (x, y, z, ry).
  at(x = 0, y = 0, z = 0, ry = 0) {
    const frame = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z), place = { x, y, z };
    return (geo, mat, px = 0, py = 0, pz = 0, rx = 0, rry = 0, rz = 0) => {
      const local = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, rry, rz, 'YXZ')).setPosition(px, py, pz);
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
      g.applyMatrix4(frame.clone().multiply(local)); g.computeBoundingBox();
      worldUV(g); weld(g); g.userData.place = place;
      if (!this.#parts.has(mat)) this.#parts.set(mat, []);
      this.#parts.get(mat).push(g);
    };
  }
  /** Повертає опис деталей у злитих сітках: так damage.js може ламати меблі поштучно. */
  build(group, { cast = true, receive = true } = {}) {
    const pieces = [];
    for (const [mat, list] of this.#parts) {
      const m = new THREE.Mesh(mergeGeometries(list), mat);
      m.castShadow = cast; m.receiveShadow = receive; group.add(m); let start = 0;
      for (const g of list) { const count = g.attributes.position.count; pieces.push({ mesh: m, start, count, place: g.userData.place, min: g.boundingBox.min.clone(), max: g.boundingBox.max.clone() }); start += count; g.dispose(); }
    }
    this.#parts.clear(); return pieces;
  }
}

// Волокно (вісь u) завжди йде вздовж довшого боку деталі, інакше на рейках і ніжках воно лягло б упоперек.
function worldUV(g) {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2), size = g.boundingBox.getSize(new THREE.Vector3()).toArray();
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let [a, b] = ay >= ax && ay >= az ? [0, 2] : ax >= az ? [2, 1] : [0, 1]; if (size[b] > size[a] * 1.2) [a, b] = [b, a];
    uv[i * 2] = p.getComponent(i, a); uv[i * 2 + 1] = p.getComponent(i, b);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
