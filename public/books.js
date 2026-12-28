// Книжки на полицях офісу: декорація, корінці різної ширини й кольору.
import * as THREE from 'three';
import { punch } from './holes.js';

const COLORS = ['#2f5d6b', '#8c3f2f', '#4f6352', '#2b3036', '#b98a2c', '#a85a3c', '#24485c', '#6a7f58', '#e0d6bf'];
export function createBooks(shelf) {
  const list = []; for (const bay of shelf.bays) for (const y of shelf.rows) { let x = bay.x0 + .02; const end = bay.x1 - .02 - Math.random() * .22; while (x < end - .05) { const w = .024 + Math.random() * .03, h = .23 + Math.random() * .08; if (Math.random() > .06) list.push([x + w / 2, y + h / 2, w * .94, h]); x += w; } }
  const mat = punch(new THREE.MeshStandardMaterial({ roughness: .75 })), mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, .19), mat, list.length), m = new THREE.Matrix4(), c = new THREE.Color();
  list.forEach(([x, y, w, h], i) => { mesh.setMatrixAt(i, m.makeScale(w, h, 1).setPosition(x, y, shelf.front - .13)); mesh.setColorAt(i, c.set(COLORS[Math.floor(Math.random() * COLORS.length)])); }); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; return mesh;
}
