// Правила гри без графіки: день, замовлення, токени, квота, резюме, характери. Час у ігрових хвилинах.
export const SKILLS = { code: 'Код', design: 'Дизайн', test: 'Тести', text: 'Тексти', speed: 'Темп' };
export const JOBS = {
  dev: { name: 'Програміст', lady: 'Програмістка', main: 'code' }, designer: { name: 'Дизайнер', lady: 'Дизайнерка', main: 'design' },
  tester: { name: 'Тестувальник', lady: 'Тестувальниця', main: 'test' }, writer: { name: 'Копірайтер', lady: 'Копірайтерка', main: 'text' },
};
// slack: як часто халтурить; hit: втрата довіри від удару; rage: наскільки закипає; warn: шанс, що зауваження подіє
export const TRAITS = {
  lazy: { name: 'Лінивий', lady: 'Лінива', about: 'Ховається при першій нагоді', slack: 2.6, chat: 1, error: 1, hit: 5, rage: 12, warn: .5 },
  angry: { name: 'Злий', lady: 'Зла', about: 'Кілька ударів, і нападе', slack: .9, chat: .6, error: 1, hit: 9, rage: 36, warn: .7 },
  patient: { name: 'Терплячий', lady: 'Терпляча', about: 'Терпить усе', slack: .8, chat: .8, error: .9, hit: 2, rage: 0, warn: .85 },
  chatty: { name: 'Балакучий', lady: 'Балакуча', about: 'Говорить із сусідами замість роботи', slack: .8, chat: 3.2, error: 1, hit: 6, rage: 14, warn: .75 },
  diligent: { name: 'Старанний', lady: 'Старанна', about: 'Рідко відволікається', slack: .3, chat: .4, error: .6, hit: 12, rage: 10, warn: .95 },
};
export const HABITS = { none: { name: 'Немає', every: 0 }, smoke: { name: 'Куріння', every: 95 }, drink: { name: 'Алкоголь', every: 130 }, both: { name: 'Куріння й алкоголь', every: 75 } };
const NAMES = { m: ['Богдан', 'Тарас', 'Остап', 'Назар', 'Марко', 'Левко', 'Захар', 'Юрко', 'Денис', 'Орест', 'Матвій', 'Гнат'], f: ['Соломія', 'Дарина', 'Леся', 'Злата', 'Орися', 'Віра', 'Ярина', 'Мотря'] };
const SURNAMES = ['Гайка', 'Дріт', 'Болт', 'Шуруп', 'Реле', 'Контакт', 'Діод', 'Шестерня', 'Паяльник', 'Клема', 'Транзистор', 'Кулер', 'Байт', 'Тумблер', 'Іскра', 'Пружина'];

const ORDERS = [
  { title: 'Сайт для піцерії', client: 'Піца «Вулик»', need: { code: .5, design: .5 }, size: 120, pay: 190 },
  { title: 'Тексти для музею', client: 'Музей гудзиків', need: { text: .8, design: .2 }, size: 110, pay: 170 },
  { title: 'Перевірити гру', client: 'Студія «Лаг»', need: { test: .8, code: .2 }, size: 130, pay: 205 },
  { title: 'Логотип для пекарні', client: 'Пекарня «Скоринка»', need: { design: .9, text: .1 }, size: 95, pay: 150 },
  { title: 'Застосунок для таксі', client: '«Довезу»', need: { code: .6, test: .4 }, size: 260, pay: 430, from: 2 },
  { title: 'Інтернет-магазин', client: '«Усе по сто»', need: { code: .4, design: .3, text: .3 }, size: 300, pay: 500, from: 2 },
  { title: 'Терміново: афіша', client: 'Гурт «Іржа»', need: { design: .6, text: .4 }, size: 90, pay: 300, kind: 'rush' },
  { title: 'Терміново: полагодити касу', client: 'Кінотеатр «Екран»', need: { code: .7, test: .3 }, size: 110, pay: 350, kind: 'rush', from: 2 },
  { title: 'Система для банку', client: 'Банк «Надійний»', need: { code: .5, test: .5 }, size: 340, pay: 900, kind: 'bank', from: 2 },
  { title: 'Щось красиве', client: 'Пан Невизначений', need: { design: .5, code: .5 }, size: 170, pay: 400, kind: 'odd' },
  { title: 'Сайт-візитка мрії', client: 'Пані Завтра', need: { text: .5, design: .5 }, size: 190, pay: 430, kind: 'odd', from: 2 },
];
export const KINDS = {
  rush: { name: 'Терміново', about: 'Здати сьогодні до 14:00. Роботи швидше втомлюються.' }, bank: { name: 'Без помилок', about: 'Одна непомічена помилка, і не заплатять.' }, odd: { name: 'Дивний клієнт', about: 'Посеред роботи змінить вимоги.' },
};
export const SHOP = [
  { id: 'tokens', name: 'Пакет токенів', about: '+300 токенів на сьогодні', price: 45, many: true }, { id: 'coffee', name: 'Кавомашина', about: 'Роботи втомлюються на третину повільніше', price: 120 },
  { id: 'panels', name: 'Перегородки', about: 'Удвічі менше балачок за столами', price: 110 }, { id: 'cameras', name: 'Камери', about: 'Показують, хто халтурить і де саме', price: 180 }, { id: 'chairs', name: 'Нові комп’ютери', about: 'Робота йде на 15% швидше', price: 220 },
  { id: 'ak', name: 'Калаш', about: '30 патронів чергою. Збиває шахеди з тераси, клавіша 5', price: 240 }, { id: 'cigar', name: 'Сигара', about: 'Одна штука, клавіша 6. Датчики диму її чують', price: 18, many: true, count: 1 },
  { id: 'whisky', name: 'Пляшка віскі', about: 'П’ять ковтків, клавіша 7. Валить удвічі сильніше за пиво', price: 35, many: true, count: 5 },
];
export const DAY = { start: 540, end: 1080, rate: 1.5 }; // rate: ігрових хвилин за секунду
export const BREAKS = [{ from: 660, to: 675, name: 'Кофі-брейк', kind: 'coffee' }, { from: 780, to: 820, name: 'Обід', kind: 'lunch' }, { from: 960, to: 975, name: 'Кофі-брейк', kind: 'coffee' }];
export const QUOTAS = [90, 185, 305, 430, 560], WEEK = QUOTAS.length;
export const GUILTY = new Set(['hide', 'chat', 'error', 'fight', 'play']);
const ERROR_LIMIT = 30, MAX_ORDERS = 3, REPAIR = 45, BONUS = 25, TEAM = 9;

export const clockText = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const clamp = (v, a = 0, b = 100) => Math.min(b, Math.max(a, v));

/** looks: [{ lady }] вигляди роботів; одному вигляду відповідає щонайбільше один працівник чи кандидат. */
export function createRules({ looks, crowd = [], rng = Math.random, save = null }) {
  const usual = looks.length; looks = [...looks, ...crowd]; // вигляди з crowd живуть лише в демо
  const events = [], rand = (a, b) => a + rng() * (b - a), int = (a, b) => Math.floor(rand(a, b + 1)), pick = (l) => l[Math.floor(rng() * l.length)];
  const emit = (type, data = {}) => events.push({ type, ...data });
  let s, nextId = 1;

  function person(look, level = 0) {
    const { lady = false } = looks[look], job = pick(Object.keys(JOBS)), used = new Set([...s.staff, ...s.candidates].map((e) => e.name));
    let name; do name = `${pick(NAMES[lady ? 'f' : 'm'])} ${pick(SURNAMES)}`; while (used.has(name));
    const skills = {}; for (const k of Object.keys(SKILLS)) skills[k] = int(15, 50 + level * 4); skills[JOBS[job].main] = int(50, 78 + level * 4); skills.speed = int(35, 85);
    const trait = pick(Object.keys(TRAITS)), habit = rng() < .45 ? 'none' : pick(['smoke', 'smoke', 'drink', 'both']);
    const total = Object.values(skills).reduce((a, b) => a + b, 0), wage = Math.round((22 + total * .11 + (trait === 'diligent' ? 8 : trait === 'lazy' ? -6 : 0)) / 2) * 2;
    const unknown = pick(['trait', 'habit', ...Object.keys(SKILLS)]);
    return { id: nextId++, look, lady, name, job, skills, trait, habit, wage, unknown, loyalty: 60, fear: 0, energy: 100, rage: 0, craving: rand(0, 30), warned: 0, wounds: 0, state: 'work', since: 0, days: 0, done: 0, wasted: 0, buff: 0, excuse: '' };
  }
  const jobName = (e) => JOBS[e.job][e.lady ? 'lady' : 'name'], traitName = (e) => TRAITS[e.trait][e.lady ? 'lady' : 'name'];
  const spare = () => looks.map((_, i) => i).filter((i) => (s.demo || i < usual) && i !== s.secretary.look && !s.staff.some((e) => e.look === i) && !s.candidates.some((e) => e.look === i));

  function order(t) {
    const k = rand(.9, 1.15) * (1 + (s.day - 1) * .06); return { id: nextId++, title: t.title, client: t.client, kind: t.kind ?? null, need: { ...t.need }, size: Math.round(t.size * k), pay: Math.round(t.pay * k / 5) * 5, progress: 0, bad: 0, days: t.kind === 'rush' ? 1 : t.size > 200 ? 3 : 2, changed: false };
  }
  function offers() { const pool = ORDERS.filter((o) => (o.from ?? 1) <= s.day && !s.orders.some((x) => x.title === o.title)); const easy = pool.filter((o) => !o.kind && o.size < 140), list = [pick(easy.length ? easy : pool)]; while (list.length < Math.min(3, pool.length)) { const o = pick(pool); if (!list.includes(o)) list.push(o); } return list.map(order); }

  function reset() {
    s = { day: 1, time: DAY.start, phase: 'morning', money: 150, staff: [], candidates: [], mail: 0, offers: [], orders: [], tokens: 0, budget: 0, wasted: 0, value: 0, strikes: 0, shop: {}, report: null, stats: { hits: 0, warns: 0, fired: 0, shots: 0, caught: 0, lost: 0 }, secretary: { look: looks.findIndex((l) => l.lady), name: 'Мотря Клавіша' }, history: [] };
    const e = person(pick(spare())); Object.assign(e, { trait: pick(['patient', 'chatty', 'lazy']), wage: 34 }); if (e.unknown === 'trait') e.unknown = 'habit'; for (const k of ['code', 'design', 'test', 'text']) e.skills[k] = Math.max(e.skills[k], 42); e.seat = 1; s.staff.push(e); morning();
  }
  function morning() {
    Object.assign(s, { time: DAY.start, phase: 'morning', value: 0, wasted: 0, report: null, offers: offers(), candidates: [], mail: 0, today: { spent: 0, earned: 0, notes: [] } });
    s.budget = s.tokens = 250 + 330 * s.staff.length; for (const e of s.staff) Object.assign(e, { state: e.state === 'broken' ? 'broken' : 'work', since: 0, energy: clamp(e.energy + 60), rage: 0, warned: 0, fear: e.fear * .4, today: 0, idle: 0 });
  }
  const quota = () => QUOTAS[s.day - 1] ?? Math.round(QUOTAS.at(-1) * 1.18 ** (s.day - WEEK));

  // ---------- найм ----------
  /** Секретарка несе пошту: резюме народжуються тоді, коли вона виходить. */
  function mail() { const free = spare(), list = []; for (let i = 0; i < 3 && free.length; i++) { const look = free.splice(Math.floor(rng() * free.length), 1)[0], e = person(look, s.day); list.push(e); s.candidates.push(e); e.arrived = false; } s.mail++; return list; }
  function deliver(list, spoiled = false) {
    if (spoiled && list.length) { const e = pick(list); e.spoiled = true; s.stats.lost++; note(`Кава залила резюме: ${e.name}`); emit('spoiled', { e }); }
    for (const e of list) e.arrived = true; emit('mail', { count: list.length });
  }
  function hire(id) {
    const e = s.candidates.find((x) => x.id === id); if (!e || !e.arrived || e.spoiled || s.staff.length >= team() || s.money < e.wage) return false;
    s.money -= e.wage; s.today.spent += e.wage; s.candidates.splice(s.candidates.indexOf(e), 1); e.today = e.idle = 0; e.seat = freeSeat(); if (s.demo) e.post = post(e.seat); s.staff.push(e); if (s.phase === 'morning') s.budget += 330, s.tokens += 330; else { const k = Math.round(330 * (DAY.end - s.time) / (DAY.end - DAY.start)); s.tokens += k; s.budget += k; }
    note(`Найнято: ${e.name}`); emit('hired', { e }); return true;
  }
  const team = () => (s.demo ? looks.length - 1 : TEAM), post = (seat) => (seat <= 8 ? 'desk' : seat <= 15 ? 'cowork' : 'meet'); // столів вісім, решта натовпу сідає за спільний стіл і в переговорну

  // ---------- демо ----------
  const PRANKS = ['smoke', 'chat', 'fight', 'drink', 'chat', 'smoke']; // приблизно половина бешкетує, решта працює
  /** Повний офіс, що вже працює, балакає, курить і бешкетує. Програти не можна: дні йдуть по колу. */
  function demo(count) {
    events.length = 0; reset(); s.demo = true; s.staff = []; s.money = 1500; s.shop = { ak: true, cigar: 5, whisky: 5, cameras: true }; s.offers = [];
    for (const look of spare().sort(() => rng() - .5).slice(0, count)) { const e = person(look, 3); e.unknown = null; e.seat = freeSeat(); e.post = post(e.seat); e.today = e.idle = 0; e.energy = rand(55, 100); s.staff.push(e); }
    s.time = 570; s.phase = 'day'; keep(); PRANKS.forEach((act, i) => { const e = s.staff[i * 2]; if (!e || e.state !== 'work') return; if (['smoke', 'drink', 'idle'].includes(act)) { hide(e, act); if (act === 'smoke') e.place = 'terrace'; return; } const o = s.staff.find((x) => x !== e && x.state === 'work'); if (!o) return; const until = act === 'chat' ? rand(40, 80) : rand(16, 28); set(e, act, { mate: o.id, until, lead: true }); set(o, act, { mate: e.id, until, lead: false }); }); events.length = 0;
  }
  /** У демо замовлення й токени не кінчаються. */
  function keep() { while (s.orders.length < MAX_ORDERS) { const o = order(pick(ORDERS.filter((x) => !x.kind && !s.orders.some((y) => y.title === x.title)))); o.size *= 6; o.pay *= 3; o.days = 99; s.orders.push(o); } if (s.tokens < 2000) s.tokens = s.budget = 9000; for (const e of s.staff) e.energy = Math.max(e.energy, 55); }
  function dawn() { s.day++; s.time = DAY.start; s.pause = null; s.value = 0; s.today = { spent: 0, earned: 0, notes: [] }; for (const e of s.staff) { e.today = 0; e.loyalty = clamp(e.loyalty + 10); e.energy = clamp(e.energy + 40); } emit('dawn'); }
  const freeSeat = () => { let i = 1; while (s.staff.some((e) => e.seat === i)) i++; return i; };
  function leave(e, how) { const i = s.staff.indexOf(e); if (i < 0) return; s.staff.splice(i, 1); for (const o of s.staff) if (o.mate === e.id) work(o); emit('left', { e, how }); }

  // ---------- замовлення ----------
  function take(id) { const i = s.offers.findIndex((o) => o.id === id); if (i < 0 || s.orders.length >= MAX_ORDERS) return false; s.orders.push(...s.offers.splice(i, 1)); return true; }
  function first(id) { const i = s.orders.findIndex((o) => o.id === id); if (i > 0) s.orders.unshift(...s.orders.splice(i, 1)); }
  function begin() { if (s.phase !== 'morning' || !s.orders.length) return false; s.phase = 'day'; emit('begin'); return true; }
  const fit = (e, o) => Object.entries(o.need).reduce((a, [k, w]) => a + w * e.skills[k], 0) / 100;
  /** Одиниць роботи за ігрову хвилину. */
  const power = (e, o) => fit(e, o) * (.55 + e.skills.speed / 130) * (.55 + e.energy / 220) * (s.shop.chairs ? 1.15 : 1) * .72 ** e.wounds * (e.buff > 0 ? 1.2 : 1) * (.8 + e.loyalty / 300) * .94;
  function finish(o, text, pay) { s.orders.splice(s.orders.indexOf(o), 1); s.money += pay; s.today.earned += pay; note(text); emit('order', { o, pay, text }); }
  function progress(e, dt) {
    const o = s.orders[0]; if (!o) return; const w = Math.min(power(e, o) * dt, o.size - o.progress); o.progress += w; e.today += w; e.done += w; s.value += w / o.size * o.pay;
    if (o.kind === 'odd' && !o.changed && o.progress > o.size * .5) { o.changed = true; const from = Object.keys(o.need), to = ['code', 'design', 'test', 'text'].filter((k) => !from.includes(k)); o.need = { [pick(to)]: .6, [pick(from)]: .4 }; o.size = Math.round(o.size * 1.15); note(`${o.client}: вимоги змінилися`); emit('changed', { o }); }
    if (o.progress >= o.size - 1e-6) finish(o, o.kind === 'bank' && o.bad ? `${o.title}: клієнт знайшов помилку й не заплатив` : o.bad ? `${o.title}: здано з помилками` : `${o.title}: здано`, o.kind === 'bank' && o.bad ? 0 : Math.round(o.pay * Math.max(.4, 1 - .15 * o.bad)));
  }

  // ---------- поведінка ----------
  function set(e, state, extra = {}) { e.state = state; e.since = 0; e.mate = null; e.place = null; Object.assign(e, extra); emit('state', { e }); }
  function work(e) { set(e, 'work'); }
  const HIDES = { smoke: ['closet', 'wc', 'terrace', 'closet'], drink: ['closet', 'sofa', 'terrace'], idle: ['closet', 'wc', 'sofa', 'coffee', 'terrace'] };
  function hide(e, why) { const act = why ?? 'idle'; if (act !== 'idle') e.craving = 0; set(e, 'hide', { act, place: pick(HIDES[act]), until: rand(40, 90) }); }
  const appetite = (e) => (e.habit === 'both' ? pick(['smoke', 'drink']) : e.habit);
  function tempt(e, dt, away) {
    const t = TRAITS[e.trait], calm = 1 - e.fear / 230, tired = 1 + (1 - e.energy / 100) * 1.2, sour = 1 + Math.max(0, 45 - e.loyalty) / 60, k = dt * calm * tired * (away ? 1.6 : 1) * (e.buff > 0 ? .4 : 1) * (s.demo ? .7 : 1);
    if (e.habit !== 'none') { e.craving += dt * 100 / HABITS[e.habit].every * rand(.6, 1.2); if (e.craving > 100 && rng() < .06 * dt) return hide(e, appetite(e)); }
    if (rng() < .0085 * t.slack * sour * k) return hide(e);
    if (rng() < .0045 * t.error * (1.5 - e.skills.test / 100) * tired * dt) return set(e, 'error', { hurt: false });
    const near = s.staff.filter((o) => o !== e && o.state === 'work').sort((a, b) => Math.abs(a.seat - e.seat) - Math.abs(b.seat - e.seat)); if (!near.length) return;
    if (rng() < .006 * t.chat * (s.shop.panels ? .5 : 1) * k) { const o = near[0]; set(e, 'chat', { mate: o.id, until: rand(30, 70) }); set(o, 'chat', { mate: e.id, until: e.until }); return; }
    if (rng() < (s.demo ? .0014 : .0007) * k) { const o = pick(near), fight = rng() < (e.trait === 'angry' || o.trait === 'angry' ? .8 : .35), until = fight ? rand(14, 22) : rand(18, 30); set(e, fight ? 'fight' : 'play', { mate: o.id, until, lead: true }); set(o, fight ? 'fight' : 'play', { mate: e.id, until, lead: false }); }
  }
  /** away: гравець сидить за своїм ПК; off(e): робот не може працювати (впав, без столу, без світла). */
  function update(dt, { away = false, off = () => false } = {}) {
    if (s.phase !== 'day') return; if (s.demo) keep(); const was = s.time; s.time = Math.min(DAY.end, s.time + dt);
    const pause = BREAKS.find((b) => s.time >= b.from && s.time < b.to) ?? null; if (pause !== s.pause) { s.pause = pause; emit('break', { pause }); for (const e of [...s.staff]) if (pause ? e.state === 'work' : e.state === 'break' && !e.rest) pause ? set(e, 'break', { place: pick(e.habit === 'none' ? [pause.kind === 'lunch' ? 'coffee' : 'coffee', 'sofa', 'terrace'] : ['terrace', 'coffee']) }) : work(e); }
    for (const at of [600, 840]) if (was < at && s.time >= at) emit('post');
    for (const o of [...s.orders]) if (o.kind === 'rush' && was < 840 && s.time >= 840) finish(o, `${o.title}: не встигли`, 0);
    const alive = [...s.staff];
    for (const e of alive) {
      if (!s.staff.includes(e)) continue; e.since += dt; e.buff = Math.max(0, e.buff - dt); e.fear = Math.max(0, e.fear - dt * .09); e.warned = Math.max(0, e.warned - dt / 80); if (e.state !== 'attack') e.rage = Math.max(0, e.rage - dt * .12);
      const rush = s.orders[0]?.kind === 'rush' ? 1.6 : 1, blocked = off(e);
      if (e.state === 'work' && !blocked && !e.away) {
        if (s.tokens > 0 && s.orders.length) { s.tokens = Math.max(0, s.tokens - dt); e.energy = clamp(e.energy - dt * .1 * rush * (s.shop.coffee ? .67 : 1)); progress(e, dt); if (!s.tokens) emit('dry'); } else e.idle += dt;
        tempt(e, dt, away);
      } else if (GUILTY.has(e.state)) {
        const burn = e.state === 'chat' || e.state === 'error' ? Math.min(s.tokens, dt * 2) : 0; s.tokens -= burn; s.wasted += burn; e.wasted += burn; e.idle += dt; if (burn && !s.tokens) emit('dry');
        if (e.state === 'error') { const o = s.orders[0]; if (!e.hurt && e.since > ERROR_LIMIT && o) { e.hurt = true; o.bad++; o.progress *= .85; note(`${e.name}: помилка потрапила в «${o.title}»`); emit('bug', { e, o }); } if (e.since > ERROR_LIMIT + 8) work(e); }
        else if (e.since > e.until) { if (e.state === 'fight' && e.lead) { for (const x of [e, find(e.mate)]) if (x) { x.loyalty = clamp(x.loyalty - 4); x.energy = clamp(x.energy - 15); } } if (e.state === 'hide') e.energy = clamp(e.energy + 12); work(e); }
      } else if (e.state === 'break') { e.energy = clamp(e.energy + dt * .9); if (e.habit !== 'none') e.craving = Math.max(0, e.craving - dt * 5); if (e.rest && e.since > 12) { e.rest = false; work(e); } }
    }
    if (s.time >= DAY.end) s.demo ? dawn() : endDay();
  }
  const find = (id) => s.staff.find((e) => e.id === id);

  // ---------- що може гравець ----------
  /** hit | whip | warn | bonus | rest | fire | shoot | repair. Повертає { text, ok, attack }. */
  function act(id, what) {
    const e = find(id); if (!e) return { ok: false, text: '' }; if (e.state === 'broken' && !['shoot', 'repair', 'fire'].includes(what)) return { ok: false, text: '' }; const t = TRAITS[e.trait], guilty = GUILTY.has(e.state), her = e.lady; let text = '', attack = false;
    const back = () => { const m = find(e.mate); if (m && m.mate === e.id) work(m); work(e); };
    if (what === 'hit' || what === 'whip') {
      const k = what === 'whip' ? 1.6 : 1; s.stats.hits++; if (guilty) s.stats.caught++; e.fear = clamp(e.fear + 20 * k); e.loyalty = clamp(e.loyalty - t.hit * 1.5 * k * (guilty ? 1 : 2.2)); e.rage += t.rage * k * (guilty ? 1 : 1.4); text = guilty ? 'Повертається до роботи' : 'За що? Він же працював'.replace('Він', her ? 'Вона' : 'Він').replace('працював', her ? 'працювала' : 'працював'); if (e.state !== 'attack') guilty ? back() : null;
    } else if (what === 'warn') {
      s.stats.warns++; if (!guilty) { e.loyalty = clamp(e.loyalty - 3); e.warned++; text = e.state === 'break' ? 'Зараз же перерва' : 'Зауваження ні за що'; } else { const ok = rng() < t.warn - e.warned * .1; e.warned++; e.fear = clamp(e.fear + 6); e.loyalty = clamp(e.loyalty - 1); s.stats.caught++; if (ok) back(); text = ok ? 'Вибачте, вже працюю' : 'Ага, зараз…'; if (!ok) return { ok: false, text }; }
    } else if (what === 'bonus') {
      if (s.money < BONUS) return { ok: false, text: 'Не вистачає грошей' }; s.money -= BONUS; s.today.spent += BONUS; e.loyalty = clamp(e.loyalty + 15); e.rage = 0; e.buff = 150; text = guilty ? 'Премія за халтуру? Дякую!' : 'Дякую, шефе!'; if (guilty) for (const o of s.staff) if (o !== e) o.loyalty = clamp(o.loyalty - 4);
    } else if (what === 'rest') { if (e.state === 'attack') return { ok: false, text: 'Не слухає' }; const m = find(e.mate); if (m && m.mate === e.id) work(m); set(e, 'break', { rest: true, place: 'coffee' }); e.loyalty = clamp(e.loyalty + 5); e.energy = clamp(e.energy + 20); e.rage *= .4; text = 'Дякую, я швидко'; }
    else if (what === 'fire') { s.stats.fired++; for (const o of s.staff) if (o !== e) { o.fear = clamp(o.fear + 10); o.loyalty = clamp(o.loyalty - (guilty ? 1 : 5)); } note(`Звільнено: ${e.name}`); leave(e, 'fired'); return { ok: true, text: 'Збирає речі' }; }
    else if (what === 'shoot') {
      s.stats.shots++; e.wounds++; e.loyalty = clamp(e.loyalty - 30); e.rage += t.rage * 2; for (const o of s.staff) { o.fear = clamp(o.fear + 30); if (o !== e) o.loyalty = clamp(o.loyalty - 9); }
      if (e.wounds >= 4) { note(`${e.name}: списано на брухт`); leave(e, 'scrap'); return { ok: true, text: 'Списано на брухт', scrap: true }; } const m = find(e.mate); if (m && m.mate === e.id) work(m); e.rage = 0; if (e.state !== 'broken') note(`${e.name}: зламано пострілом`); set(e, 'broken'); return { ok: true, text: 'Зламано. Полагодь або звільни' };
    } else if (what === 'repair') { const cost = e.wounds * REPAIR; if (!cost || s.money < cost) return { ok: false, text: 'Не вистачає грошей' }; s.money -= cost; s.today.spent += cost; e.wounds = 0; e.loyalty = clamp(e.loyalty + 10); emit('repaired', { e }); if (e.state === 'broken') work(e); return { ok: true, text: 'Полагоджено' }; }
    if (['hit', 'whip', 'shoot'].includes(what) && e.rage >= 100 && e.state !== 'attack') { set(e, 'attack'); attack = true; text = 'Нападає!'; }
    return { ok: true, text, attack };
  }
  function calm(id) { const e = find(id); if (e) { e.rage = 0; e.fear = clamp(e.fear + 10); work(e); } }
  /** Витрачає одну штуку або ковток купленого. */
  function spend(id) { if (!(s.shop[id] > 0)) return false; s.shop[id]--; return true; }
  function reward(n, text) { s.money += n; if (s.today) s.today.earned += n; note(text); }
  /** Секретарку теж можна зламати: без неї пошти немає. */
  function clerk(what) { const c = s.secretary; if (what === 'shoot') { if (!c.broken) note(`${c.name}: зламано пострілом`); c.broken = true; return true; } if (!c.broken || s.money < REPAIR) return false; s.money -= REPAIR; s.today.spent += REPAIR; c.broken = false; return true; }
  function beaten() { const n = Math.min(s.money, 40); s.money -= n; s.today.spent += n; s.time = Math.min(DAY.end - 1, s.time + 20); note(`Тебе побили: лікування ${n} $`); }
  function buy(id) { const it = SHOP.find((x) => x.id === id); if (!it || s.money < it.price || (!it.many && s.shop[id])) return false; s.money -= it.price; s.today.spent += it.price; if (id === 'tokens') { s.tokens += 300; s.budget += 300; } else s.shop[id] = it.count ? (s.shop[id] ?? 0) + it.count : true; emit('bought', { id }); return true; }

  // ---------- вечір ----------
  function note(text) { s.today?.notes.push({ t: s.time, text }); emit('note', { text }); }
  function endDay() {
    const q = quota(), met = s.value >= q, wages = s.staff.reduce((a, e) => a + (e.state === 'broken' ? 0 : e.wage), 0); s.money -= wages; const quits = [];
    for (const o of [...s.orders]) if (--o.days <= 0) finish(o, `${o.title}: термін минув`, 0);
    for (const e of [...s.staff]) { e.days++; if (e.unknown) { e.found = e.unknown; e.unknown = null; } if (met) e.loyalty = clamp(e.loyalty + 4); if (e.loyalty <= 8) { quits.push(e.name); leave(e, 'quit'); } }
    if (!met) s.strikes++; const over = s.strikes >= 2 ? 'Дві невиконані квоти. Власник забрав офіс.' : s.money < -100 ? 'Борги більші за 100 $. Офіс закрито.' : null, won = !over && s.day === WEEK;
    s.report = { day: s.day, value: Math.round(s.value), quota: q, met, wages, earned: s.today.earned, spent: s.today.spent, money: s.money, wasted: Math.round(s.wasted), used: Math.round(s.budget - s.tokens), notes: s.today.notes.slice(-8), quits, over, won, strikes: s.strikes, team: s.staff.map((e) => ({ name: e.name, job: jobName(e), work: Math.round(e.today), idle: Math.round(e.idle), found: e.found })) };
    s.history.push({ day: s.day, value: s.report.value, quota: q }); s.phase = over ? 'over' : 'report'; emit('evening');
  }
  function next() { if (s.phase !== 'report') return false; for (const e of s.staff) e.found = null; s.day++; s.pause = null; morning(); emit('morning'); return true; }

  const known = (e, key) => e.unknown !== key;
  /** Збережена гра або нова. */
  function load(save) { events.length = 0; if (save?.day) { s = save; nextId = 1 + Math.max(0, ...[...s.staff, ...s.candidates, ...s.offers, ...s.orders].map((x) => x.id)); } else reset(); }
  load(save);
  return {
    get state() { return s; }, get quota() { return quota(); }, get busy() { return s.staff.filter((e) => e.state === 'work').length; }, get mood() { return s.staff.length ? s.staff.reduce((a, e) => a + e.loyalty, 0) / s.staff.length : 60; },
    drain() { return events.splice(0); }, update, take, first, begin, mail, deliver, hire, act, calm, beaten, buy, next, find, clerk, spend, reward, REPAIR, known, jobName, traitName, fit, power, repairCost: (e) => e.wounds * REPAIR, BONUS, MAX_ORDERS, get TEAM() { return team(); }, demo, load,
    restart() { events.length = 0; reset(); emit('morning'); }, export: () => JSON.parse(JSON.stringify(s)),
  };
}
