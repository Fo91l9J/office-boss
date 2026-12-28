// Усі двері поверху: гравець відчиняє й зачиняє їх клавішею E, перед роботами вони відчиняються самі.
import * as THREE from 'three';
import { Batch, box, cyl, materials, soft as s } from './kit.js';

const REACH = 2.3, NEAR = 1.45, HOLD = 1.1, PI = Math.PI;

function buildLeaf(d, glassMat, frostMat) {
  const M = materials(), group = new THREE.Group(), b = new Batch(), p = b.at(), { w, h } = d, glass = [];
  const lever = (x, y, z, dir, mat = M.brass) => { p(cyl(.028, .028, .012, 24), mat, x, y, z + dir * .006, PI / 2); p(cyl(.01, .01, .05, 12), mat, x, y, z + dir * .03, PI / 2); p(cyl(.01, .01, .13, 12), mat, x - .055, y, z + dir * .052, 0, 0, PI / 2); };
  if (d.kind === 'slide') {
    // Скляне полотно в тонкій рамі з вертикальною ручкою.
    for (const e of [-1, 1]) p(box(.03, h, .03), M.graphite, e * (w / 2 - .015), h / 2, 0); for (const y of [.02, h - .02]) p(box(w, .04, .03), M.graphite, 0, y, 0);
    for (const e of [-1, 1]) { p(cyl(.012, .012, .5, 12), M.brass, d.grip * (w / 2 - .1), 1.1, e * .045); for (const y of [.9, 1.3]) p(cyl(.007, .007, .045, 8), M.brass, d.grip * (w / 2 - .1), y, e * .022, PI / 2); }
    const add = (mat, hh, y) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w - .04, hh), mat); m.position.y = y; m.layers.set(1); m.renderOrder = 5; group.add(m); glass.push(m); }; add(glassMat, h - .06, h / 2); if (d.frost) add(frostMat, .26, 1.12);
  } else if (d.look === 'stall') {
    p(s(w, h, .035, .006), M.walnut, w / 2, h / 2, 0); for (const y of [.3, h - .3]) p(cyl(.011, .011, .11, 14), M.brass, .0, y, 0); p(cyl(.02, .02, .03, 20), M.brass, w - .07, h / 2, .03, PI / 2); p(cyl(.026, .026, .02, 24), M.brass, w - .07, h / 2, -.024, PI / 2); p(cyl(.017, .017, .008, 24), d.flag, w - .07, h / 2, -.036, PI / 2); p(cyl(.008, .008, .05, 10), M.brass, w / 2, h - .25, .04, PI / 2);
  } else {
    const steel = d.look === 'steel', skin = steel ? new THREE.MeshStandardMaterial({ color: '#3a4247', roughness: .42, metalness: .45 }) : M.walnut;
    p(s(w, h - .01, .046, .006), skin, w / 2, h / 2, 0);
    for (const e of [-1, 1]) {
      if (steel) { for (let i = 0; i < 7; i++) p(box(w * .5, .018, .008), M.black, w / 2, .3 + i * .045, e * .024); p(box(w - .1, .004, .006), M.black, w / 2, 1.75, e * .024); }
      else for (let i = 1; i < 7; i++) p(box(.005, h - .3, .004), M.black, w * i / 7, h / 2 + .1, e * .0232);
      p(s(w - .04, .2, .006, .002), M.steel, w / 2, .13, e * .025); p(s(.05, .24, .008, .003), steel ? M.steel : M.brass, w - .075, 1.03, e * .026); lever(w - .075, 1.06, e * .028, e, steel ? M.steel : M.brass); p(cyl(.012, .012, .008, 16), M.black, w - .075, .95, e * .032, PI / 2);
    }
    for (const y of [.25, h / 2, h - .25]) p(cyl(.012, .012, .12, 14), steel ? M.steel : M.brass, 0, y, .025); p(s(.24, .05, .045, .008), M.steel, .24, h - .06, .045); p(s(.26, .014, .02, .004), M.steel, .36, h - .03, .075, 0, .25);
  }
  b.build(group); return { group, glass };
}

export function createDoors({ defs, nav, sound, movers, glassMat, frostMat }) {
  const group = new THREE.Group(), at = new THREE.Vector3(), ray = new THREE.Vector3(), v = new THREE.Vector3();
  let onUse = null; const list = defs.map((d) => {
    const { group: leaf, glass } = buildLeaf(d, glassMat, frostMat), o = { d, leaf, glass, k: d.open ? 1 : 0, v: 0, want: !!d.open, hold: 0, bar: { ...d.box, h: d.h, solid: !d.open }, side: 1, name: d.name, broken: false };
    leaf.position.set(d.x, d.y ?? .006, d.z); leaf.rotation.y = d.ry ?? 0; group.add(leaf); nav.doors.push(o.bar);
    o.use = () => { o.want = !(o.want || o.hold > 0); o.hold = 0; o.lock = o.want ? 0 : 1.2; sound?.latch?.(at.set(o.bar.x, 1.1, o.bar.z), d.look === 'steel' ? 'metal' : d.kind); onUse?.(list.indexOf(o), o.want); }; pose(o); return o;
  });
  function pose(o) {
    const { d, leaf, k } = o; if (d.kind === 'swing') leaf.rotation.y = (d.ry ?? 0) + d.turn * k;
    else { leaf.position.x = d.x + (d.to.x - d.x) * k; leaf.position.z = d.z + (d.to.z - d.z) * k; }
  }
  const inside = (o, x, z, r) => Math.abs(x - o.bar.x) < o.bar.w / 2 + r && Math.abs(z - o.bar.z) < o.bar.d / 2 + r;
  function update(dt, player) {
    const who = movers();
    for (const o of list) {
      o.hold -= dt; o.lock = (o.lock ?? 0) - dt; if (o.lock <= 0) for (const m of who) if (m.moving && Math.hypot(m.x - o.bar.x, m.z - o.bar.z) < NEAR) { if (o.hold <= 0 && !o.want && o.k < .2) sound?.latch?.(at.set(o.bar.x, 1.1, o.bar.z), o.d.kind); o.hold = HOLD; break; }
      let goal = o.want || o.hold > 0 ? 1 : 0; if (!goal && (inside(o, player.x, player.y, .3) || who.some((m) => inside(o, m.x, m.z, .24)))) goal = Math.max(o.k, .8); // нікого не притискає
      if (Math.abs(goal - o.k) < 5e-4 && Math.abs(o.v) < 1e-3) { o.bar.solid = o.k < .7; continue; }
      const step = Math.min(dt, .033); for (let left = dt; left > 1e-5; left -= step) { const h = Math.min(step, left); o.v += ((goal - o.k) * 42 - o.v * 11.5) * h; o.k += o.v * h; }
      if (o.k < 0) { if (o.v < -.25) sound?.latch?.(at.set(o.bar.x, 1.1, o.bar.z), 'shut'); o.k = 0; o.v = 0; } if (o.k > 1.02) { o.k = 1.02; o.v = 0; }
      o.bar.solid = o.k < .7; pose(o);
    }
  }
  /** Двері під прицілом: зручно ціляти і в полотно, і в проріз. */
  function point(camera) {
    camera.getWorldDirection(ray); let best = null, score = .8;
    for (const o of list) for (let i = 0; i < 2; i++) {
      if (i) { const { d } = o; at.set(d.kind === 'swing' ? d.w * .6 : 0, 1.15 - (d.y ?? 0), 0).applyMatrix4(o.leaf.matrixWorld); } else at.set(o.bar.x, 1.35, o.bar.z);
      v.subVectors(at, camera.position); const far = Math.hypot(v.x, v.z); if (far > REACH || far < .25) continue; v.y *= .4; const k = v.normalize().dot(ray); if (k > score) { score = k; best = o; }
    }
    if (!best) return null; best.tip ??= { use: best.use }; best.tip.name = `${best.name}: ${best.want || best.hold > 0 ? 'зачинити' : 'відчинити'}`; return best.tip;
  }
  /** Вибух вибиває скло розсувних дверей поруч; ремонт його повертає. */
  function shatter(x, z, r) { for (const o of list) if (o.glass.length && Math.hypot(o.leaf.position.x - x, o.leaf.position.z - z) < r) { o.broken = true; for (const m of o.glass) m.visible = false; } }
  function mend() { for (const o of list) if (o.broken) { o.broken = false; for (const m of o.glass) m.visible = true; } }
  return { group, list, update, point, shatter, mend, set onUse(f) { onUse = f; }, set(i, want) { const o = list[i]; if (!o) return; o.want = !!want; o.hold = 0; o.lock = want ? 0 : 1.2; sound?.latch?.(at.set(o.bar.x, 1.1, o.bar.z), o.d.look === 'steel' ? 'metal' : o.d.kind); } };
}
