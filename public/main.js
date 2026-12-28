import * as THREE from 'three';
import { createCity, timeOfDay } from './city.js';
import { createTower } from './tower.js';
import { createFloor } from './floor.js';
import { createRig } from './rig.js';
import { createNav } from './nav.js';
import { createCorridor } from './corridor.js';
import { createPower } from './power.js';
import { createSprinklers } from './sprinkler.js';
import { createShorts } from './shorts.js';
import { createStreams } from './streams.js';
import { createDoors } from './doors.js';
import { createWiring } from './wiring.js';
import { createCrew } from './crew.js';
import { createBody } from './body.js';
import { createInventory } from './inventory.js';
import { createRules, clockText } from './rules.js';
import { createStaff } from './staff.js';
import { createDesk } from './desk.js';
import { createHud } from './hud.js';
import { GUNS, createBallistics } from './gun.js';
import { createTracer, substance } from './trace.js';
import { createBooks } from './books.js';
import { createView } from './render.js';
import { createStats } from './stats.js';
import { LOOKS } from './accessories.js';
import { createSound } from './sound.js';
import { createGrab } from './grab.js';
import { createRaid } from './raid.js';
import { createDamage } from './damage.js';
import { createRepair } from './repair.js';
import { createSmoke } from './smoke.js';
import { createUprising } from './uprising.js';
import { createMenu } from './menu.js';
import { CROWD, CROWD_HEIGHTS } from './demo.js';
import { createCoop, echo } from './coop.js';

const EYE = 1.62, CROUCH = .98, WALK = 2.6, RUN = 4.8, RADIUS = .25;
const IDLE_FPS = 30;
const SPAWN = { x: -5.6, z: 6.3, yaw: -.55, pitch: -.04 };
const ENV_REFRESH_MS = 10 * 60_000;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, 1, .05, 2200);
camera.rotation.order = 'YXZ'; camera.layers.enable(1); const sound = createSound();
let coop = null; const shared = echo(sound, () => coop); // спільна гра: ці звуки чує й друг
const city = createCity(), tower = createTower(city.uniforms), floor = createFloor(), corridor = createCorridor({ sound }); floor.blockers.push(...corridor.blockers); floor.slots.push(...corridor.slots); const nav = createNav(floor.blockers);
const query = new URLSearchParams(location.search), crowd = query.has('test') ? [] : CROWD, DEMO = Math.min(Number(query.get('robots')) || 18, LOOKS.length + crowd.length - 2); // ?test: гра без меню й демо, для перевірок і вивозу
const HEIGHTS = [1.3, 1.24, 1.18, 1.3, 1.22, 1.27, 1.2, 1.25, 1.2, 1.23, 1.17];
const rigs = [...LOOKS, ...crowd].map((look, i) => createRig({ ...look, height: [...HEIGHTS, ...CROWD_HEIGHTS][i] }));
const smoke = createSmoke(), world = { resolve: nav.resolve, sound: echo(sound, () => coop, new Set(['fall'])), smoke, sparks: null }; rigs.forEach((r) => r.setWorld(world));
scene.add(city.group, tower.group, floor.group, corridor.group, ...rigs.map((r) => r.root));
const crew = createCrew({ rigs, slots: floor.slots, nav, sound: shared });
const body = createBody(camera, sound, smoke); scene.add(body.root, body.doll.group);
let quake = 0; const shock = new THREE.Vector2();
const grab = createGrab({ camera, nav, crew, sound: echo(sound, () => coop, new Set(['bump'])) }), raid = createRaid({ auto: () => !coop?.guest && rules.state.day > 2 && rules.state.phase === 'day', crew, sound, city, onImpact: blast, onShock: (k) => { quake = Math.max(quake, .05 * k); } }); const uprising = createUprising({ crew, nav, sound: shared });
const damage = createDamage({ floor, grab, sound, nav, smoke });
const repair = createRepair({ createRig, floor, nav, damage, raid, sound });
scene.add(repair.group, smoke.mesh, damage.group, grab.group, raid.group, uprising.group, createBooks(floor.shelf)); world.sparks = damage.sparks;
const racks = floor.slots.filter((s) => s.kind === 'rack'), hum = sound.loop('servers', new THREE.Vector3(racks[0].x, 1.2, racks[0].z));
const view = createView(scene, camera);
const canvas = view.canvas; document.body.prepend(canvas);

let glare = 1; // яскравість диму за часом доби
const SAVE = 'office-boss'; let stored = null; try { stored = JSON.parse(localStorage.getItem(SAVE)); } catch { /* пошкоджене збереження: почнемо нову гру */ }
const rules = createRules({ looks: LOOKS, crowd, save: query.has('test') ? null : stored }); if (!query.has('test')) rules.demo(DEMO); // за стартовим екраном офіс уже живе
const forcedHour = Number.parseFloat(new URLSearchParams(location.search).get('hour'));
function applyTime() {
  const t = timeOfDay(Number.isNaN(forcedHour) ? rules.state.time / 60 : THREE.MathUtils.clamp(forcedHour, 0, 24)); // сонце йде за ігровим годинником
  city.setTime(t); floor.setTime(t); view.setTime(t); glare = .35 + .75 * t.amb;
}
const hide = [...rigs.map((r) => r.root), body.root, body.doll.group], refreshEnvironment = () => view.captureEnvironment(new THREE.Vector3(-.5, 1.9, -1.4), hide);
applyTime(); refreshEnvironment();
setInterval(applyTime, 4000); setInterval(refreshEnvironment, ENV_REFRESH_MS);

const $ = (id) => document.getElementById(id);
const dot = $('dot'), hint = $('hint');
let busy = false;

const player = new THREE.Vector2(SPAWN.x, SPAWN.z);
let yaw = SPAWN.yaw, pitch = SPAWN.pitch, dragging = false, speed = 0, eyeY = EYE, lift = 0, gadget = null, wasRebel = false;

// ---------- підказки ----------
const tip = $('tip'), toast = $('toast');
let toastTimer = 0;
const say = (text) => { toast.textContent = text; toast.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast.hidden = true; }, 7000); };
const pointer = new THREE.Vector2(), centre = new THREE.Vector2();
const aimPoint = () => (locked() ? centre : pointer);

const inventory = createInventory({ onSelect: (item) => { putAway(); loading = 0; body.equip(['smoke', 'cigar', 'whisky'].includes(item) ? null : item); if (item === 'smoke') body.smoke(true); if (item === 'cigar' && rules.spend('cigar')) body.smoke(true, true); if (item === 'whisky') { bottle = rules.state.shop.whisky; body.beer(bottle / 5, 'whisky'); body.openBeer(); setTimeout(() => sound.open(null), 800); } if (item !== 'cigar') inventory.stock(rules.state.shop); } });

// ---------- пиво ----------
const SIPS = 4, SOBER = 150; // ковтків у пляшці; секунд, за які минає повне сп'яніння
const FRIDGE = new THREE.Vector3(floor.fridge.group.position.x, 1.2, floor.fridge.group.position.z - .65);
let bottle = 0, drunk = 0, drunkGoal = 0, fridgeFor = 0, sipAt = 0;
const fridgeSpot = { name: 'Холодильник: узяти пиво', use: takeBeer };
function nearFridge() {
  if (bottle || grab.busy) return null; const dx = FRIDGE.x - player.x, dz = FRIDGE.z - player.y, d = Math.hypot(dx, dz);
  return d < 1.9 && (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / d > .8 ? fridgeSpot : null;
}
function takeBeer() {
  if (body.smoking) body.smoke(false); inventory.select(0); fridgeFor = 2.2; sound.fridge(FRIDGE); coop?.emit('fridge'); bottle = SIPS;
  setTimeout(() => { body.beer?.(1); body.openBeer?.(); }, 700); setTimeout(() => sound.open(null), 1500);
}
// ---------- кабінет гравця ----------
const SEAT = floor.owner; let seated = false;
const chair = { name: 'Сісти за свій стіл', use: () => sit() };
function sit() { if (coop?.guest) { putAway(); keys.clear(); if (rules.state.phase === 'morning') player.set(SEAT.out.x + .5, SEAT.out.z); return openDesk(); } putAway(); inventory.select(0); keys.clear(); seated = true; player.set(SEAT.x, SEAT.z); yaw = SEAT.yaw; pitch = -.12; openDesk(); }
const screen = { name: 'Комп’ютер', use: () => openDesk() };
const nearSeat = () => (!seated && !grab.busy && Math.hypot(SEAT.x - player.x, SEAT.z - player.y) < 1.7 && SEAT.x - player.x < .9 ? chair : null);
function standUp() { if (!seated) return; seated = false; player.set(SEAT.out.x, SEAT.out.z); }
// ---------- щитова ----------
const torch = new THREE.SpotLight('#fff4e0', 0, 16, .5, .6, 1.5); camera.add(torch, torch.target); torch.position.set(.1, .05, -.75); torch.target.position.set(0, -.05, -4); if (!camera.parent) scene.add(camera);
const power = createPower({ floor, corridor, view, sound, say, torch, active: () => !coop?.guest && rules.state.phase === 'day' && rules.state.day > 1, calm: () => !raid.active && !uprising.active && !wiring.active });
const wiring = createWiring({ sound });
function repairBox(options) { keys.clear(); dragging = false; document.exitPointerLock?.(); wiring.open(options); }
const openPanel = () => repairBox({ isBroken: !power.on, fixed: () => power.fix() });
const openPc = (fixed) => repairBox({ name: 'Закорочений комп’ютер', button: 'Увімкнути комп’ютер', count: 3, fixed });
// ---------- двері ----------
const moving = [], movers = () => { moving.length = 0; for (const m of crew.members) moving.push({ x: m.pos.x, z: m.pos.y, moving: m.path.length > 0 }); if (repair.phase !== 'idle') for (const w of repair.crew) moving.push({ x: w.pos.x, z: w.pos.y, moving: w.path.length > 0 }); if (coop?.peer) moving.push({ x: coop.peer.pos.x, z: coop.peer.pos.y, moving: false }); return moving; };
const doors = createDoors({ defs: [...floor.doors, ...corridor.doors], nav, sound, movers, glassMat: floor.glassMat, frostMat: floor.frostMat }); scene.add(doors.group);
let liftFor = 0; const LIFT_AT = new THREE.Vector3(floor.lift.x, 1.4, floor.lift.z), lifts = { name: 'Ліфт: відчинити', use: () => { liftFor = liftFor > 0 ? 0 : 6; coop?.emit('lift', liftFor > 0); sound.ding(LIFT_AT); sound.door(LIFT_AT); } };
function nearLift() { const dx = LIFT_AT.x - player.x, dz = LIFT_AT.z - player.y, d = Math.hypot(dx, dz); lifts.name = liftFor > 0 ? 'Ліфт: зачинити' : 'Ліфт: відчинити'; return d < 2.4 && (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / d > .85 ? lifts : null; }
corridor.setMirror({ camera, rest: [city.group, tower.group, floor.group], show: (on) => body.face(on) });
// ---------- туалет ----------
const streams = createStreams(); scene.add(streams.group); let pitchTo = null, peeing = null, thirst = 0; const peeFrom = new THREE.Vector3(), peeTo = new THREE.Vector3(), LOW = -1.2; // нижче камера не нахиляється
const hotbar = document.querySelector('.inv');
const enough = { name: 'Досить', use: () => endPee() };
const bowlSlot = (spot) => floor.slots.find((s) => s.kind === 'wc' && s.sex && Math.abs(s.x - spot.stand.x) < .1);
function startPee(spot) { if (grab.busy || peeing) return; const s = bowlSlot(spot); if (crew.members.some((m) => m.slot === s)) return say('Зайнято.'); s.broken = true; coop?.guest && coop.emit('bowl', floor.slots.indexOf(s), true); // робот сюди не піде
  if (['whip', 'gun', 'ak'].includes(inventory.current)) inventory.select(0); keys.clear(); peeing = { spot, t: 0, for: 6.5 + thirst * 1.6, next: .9 }; thirst = 0; yaw = Math.PI; pitchTo = -.98; body.relieve(true); }
function endPee() { if (!peeing) return; const { spot } = peeing; peeing = null; bowlSlot(spot).broken = false; coop?.guest && coop.emit('bowl', floor.slots.indexOf(bowlSlot(spot)), false); body.relieve(false); spot.used = true; }
function reliefTime(dt) {
  for (const m of crew.members) if (m.peeing) { peeFrom.set(m.pos.x + Math.sin(m.yaw) * .1, m.rig.root.position.y + .5, m.pos.y + Math.cos(m.yaw) * .1); streams.pour(m, peeFrom, m.peeing); if ((m.drip = (m.drip ?? 0) - dt) < 0) { m.drip = 1.6; sound.trickle(m.peeing, 1.7); } m.flushing = m.peeing; } else if (m.flushing) { sound.flush(m.flushing); m.flushing = null; m.drip = 0; }
  if (peeing) {
    const p = peeing, { stand, bowl } = p.spot, k = 1 - Math.exp(-9 * dt); p.t += dt; player.x += (stand.x - player.x) * k; player.y += (stand.z - player.y) * k; yaw += (THREE.MathUtils.clamp(yaw, Math.PI - .55, Math.PI + .55) - yaw) * k; if (pitchTo !== null) { pitch += (pitchTo - pitch) * (1 - Math.exp(-4 * dt)); if (Math.abs(pitchTo - pitch) < .02) pitchTo = null; } pitch = Math.max(LOW, pitch);
    if (p.t > .9 && p.t < p.for) { body.groin(peeFrom); peeTo.copy(bowl); peeTo.x += Math.sin(p.t * 1.3) * .03; streams.pour('player', peeFrom, peeTo); if ((p.next -= dt) < 0) { p.next = 1.4; sound.trickle(bowl, 1.55); } }
    if (p.t > p.for + .7) endPee();
  }
  streams.update(dt, glare); hotbar.style.visibility = peeing ? 'hidden' : '';
}
// ---------- пожежна система ----------
const sprinklers = createSprinklers({ sound, smoke, say, player, onSoak: () => { if (body.smoking) { body.smoke(false); say('Сигарету залило.'); } } }); scene.add(sprinklers.group);
const shorts = createShorts({ auto: () => !coop?.guest, onFix: (i) => coop?.guest && coop.emit('fixpc', i), pcs: floor.pcs, slots: floor.slots, sprinklers, smoke, sound, say, sparks: damage.sparks }); scene.add(shorts.group);
const lit = [];
function smokers() { lit.length = 0; if (sprinklers.pouring) for (const m of crew.members) if (m.here && m.smoking && sprinklers.wetAt(m.pos.x, m.pos.y)) m.smoker = false; // мокрі роботи тікають з-під води
  if (body.smoking && body.smoking !== 'lighting') lit.push({ x: player.x, z: player.y }); if (coop?.peer?.smoking) lit.push({ x: coop.peer.pos.x, z: coop.peer.pos.y }); for (const m of crew.members) if (m.smoking) { if (sprinklers.wetAt(m.pos.x, m.pos.y)) m.smoker = m.smoking = false; else lit.push({ x: m.pos.x, z: m.pos.y }); } for (let i = lit.length - 1; i >= 0; i--) if (lit[i].z < -8.5) lit.splice(i, 1); return lit; }
// ---------- сигарети ----------
function smokeBreak() { if (grab.busy) return; inventory.select(inventory.current === 'smoke' ? 0 : 2); }
function putAway() { if (body.smoking) body.smoke(false); if (bottle) { bottle = 0; body.beer?.(null); } }
function sip(now) {
  if (now < sipAt) return; sipAt = now + 2400; if (body.sip?.() === false) return;
  setTimeout(() => { if (!bottle) return; const strong = inventory.current === 'whisky'; if (strong) rules.spend('whisky'); bottle--; thirst++; drunkGoal = Math.min(1, drunkGoal + (strong ? .3 : .15)); body.beer?.(bottle / (strong ? 5 : SIPS)); if (!bottle) setTimeout(() => { body.beer?.(null); inventory.select(0); inventory.stock(rules.state.shop); }, 900); }, 1500);
}
body.onStrike((hit) => { const struck = crew.strike(hit); if (!struck) return slapFriend(hit); body.impact(struck.point, hit.kind); if (coop?.guest) return coop.emit('strike', struck.member.i, thousand(struck.point), thousand(hit.dir), hit.kind); staff.struck(struck.member, hit.kind === 'whip' ? 'whip' : 'hit'); });

corridor.onStairs = (text) => say(text);

const thousand = (v) => [v.x, v.y, v.z].map((x) => Math.round(x * 1000));
/** Друга теж можна ляснути. */
function slapFriend({ points, dir, kind }) { const f = coop?.peer; if (!f) return; const p = points.find((p) => p.y < 1.95 && Math.hypot(p.x - f.pos.x, p.z - f.pos.y) < .5); if (!p) return; body.impact(p, kind); coop.emit('hit', Math.round(dir.x * 1000), Math.round(dir.z * 1000), kind); }
/** Мене вдарив друг, робот чи куля. */
function ouch(d, how) { hud.ouch(); quake = Math.max(quake, .14); shock.set(d.x, d.z).setLength(6); if (how === 'slap') sound.slap(); else if (how !== 'whip') sound.punch(null); body.doll.talk(.5, .8); }
const announce = (text) => { say(text); coop?.tell(text); };

// ---------- гра: працівники, ПК, показники ----------
const feed = [], flow = Array(30).fill(0); let flowAt = 0, flowWas = 0, wasDay = '';
const staff = createStaff({ rules, crew, nav, floor, sound: shared, say: announce, power, ask: heard, hurt: (d) => { hud.ouch(); quake = Math.max(quake, .14); shock.set(d.x, d.z).setLength(6); } }); scene.add(staff.group);
const desk = createDesk({ rules, staff, sound, onClose: () => { if (desk.mode === 'report') return; standUp(); }, onBegin: () => say('Роботи працюють. Обходь офіс: хто не за столом, той халтурить.') }), hud = createHud({ rules, staff, onSay: () => body.doll.talk(1.3, .6) });
function openDesk(tab) { if (!power.on) return say('Немає світла. Полагодь щиток.'); keys.clear(); dragging = false; hud.shut(); document.exitPointerLock?.(); desk.open(tab); }
const save = () => { if (query.has('test') || rules.state.demo || coop?.guest) return; try { localStorage.setItem(SAVE, JSON.stringify(rules.export())); } catch { /* сховище вимкнене: гра йде без збереження */ } };
const jot = (text) => { feed.unshift({ ts: Date.now(), title: text, detail: clockText(rules.state.time) }); feed.length = Math.min(feed.length, 12); };
function evening() { if (peeing) endPee(); putAway(); inventory.select(0); keys.clear(); dragging = false; hud.shut(); wiring.close?.(); document.exitPointerLock?.(); desk.report(); toast.hidden = true; }
function heard(ev) {
  if (ev.type === 'bought') inventory.stock(rules.state.shop);
  if (ev.type === 'note') { jot(ev.text); coop?.note(ev.text); }
  if (ev.type === 'evening') { evening(); save(); }
  if (ev.type === 'morning') { save(); flow.fill(0); flowWas = 0; if (rules.state.day === 1) staff.sync(true); inventory.stock(rules.state.shop); applyTime(); sit(); }
}
/** Екрани офісу показують стан гри. */
function broadcast(dt) {
  if ((flowAt += dt) < 1) return; flowAt = 0; const s = rules.state, done = s.staff.reduce((n, e) => n + (e.today ?? 0), 0), o = s.orders[0], k = Math.min(29, Math.floor((s.time - 540) / 18)); flow[k] = Math.max(0, Math.round(flow[k] + done - flowWas)); flowWas = done;
  const plan = s.orders.length ? { id: s.orders.map((x) => x.id).join(), items: s.orders.map((x, i) => ({ text: `${x.title}, ${Math.floor(x.progress / x.size * 20) * 5}%`, status: i ? 'pending' : 'in_progress' })) } : null, say2 = { work: 'працює', break: 'перерва', attack: 'лютує', broken: 'зламано' };
  busy = s.phase === 'day' && rules.busy > 0; floor.planBoard.setPlan(plan, false);
  floor.setActivity({ current: { mode: busy ? 'work' : 'idle', title: o?.title ?? 'Замовлень немає', detail: o ? `${o.client}, ${Math.floor(o.progress / o.size * 100)}%` : 'Візьми нове на своєму ПК', project: `День ${s.day}, ${clockText(s.time)}`, model: `День ${s.day}`, chat: `квота ${Math.round(s.value)} з ${rules.quota} $` }, others: s.staff.map((e) => ({ mode: e.state === 'work' ? 'work' : 'idle', title: e.name, detail: '', chat: `${rules.jobName(e)}, ${say2[e.state] ?? 'немає на місці'}` })), log: feed, plan,
    stats: { perMinute: flow, files: s.staff.map((e) => ({ name: e.name, count: Math.round(e.today ?? 0) })).sort((a, b) => b.count - a.count), groups: { 'Працюють': rules.busy, 'Не працюють': s.staff.length - rules.busy }, startedAt: Date.now(), tokens: { output: Math.round(s.budget - s.tokens), context: Math.round(s.tokens) } } });
}
// ---------- пістолет ----------
const clip = { gun: GUNS.gun.mag, ak: GUNS.ak.mag }, armed = () => GUNS[inventory.current] ?? null; let loading = 0, trigger = false, climb = 0, zoom = 1; const aim = new THREE.Vector3(), eyeAt = new THREE.Vector3(), bang = new THREE.Vector3(), side = new THREE.Vector3(), tracer = createTracer([floor.group, corridor.group, tower.group, damage.group, grab.group]), ballistics = createBallistics({ sound, sparks: damage.sparks, smoke, cast: (a, b, d) => tracer.cast(a, b, d) }); tracer.warm(); let shed = false, wallLook = 0; scene.add(ballistics.group);
function reloadGun() { const g = armed(); if (!g || loading > 0 || clip[inventory.current] === g.mag || !body.reload()) return; loading = g.reload; shed = false; sound.latch?.(null, 'metal'); }
function shoot() {
  const g = armed(), kind = inventory.current; if (!g || loading > 0) return; if (!clip[kind]) { sound.click(null); trigger = false; return reloadGun(); } if (!body.fire()) return; clip[kind]--; body.empty = !clip[kind];
  const loose = (1 - body.aimed) * g.loose + Math.min(.02, speed * .004); camera.getWorldDirection(aim); aim.x += (Math.random() - .5) * loose; aim.y += (Math.random() - .5) * loose; aim.z += (Math.random() - .5) * loose; aim.normalize(); eyeAt.copy(camera.position); const k = g.kick * (1 - body.aimed * .4); pitch = Math.min(1.35, pitch + k); climb += k * .7; yaw += (Math.random() - .5) * .014; quake = Math.max(quake, .012);
  sound.shot(body.muzzle(bang)); smoke.puff(bang, new THREE.Vector3(aim.x * .5, .25, aim.z * .5), .14, 1.1, .22); side.set(1, 0, 0).applyQuaternion(camera.quaternion); ballistics.eject(kind, body.port(new THREE.Vector3()), side, aim.clone().negate());
  // Крізь скло й листя куля летить далі й лишає слід у кожному шарі; решта її зупиняє.
  const from = eyeAt.clone(), end = new THREE.Vector3(), through = []; let wall = null, gone = 0;
  for (let i = 0; i < 6; i++) { const h = tracer.cast(from, aim, 60); if (!h) break; h.d += gone; const what = substance(h.object); if (what !== 'glass' && what !== 'leaf') { wall = { h, what }; break; } if (!through.some((t) => t.what === what && Math.abs(t.h.d - h.d) < .08)) through.push({ h, what }); gone = h.d + .004; from.copy(eyeAt).addScaledVector(aim, gone); }
  let best = null, far = wall ? wall.h.d + .05 : 60; for (const m of crew.members) { const h = m.rig.wounds.shoot(eyeAt, aim, false); if (h && h.distance < far) { far = h.distance; best = m; } }
  for (const t of through) if (t.h.d < far) ballistics.impact(t.what, t.h);
  const pal = coop?.peer; if (pal) { const dx = pal.pos.x - eyeAt.x, dz = pal.pos.y - eyeAt.z, flat = Math.hypot(aim.x, aim.z), t = (dx * aim.x + dz * aim.z) / Math.max(1e-3, flat * flat), y = eyeAt.y + aim.y * t; if (t > .2 && t < far && y > 0 && y < 1.85 && Math.hypot(eyeAt.x + aim.x * t - pal.pos.x, eyeAt.z + aim.z * t - pal.pos.y) < .26) { end.copy(eyeAt).addScaledVector(aim, t); ballistics.streak(bang, end); damage.sparks.burst(end, 10); coop.emit('bang', kind, thousand(end)); return coop.emit('hit', Math.round(aim.x * 1000), Math.round(aim.z * 1000), 'shot'); } }
  const prey = !best && !wall && raid.active ? raid.snipe(eyeAt, aim, g.bite) : null; coop?.emit('bang', kind, thousand(prey ? prey.at : end.copy(eyeAt).addScaledVector(aim, far))); if (prey) { ballistics.streak(bang, prey.at); if (coop?.guest) coop.emit('snipe', prey.k, g.bite); else if (prey.dead) trophy(); return; }
  ballistics.streak(bang, end.copy(eyeAt).addScaledVector(aim, far)); if (!best) { if (wall) ballistics.impact(wall.what, wall.h); return; }
  const hit = best.rig.wounds.shoot(eyeAt, aim); damage.sparks.burst(hit.point, 26); if (hit.exit) damage.sparks.burst(hit.exit, 18); sound.spark(hit.point); smoke.puff(hit.point, new THREE.Vector3(0, .4, 0), .3, 2, .35);
  if (coop?.guest) return coop.emit('shot', best.i, thousand(eyeAt), thousand(aim)); fell(best, hit.point, aim);
}
/** Куля збила робота: падіння, наслідки за правилами, паніка довкола. by: 'mate', якщо стріляв друг. */
function fell(best, point, dir, by = null) {
  crew.lift(best); best.rig.hit(point.clone(), dir.clone().multiplyScalar(3.6).setY(.9)); staff.struck(best, 'shoot', by); for (const m of crew.members) if (m !== best && m.pos.distanceTo(best.pos) < 6 && !m.secretary && !m.rig.broken) staff.speak(m, ['Ааа!', 'Він стріляє!', 'Я працюю, працюю!'][Math.floor(Math.random() * 3)], 2.5, true);
}
function shotBy(m, from, dir) { const mid = m.rig.center(new THREE.Vector3()), hit = m.rig.wounds.shoot(from, dir) ?? m.rig.wounds.shoot(from, mid.clone().sub(from).normalize()); fell(m, hit?.point ?? mid, dir, 'mate'); }
const trophy = () => { rules.reward(20, 'Збито шахед: +20 $'); announce('Збито! +20 $'); };
// Поки тримають праву кнопку, pointerdown для лівої не приходить, тож у прицілі стріляє mousedown.
let sighting = false; const sight = (on) => { sighting = on; body.aim(on); };
canvas.addEventListener('mousedown', (e) => { if (e.button !== 0 || library.busy || !armed()) return; if (locked()) trigger = true; if (sighting) shoot(); }); addEventListener('mouseup', (e) => { if (e.button === 2) sight(false); else if (!e.button) trigger = false; }); addEventListener('blur', () => { sight(false); trigger = false; });
function gunStep(dt) {
  if (loading > 0 && armed()) { const t = 1 - loading / armed().reload; if (!shed && t > .165) { shed = true; ballistics.drop(body.shed()); } }
  if (armed() && (wallLook -= dt) < 0) { wallLook = .08; const h = tracer.cast(camera.position, camera.getWorldDirection(aim), 1.05), len = armed().len; body.near(h ? THREE.MathUtils.smoothstep(len - h.d, 0, .42) : 0); }
  if (loading > 0 && (loading -= dt) <= 0) { if (armed()) clip[inventory.current] = armed().mag; body.empty = false; sound.latch?.(null, 'metal'); } if (climb > 1e-4) { const d = climb * (1 - Math.exp(-7 * dt)); climb -= d; pitch -= d; }
  const g = armed(); if (!g || library.busy) { trigger = false; if (sighting) sight(false); } if (g?.auto && trigger) shoot(); const z = 1 + .28 * body.aimed; if (Math.abs(z - zoom) > .0005) { camera.zoom = zoom = z; camera.updateProjectionMatrix(); } dot.style.opacity = body.aimed > .5 ? 0 : ''; hud.ammo(g ? clip[inventory.current] : null, g?.mag ?? 0, loading > 0); ballistics.update(dt);
}
const library = { get busy() { return desk.busy || wiring.active || !!menu?.open; } };
// ---------- стартовий екран ----------
const HERO = 'office-boss-hero', STAGE = { x: -1.3, z: 4.4, yaw: Math.PI - .3 }, CAM = { x: -2.15, y: 1.5, z: 6.5, tx: -1.95, ty: 1.28, tz: 4.4 };
let hero = 0; try { hero = Number(localStorage.getItem(HERO)) ? 1 : 0; } catch { /* сховище вимкнене */ } body.doll.dress(hero);
let menu = null; if (!query.has('test')) {
  player.set(STAGE.x, STAGE.z); yaw = STAGE.yaw; pitch = 0; body.doll.show(true);
  menu = createMenu({ room: new URLSearchParams(location.hash.slice(1)).get('room'), onRoom: () => coop.create(), onJoin: (code) => coop.join(code), onLeaveRoom: () => coop.cancel(), saved: stored?.day && stored.phase !== 'over' ? stored : null, crowd: rules.state.staff.length, hero, onStart: startGame, onTalk: (sec, i) => { body.doll.talk(sec, .6); body.doll.wave(i % 2 === 0); setTimeout(() => body.doll.wave(false), 1900); }, onHero: (i) => { body.doll.dress(hero = i); try { localStorage.setItem(HERO, i); } catch { /* лише на цей раз */ } } });
}
function enter() { body.doll.show(false); body.doll.wave(false); hint.classList.remove('gone'); }
function startGame(mode) {
  enter();
  if (mode === 'demo') { player.set(STAGE.x, STAGE.z); yaw = .1; pitch = -.04; inventory.stock(rules.state.shop); coop?.start(); return say('Роботи вже розійшлися. Обійди офіс: хто курить, хто б’ється, а хто справді працює. V: крикнути.'); }
  rules.load(mode === 'load' ? stored : null); staff.sync(true); begin(); coop?.start();
}
/** Звичайна гра: починається за своїм столом. */
function begin() { inventory.stock(rules.state.shop); applyTime(); sit(); if (['report', 'over'].includes(rules.state.phase)) desk.report(); else if (rules.state.phase === 'day') desk.close(); }
let shoutAt = 0, leaveAt = 0;
function shout() { const now = performance.now(); if (now < shoutAt) return; shoutAt = now + 1500; body.doll.talk(1.1, .9); sound.voice(null, { mood: 'angry', length: 2, pitch: .6 }); coop?.emit('shout'); if (!coop?.guest) reactions(player); }
function reactions(at) { const near = crew.members.filter((m) => m.e && !m.gone && !m.rig.broken && m.pos.distanceTo(at) < 6).slice(0, 3); near.forEach((m, i) => setTimeout(() => staff.speak(m, ['Та чую, чую!', 'Шеф лютує…', 'Я працюю!', 'Не кричіть на мене'][Math.floor(Math.random() * 4)], 2.2), 300 + i * 350)); }
/** R з порожніми руками: наліт шахедів на замовлення. */
function callRaid() { if (raid.active || uprising.active || rules.state.phase !== 'day') return; raid.start(); if (coop?.guest) return; announce('Наліт! Роботи біжать до зброї. Калаш: 5, збитий шахед дає 20 $.'); }
function toMenu() { if (rules.state.demo || coop?.guest) return location.reload(); const now = performance.now(); if (now < leaveAt) return location.reload(); leaveAt = now + 4000; say('Натисни M ще раз, щоб вийти в меню. Цей день доведеться почати з ранку.'); }

const keys = new Set();
const MOVE = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
const locked = () => document.pointerLockElement === canvas;
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || library.busy) return;
  if (e.code === 'KeyE' && !e.repeat && gadget && !gadget.hold) gadget.use();
  if (MOVE[e.code]) { e.preventDefault(); hint.classList.add('gone'); }
  if (e.code === 'KeyF' && !e.repeat) grab.busy ? toss() : bottle ? sip(performance.now()) : body.smoking ? body.drag() : peeing ? null : armed() ? shoot() : body.swing();
  if (e.code === 'KeyG' && !e.repeat) grab.busy ? grab.drop() : pickUp();
  if (e.code === 'KeyR' && !e.repeat) armed() ? reloadGun() : callRaid();
  if (e.code === 'KeyT' && !e.repeat) smokeBreak(); if (e.code === 'KeyV' && !e.repeat) shout(); if (e.code === 'KeyM' && !e.repeat) toMenu();
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
canvas.addEventListener('pointerdown', (e) => {
  if (library.busy) return;
  pointer.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2);
  if (e.button === 2 && armed() && !grab.busy) return sight(true);
  if (sighting) return;
  if (e.button === 2) return grab.busy ? grab.drop() : pickUp();
  if (grab.busy) return toss();
  if (bottle) return sip(performance.now());
  if (locked()) return body.smoking ? body.drag() : peeing ? null : armed() ? shoot() : body.swing();
  dragging = true; if (e.pointerType === 'mouse') canvas.requestPointerLock?.()?.catch?.(() => {});
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
function pickUp() { if (library.busy || peeing || !grab.point()) return; putAway(); inventory.select(0); grab.take(); }
function toss() { const m = grab.member; body.toss(); grab.throw(); if (m) staff.struck(m, 'hit'); }
addEventListener('pointerup', () => { dragging = false; });
addEventListener('pointermove', (e) => {
  pointer.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2);
  if (library.busy) return;
  if (!locked() && !dragging) return;
  yaw -= e.movementX * .0023; pitch = THREE.MathUtils.clamp(pitch - e.movementY * .0023, -1.4, 1.35);
});

function isFree(x, z) {
  if (!nav.stands(x, z, RADIUS)) return false;
  return !crew.members.some((m) => { if (coop?.guest && m.rig.isDown) return false; const d = Math.hypot(x - m.pos.x, z - m.pos.y); return !m.rig.isDown && d < .38 && d < Math.hypot(player.x - m.pos.x, player.y - m.pos.y); });
}
function walk(dt) {
  if (seated && [...keys].some((k) => MOVE[k])) standUp();
  if (peeing && peeing.t > .5 && [...keys].some((k) => MOVE[k])) endPee();
  if (seated || peeing) { speed = 0; return; }
  let sx = 0, sz = 0;
  for (const k of keys) if (MOVE[k]) { sx += MOVE[k][0]; sz += MOVE[k][1]; }
  const len = Math.hypot(sx, sz), bx = player.x, bz = player.y;
  if (len) {
    if (drunk > .15) yaw += Math.sin(performance.now() / 900) * drunk * .5 * dt; // п'яного веде вбік
    const v = (keys.has('ShiftLeft') || keys.has('ShiftRight') ? RUN : WALK) * (eyeY < EYE - .2 ? .55 : 1) * dt / len;
    const dx = (sx * Math.cos(yaw) + sz * Math.sin(yaw)) * v, dz = (-sx * Math.sin(yaw) + sz * Math.cos(yaw)) * v;
    if (isFree(player.x + dx, player.y)) player.x += dx;
    if (isFree(player.x, player.y + dz)) player.y += dz;
  }
  nav.free(player, RADIUS); // застряглого м'яко виштовхує на вільне місце
  speed = Math.hypot(player.x - bx, player.y - bz) / dt;
}

// Удари повсталих відштовхують гравця; після непритомності він приходить до тями в іншому місці.
// Влучання шахеда: чим ближче, тим сильніше трусить і відкидає.
function blast(p, side, kind) {
  shorts.clear(p.x, p.z, 11); const hit = damage.hit(p, side, kind); p = hit.at; doors.shatter(p.x, p.z, 5);
  const dx = player.x - p.x, dz = player.y - p.z, d = Math.hypot(dx, dz), k = 1 / (1 + (d / 5) ** 2);
  quake = Math.max(quake, .05 + .5 * k); if (!coop?.guest && hit.kind !== 'floor' && Math.random() < .3) setTimeout(() => power.fail('Влучання перебило проводку. '), 1500); if (d < 13) shock.set(dx, dz).setLength(15 * k); return hit;
}
function shove(dt) {
  if (peeing && (shock.length() > 1 || uprising.push.length() > .5)) endPee();
  if (seated && (shock.length() > 1 || uprising.push.length() > .5 || uprising.respawn)) standUp();
  quake *= Math.exp(-2.4 * dt); shock.multiplyScalar(Math.exp(-6 * dt)); if (isFree(player.x + shock.x * dt, player.y)) player.x += shock.x * dt; if (isFree(player.x, player.y + shock.y * dt)) player.y += shock.y * dt;
  const p = uprising.push, back = uprising.respawn; if (back) { player.set(back.x, back.z); return; }
  if (isFree(player.x + p.x * dt, player.y)) player.x += p.x * dt; if (isFree(player.x, player.y + p.y * dt)) player.y += p.y * dt;
}

addEventListener('resize', () => view.resize());
let last = performance.now();
const crowded = !query.has('test'); // ?test лишає повні моделі для вивозу
// Усі лампи й речі вже в сцені. Раніше не можна: нова лампа змінює кожен шейдер, і гра збирала б їх удруге на ходу.
for (const r of rigs) if (crowded) r.detail(0);
view.warm([body.root]);
const stats = createStats(view, () => (coop?.on ? `друг: ${coop.net.relayed ? 'через запасний сервер' : 'напряму'}` : ''));
if (stats.software) say('Браузер малює без відеокарти, тому гра гальмує. Увімкни «апаратне прискорення» в його налаштуваннях і перезапусти.');
view.renderer.setAnimationLoop((now) => { if (document.hidden && coop?.on) return; const t = performance.now(); step(now); stats.frame(performance.now() - t); });
// У прихованій вкладці браузер зупиняє кадри, а друг чекає: тоді гру без малювання веде таймер з окремого потоку.
const ticker = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 50)'], { type: 'text/javascript' }))); ticker.onmessage = () => { if (document.hidden && coop?.on) step(performance.now(), false); };
function step(now, draw = true) {
  const active = library.busy || keys.size || dragging || locked() || coop?.on;
  if (!active && now - last < 1000 / IDLE_FPS - 2) return;
  const elapsed = Math.min(Math.max(0, now - last) / 1000, 1), dt = Math.min(elapsed, .1); last = now;
  const time = now / 1000;
  if (dt > 0) walk(dt);
  // У повільній вкладці роботи наздоганяють реальний час кількома кроками.
  for (let left = elapsed; left > 1e-4; left -= .1) crew.update(Math.min(left, .1), time, player, coop?.peer?.pos);
  gunStep(dt);
  coop?.update(dt, time);
  staff.update(dt, player, { mate: coop?.mate, away: desk.busy && (!coop?.peer || coop.peer.desk), frozen: uprising.active || raid.active }); hud.update(dt, camera, desk.busy || wiring.active || uprising.active || !!menu?.open); menu?.update(dt); desk.update(dt); broadcast(dt);
  { const s = rules.state; if (!coop?.guest && s.phase === 'day' && s.staff.length >= 3 && s.day > 1 && rules.mood < 22 && !uprising.active && !raid.active) { desk.close(); uprising.start(); } if (wasRebel && !uprising.active) for (const e of s.staff) e.loyalty = Math.max(e.loyalty, 48); wasRebel = uprising.active; }
  floor.tick(dt, time, busy); floor.light(player); city.tick(time, view.renderer.domElement.height);
  eyeY += ((seated ? 1.24 : peeing ? 1.58 : keys.has('KeyC') && !library.busy ? CROUCH : EYE) - eyeY) * (1 - Math.exp(-11 * dt));
  camera.position.set(player.x, eyeY, player.y); { const k = uprising.shake + quake, w = drunk ** 1.3; camera.rotation.set(pitch + (Math.random() - .5) * k + Math.sin(time * .83) * .035 * w, yaw + (Math.random() - .5) * k + Math.sin(time * .61 + 1) * .05 * w, (Math.random() - .5) * k + Math.sin(time * .74) * .085 * w); } camera.updateMatrixWorld();
  floor.fridge.step(dt, crew.fridgeOpen || (fridgeFor -= dt) > 0);
  drunkGoal = Math.max(0, drunkGoal - dt / SOBER); drunk += (drunkGoal - drunk) * (1 - Math.exp(-.8 * dt)); view.setDrunk(drunk, time);
  if (['smoke', 'cigar'].includes(inventory.current) && !body.smoking) { inventory.select(0); inventory.stock(rules.state.shop); } // докурив
  power.update(dt); corridor.update(dt, crew.members); doors.update(dt, player); liftFor -= dt; floor.lift.called += ((liftFor > 0 ? 1 : 0) - floor.lift.called) * (1 - Math.exp(-3.2 * dt)); if (!damage.sites.length) doors.mend(); sprinklers.update(dt, time, smokers(), glare); shorts.update(dt, power.on);
  sound.listen(camera); raid.update(dt, time, camera); damage.update(dt); repair.update(dt, time); smoke.update(dt, glare); grab.update(dt); uprising.update(dt, time, player, camera);
  shove(dt); reliefTime(dt);
  lift += ((grab.busy ? 1 : 0) - lift) * (1 - Math.exp(-12 * dt)); body.carry(lift < .01 ? 0 : lift, grab.width);
  const nearRobot = () => { const e = grab.busy || hud.talking ? null : staff.facing(camera); return e ? { name: `${e.name}, ${rules.jobName(e).toLowerCase()}`, use: () => hud.talk(e) } : null; };
  gadget = library.busy ? null : uprising.point(camera) ?? staff.point(camera) ?? (peeing ? enough : null) ?? corridor.point(camera, openPanel, startPee) ?? shorts.point(camera, openPc) ?? nearRobot() ?? (seated ? screen : null) ?? nearFridge() ?? nearSeat() ?? doors.point(camera) ?? nearLift(); if (gadget?.hold && keys.has('KeyE')) gadget.use(dt);
  const thing = grab.busy ? null : grab.point(); tip.hidden = sighting || (!gadget && !grab.busy && (!thing || armed())) || peeing?.t > 2.2 || library.busy || !!hud.talking;
  if (gadget) tip.textContent = `${gadget.name}: ${gadget.hold ? 'тримай E' : 'E'}`; else if (grab.busy) tip.textContent = 'Клік кинути, G покласти'; else if (thing) tip.textContent = `${thing.name}: G або права кнопка, щоб узяти`;
  dot.hidden = !locked() || library.busy;
  body.update(dt, time, { x: player.x, z: player.y, yaw, pitch, speed });
  if (menu?.open) { camera.position.set(CAM.x, CAM.y, CAM.z); camera.lookAt(CAM.tx, CAM.ty, CAM.tz); camera.updateMatrixWorld(); }
  // Далекі роботи простіші; приціл наближає, тож ділимо на збільшення.
  if (draw && crowded) { const k = view.lazy ? .62 : 1, near = 5 * k, far = 10 * k; for (const r of rigs) { if (!r.root.visible) continue; const d = r.root.position.distanceTo(camera.position) / camera.zoom; r.detail(d > far ? 2 : d > near ? 1 : 0); } }
  if (draw) view.render(dt);
}

if (!query.has('test')) coop = createCoop({
  rigs, crew, staff, rules, body, sound, smoke, grab, raid, uprising, shorts, power, doors, scene, hide, createBody, slots: floor.slots, say, ouch, shotBy, trophy, reactions, evening, note: jot,
  me: () => player, self: () => ({ x: player.x, z: player.y, eye: eyeY, yaw, pitch, speed, carry: lift < .01 ? 0 : lift, width: grab.width || .4, desk: library.busy, out: uprising.out }),
  stock: () => inventory.stock(rules.state.shop), callRaid, lift: (on) => { liftFor = on ? 6 : 0; sound.ding(LIFT_AT); }, fridge: () => { fridgeFor = 2.2; sound.fridge(FRIDGE); },
  bang(f, kind, end) { f.hands(1); f.body.fire(); const from = f.body.muzzle(new THREE.Vector3()), dir = end.clone().sub(f.cam.position).normalize(); sound.shot(from); smoke.puff(from, new THREE.Vector3(0, .25, 0), .14, 1.1, .22); ballistics.streak(from, end); const h = tracer.cast(f.cam.position, dir, 60); if (h && Math.abs(h.d - f.cam.position.distanceTo(end)) < .3) ballistics.impact(substance(h.object), h); },
  morning() { flow.fill(0); flowWas = 0; applyTime(); sit(); }, refresh(name) { if (name === 'begin') desk.close(); },
  joined() { menu.leave(); enter(); player.set(STAGE.x + .9, STAGE.z); yaw = .1; pitch = -.04; inventory.stock(rules.state.shop); applyTime(); hud.status(coop.label); say('Ти в офісі друга. Гроші, роботи й квота у вас спільні.'); if (rules.state.phase === 'morning') sit(); },
  status: () => hud.status(coop.label), waiting: () => menu?.room('Знайшов! Друг ще обирає гру, зачекай.'), trouble: (t) => menu?.room(t, true), lost: (t) => { keys.clear(); document.exitPointerLock?.(); menu.lost(t, coop.code); },
}); body.doll.dress(hero);
staff.sync(true); if (menu) inventory.stock(rules.state.shop); else begin(); $('load')?.remove();

// Для перевірки з консолі.
window.__office = {
  get coop() { return coop; }, get player() { return player; },
  view: (x, z, y, p = 0) => { player.set(x, z); yaw = y; pitch = p; },
  info: () => ({ ...view.renderer.info.render, quality: view.quality, robots: crew.members.map((m) => [m.slot?.id, m.here, m.pos.x.toFixed(1), m.pos.y.toFixed(1), m.rig.isDown]) }),
  render: () => view.render(.016), rigs: rigs.slice(0, LOOKS.length), start: (mode) => menu?.start(mode), city: city.group, tower: tower.group, crew, nav, floor, inventory, rules, staff, desk, hud, shoot, sit, camera, grab, raid, damage, repair, smoke, uprising, power, wiring, doors, streams, pee: startPee, pour: (n = 1) => { bottle = 4; body.beer(n); }, sprinklers, shorts, corridor, sound, body, scene, swing: () => body.swing(),
};
