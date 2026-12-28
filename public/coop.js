// Спільна гра для двох. Господар рахує правила, роботів і події; гість показує його офіс і надсилає свої дії.
// Другий гравець = друге тіло з body.js, якому замість справжньої камери дано уявну.
import * as THREE from 'three';
import { createNet } from './net.js';

const FRAME = 1 / 15, RELAY_FRAME = 1 / 10, STATE = .5, MAX_EVENTS = 300, JAM = 160_000;
const q = (v) => Math.round((Number.isFinite(v) ? v : 0) * 1000), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const vec = (v) => (v ? [q(v.x), q(v.y ?? 1.2), q(v.z)] : 0), isVec = (a) => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite);
const read = (a, out = new THREE.Vector3()) => (isVec(a) ? out.set(a[0], a[1], a[2]).multiplyScalar(.001) : null);
const near = (from, to, k) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;
/** Чужі рядки потрапляють у розмітку, тому знаки HTML прибираємо. */
const clean = (v, deep = 0) => (typeof v === 'string' ? v.replace(/[<>"`&]/g, '').slice(0, 400) : Array.isArray(v) ? (deep > 7 ? [] : v.slice(0, 200).map((x) => clean(x, deep + 1))) : v && typeof v === 'object' ? (deep > 7 ? {} : Object.fromEntries(Object.entries(v).filter(([k]) => k !== '__proto__').map(([k, x]) => [k, clean(x, deep + 1)]))) : v);

const HEARD = new Set(['punch', 'ding', 'fridge', 'open', 'beep', 'bump', 'cheer', 'latch', 'voice', 'bang', 'glass', 'door', 'reboot', 'fall']), EVERYWHERE = new Set(['ding', 'cheer']);
/** Звук, який у господаря чує й гість. names обмежує перелік. */
export const echo = (sound, coop, names = HEARD) => new Proxy(sound, { get(t, k) { const f = t[k]; if (typeof f !== 'function' || !names.has(k)) return f; return (...a) => { coop()?.heard(k, a); return f.apply(t, a); }; } });
const HAND = ['equip', 'beer', 'openBeer', 'sip', 'smoke', 'drag', 'swing', 'fire', 'reload', 'aim', 'relieve', 'toss'], RULES = { take: 'number', first: 'number', hire: 'number', buy: 'string', begin: 'undefined', next: 'undefined', restart: 'undefined' }, ACTS = new Set(['warn', 'bonus', 'rest', 'fire', 'repair', 'hit']);

export function createCoop(g) {
  const { rigs, crew, staff, rules, body, sound, smoke, grab, raid, uprising, shorts, power, slots, scene } = g;
  let role = null, linked = false, playing = false, code = '', frameAt = 0, stateAt = 0, lastPhase = '', phaseSeen = '', daySeen = 0, shopSeen = '', events = [], leaving = false, peer = null, hold = null, full = false, patched = false;
  const net = createNet({ onOpen: opened, onData: (m) => { try { receive(m); } catch (e) { console.warn('Спільна гра: незрозуміле повідомлення', e); } }, onLost: lost, onGap: () => { if (guest()) net.send({ t: 'gap' }); }, onTrouble: (t) => { if (role === 'guest' && playing) g.lost(t); else g.trouble(t); } });
  const guest = () => role === 'guest', emit = (...e) => { if (linked && playing && events.length < MAX_EVENTS) events.push(e); };

  // ---------- що показує кожен робот ----------
  const caps = new Map(), mark = (c) => { c.dirty = true; };
  for (const r of rigs) {
    const c = { pose: 'stand', seatY: 0, busy: true, at: null, gesture: null, look: null, mood: null, label: null, badge: null, tray: 0, armed: false, beer: false, asleep: false, dirty: true, wounds: 0, broken: false }; caps.set(r, c);
    const wrap = (name, note) => { const f = r[name]; r[name] = (...a) => { note(...a); return f(...a); }; };
    wrap('setPose', (name, o = {}) => { c.pose = name; c.seatY = o.seatY ?? 0; c.busy = o.busy !== false; c.at = o.at ?? null; c.gesture = o.gesture ?? null; }); wrap('lookAt', (p) => { c.look = p ? (c.eye ??= new THREE.Vector3()).copy(p) : null; }); wrap('setMood', (m) => { c.mood = m; });
    wrap('setLabel', (text, sub, urgent) => { if ((c.label?.[0] ?? null) !== (text ?? null)) { c.label = text ? [text, sub ?? '', !!urgent] : null; mark(c); } }); wrap('setBadge', (b) => { c.badge = { ...b }; mark(c); });
    wrap('arm', (on) => { if (c.armed !== on) { c.armed = on; mark(c); } if (on) c.beer = false; }); wrap('setBeer', (on) => { if (c.beer !== on) { c.beer = on; mark(c); } }); wrap('setAsleep', (on) => { if (c.asleep !== on) { c.asleep = on; mark(c); } }); wrap('fire', () => host() && emit('rfire', rigs.indexOf(r))); wrap('cheer', (s) => host() && emit('cheer', rigs.indexOf(r), s));
    const tray = Object.getOwnPropertyDescriptor(r, 'tray').set; Object.defineProperty(r, 'tray', { set(v) { if (c.tray !== v) { c.tray = v; mark(c); } tray(v); } });
  }
  const host = () => role === 'host'; let puffs = 0; { const show = staff.cloud.show; staff.cloud.show = (k) => { puffs = k; show(k); }; }

  // ---------- свої руки ----------
  const mine = { equip: null, beer: null, smoke: null, relieve: false };
  for (const name of HAND) { const f = body[name]; body[name] = (...a) => { const r = f(...a); if (r === false) return r; if (name === 'equip') mine.equip = a[0] ?? null; if (name === 'beer') mine.beer = a[0] === null || a[0] === undefined ? null : [a[0], a[1] ?? mine.beer?.[1] ?? 'beer']; if (name === 'smoke') mine.smoke = a[0] ? !!a[1] : null; if (name === 'relieve') mine.relieve = !!a[0]; emit('b', name, ...a.map((x) => x ?? null)); return r; }; }
  { const { talk, dress } = body.doll; body.doll.talk = (s, v) => { emit('talk', s, v ?? 1); talk(s, v); }; body.doll.dress = (i) => { emit('dress', i); dress(i); }; }
  function introduce() { emit('dress', body.doll.look); emit('b', 'equip', mine.equip); if (mine.beer) emit('b', 'beer', ...mine.beer); if (mine.smoke !== null) emit('b', 'smoke', true, mine.smoke); if (mine.relieve) emit('b', 'relieve', true); }

  // ---------- друг у кімнаті ----------
  function makePeer() {
    if (peer) { peer.show(true); return; }
    const cam = new THREE.PerspectiveCamera(70, 1, .05, 100), pos = new THREE.Vector2(-1.3, 4.4), at = new THREE.Vector3(); cam.rotation.order = 'YXZ';
    // Звуки рук друга лунають від нього, а не в моїй голові.
    const voice = new Proxy(sound, { get(t, k) { const f = t[k]; if (typeof f !== 'function') return f; return (...a) => { at.set(pos.x, 1.4, pos.y); if (a[0] === null) return f(at, ...a.slice(1)); if (a[0]?.isVector3 || g.me().distanceTo(pos) < 5) return f(...a); return undefined; }; } });
    const b = createPeerBody(cam, voice), goal = { x: pos.x, z: pos.y, eye: 1.62, yaw: 0, pitch: 0, speed: 0, carry: 0, width: .4 }; let hang = 1, handsUntil = 0, clock = 0, carry = 0;
    peer = {
      body: b, pos, cam, goal, desk: false, out: false, get smoking() { return b.smoking && b.smoking !== 'lighting'; }, hands(sec) { handsUntil = clock + sec; },
      show(on) { b.root.visible = b.doll.group.visible = on; b.doll.show(on); },
      update(dt, time) {
        clock += dt; const k = 1 - Math.exp(-13 * dt); if (Math.hypot(goal.x - pos.x, goal.z - pos.y) > 3) pos.set(goal.x, goal.z); pos.x += (goal.x - pos.x) * k; pos.y += (goal.z - pos.y) * k; cam.rotation.y = near(cam.rotation.y, goal.yaw, k); cam.rotation.x += (goal.pitch - cam.rotation.x) * k; cam.position.set(pos.x, cam.position.y + (goal.eye - cam.position.y) * k, pos.y); cam.updateMatrixWorld();
        carry += (goal.carry - carry) * k; b.carry(carry < .02 ? 0 : carry, goal.width); const free = !b.smoking && !this.item && !this.drink && !this.pee && carry < .02 && clock > handsUntil; hang += ((free ? 1 : 0) - hang) * (1 - Math.exp(-9 * dt)); b.doll.hang(hang < .01 ? 0 : hang);
        b.update(dt, time, { x: pos.x, z: pos.y, yaw: cam.rotation.y, pitch: clamp(cam.rotation.x, -.7, .7), speed: goal.speed });
      },
    }; peer.show(true);
  }
  function createPeerBody(cam, voice) { const b = g.createBody(cam, voice, smoke); scene.add(b.root, b.doll.group); g.hide.push(b.root, b.doll.group); return b; }
  const staffMate = { get pos() { return peer.pos; }, hurt: (d) => emit('ouch', q(d.x), q(d.z)) }, riotMate = { get pos() { return peer.pos; }, get out() { return peer.out || !linked; }, hurt: (x, z) => emit('maul', q(x), q(z)) };

  // ---------- з'єднання ----------
  function opened() { linked = true; full = true; if (host()) { g.status(); if (playing) welcome(); else net.send({ t: 'wait' }); } else net.send({ t: 'hi', v: 1 }); }
  function welcome() {
    if (!linked) return; events = []; net.send({ t: 'w', v: 1, s: rules.export() }); makePeer(); uprising.mate = riotMate; full = true; for (const c of caps.values()) c.dirty = true; for (const o of grab.props) o.sent = ''; introduce(); lastPhase = rules.state.phase; g.say('Друг зайшов у гру'); g.status();
  }
  function lost() {
    linked = false; events = []; const was = playing; if (host()) { release(); uprising.mate = null; peer?.show(false); for (const s of slots) if (s.taken) s.taken = s.broken = false; if (was) g.say('Друг вийшов. Кімната відкрита, він може зайти знову за тим самим кодом.'); g.status(); } else if (was && !leaving && code) { g.say('Зв’язок обірвався, повертаюся до друга…'); net.join(code); } else g.lost('Друг закрив гру.');
  }
  function release() { if (hold) { const m = hold.m; hold = null; if (m.rig.isDown) m.rig.letGo(new THREE.Vector3()); } for (const o of grab.props) if (o.taken) { o.taken = false; o.goal = null; o.sleep = false; } }

  // ---------- господар → гість ----------
  const slotNo = (s) => (s ? slots.indexOf(s) : -1);
  function frame() {
    const m = crew.members.map((x) => { const r = x.rig, c = caps.get(r), p = r.root.position, down = r.isDown; return [x.i, x.secretary ? 0 : x.e?.id ?? -1, q(p.x), q(p.y), q(p.z), q(r.root.rotation.y), c.pose, q(c.seatY), (c.busy ? 1 : 0) | (x.here ? 2 : 0) | (x.path.length ? 4 : 0) | (x.smoking ? 8 : 0), slotNo(x.slot), vec(c.at), vec(c.look), c.mood ?? 0, c.gesture ?? 0, down ? r.dump() : 0, vec(x.peeing)]; });
    const a = []; for (const x of crew.members) { const c = caps.get(x.rig), n = x.rig.wounds.data; if (full || c.dirty || c.wounds !== n.length || c.broken !== !!x.rig.broken) { c.dirty = false; c.wounds = n.length; c.broken = !!x.rig.broken; a.push([x.i, c.label ?? 0, c.badge ?? 0, c.tray, c.armed, c.beer, c.asleep, c.broken, n]); } }
    const things = []; grab.props.forEach((o, i) => { const mineNow = grab.prop === o, l = [i, ...vec(o.pos), ...['x', 'y', 'z', 'w'].map((k) => q(o.mesh.quaternion[k])), mineNow ? 1 : 0], s = l.join(); if (s !== o.sent) { o.sent = s; things.push(l); } });
    full = false; const cp = staff.cloud.group.position; return { t: 'f', p: self(), e: events.splice(0), m, a, g: things, c: puffs ? [q(cp.x), q(cp.z), q(puffs)] : 0, r: raid.snapshot(), u: uprising.snapshot(), w: [power.on, shorts.ids, staff.errand?.phase === 'wobble', crew.fridgeOpen] };
  }
  function self() { const s = g.self(); return [q(s.x), q(s.z), q(s.eye), q(s.yaw), q(s.pitch), q(s.speed), q(s.carry), q(s.width), (s.desk ? 1 : 0) | (s.out ? 2 : 0)]; }
  function pose(p) { if (!peer || !Array.isArray(p) || !p.every(Number.isFinite)) return; const o = peer.goal; [o.x, o.z, o.eye, o.yaw, o.pitch, o.speed, o.carry, o.width] = p.map((v) => v / 1000); peer.desk = !!(p[8] & 1); peer.out = !!(p[8] & 2); }

  // ---------- гість повторює офіс господаря ----------
  const want = new Map(), v1 = new THREE.Vector3();
  function apply(f) {
    if (f.m) { staff.mirror(f.m.map((x) => [x[0], x[1]]).filter(([i]) => rigs[i])); for (const x of f.m) want.set(x[0], x); }
    for (const [i, label, badge, tray, armed, beer, asleep, broken, wounds] of f.a ?? []) { const r = rigs[i]; if (!r) continue; label ? r.setLabel(clean(label[0]), clean(label[1]), !!label[2]) : r.setLabel(null); if (badge) r.setBadge(clean(badge)); r.tray = Number(tray) || 0; r.setAsleep(!!asleep); r.arm(!!armed); if (!armed) r.setBeer(!!beer); if (!!r.broken !== !!broken) r.broken = !!broken; if (Array.isArray(wounds) && wounds.length !== r.wounds.data.length) r.wounds.load(wounds); }
    for (const [i, x, y, z, a, b, c, w, held] of f.g ?? []) { const o = grab.props[i]; if (!o || ![x, y, z, a, b, c, w].every(Number.isFinite)) continue; (o.goal ??= { pos: new THREE.Vector3(), q: new THREE.Quaternion() }).pos.set(x, y, z).multiplyScalar(.001); o.goal.q.set(a, b, c, w).normalize(); o.taken = !!held; }
    if (f.c) staff.cloud.group.position.set(f.c[0] / 1000, 0, f.c[1] / 1000); staff.cloud.show(f.c ? clamp(f.c[2] / 1000, 0, 2) : 0); raid.follow(f.r ?? null); if (f.u) uprising.follow(f.u);
    if (f.w) { const [on, pcs, wobble, fridge] = f.w; if (on !== power.on) on ? native.fix() : native.fail(); if (Array.isArray(pcs) && pcs.join() !== shorts.ids.join()) shorts.set(pcs); staff.wobbling = wobble ? cup : null; fridgeOpen = !!fridge; }
  }
  const cup = { name: 'Притримати каву', use: () => emit('cup') }; let fridgeOpen = false; const native = {};
  function puppets(dt, time) {
    const k = 1 - Math.exp(-12 * dt); for (const m of [...crew.members]) {
      const x = want.get(m.i); if (!x) continue; const r = m.rig, root = r.root, [, , px, py, pz, yaw, name, seat, flags, slot, at, look, mood, gesture, bones, pee] = x; if (![px, py, pz, yaw].every(Number.isFinite)) continue;
      v1.set(px, py, pz).multiplyScalar(.001); if (!m.shown || root.position.distanceTo(v1) > 2.5) { root.position.copy(v1); root.rotation.set(0, yaw / 1000, 0); m.shown = true; } root.position.lerp(v1, k); root.rotation.y = near(root.rotation.y, yaw / 1000, k); m.pos.set(root.position.x, root.position.z); m.yaw = root.rotation.y;
      m.here = !!(flags & 2); m.path = flags & 4 ? [m.pos] : []; m.smoking = !!(flags & 8); m.slot = slots[slot] ?? null; m.peeing = read(pee, m.stream ??= new THREE.Vector3());
      r.force(Array.isArray(bones) ? bones : null); r.setPose(bones ? 'stand' : String(name), { seatY: seat / 1000, busy: !!(flags & 1), at: read(at), gesture: gesture || null }); r.lookAt(read(look)); r.setMood(mood || null); r.update(dt, time);
    }
  }
  function takeState(s) {
    s = clean(s); if (!s?.day || !Array.isArray(s.staff) || !Array.isArray(s.orders) || !Array.isArray(s.candidates) || !Array.isArray(s.offers) || !s.secretary || !s.shop) return; rules.load(s); for (const m of crew.members) if (m.e) m.e = s.staff.find((e) => e.id === m.e.id) ?? m.e;
    const shop = JSON.stringify(s.shop); if (shop !== shopSeen) { shopSeen = shop; g.stock(); } if (s.phase !== phaseSeen || s.day !== daySeen) { const was = phaseSeen; phaseSeen = s.phase; daySeen = s.day; if (s.phase === 'report' || s.phase === 'over') g.evening(); else if (s.phase === 'morning' && was) g.morning(); }
  }
  /** Дії гостя йдуть господареві, а місцеві правила лише показують відповідь одразу. */
  function becomeGuest() {
    if (patched) return; patched = true; const no = () => {}, local = Object.fromEntries(['take', 'first', 'hire', 'buy', 'begin', 'spend', 'clerk'].map((k) => [k, rules[k]]));
    rules.update = no; rules.reward = no; rules.drain = () => []; for (const k of ['take', 'first', 'hire', 'buy', 'begin']) rules[k] = (a) => { const r = local[k](a); if (r !== false) emit('rule', k, a ?? null); return r; }; for (const k of ['next', 'restart']) rules[k] = () => { emit('rule', k, null); return true; };
    rules.spend = (id) => { const r = local.spend(id); if (r) emit('spend', id); return r; }; rules.act = (id, what) => { emit('act', id, what); return { ok: what !== 'repair' || rules.state.money >= rules.repairCost(rules.find(id)), text: '', attack: false }; }; rules.clerk = (what) => { if (what !== 'repair' || rules.state.money < rules.REPAIR) return false; emit('clerk'); return true; };
    staff.act = (e, what) => rules.act(e.id, what); staff.struck = (m, what) => emit('struck', m.i, what); staff.speak = no; staff.update = (dt) => staff.cloud.update(dt); crew.update = puppets; for (const k of ['lift', 'knock', 'direct', 'setAlarm', 'setRebels', 'setAsleep']) crew[k] = no; Object.defineProperty(crew, 'fridgeOpen', { get: () => fridgeOpen });
    rigs.forEach((r, i) => { r.hit = no; r.grab = (p) => { hold = [i, ...vec(p)]; }; r.letGo = (v) => { hold = null; emit('letgo', i, vec(v)); }; });
    grab.puppet(true); grab.onThrow = (o) => { emit('throw', grab.props.indexOf(o), vec(o.pos), ['x', 'y', 'z', 'w'].map((k) => q(o.mesh.quaternion[k])), vec(o.vel), vec(o.spin)); (o.goal ??= { pos: new THREE.Vector3(), q: new THREE.Quaternion() }).pos.copy(o.pos); o.goal.q.copy(o.mesh.quaternion); };
    raid.start = () => emit('raid'); uprising.start = no; uprising.tap = (k, i, dt) => { if (k === 'door') emit('rdoor'); else pulls[i] = (pulls[i] ?? 0) + dt; }; native.fix = power.fix; native.fail = power.fail; power.fix = () => emit('fixpower'); power.fail = no;
  }
  const pulls = [];

  // ---------- повідомлення ----------
  function receive(m) {
    if (m.t === 'full') { net.close(); return g.trouble('У кімнаті вже двоє.'); } if (m.t === 'bye') { leaving = true; net.drop(); leaving = false; return; } if (m.t === 'wait') return g.waiting(); if (m.t === 'hi') { if (m.v !== 1) g.say('У друга інша версія гри: онови сторінку обом.'); return; }
    if (m.t === 'gap') { full = true; for (const o of grab.props) o.sent = ''; return; }
    if (guest()) {
      if (m.t === 'w') { if (m.v !== 1) return g.trouble('У друга інша версія гри. Оновіть сторінку обидва.'); const s = clean(m.s); rules.load({ ...s, staff: [], secretary: { ...s.secretary, broken: false } }); staff.sync(true); staff.mirror([]); becomeGuest(); phaseSeen = ''; shopSeen = ''; events = []; want.clear(); playing = true; takeState(m.s); makePeer(); g.joined(); introduce(); return; }
      if (!playing) return; if (m.t === 's') return takeState(m.s); if (m.t === 'f') { apply(m); pose(m.p); }
    } else { if (!playing || m.t !== 'g') return; pose(m.p); carryRobot(m.h); carryThing(m.o); if (Array.isArray(m.u)) m.u.forEach((dt, i) => dt > 0 && uprising.pull(i, dt)); }
    for (const e of (m.e ?? []).slice(0, MAX_EVENTS)) try { heardEvent(e); } catch (x) { console.warn('Спільна гра: подія', e?.[0], x); }
  }
  function carryRobot(h) {
    if (!Array.isArray(h) || !isVec(h.slice(1))) return; const m = crew.members.find((x) => x.i === h[0]); if (!m || grab.member === m) return; if (hold?.m !== m) { if (hold) release(); hold = { m, at: m.rig.root.position.clone().setY(.8), to: new THREE.Vector3() }; crew.lift(m); } read(h.slice(1), hold.to);
  }
  function carryThing(o) { if (!Array.isArray(o)) return; const p = grab.props[o[0]]; if (!p || grab.prop === p || !isVec(o.slice(1, 4)) || !o.slice(4, 8).every(Number.isFinite)) return; p.taken = true; p.sleep = false; (p.goal ??= { pos: new THREE.Vector3(), q: new THREE.Quaternion() }).pos.copy(read(o.slice(1, 4))); p.goal.q.set(...o.slice(4, 8)).normalize(); }
  const robot = (i) => crew.members.find((m) => m.i === i);
  function heardEvent([k, ...a]) {
    // спільне для обох
    if (k === 'b') { const [name, ...r] = a; if (!peer || !HAND.includes(name)) return; const b = peer.body; if (name === 'equip') peer.item = r[0]; if (name === 'beer') { peer.drink = r[0] !== null; if (r[1] !== 'whisky') r.length = Math.min(1, r.length); } if (name === 'relieve') peer.pee = !!r[0]; if (['swing', 'toss'].includes(name)) peer.hands(name === 'swing' ? .9 : .6); return void b[name](...r); }
    if (k === 'talk') return peer?.body.doll.talk(clamp(a[0], 0, 5), clamp(a[1], 0, 1)); if (k === 'dress') return peer?.body.doll.dress(a[0] ? 1 : 0); if (k === 'bang') { const end = read(a[1]); if (peer && end) g.bang(peer, a[0] === 'ak' ? 'ak' : 'gun', end); return; }
    if (k === 'door') return g.doors.set(a[0], a[1]); if (k === 'lift') return g.lift(!!a[0]); if (k === 'fridge') return g.fridge(); if (k === 'hit') { const d = { x: clamp(a[0] / 1000, -2, 2), z: clamp(a[1] / 1000, -2, 2) }; return g.ouch(d, String(a[2])); } if (k === 'shout') { sound.voice(new THREE.Vector3(peer.pos.x, 1.5, peer.pos.y), { mood: 'angry', length: 2, pitch: .8 }); if (host()) g.reactions(peer.pos); return; }
    if (guest()) {
      if (k === 'snd') { if (HEARD.has(a[0])) sound[a[0]]?.(read(a[1]), ...a.slice(2)); } else if (k === 'say') g.say(String(a[0]).slice(0, 300)); else if (k === 'note') g.note(clean(String(a[0]))); else if (k === 'ouch') g.ouch({ x: a[0] / 1000, z: a[1] / 1000 }, 'punch'); else if (k === 'maul') uprising.struck(a[0] / 1000, a[1] / 1000);
      else if (k === 'rfire') rigs[a[0]]?.fire(); else if (k === 'cheer') rigs[a[0]]?.cheer(clamp(a[1], 0, 10)); else if (k === 'raid') { const at = read(a[1]); if (at) raid.show(a[0], at, isVec(a[2]) ? read(a[2]) : a[2], a[3]); } return;
    }
    // дії гостя в господаря
    if (k === 'rule') { const [name, x] = a; if (!Object.hasOwn(RULES, name) || typeof (x ?? undefined) !== RULES[name] || (name === 'restart' && rules.state.phase !== 'over')) return; rules[name](x ?? undefined); stateAt = 0; g.refresh(name); }
    else if (k === 'spend') { if (['cigar', 'whisky'].includes(a[0])) rules.spend(a[0]); } else if (k === 'act') { const e = rules.find(a[0]); if (e && ACTS.has(a[1])) { staff.act(e, a[1]); stateAt = 0; } } else if (k === 'clerk') { const s = crew.members.find((m) => m.secretary); if (s && rules.clerk('repair')) staff.fix(s); }
    else if (k === 'strike') { const m = robot(a[0]), p = read(a[1]), d = read(a[2]); if (m && p && d) { crew.blow(m, p, d, a[3] === 'slap' ? 'slap' : 'whip'); staff.struck(m, a[3] === 'whip' ? 'whip' : 'hit', 'mate'); } } else if (k === 'struck') { const m = robot(a[0]); if (m) staff.struck(m, 'hit', 'mate'); }
    else if (k === 'shot') { const m = robot(a[0]), p = read(a[1]), d = read(a[2]); if (m && p && d) g.shotBy(m, p, d.normalize()); } else if (k === 'letgo') { const m = robot(a[0]), v = read(a[1]); if (m && hold?.m === m && v) { hold = null; m.rig.letGo(v.clampLength(0, 14)); } }
    else if (k === 'throw') { const o = grab.props[a[0]], p = read(a[1]), v = read(a[3]), w = read(a[4]); if (o && p && v && w && grab.prop !== o) { o.taken = false; o.goal = null; o.pos.copy(p); if (a[2]?.length === 4) o.mesh.quaternion.set(...a[2]).normalize(); o.vel.copy(v.clampLength(0, 16)); o.spin.copy(w.clampLength(0, 14)); o.sleep = false; o.still = 0; o.hit = null; } }
    else if (k === 'snipe') { if (raid.wound(a[0], clamp(Number(a[1]) || 0, 0, 6))) g.trophy(); } else if (k === 'raid') g.callRaid(); else if (k === 'rdoor') uprising.door.toggle(); else if (k === 'fixpower') power.fix(); else if (k === 'fixpc') shorts.fix(a[0]); else if (k === 'cup') staff.save.use(); else if (k === 'bowl') { const s = slots[a[0]]; if (s?.kind === 'wc') s.taken = s.broken = !!a[1]; }
  }

  raid.tap = (k, p, b, c) => { if (host()) emit('raid', k, vec(p), b?.isVector3 ? vec(b) : b, c ?? null); }; g.doors.onUse = (i, on) => emit('door', i, on);
  return {
    get on() { return linked && playing; }, get role() { return role; }, get guest() { return role === 'guest' && patched; }, get code() { return code; }, get peer() { return linked && playing ? peer : null; }, get mate() { return linked && playing && peer && host() ? staffMate : null; }, emit,
    get label() { return !role || !code ? '' : linked ? `Кімната ${code}: друг у грі` : `Кімната ${code}: чекаю друга`; },
    heard(k, a) { if (host() && (a[0]?.isVector3 || (a[0] === null && EVERYWHERE.has(k)))) emit('snd', k, vec(a[0]), ...a.slice(1).filter((x) => typeof x !== 'object' || Object.getPrototypeOf(x ?? {}) === Object.prototype)); }, tell(t) { if (host()) emit('say', t); }, note(t) { if (host()) emit('note', t); },
    async create() { role = 'host'; code = ''; const c = await net.host(); if (!c) role = null; else code = c; return c; }, join(c) { role = 'guest'; code = c; playing = false; net.join(c); }, cancel() { net.close(); role = null; code = ''; linked = false; },
    /** Господар обрав режим: гра почалась, можна впускати друга. */
    start() { if (role !== 'host') return; playing = true; welcome(); g.status(); },
    update(dt, time) {
      if (!peer || !linked || !playing) return; peer.update(dt, time); if (host() && hold) { hold.at.lerp(hold.to, 1 - Math.exp(-14 * dt)); if (!crew.members.includes(hold.m)) hold = null; else hold.m.rig.grab(hold.at); }
      frameAt -= dt; stateAt -= dt; if (host() && (stateAt <= 0 || rules.state.phase !== lastPhase) && net.jam < JAM) { stateAt = STATE; lastPhase = rules.state.phase; net.send({ t: 's', s: rules.export() }); }
      if (frameAt > 0 || net.jam > JAM) return; frameAt = net.relayed ? RELAY_FRAME : FRAME; if (host()) return void net.send(frame()); const o = grab.prop; net.send({ t: 'g', p: self(), e: events.splice(0), h: hold, o: o ? [grab.props.indexOf(o), ...vec(o.pos), ...['x', 'y', 'z', 'w'].map((k) => q(o.mesh.quaternion[k]))] : 0, u: pulls.length ? [0, 1, 2].map((i) => pulls[i] ?? 0) : 0 }); pulls.length = 0;
    },
    get net() { return net; },
  };
}
