// Пошук шляху по сітці поверху й зіткнення з меблями.
import * as THREE from 'three';

const CELL = .3, HALF_X = 13, NORTH = -12.2, SOUTH = 14.2; // північніше -8.5 лежить тераса, південніше 8.5 службовий коридор
const COLS = Math.round(HALF_X * 2 / CELL), ROWS = Math.round((SOUTH - NORTH) / CELL);
const AGENT_R = .27;
const NEIGHBOURS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.42], [1, -1, 1.42], [-1, 1, 1.42], [-1, -1, 1.42]];

export function createNav(blockers) {
  // Двері серверної: єдина перешкода, що з'являється й зникає на ходу.
  const gate = { x: 6.5, z: 4.25, w: .16, d: 1.6, h: 2.5 }; let shut = false;
  const hits = (x, z, r) => (shut && Math.abs(x - gate.x) < gate.w / 2 + r && Math.abs(z - gate.z) < gate.d / 2 + r) || (Math.abs(x) > HALF_X - r || z < NORTH + r || z > SOUTH - r
    || blockers.some((b) => Math.abs(x - b.x) < b.w / 2 + r && Math.abs(z - b.z) < b.d / 2 + r));
  const blocked = new Uint8Array(COLS * ROWS);
  const toWorld = (i) => new THREE.Vector2((i % COLS + .5) * CELL - HALF_X, (Math.floor(i / COLS) + .5) * CELL + NORTH);
  const col = (x) => THREE.MathUtils.clamp(Math.floor((x + HALF_X) / CELL), 0, COLS - 1);
  const row = (z) => THREE.MathUtils.clamp(Math.floor((z - NORTH) / CELL), 0, ROWS - 1);
  function mark(near) { for (let i = 0; i < blocked.length; i++) { const p = toWorld(i); if (!near || Math.hypot(p.x - gate.x, p.y - gate.z) < 1.8) blocked[i] = hits(p.x, p.y, AGENT_R) ? 1 : 0; } }
  mark();
  // Двері: робот іде крізь них (перед ним вони відчиняються), а гравця й кинуті речі зачинені не пускають.
  const doors = [], shutDoor = (x, z, r) => doors.some((b) => b.solid && Math.abs(x - b.x) < b.w / 2 + r && Math.abs(z - b.z) < b.d / 2 + r);
  const stands = (x, z, r) => !hits(x, z, r) && !shutDoor(x, z, r);
  /** Найближче вільне місце для кола радіуса r: витягує з меблів того, хто застряг. */
  function free(p, r) { if (stands(p.x, p.y, r)) return false; for (let d = .04; d < 3; d += .04) for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, x = p.x + Math.cos(a) * d, z = p.y + Math.sin(a) * d; if (stands(x, z, r)) { const k = Math.min(1, .09 / d); p.x += (x - p.x) * k; p.y += (z - p.y) * k; return true; } } return false; }
  /** Діра в підлозі: нова перешкода на ходу. */
  function addBlock(b) { blockers.push(b); mark(); }
  function removeBlock(b) { const i = blockers.indexOf(b); if (i >= 0) blockers.splice(i, 1); mark(); }
  function setGate(closed) { if (closed === shut) return; shut = closed; mark(true); }

  // Суцільний прохід між двома точками: потрібен, щоб шлях не йшов сходинками.
  function clear(a, b) {
    const n = Math.ceil(a.distanceTo(b) / .12);
    for (let k = 1; k < n; k++) if (hits(a.x + (b.x - a.x) * k / n, a.y + (b.y - a.y) * k / n, AGENT_R - .03)) return false;
    return true;
  }
  function nearestFree(p) {
    const c0 = col(p.x), r0 = row(p.y);
    for (let ring = 0; ring < 14; ring++) {
      let best = -1, bestD = Infinity;
      for (let r = r0 - ring; r <= r0 + ring; r++) for (let c = c0 - ring; c <= c0 + ring; c++) {
        if (Math.max(Math.abs(r - r0), Math.abs(c - c0)) !== ring || r < 0 || c < 0 || r >= ROWS || c >= COLS || blocked[r * COLS + c]) continue;
        const d = toWorld(r * COLS + c).distanceToSquared(p); if (d < bestD) { bestD = d; best = r * COLS + c; }
      }
      if (best >= 0) return best;
    }
    return -1;
  }

  function path(from, to) {
    const start = nearestFree(from), goal = nearestFree(to);
    if (start < 0 || goal < 0) return null;
    const cost = new Float32Array(blocked.length).fill(Infinity), prev = new Int32Array(blocked.length).fill(-1);
    const gx = goal % COLS, gz = Math.floor(goal / COLS);
    const h = (i) => Math.hypot(i % COLS - gx, Math.floor(i / COLS) - gz);
    const heap = [[h(start), start]]; cost[start] = 0;
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) { let i = 0; heap[0] = last; for (;;) { let m = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c; if (m === i) break; [heap[i], heap[m]] = [heap[m], heap[i]]; i = m; } }
      return top;
    };
    const push = (e) => { let i = heap.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    while (heap.length) {
      const [, i] = pop(); if (i === goal) break;
      const c = i % COLS, r = Math.floor(i / COLS);
      for (const [dc, dr, w] of NEIGHBOURS) {
        const nc = c + dc, nr = r + dr, j = nr * COLS + nc;
        if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS || blocked[j]) continue;
        if (dc && dr && (blocked[r * COLS + nc] || blocked[nr * COLS + c])) continue;
        if (cost[i] + w < cost[j]) { cost[j] = cost[i] + w; prev[j] = i; push([cost[j] + h(j), j]); }
      }
    }
    if (start !== goal && prev[goal] < 0) return null;
    const raw = []; for (let i = goal; i >= 0; i = prev[i]) raw.unshift(toWorld(i));
    const out = [raw[0]];
    for (let i = 0; i < raw.length - 1;) { let j = raw.length - 1; while (j > i + 1 && !clear(raw[i], raw[j])) j--; out.push(raw[j]); i = j; }
    return out;
  }

  const walls = [{ x: -HALF_X - 1, w: 2 }, { x: HALF_X + 1, w: 2 }].map((b) => ({ ...b, z: 0, d: 40, h: 9 }))
    .concat([{ z: NORTH - 1, d: 2 }, { z: SOUTH + 1, d: 2 }].map((b) => ({ ...b, x: 0, w: 44, h: 9 })));
  // Виштовхує точку регдола з меблів по найкоротшій осі.
  const barred = [gate], open = [];
  function resolve(p, r) {
    for (const list of [blockers, walls, shut ? barred : open, doors]) for (const b of list) {
      if (b.solid === false) continue;
      const ox = b.w / 2 + r - Math.abs(p.x - b.x), oz = b.d / 2 + r - Math.abs(p.z - b.z), oy = b.h + r - p.y;
      if (ox <= 0 || oz <= 0 || oy <= 0) continue;
      if (oy < ox && oy < oz) p.y += oy;
      else if (ox < oz) p.x += ox * Math.sign(p.x - b.x || 1);
      else p.z += oz * Math.sign(p.z - b.z || 1);
    }
  }
  return { path, resolve, hits, setGate, addBlock, removeBlock, doors, stands, free };
}
