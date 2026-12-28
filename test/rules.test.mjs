import test from 'node:test'; import assert from 'node:assert/strict';
import { createRules, DAY, GUILTY, TRAITS } from '../public/rules.js';
const looks = Array.from({ length: 11 }, (_, i) => ({ lady: [1, 8, 9, 10].includes(i) }));
const seeded = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const make = (n) => createRules({ looks, rng: seeded(n) });
/** Гравець: care = хвилин, за які він помічає халтуру (0 = ніколи). */
export function play(seed, { care = 12, days = 5, how = 'warn' } = {}) {
  const r = make(seed), s = () => r.state; let guard = 0;
  while (guard++ < days) {
    const best = [...s().offers].sort((a, b) => Math.max(...s().staff.map((e) => r.fit(e, b))) * b.pay / b.size - Math.max(...s().staff.map((e) => r.fit(e, a))) * a.pay / a.size); while (s().orders.length < 3 && best.length) r.take(best.shift().id); r.begin();
    while (s().phase === 'day') {
      r.update(.5); for (const ev of r.drain()) if (ev.type === 'post') { const l = r.mail(); r.deliver(l); const c = l.filter((e) => !e.spoiled).sort((a, b) => b.skills.speed - a.skills.speed)[0]; if (c && s().staff.length < s().day + 1 && s().money > c.wage * 2) r.hire(c.id); }
      if (care) for (const e of [...s().staff]) if (GUILTY.has(e.state) && e.since > care && r.act(e.id, how === 'mix' ? (e.trait === 'angry' ? 'warn' : e.warned > 1 ? 'hit' : 'warn') : how).attack) { r.beaten(); r.calm(e.id); }
      if (s().tokens < 5 && s().money > 90) r.buy('tokens');
    }
    if (s().phase === 'over') break; if (guard < days) r.next();
  }
  return s();
}
test('день починається лише із замовленням і доходить до звіту', () => { const r = make(1); assert.equal(r.begin(), false); r.take(r.state.offers[0].id); assert.ok(r.begin()); while (r.state.phase === 'day') r.update(1); assert.equal(r.state.time, DAY.end); assert.ok(r.state.report); });
test('у резюме рівно один невідомий параметр, залите не наймеш', () => { const r = make(2), l = r.mail(); assert.equal(l.length, 3); assert.ok(l.every((e) => e.unknown)); r.deliver(l, true); const bad = l.find((e) => e.spoiled); assert.equal(r.hire(bad.id), false); assert.ok(r.hire(l.find((e) => !e.spoiled).id)); });
test('злий нападає після кількох ударів, терплячий ніколи', () => { for (const [trait, max] of [['angry', 6], ['patient', 99]]) { const r = make(3), e = r.state.staff[0]; e.trait = trait; let n = 0; while (n < 40 && !r.act(e.id, 'hit').attack) n++; trait === 'patient' ? assert.equal(n, 40) : assert.ok(n < max); } });
test('четвертий постріл списує робота, звільнений зникає', () => { const r = make(4), e = r.state.staff[0]; for (let i = 0; i < 3; i++) assert.ok(!r.act(e.id, 'shoot').scrap); assert.ok(r.act(e.id, 'shoot').scrap); assert.equal(r.state.staff.length, 0); });
test('непомічена помилка в банку лишає без оплати', () => { const r = make(5), s = r.state; s.offers[0].kind = 'bank'; r.take(s.offers[0].id); r.begin(); const e = s.staff[0], o = s.orders[0]; e.state = 'error'; e.since = 0; for (let i = 0; i < 35; i++) r.update(1); assert.equal(o.bad, 1); const m = s.money; o.progress = o.size - .001; e.state = 'work'; for (let i = 0; i < 60 && s.orders.includes(o); i++) { e.state = 'work'; r.update(1); } assert.equal(s.money, m); });
test('збереження відновлює гру', () => { const r = make(6), again = createRules({ looks, save: r.export() }); assert.deepEqual(again.export(), r.export()); });
test('баланс: уважний гравець здебільшого виграє, байдужий програє', () => { const n = 200, won = (o) => { let k = 0; for (let i = 0; i < n; i++) k += play(i + 10, o).phase !== 'over'; return k / n; }; const good = won({ care: 12, how: 'mix' }), bad = won({ care: 0 }); console.log('виграють: уважні', good, 'байдужі', bad, 'неквапні', won({ care: 28, how: 'mix' }), 'лише слова', won({ care: 12 }), 'удари', won({ care: 12, how: 'hit' })); assert.ok(good > .7); assert.ok(bad < good - .3); });
test('магазин: сигари й віскі рахуються, калаш купують раз', () => { const r = make(7), s = r.state; s.money = 1000; assert.ok(r.buy('ak')); assert.equal(r.buy('ak'), false); r.buy('cigar'); r.buy('cigar'); assert.equal(s.shop.cigar, 2); r.buy('whisky'); for (let i = 0; i < 5; i++) assert.ok(r.spend('whisky')); assert.equal(r.spend('whisky'), false); assert.equal(s.shop.whisky, 0); });
test('без грошей не купиш, збитий шахед дає винагороду', () => { const r = make(8), s = r.state; s.money = 10; assert.equal(r.buy('ak'), false); assert.equal(s.money, 10); r.reward(20, 'Збито шахед'); assert.equal(s.money, 30); });
