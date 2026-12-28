// Команда роботів: хто де сидить і куди йде. Кому що робити, вирішує staff.js через member.duty і member.act.
import * as THREE from 'three';

const SPEED = 1.7, HURRY = 2.6;
const ALARM_SPEED = 4.2, BEER_TIME = [60, 120], FALLBACK = ['sofa', 'terrace', 'coffee', 'cowork'];
const SEATED = new Set(['type', 'talk', 'lounge', 'sit']);

const rand = (a, b) => a + Math.random() * (b - a);
const turn = (from, to, k) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;

export function createCrew({ rigs, slots, nav, sound }) {
  const taken = new Map(); // slot.id → робот
  // members: лише ті, хто зараз в офісі. Масив той самий, тож інші модулі тримають посилання на нього.
  const members = [], fresh = (rig, i) => ({ rig, i, pos: new THREE.Vector2(), yaw: 0, path: [], slot: null, here: false, stay: 0, seat: -1, duty: null, goal: null, act: null, tried: 0, work: null, wasDown: false, chasing: false, order: null, asleep: false, get arrived() { return !this.path.length; } });
  let clock = 0, alarm = false, cheerUntil = 0, asleep = false, rebels = false;
  for (const r of rigs) r.root.visible = false;

  const release = (m) => { if (m.slot) taken.delete(m.slot.id); m.slot = null; };
  function claim(m, kind, smoke = false) {
    const open = (k) => { const l = slots.filter((s) => s.kind === k && !s.broken && (!taken.has(s.id) || taken.get(s.id) === m) && (k !== 'desk' || s.home === m.seat) && (k !== 'wc' || (s.sex ? s.sex === (m.rig.lady ? 'f' : 'm') && !smoke : smoke))), up = smoke ? l.filter((s) => s.pose === 'stand') : l; return up.length ? up : l; };
    let free = open(kind); if (!free.length && kind === 'desk') free = open('cowork'); // свого столу нема або він зламаний
    for (const k of kind === 'desk' ? [] : FALLBACK) if (!free.length) free = open(k);
    return free.includes(m.slot) ? m.slot : free[Math.floor(Math.random() * free.length)] ?? null;
  }
  const entry = (s) => { const k = s.enter === 'front' ? .7 : s.enter === 'back' ? -.8 : 0; return new THREE.Vector2(s.x + Math.sin(s.ry) * k, s.z + Math.cos(s.ry) * k); };

  function goTo(m, kind, smoke) {
    const s = claim(m, kind, smoke); if (!s) return false; if (s === m.slot && (m.here || m.path.length)) return true;
    const from = m.here && m.slot ? entry(m.slot) : m.pos, path = nav.path(from, entry(s)); if (!path) return false;
    release(m); taken.set(s.id, m); m.slot = s; m.here = false; m.chasing = false; m.path = [...path, new THREE.Vector2(s.x, s.z)]; return true;
  }
  function place(m, s) { release(m); taken.set(s.id, m); Object.assign(m, { slot: s, here: true, path: [], yaw: s.ry }); m.pos.set(s.x, s.z); }

  // Холодильник: підійти, дістати пляшку, відкрити й піти з нею відпочивати.
  function fetchBeer(m) {
    if (m.errand === 'fridge' && m.here && m.slot?.kind === 'fridge') {
      if (!m.fridgeAt) { m.fridgeAt = clock; sound?.fridge(m.rig.root.position); }
      if (clock - m.fridgeAt < 2.2) return true;
      m.errand = null; m.beer = clock + rand(...BEER_TIME); m.rig.setBeer(true); sound?.open(m.rig.root.position);
      m.goal = null; return false;
    }
    return m.errand === 'fridge' && (m.path.length > 0);
  }
  const dropBeer = (m) => { m.errand = null; m.beer = 0; m.rig.setBeer(false); };

  // Чужий наказ (вільна поведінка чи повстання): куди йти, що робити й куди дивитися.
  function follow(m) {
    const o = m.order; if (!o) return;
    if (o.go && (!m.aim || m.aim.distanceTo(o.go) > .3)) {
      m.aim = (m.aim ?? new THREE.Vector2()).copy(o.go);
      const path = nav.path(m.here && m.slot ? entry(m.slot) : m.pos, o.go); if (path) { release(m); m.here = false; m.chasing = false; m.path = path.length > 1 ? path.slice(1) : path; if (!nav.hits(o.go.x, o.go.y, .27)) m.path.push(o.go.clone()); }
    } else if (!o.go && m.path.length) m.path = [];
  }
  function direct(m, order) {
    if (order) { if (!m.order) m.aim = null; m.order = order; return; }
    if (!m.order) return; m.order = null; m.aim = null; m.path = []; m.rig.setMood(null); m.goal = null; m.stay = 0; if (!m.here) release(m);
  }
  const free = () => false;
  function setAsleep(on, m) {
    if (!m) { for (const x of members) setAsleep(on, x); return; }
    if (on === m.asleep) return; m.asleep = on;
    if (on) { if (!asleep) setAlarm(false); dropBeer(m); m.order = null; m.path = []; m.rig.setMood(null); if (!m.here) release(m); } else { m.goal = null; }
    m.rig.setAsleep(on); asleep = members.some((x) => x.asleep);
  }

  function decide(m) {
    if (m.order) return follow(m);
    if (alarm) { if (m.slot?.kind !== 'guard') goTo(m, 'guard'); m.goal = null; return; }
    const d = m.duty; if (m.beer && d?.act !== 'drink') dropBeer(m); if (!d) return;
    if (d.act === 'drink' && !m.beer && d.fetched !== true) { if (m.errand === 'fridge') { if (fetchBeer(m)) return; if (m.beer) d.fetched = true; else if (!m.path.length) { m.errand = null; d.fetched = true; } } else if (slots.some((s) => s.kind === 'fridge' && !taken.has(s.id))) { m.errand = 'fridge'; m.fridgeAt = 0; if (!goTo(m, 'fridge')) d.fetched = true; return; } else d.fetched = true; }
    if (m.goal === d && (m.path.length || (m.here && !m.slot?.broken))) return;
    if (clock < m.tried) return; if (goTo(m, d.kind, d.act === 'smoke')) m.goal = d; else m.tried = clock + 1;
  }

  function step(m, dt, player) {
    let want = m.yaw;
    if (m.path.length) {
      const to = m.path[0].clone().sub(m.pos), dist = to.length();
      const speed = (m.order ? m.order.speed ?? SPEED : alarm ? ALARM_SPEED : m.hurry ? HURRY : SPEED) * dt;
      const near = to.dot(player.clone().sub(m.pos)) > 0 && m.pos.distanceTo(player) < .65; m.waited = near ? (m.waited ?? 0) + dt : 0; const ahead = near && m.waited < 1.6; // постояв ввічливо й протиснувся
      if (dist <= speed) { m.pos.copy(m.path.shift()); if (!m.path.length && m.slot) { m.here = true; m.stay = 0; } }
      else if (!ahead) {
        m.pos.addScaledVector(to, speed / dist);
        // Легке зміщення вбік, щоб зустрічні роботи не проходили крізь один одного.
        for (const o of members) { if (o === m || o.here) continue; const d = m.pos.distanceTo(o.pos); if (d < .55 && d > .01) { const n = new THREE.Vector2(to.y, -to.x).multiplyScalar(dt * .9 / dist); if (!nav.hits(m.pos.x + n.x, m.pos.y + n.y, .25)) m.pos.add(n); } }
      }
      if (dist > .03) want = Math.atan2(to.x, to.y);
    } else if (m.chasing) want = Math.atan2(player.x - m.pos.x, player.y - m.pos.y);
    else if (m.order) { const f = m.order.face; if (f) want = Math.atan2(f.x - m.pos.x, f.z - m.pos.y); }
    else if (m.here && m.aimAt) want = Math.atan2(m.aimAt.x - m.pos.x, m.aimAt.z - m.pos.y);
    else if (m.act?.face) want = Math.atan2(m.act.face.x - m.pos.x, m.act.face.z - m.pos.y);
    else if (m.here) want = m.slot.ry;
    m.yaw = turn(m.yaw, want, 1 - Math.exp(-9 * dt));
  }

  const eye = new THREE.Vector3();
  /** other: другий гравець у спільній грі; робот зважає на ближчого. */
  function update(dt, time, first, other = null) {
    clock += dt;
    for (const m of [...members]) {
      const player = other && other.distanceToSquared(m.pos) < first.distanceToSquared(m.pos) ? other : first;
      if (m.rig.isDown) { if (!m.wasDown) { dropBeer(m); m.aimAt = null; } m.wasDown = true; m.pos.set(m.rig.root.position.x, m.rig.root.position.z); m.rig.update(dt, time); continue; }
      if (m.wasDown) { // встав там, де впав: шлях треба прокласти наново
        m.wasDown = false; m.pos.set(m.rig.root.position.x, m.rig.root.position.z); m.yaw = m.rig.root.rotation.y;
        release(m); m.here = false; m.chasing = false; m.path = []; m.goal = null; m.aim = null;
      }
      if (m.asleep) {
        const seat = m.here && m.slot?.seatY ? m.slot.seatY : 0; m.rig.setPose('sleep', { seatY: seat, busy: false }); m.rig.lookAt(null); m.rig.update(dt, time); continue;
      }
            m.stay += dt; decide(m, player); step(m, dt, player);
      const { rig } = m, near = m.pos.distanceTo(player) < 2.6;
      rig.root.position.set(m.pos.x, m.here && m.slot?.step ? m.slot.step.h * m.slot.step.k ** 3 : 0, m.pos.y); rig.root.rotation.y = m.yaw;
      const arrived = m.here && !m.path.length;
      const pose = m.path.length ? 'walk' : m.order ? (m.order.pose ?? 'stand') : arrived && clock < cheerUntil ? 'wave' : !arrived ? 'stand' : m.slot.kind === 'guard' ? (m.aimAt ? 'aim' : 'stand') : m.act?.pose ?? (m.beer ? 'drink' : m.slot.pose);
      // Перекур: на стоячих місцях тераси. Удар збиває з ніг, і робот кидає курити.
      if (m.goal !== m.lastGoal) { m.lastGoal = m.goal; m.smoker = m.goal?.act === 'smoke'; } // після удару цигарка летить, і знову він за неї не береться
      if (rig.isDown || alarm || rebels) m.smoker = false;
      const act = m.smoker && arrived && !m.beer && !m.order && !m.work ? 'smoke' : pose;
      m.smoking = act === 'smoke'; m.pee = arrived && m.slot.sex && !rig.isDown ? (m.pee ?? 0) + dt : 0; m.peeing = m.slot?.bowl && m.pee > 1.1 && m.pee < 9 ? m.slot.bowl : null;
      rig.setPose(act, { seatY: arrived && (SEATED.has(pose) || m.beer) ? m.slot.seatY ?? 0 : 0, busy: m.typing !== false, gesture: m.order?.gesture, at: m.aimAt ?? null });
      rig.setMood(m.order?.mood ?? m.act?.mood ?? null);
      const speaker = m.aimAt ?? m.order?.look ?? m.act?.face ?? null;
      rig.lookAt(speaker ? eye.set(speaker.x, speaker.y ?? 1.2, speaker.z) : m.chasing || (near && !m.order && !['type', 'read', 'peek', 'draw'].includes(pose)) ? eye.set(player.x, 1.55, player.y) : null);
      rig.update(dt, time);
    }
  }

  // Удар по найближчому до батога роботу. Повертає точку влучання або null.
  function strike({ points, dir, kind }) {
    let best = null, bestD = .55;
    for (const m of members) for (const p of points) {
      const c = m.rig.root.position; const d = Math.hypot(p.x - c.x, p.z - c.z);
      if (p.y < 1.95 && d < bestD) { bestD = d; best = { m, p }; }
    }
    if (!best) return null;
    blow(best.m, best.p, dir, kind); return { point: best.p, member: best.m };
  }
  function blow(m, p, dir, kind) {
    if (!m.rig.isDown) { release(m); m.here = false; m.path = []; }
    // Ляпас іде справа наліво, батіг штовхає від гравця.
    const push = kind === 'slap' ? new THREE.Vector3(dir.z, 0, -dir.x).multiplyScalar(3.4).addScaledVector(dir, 1.6).setY(1.2) : dir.clone().multiplyScalar(4.5).setY(2);
    m.rig.hit(p.clone(), push);
  }

  function setAlarm(on) {
    if (on === alarm || (on && (asleep || rebels))) return; alarm = on; if (!on) cheerUntil = clock + 3.5;
    for (const m of members) { m.aimAt = null; m.goal = null; m.stay = 0; if (on) dropBeer(m); else if (m.slot?.kind === 'guard') m.rig.cheer(6); m.rig.arm(on); }
  }
  function setRebels(on) { if (on === rebels) return; if (on) { setAsleep(false); setAlarm(false); for (const m of members) dropBeer(m); } rebels = on; if (!on) for (const m of members) direct(m, null); }
  const guards = () => members.filter((m) => alarm && m.slot?.kind === 'guard' && !m.rig.isDown).map((m) => (m.guard ??= { rig: m.rig, pos: m.pos, get ready() { return m.here && !m.path.length; }, aim(p) { m.aimAt = p ? (m.aimAt ?? new THREE.Vector3()).copy(p) : null; } }));
  /** Гравець узяв робота в руки. */
  function lift(m) { direct(m, null); release(m); m.here = false; m.path = []; }
  function knock(m, point, velocity) { lift(m); m.rig.hit(point.clone(), velocity.clone().multiplyScalar(.6).setY(1.2)); }

  /** Робот приходить в офіс: at = звідки (ліфт), seat = номер столу. sit одразу садить на місце. */
  function join(i, { at, seat = -1, duty = null, sit = false }) {
    const m = fresh(rigs[i], i); m.seat = seat; m.duty = duty; m.rig.root.visible = true; m.pos.set(at.x, at.z); m.yaw = Math.PI; m.rig.root.position.set(at.x, 0, at.z); members.push(m);
    if (sit && duty) { const s = claim(m, duty.kind); if (s) { place(m, s); m.goal = duty; } } return m;
  }
  function part(m) { direct(m, null); dropBeer(m); release(m); m.rig.setLabel(null); m.rig.setMood(null); m.rig.root.visible = false; m.rig.root.position.set(0, -50, 0); const k = members.indexOf(m); if (k >= 0) members.splice(k, 1); }
  return { update, strike, blow, members, direct, free, setAsleep, setRebels, setAlarm, guards, lift, knock, join, part, seat(m) { const s = m.duty && claim(m, m.duty.kind, m.duty.act === 'smoke'); if (s) { m.path = []; place(m, s); m.goal = m.duty; } }, get fridgeOpen() { return members.some((m) => m.errand === 'fridge' && m.here && m.fridgeAt && clock - m.fridgeAt < 1.9); } };
}
