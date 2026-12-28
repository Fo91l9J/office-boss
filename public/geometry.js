// Полегшення геометрії: склейка однакових вершин (картинка та сама) і грубі копії для далеких об'єктів.
import * as THREE from 'three';

function hashed(keys, width, n) {
  let size = 16; while (size < n * 2) size *= 2; const table = new Int32Array(size).fill(-1), at = new Uint32Array(n), first = []; // keys: width чисел на вершину
  for (let i = 0; i < n; i++) {
    let h = 2166136261; for (let k = 0; k < width; k++) h = Math.imul(h ^ keys[i * width + k], 16777619); h ^= h >>> 15; h &= size - 1;
    for (;; h = (h + 1) & (size - 1)) { const j = table[h]; if (j < 0) { table[h] = first.length; at[i] = first.length; first.push(i); break; } const f = first[j]; let same = true; for (let k = 0; k < width; k++) if (keys[f * width + k] !== keys[i * width + k]) { same = false; break; } if (same) { at[i] = j; break; } }
  }
  return { at, first };
}
const indexed = (count, ix) => new THREE.BufferAttribute(count > 65535 ? new Uint32Array(ix) : new Uint16Array(ix), 1);

/** Вершини з однаковими даними стають однією. Порядок трикутників не міняється. */
export function weld(g) {
  if (g.index) return g; const names = Object.keys(g.attributes), n = g.attributes.position.count, width = names.reduce((s, k) => s + g.attributes[k].itemSize, 0), keys = new Int32Array(n * width); let o = 0;
  for (const k of names) { const { array: a, itemSize: s } = g.attributes[k], q = k === 'normal' ? 1e3 : 1e5; for (let i = 0; i < n; i++) for (let c = 0; c < s; c++) keys[i * width + o + c] = Math.round(a[i * s + c] * q); o += s; }
  const { at, first } = hashed(keys, width, n);
  for (const k of names) { const { array: a, itemSize: s, normalized } = g.attributes[k], b = new a.constructor(first.length * s); first.forEach((f, i) => { for (let c = 0; c < s; c++) b[i * s + c] = a[f * s + c]; }); g.setAttribute(k, new THREE.BufferAttribute(b, s, normalized)); }
  g.setIndex(indexed(first.length, at)); return g;
}

/** Груба копія: вершини в комірці cell зливаються, якщо в них один колір і схожий напрям. Для далеких предметів. */
export function coarse(g, cell) {
  const p = g.attributes.position, nm = g.attributes.normal, col = g.attributes.color, sf = g.attributes.surf, n = p.count, width = 3 + 3 + (col ? 3 : 0) + (sf ? 1 : 0), keys = new Int32Array(n * width);
  for (let i = 0; i < n; i++) { let o = i * width; for (let c = 0; c < 3; c++) { keys[o++] = Math.round(p.array[i * 3 + c] / cell); keys[o++] = Math.round(nm.array[i * 3 + c] * .8); if (col) keys[o++] = Math.round(col.array[i * 3 + c] * 200); } if (sf) keys[o] = Math.round(sf.array[i * 3] * 50) * 100 + Math.round(sf.array[i * 3 + 1] * 50); }
  const { at, first } = hashed(keys, width, n), m = first.length, pos = new Float32Array(m * 3), nor = new Float32Array(m * 3), count = new Uint32Array(m);
  for (let i = 0; i < n; i++) { const j = at[i]; count[j]++; for (let c = 0; c < 3; c++) { pos[j * 3 + c] += p.array[i * 3 + c]; nor[j * 3 + c] += nm.array[i * 3 + c]; } }
  for (let j = 0; j < m; j++) { const l = Math.hypot(nor[j * 3], nor[j * 3 + 1], nor[j * 3 + 2]) || 1; for (let c = 0; c < 3; c++) { pos[j * 3 + c] /= count[j]; nor[j * 3 + c] /= l; } }
  const ix = [], src = g.index, t = (src ? src.count : n); for (let i = 0; i < t; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => at[src ? src.array[i + k] : i + k]); if (a !== b && b !== c && a !== c) ix.push(a, b, c); }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  for (const k of ['color', 'surf']) { const a = g.attributes[k]; if (!a) continue; const b = new Float32Array(m * 3); first.forEach((f, j) => { for (let c = 0; c < 3; c++) b[j * 3 + c] = a.array[f * 3 + c]; }); out.setAttribute(k, new THREE.BufferAttribute(b, 3)); }
  out.setIndex(indexed(m, ix)); return out;
}
