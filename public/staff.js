// З'єднує правила гри (rules.js) з роботами в офісі (crew.js): хто куди йде, що видно зовні, як реагує.
import * as THREE from 'three';
import { GUILTY } from './rules.js';
import { createCloud } from './cloud.js';

const rand = (a, b) => a + Math.random() * (b - a), pick = (l) => l[Math.floor(Math.random() * l.length)];
const CHAT = ['Чув новину?', 'Та ти що!', 'А він мені каже…', 'Бла-бла-бла', 'Ха-ха!', 'А на вихідних?', 'Начальство не бачить', 'Уяви собі'], MOVES = ['Камінь', 'Ножиці', 'Папір'];
export const PLACES = { desk: 'за столом', closet: 'підсобка', wc: 'туалет', terrace: 'тераса', sofa: 'диван', coffee: 'кухня', cowork: 'спільний стіл' };
const ATTACK = 3.1, REACH = 1.05, FURY = 26;

export function createStaff({ rules, crew, nav, floor, sound, say, ask, hurt, power }) {
  const group = new THREE.Group(), byId = new Map(), door = { x: floor.lift.x, z: floor.lift.z - 1.2 }, speech = new Map(), v = new THREE.Vector3(), cloud = createCloud({ sound }); group.add(cloud.group);
  let mate = null, wobbling = null, clock = 0, secretary = null, lost = '', errand = null, brawl = null, stainAt = 0;
  const S = () => rules.state, member = (e) => byId.get(e.id), who = (m) => S().staff.find((e) => byId.get(e.id) === m);
  const face = (m) => (m.faceAt ??= new THREE.Vector3()).set(m.pos.x, 1.2, m.pos.y);
  function speak(m, text, sec = 3, urgent = false) { if (m) speech.set(m, { text, until: clock + sec, urgent }); }

  // ---------- хто в офісі ----------
  const seatOf = (e) => e.post ?? 'desk';
  function enter(e, sit) { const m = crew.join(e.look, { at: door, seat: e.seat, duty: { kind: seatOf(e) }, sit }); m.e = e; byId.set(e.id, m); badge(e); wear(e, m); if (e.state === 'broken') drop(m); return m; }
  /** Зламаний лежить там, де впав. */
  function drop(m) { m.duty = null; m.act = null; m.fury = null; if (m.order) crew.direct(m, null); m.rig.broken = true; if (!m.rig.isDown) { crew.lift(m); m.rig.hit(v.set(m.pos.x, .8, m.pos.y).clone(), new THREE.Vector3(rand(-1, 1), .5, rand(-1, 1))); } }
  function wear(e, m) { while (m.rig.wounds.count < Math.min(e.wounds, 4)) { v.set(m.pos.x + rand(-.05, .05), .72 + rand(0, .25), m.pos.y); const a = rand(0, 6.28), d = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)); m.rig.update(.001, clock); if (!m.rig.wounds.shoot(v.clone().addScaledVector(d, -1.5), d)) break; } }
  function sync(sit) { // після завантаження чи нової гри
    for (const m of [...crew.members]) { m.rig.wounds.heal(); m.rig.broken = false; crew.part(m); } byId.clear(); speech.clear(); errand = null; brawl = null; cloud.show(0);
    const s = S().secretary; secretary = crew.join(s.look, { at: door, duty: { kind: 'cowork' }, sit: true }); secretary.secretary = true; secretary.rig.setBadge({ model: s.name.split(' ')[0], kind: 'Секретарка', chat: s.name.split(' ')[1] });
    if (s.broken) drop(secretary); for (const e of S().staff) enter(e, sit);
    if (S().demo) for (const e of S().staff) if (e.state !== 'work') { const m = member(e); assign(e, m); if (e.state === 'hide') crew.seat(m); } // у демо пустощі вже тривають
  }
  function badge(e) { const m = member(e); if (!m) return; const o = S().orders[0], doing = S().phase === 'day' && e.state === 'work' && o ? o.title : e.name.split(' ')[1]; m.rig.setBadge({ model: e.name.split(' ')[0], kind: rules.jobName(e), chat: doing }); }
  /** Іде до ліфта й зникає. */
  function dismiss(m, how) { byId.delete(m.e?.id); m.gone = true; m.duty = null; if (how === 'scrap' || m.rig.broken) { m.rig.broken = true; m.scrapAt = clock + 9; crew.lift(m); m.rig.hit(v.set(m.pos.x, .8, m.pos.y).clone(), new THREE.Vector3(rand(-2, 2), 1.5, rand(-2, 2))); return; } speak(m, how === 'quit' ? 'Я звільняюся!' : pick(['Ну й добре!', 'Ви ще пошкодуєте', 'А премія?']), 5); m.scrapAt = clock + 40; crew.direct(m, { go: new THREE.Vector2(door.x, door.z), speed: 2, pose: 'stand', mood: 'sad' }); }

  // ---------- секретарка ----------
  // Несе пошту від кухні до столу гравця; буває, спотикається, і тоді каву ще можна перехопити.
  const DESK = new THREE.Vector2(floor.owner.out.x + 1.6, floor.owner.out.z - .1);
  function post() { if (errand || !secretary) return; if (S().secretary.broken) return say('Секретарка зламана: пошти немає. Полагодь її.'); const list = rules.mail(); if (!list.length) return; errand = { list, t: 0, phase: 'fetch', trip: Math.random() < .38 ? rand(1.5, 6) : Infinity, walked: 0 }; speak(secretary, 'Несу резюме й каву!', 4); const s = floor.slots.find((o) => o.kind === 'coffee'); go(s.x, s.z - .9, 1.7); }
  const go = (x, z, speed, pose = 'stand', mood = 'happy') => crew.direct(secretary, { go: new THREE.Vector2(x, z), speed, pose, mood });
  function carry(dt) {
    if (!errand) { secretary.rig.tray = 0; return; } const m = secretary, e = errand; m.rig.tray = e.phase === 'carry' ? 1 : e.phase === 'wobble' ? 2 : 0; e.t += dt; if (m.rig.isDown && e.phase !== 'spill') return spill(false);
    if (e.phase === 'fetch' && (e.t > 1 && !m.path.length || e.t > 25)) { e.phase = 'carry'; e.t = 0; go(DESK.x, DESK.y, 1.5); }
    else if (e.phase === 'carry') { if (m.path.length) e.walked += dt * 1.5; if (e.walked > e.trip) { e.phase = 'wobble'; e.t = 0; e.at = m.pos.clone(); crew.direct(m, { go: null, speed: 1, pose: 'stand', mood: 'wow' }); speak(m, 'Ой-ой-ой, кава!', 3.2, true); sound.beep?.(v.set(m.pos.x, 1.2, m.pos.y)); } else if ((e.t > 1 && !m.path.length) || e.t > 45) { rules.deliver(e.list); speak(m, 'Резюме у вас на столі', 4); home(); } }
    else if (e.phase === 'wobble') { m.yaw += Math.sin(clock * 17) * .05; if (e.t > 3.4) spill(true); }
    else if (e.phase === 'spill' && (m.rig.broken || !m.rig.isDown) && e.t > 3) home();
  }
  function home() { errand = null; crew.direct(secretary, null); secretary.duty = { kind: Math.random() < .5 ? 'cowork' : 'coffee' }; }
  const stains = [];
  function spill(slip) {
    const m = secretary, e = errand; e.phase = 'spill'; e.t = 0; rules.deliver(e.list, true); const g = new THREE.Group(), coffee = new THREE.MeshStandardMaterial({ color: '#3b2010', roughness: .12, transparent: true, opacity: .86 });
    for (let i = 0; i < 9; i++) { const r = i ? rand(.03, .13) : .3, a = i * 2.4, d = i ? rand(.2, .5) : 0, c = new THREE.Mesh(new THREE.CircleGeometry(r, 28).rotateX(-Math.PI / 2), coffee); c.position.set(Math.sin(a) * d, .013 + i * .0004, Math.cos(a) * d); c.scale.z = rand(.7, 1.2); c.receiveShadow = true; g.add(c); }
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(.21, .29).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#d9c5a0', roughness: .9, side: THREE.DoubleSide })); paper.position.set(.1, .02, .05); paper.rotation.y = 1; g.add(paper); g.position.set(m.pos.x + Math.sin(m.yaw) * .5, 0, m.pos.y + Math.cos(m.yaw) * .5); group.add(g); stains.push(g); if (stains.length > 5) group.remove(stains.shift());
    speak(m, 'Ой… вибачте!', 5, true); sound.bump?.(v.set(m.pos.x, .1, m.pos.y), 1, 'glass'); if (slip) { crew.lift(m); m.rig.hit(v.set(m.pos.x, .5, m.pos.y).clone(), new THREE.Vector3(Math.sin(m.yaw) * 2, 1, Math.cos(m.yaw) * 2)); }
  }
  const save = { name: 'Притримати каву', use() { if (errand?.phase !== 'wobble') return; errand.phase = 'carry'; errand.trip = Infinity; errand.t = 0; speak(secretary, 'Дякую! Ви мене врятували', 4); go(DESK.x, DESK.y, 1.5); } };

  // ---------- стан працівника → що він робить в офісі ----------
  function assign(e, m) {
    const mate = S().staff.find((x) => x.id === e.mate), b = mate && member(mate); if (m.order && e.state !== 'attack') crew.direct(m, null); m.act = null; m.hurry = e.fear > 45; m.fight = null; if (e.state === 'broken') { drop(m); return badge(e); }
    if (e.state === 'work' || e.state === 'error') { if (m.duty?.kind !== seatOf(e)) m.duty = { kind: seatOf(e) }; if (e.state === 'error') m.act = { pose: 'sit', mood: 'dizzy' }; }
    else if (e.state === 'hide') m.duty = { kind: e.place, act: e.act }; else if (e.state === 'break') { const smoke = ['smoke', 'both'].includes(e.habit) && e.place === 'terrace'; m.duty = { kind: e.place, act: smoke ? 'smoke' : null }; }
    else if (e.state === 'chat' && b) { m.duty = m.duty?.kind === seatOf(e) ? m.duty : { kind: seatOf(e) }; m.act = { pose: 'talk', face: face(b), mood: 'talk' }; }
    else if ((e.state === 'fight' || e.state === 'play') && b) { if (e.lead) { const near = arena(m.pos); brawl = { a: e, b: mate, kind: e.state, x: near[0], z: near[1], t: 0, next: 1.5 }; speak(m, e.state === 'fight' ? pick(['Що ти сказав?!', 'Вийдемо?']) : 'Зіграємо?', 3); }  }
    else if (e.state === 'attack') { m.fury = { t: 0, next: 0, hits: 0, falls: 0 }; speak(m, 'Ну все, досить!', 4, true); }
    badge(e);
  }
  /** Вільне місце на двох неподалік: де є куди замахнутись. */
  function arena(p) { for (let i = 0; i < 80; i++) { const r = rand(1.5, 2 + i * .08), a = rand(0, 6.28), x = p.x + Math.sin(a) * r, z = p.y + Math.cos(a) * r; if (Math.abs(x) < 12 && Math.abs(z) < 8 && [-.9, -.42, 0, .42, .9].every((d) => !nav.hits(x + d, z, .3)) && nav.path(p, new THREE.Vector2(x, z))) return [x, z]; } return [p.x, p.y]; }
  function scuffle(dt) {
    const f = brawl; if (!f) return; const a = member(f.a), b = member(f.b); if (!a || !b || f.a.state !== f.kind || f.b.state !== f.kind || f.a.mate !== f.b.id) { brawl = null; cloud.show(0); return; } f.t += dt;
    [a, b].forEach((m, i) => { const s = i ? 1 : -1, to = i ? a : b; if (!m.order) crew.direct(m, { go: new THREE.Vector2(f.x + s * .42, f.z), speed: 2.3, pose: 'stand', mood: f.kind === 'fight' ? 'angry' : 'happy', face: { x: 0, z: 0 }, look: null }); Object.assign(m.order.face, { x: to.pos.x, z: to.pos.y }); });
    const ready = [a, b].every((m) => !m.path.length && Math.hypot(m.pos.x - f.x, m.pos.y - f.z) < 1.1 && !m.rig.isDown);
    if (f.kind === 'fight') { cloud.group.position.set(f.x, 0, f.z); cloud.show(ready ? .8 : 0); if (ready) { a.order.pose = b.order.pose = 'punch'; if ((f.next -= dt) < 0) { f.next = rand(.5, 1.1); sound.punch?.(v.set(f.x, 1, f.z)); if (f.t > 9 && Math.random() < .12) { const m = pick([a, b]), dx = m.pos.x - f.x; crew.lift(m); m.rig.hit(v.set(m.pos.x, .8, m.pos.y).clone(), new THREE.Vector3(Math.sign(dx) * 2.6, 1.4, rand(-1, 1))); } } } }
    else if (ready && (f.next -= dt) < 0) { f.next = 2.4; for (const m of [a, b]) { m.order.pose = 'point'; speak(m, pick(MOVES), 1.7); } setTimeout(() => { for (const m of [a, b]) if (m.order) m.order.pose = 'stand'; }, 1500); }
  }
  // Розлючений робот женеться за гравцем; зупиняють його два падіння або час.
  function rampage(e, m, dt, me) {
    const other = m.foe === 'mate' && mate, player = other ? mate.pos : me, f = m.fury; if (!f) return; f.t += dt; if (m.rig.isDown) { if (!f.down) { f.down = true; f.falls++; } } else f.down = false;
    if (f.falls >= 2 || f.t > FURY) { rules.calm(e.id); m.fury = null; crew.direct(m, null); return speak(m, f.falls >= 2 ? 'Гаразд, гаразд…' : 'Нехай живе…', 3); } if (m.rig.isDown) return;
    const d = m.pos.distanceTo(player); if (!m.order) crew.direct(m, { go: player.clone(), speed: ATTACK, pose: 'punch', mood: 'angry', face: { x: 0, z: 0 } }); m.order.face.x = player.x; m.order.face.z = player.y;
    if (d > REACH) { if ((f.next -= dt) < 0 || !m.path.length) { f.next = .35; m.aim = null; m.order.go = player.clone().add(m.pos.clone().sub(player).setLength(.75)); } f.swing = .35; }
    else { m.order.go = null; if ((f.swing -= dt) < 0) { f.swing = .85; f.hits++; const d2 = { x: player.x - m.pos.x, z: player.y - m.pos.y }; if (other) mate.hurt(d2); else { sound.punch?.(null); hurt(d2); } if (f.hits >= 4) { rules.beaten(); rules.calm(e.id); m.fury = null; crew.direct(m, null); speak(m, 'Отак!', 3); } } }
  }

  function fix(m) { m.rig.wounds.heal(); m.rig.broken = false; if (!m.e) m.duty = { kind: 'cowork' }; else if (!m.duty) m.duty = { kind: seatOf(m.e) }; sound.latch?.(null, 'metal'); speak(m, pick(['Ой… де я?', 'Перезавантаження…', 'Більше не треба!']), 4); }
  const broken = (m) => { const e = m.e, cost = e ? rules.repairCost(e) : rules.REPAIR; return { name: `Полагодити, ${cost} $`, use() { const ok = e ? rules.act(e.id, 'repair').ok : rules.clerk('repair'); if (!ok) return say(`Не вистачає грошей: треба ${cost} $`); if (!e) fix(m); } }; };

  // ---------- події правил ----------
  function handle(ev) {
    const m = ev.e && member(ev.e);
    if (ev.type === 'state' && m) assign(ev.e, m); else if (ev.type === 'hired') { const n = enter(ev.e, false); n.duty = { kind: seatOf(ev.e) }; sound.ding?.(v.set(door.x, 2, door.z)); speak(n, 'Доброго дня!', 4); }
    else if (ev.type === 'left') { const g = byId.get(ev.e.id); if (g) dismiss(g, ev.how); } else if (ev.type === 'post') post(); else if (ev.type === 'repaired' && m) fix(m);
    else if (ev.type === 'begin') { for (const e of S().staff) badge(e); setTimeout(post, 2500); } else if (ev.type === 'mail') { say(ev.count ? `${lost ? `Кава залила резюме: ${lost}. ` : ''}Пошта на столі: дивись резюме на ПК` : 'Пошти немає'); lost = ''; } else if (ev.type === 'spoiled') { lost = ev.e.name; say(`Кава залила резюме: ${lost}`); }
    else if (ev.type === 'order') { say(`${ev.text}${ev.pay ? `, +${ev.pay} $` : ''}`); for (const e of S().staff) badge(e); if (ev.pay) sound.cheer?.(null); } else if (ev.type === 'changed') say(`${ev.o.client} передумав: дивись нові вимоги на ПК`); else if (ev.type === 'bug') say(`Помилку не помітили: «${ev.o.title}» зіпсовано`);
    else if (ev.type === 'dry') say('Токени скінчилися. Докупи на ПК або робота стоятиме.'); else if (ev.type === 'break') { if (ev.pause) { say(`${ev.pause.name}: роботи відпочивають`); sound.ding?.(null); } else sound.ding?.(null); }
    else if (ev.type === 'dawn') { say('Новий день: роботи свіжі й знову бешкетують'); sound.ding?.(null); }
    else if (ev.type === 'morning') { for (const e of S().staff) { const x = member(e); if (x && !x.rig.broken) { crew.direct(x, null); x.act = null; x.duty = { kind: seatOf(e) }; crew.seat(x); wear(e, x); badge(e); } } for (const g of stains.splice(0)) group.remove(g); }
  }
  function off(e) { const m = member(e); return !m || !power.on || !m.here || m.rig.isDown || !['desk', 'cowork', e.post].includes(m.slot?.kind); }

  /** mate: другий гравець { pos, hurt } у спільній грі. */
  function update(dt, player, { away, frozen, mate: other = null }) {
    mate = other; clock += dt; const s = S(); if (!frozen) rules.update(dt * 1.5, { away, off }); for (const ev of rules.drain()) { handle(ev); ask(ev); }
    for (const e of s.staff) { const m = member(e); if (!m) continue; m.typing = e.state === 'work' && s.phase === 'day' && s.tokens > 0 && s.orders.length > 0 && power.on; if (m.act?.face && e.state === 'chat') { const b = s.staff.find((x) => x.id === e.mate), n = b && member(b); if (n) face.call(null, n), m.act.face = n.faceAt; } if (e.state === 'attack') rampage(e, m, dt, player); }
    for (const m of [...crew.members]) if (m.gone && ((!m.path.length && !m.rig.isDown && Math.hypot(m.pos.x - door.x, m.pos.y - door.z) < 1) || clock > m.scrapAt)) { m.rig.wounds.heal(); m.rig.broken = false; speech.delete(m); crew.part(m); m.gone = false; m.fury = null; sound.ding?.(v.set(door.x, 2, door.z)); }
    if (!frozen) { carry(dt); scuffle(dt); } cloud.update(dt);
    // Репліки над головами: балачка й помилка видно зблизька, схованку доводиться шукати.
    for (const m of crew.members) {
      const said = speech.get(m); if (said && clock < said.until) { m.rig.setLabel(said.text, '', said.urgent); continue; } if (said) speech.delete(m); const e = m.e; if (!e || m.gone || Math.min(m.pos.distanceTo(player), mate ? m.pos.distanceTo(mate.pos) : 99) > 9) { m.rig.setLabel(null); continue; }
      if (e.state === 'error') m.rig.setLabel('Помилка на ПК', '', true); else if (e.state === 'chat') { if (!(m.chatAt > clock)) { m.chatAt = clock + rand(1.6, 3.4); m.line = Math.random() < .55 ? pick(CHAT) : null; } m.rig.setLabel(m.line); } else m.rig.setLabel(null);
    }
  }

  /** Робот перед очима: для меню дій. */
  function facing(camera, reach = 2.4) {
    const d = camera.getWorldDirection(v); let best = null, score = .9; for (const m of crew.members) { if (!m.e || m.gone || m.rig.isDown) continue; const dx = m.pos.x - camera.position.x, dz = m.pos.y - camera.position.z, l = Math.hypot(dx, dz); if (l > reach || l < .01) continue; const k = (d.x * dx + d.z * dz) / l / Math.max(.2, Math.hypot(d.x, d.z)); if (k > score) { score = k; best = m; } } return best?.e ?? null;
  }
  function point(camera) { if (wobbling && secretary && Math.hypot(secretary.pos.x - camera.position.x, secretary.pos.y - camera.position.z) < 3) return wobbling; if (errand?.phase === 'wobble' && Math.hypot(secretary.pos.x - camera.position.x, secretary.pos.y - camera.position.z) < 3) return save; const d = camera.getWorldDirection(new THREE.Vector3()); let best = null, score = .82; for (const m of crew.members) { if (!m.rig.broken || m.gone) continue; const p = m.rig.root.position, c = m.rig.center?.(v) ?? v.set(p.x, .25, p.z); c.sub(camera.position); const l = c.length(); if (l < 2.6 && d.dot(c) / l > score) { score = d.dot(c) / l; best = m; } } return best && broken(best); }
  function act(e, what) { const m = member(e), r = rules.act(e.id, what); if (what === 'shoot') say(`${e.name}: ${r.text.toLowerCase()}`); else if (m && r.text && what !== 'fire') speak(m, r.text, 3.2, !!r.attack); return r; }
  /** Удар або куля влучили в робота. */
  function struck(m, what, by = null) { m.foe = by; if (m.secretary && what === 'shoot') { if (errand && errand.phase !== 'spill') spill(false); rules.clerk('shoot'); return drop(m); } if (m.secretary) { if (m.rig.broken) return; speak(m, 'За що?!', 3, true); return; } if (!m.e || m.gone) return; m.fightHit = clock; return act(m.e, what); }

  /** Спільна гра в гостя: ті самі роботи, що в господаря. list: [[вигляд, id працівника або 0 для секретарки]]. */
  function mirror(list) {
    for (const m of [...crew.members]) if (!list.some(([i]) => i === m.i)) { m.rig.force(null); m.rig.wounds.heal(); m.rig.broken = false; if (m.e) byId.delete(m.e.id); crew.part(m); }
    for (const [i, id] of list) { let m = crew.members.find((x) => x.i === i); if (!m) m = crew.join(i, { at: door }); m.e = id ? S().staff.find((e) => e.id === id) ?? null : null; if (m.e) byId.set(id, m); m.secretary = i === S().secretary.look; if (m.secretary) secretary = m; }
  }
  return { group, sync, mirror, cloud, save, fix, set wobbling(v) { wobbling = v; }, update, facing, point, act, struck, speak, member, who, badge, post, get errand() { return errand; }, get brawl() { return brawl; },
    get guilty() { return S().staff.filter((e) => GUILTY.has(e.state)); }, place: (e) => (e.state === 'error' || e.state === 'chat' ? PLACES.desk : e.state === 'fight' ? 'бійка' : e.state === 'play' ? 'грає' : PLACES[member(e)?.slot?.kind] ?? 'у дорозі') };
}
