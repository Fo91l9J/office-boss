// Verlet-регдол: 16 частинок у світових координатах. Нічого не знає про модель, лише про суглоби.
import { Vector3 } from 'three';

// Індекси суглобів; пари йдуть як [права (−x), ліва (+x)].
export const J = { pelvis: 0, neck: 1, head: 2, tip: 3, shoulder: 4, elbow: 6, hand: 8, hip: 10, knee: 12, foot: 14, count: 16 };
export const SIZE = { neckY: .46, headUp: .2, tipUp: .3, shoulderX: .215, shoulderY: .38, hipX: .09, bone: .2 };

const H = 1 / 120, GRAVITY = -9.81, DRAG = .994, MAX_STEP = 9 * H, ITER = 10;
const RADIUS = [.13, .07, .19, .025, .06, .06, .045, .045, .05, .05, .06, .06, .055, .055, .04, .04];
const MASS = [3, 2, 1.6, .4, 1.4, 1.4, .8, .8, .7, .7, 1.4, 1.4, 1, 1, .9, .9];
const INV = MASS.map((m) => 1 / m);

const LINKS = [], LIMITS = [];
const rest = [];
{
  const S = SIZE;
  rest[J.pelvis] = [0, 0]; rest[J.neck] = [0, S.neckY];
  for (const i of [0, 1]) { const s = i ? 1 : -1; rest[J.shoulder + i] = [s * S.shoulderX, S.shoulderY]; rest[J.hip + i] = [s * S.hipX, 0]; }
  const core = [J.pelvis, J.neck, J.shoulder, J.shoulder + 1, J.hip, J.hip + 1];
  core.forEach((a, n) => core.slice(n + 1).forEach((b) => LINKS.push([a, b, Math.hypot(rest[a][0] - rest[b][0], rest[a][1] - rest[b][1])])));
  LINKS.push([J.neck, J.head, S.headUp], [J.head, J.tip, S.tipUp], [J.neck, J.tip, S.headUp + S.tipUp]);
  for (const i of [0, 1]) LINKS.push([J.shoulder + i, J.elbow + i, S.bone], [J.elbow + i, J.hand + i, S.bone], [J.hip + i, J.knee + i, S.bone], [J.knee + i, J.foot + i, S.bone]);
  // Мінімальні відстані замість кутових обмежень: дешево й не дає роботу скластися всередину себе.
  LIMITS.push([J.head, J.pelvis, .58], [J.head, J.shoulder, .25], [J.head, J.shoulder + 1, .25], [J.elbow, J.elbow + 1, .22], [J.hand, J.hand + 1, .1], [J.knee, J.knee + 1, .13], [J.foot, J.foot + 1, .12]);
  for (const i of [0, 1]) for (const k of [0, 1]) LIMITS.push([J.hand + i, J.head, .27], [J.elbow + i, J.head, .25], [J.foot + i, J.head, .3], [J.knee + i, J.head, .3], [J.hand + i, J.knee + k, .09], [J.hand + i, J.foot + k, .09]);
  for (const i of [0, 1]) LIMITS.push([J.shoulder + i, J.hand + i, .15], [J.hip + i, J.foot + i, .19], [J.knee + i, J.neck, .36], [J.knee + i, J.hip + 1 - i, .16]);
}

const d = new Vector3(), up = new Vector3(), right = new Vector3(), fwd = new Vector3(), q = new Vector3();

function link(p, a, b, len, stiff = 1) {
  d.subVectors(p[b], p[a]); let l = d.length();
  if (l < 1e-6) { d.set(0, 1, 0); l = 1e-6; } else d.divideScalar(l);
  const w = INV[a] + INV[b], k = (l - len) * stiff / w;
  p[a].addScaledVector(d, k * INV[a]); p[b].addScaledVector(d, -k * INV[b]);
}
export function solveLinks(p, n) { while (n--) for (const [a, b, len] of LINKS) link(p, a, b, len); }
export const linkError = (p) => Math.max(...LINKS.map(([a, b, len]) => Math.abs(p[a].distanceTo(p[b]) / len - 1)));

function axes(p) {
  up.subVectors(p[J.neck], p[J.pelvis]).normalize();
  right.subVectors(p[J.shoulder + 1], p[J.shoulder]).normalize();
  fwd.crossVectors(right, up);
}

// Кінцівка не проходить крізь тулуб: відштовхуємо її від осі таз-шия.
function outOfTorso(p, i, r) {
  const a = p[J.pelvis], b = p[J.neck];
  q.subVectors(b, a); const t = Math.min(1, Math.max(0, d.subVectors(p[i], a).dot(q) / q.lengthSq()));
  d.addScaledVector(q, -t); const l = d.length();
  if (l >= r || l < 1e-6) return;
  d.multiplyScalar((r - l) / l);
  p[i].addScaledVector(d, .7); a.addScaledVector(d, -.3 * (1 - t)); b.addScaledVector(d, -.3 * t);
}

export function createRagdoll() {
  const p = Array.from({ length: J.count }, () => new Vector3());
  const prev = p.map((v) => v.clone()), safe = p.map((v) => v.clone()), radius = [...RADIUS], fall = new Float32Array(J.count), touch = new Uint8Array(J.count);
  let left = 0, impact = 0, speed = 0, pin = null; const pinned = new Vector3();

  function start(joints, velocity) {
    p.forEach((v, i) => { v.copy(joints[i]); prev[i].copy(v).addScaledVector(velocity, -H); safe[i].copy(v); });
    left = 0; impact = 0; speed = 1;
  }

  function kick(point, impulse) {
    if (![point.x, point.y, point.z, impulse.x, impulse.y, impulse.z].every(Number.isFinite)) return;
    p.forEach((v, i) => {
      const near = Math.exp(-v.distanceToSquared(point) / .12);
      prev[i].addScaledVector(impulse, -H * (.42 + .75 * near));
      // Крихта випадковості, щоб однакові удари не падали однаково.
      prev[i].x += (Math.random() - .5) * .006; prev[i].z += (Math.random() - .5) * .006;
    });
    speed = 1;
  }

  function contacts(final) {
    axes(p);
    // Голова й тулуб не кулі, тому опорний радіус залежить від того, яким боком лежать.
    q.subVectors(p[J.head], p[J.neck]).normalize();
    radius[J.head] = Math.hypot(right.y * .265, q.y * .19, fwd.y * .21);
    const belly = Math.hypot(right.y * .2, up.y * .24, fwd.y * .18), y = p[J.pelvis].y * .6 + p[J.neck].y * .4;
    if (y < belly) { p[J.pelvis].y += belly - y; p[J.neck].y += belly - y; if (final) touch[J.pelvis] = 1; }
    for (let i = 0; i < J.count; i++) if (p[i].y < radius[i]) { p[i].y = radius[i]; touch[i] = 1; }
  }

  // Утримання за груди: частинки тулуба тягнуться до точки, решта вільно звисає.
  function hang() {
    if (!pin) return;
    // Шия вище точки, таз нижче: інакше важка голова перевертає робота догори ногами.
    for (const [from, h, list] of [[J.neck, .23, [J.neck, J.shoulder, J.shoulder + 1, J.head]], [J.pelvis, -.23, [J.pelvis, J.hip, J.hip + 1]]]) {
      d.copy(pinned); d.y += h; d.sub(p[from]).clampLength(0, .05);
      for (const i of list) { p[i].addScaledVector(d, .4); prev[i].addScaledVector(d, .26); }
    }
  }

  function substep(resolve) {
    let move = 0;
    for (let i = 0; i < J.count; i++) {
      const v = p[i], o = prev[i];
      d.subVectors(v, o).multiplyScalar(DRAG); d.y += GRAVITY * H * H; d.clampLength(0, MAX_STEP);
      o.copy(v); v.add(d); fall[i] = d.y; touch[i] = 0;
    }
    hang(); axes(p);
    for (let n = 0; n < ITER; n++) {
      for (const [a, b, min] of LIMITS) if (p[a].distanceToSquared(p[b]) < min * min) link(p, a, b, min, .5);
      for (const i of [0, 1]) {
        outOfTorso(p, J.elbow + i, .19); outOfTorso(p, J.hand + i, .22); outOfTorso(p, J.foot + i, .2); outOfTorso(p, J.knee + i, .13);
        // Коліно гнеться лише вперед.
        const h = p[J.hip + i], k = p[J.knee + i], f = p[J.foot + i];
        const back = d.addVectors(h, f).multiplyScalar(.5).sub(k).dot(fwd);
        if (back > 0) { k.addScaledVector(fwd, back * .3); f.addScaledVector(fwd, -back * .3); }
      }
      solveLinks(p, 1); contacts(n === ITER - 1);
    }
    if (resolve) for (let i = 0; i < J.count; i++) {
      q.copy(p[i]); resolve(q, radius[i]); d.subVectors(q, p[i]);
      const l = d.length(); if (!Number.isFinite(l) || l < 1e-6) continue;
      // Виштовхування не дає швидкості: інакше удар по роботу в кріслі вистрелював би ним через кімнату.
      d.clampLength(0, .02); const n = d.clone().normalize(), v = q.subVectors(p[i], prev[i]);
      p[i].add(d); prev[i].add(d); const into = v.dot(n); if (into < 0) prev[i].addScaledVector(n, into);
      prev[i].lerp(p[i], .08);
    }
    solveLinks(p, 3); contacts(true);
    let bad = false;
    for (let i = 0; i < J.count; i++) {
      const v = p[i], o = prev[i];
      if (touch[i]) {
        o.x += (v.x - o.x) * .16; o.z += (v.z - o.z) * .16;
        if (fall[i] < -.009) { o.y = v.y + fall[i] * .38; impact = Math.max(impact, -fall[i] / H); } else o.y += (v.y - o.y) * .5;
      }
      move += v.distanceTo(o); bad ||= !Number.isFinite(v.x + v.y + v.z + o.x + o.y + o.z);
    }
    if (bad) p.forEach((v, i) => { v.copy(safe[i]); prev[i].copy(v); });
    else p.forEach((v, i) => safe[i].copy(v));
    speed += (move / J.count / H - speed) * .08;
  }

  return {
    p, start, kick,
    hold(point) { pin = !!point; if (point) pinned.copy(point); },
    launch(v) { pin = null; p.forEach((x, i) => prev[i].copy(x).addScaledVector(v, -H)); speed = 1; },
    step(dt, resolve) { left = Math.min(left + dt, .1); while (left >= H) { left -= H; substep(resolve); } },
    takeImpact() { const v = impact; impact = 0; return v; },
    get speed() { return speed; },
  };
}
