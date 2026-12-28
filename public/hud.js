// Показники дня на екрані та меню дій із роботом.
import { HABITS, clockText } from './rules.js';

const CSS = `
.hud { position: fixed; left: 20px; top: 20px; z-index: 4; width: 250px; padding: 12px 14px; border-radius: 6px; background: #1b1f22e0; pointer-events: none; font-variant-numeric: tabular-nums; }
.hud b { font-size: 19px; font-weight: 650; } .hud .r { display: flex; justify-content: space-between; gap: 10px; } .hud p { margin: 7px 0 3px; } .hud i { display: block; height: 7px; border-radius: 4px; background: #3a444a; overflow: hidden; } .hud i::after { content: ''; display: block; height: 100%; width: calc(var(--v) * 100%); background: var(--c, #7fd6a0); } .hud .warn { color: #f2b632; } .hud .room { margin-top: 7px; color: #9fd8c8; }
.talk { position: fixed; right: 24px; top: 50%; transform: translateY(-50%); z-index: 6; width: 280px; padding: 16px; border-radius: 6px; background: #1b1f22ee; } .talk[hidden] { display: none; } .talk h2 { margin: 0; font-size: 18px; font-weight: 650; } .talk p { margin: 3px 0 9px; color: #b3bcb9; }
.talk button { display: flex; gap: 11px; width: 100%; min-height: 40px; align-items: center; margin-top: 6px; padding: 6px 12px; border: 0; border-radius: 4px; background: #323b40; color: #f1f0ea; font: inherit; font-weight: 600; text-align: left; cursor: pointer; } .talk button:hover { background: #3f4a50; } .talk button kbd { width: 12px; } .talk button.bad { background: #6b2f28; }
.ouch { position: fixed; inset: 0; z-index: 3; pointer-events: none; opacity: 0; background: radial-gradient(ellipse at center, transparent 45%, #b3140ecc 115%); }
.ammo { position: fixed; right: 24px; bottom: 104px; z-index: 4; padding: 8px 14px; border-radius: 4px; background: #1b1f22d9; font-weight: 600; font-variant-numeric: tabular-nums; pointer-events: none; } .ammo[hidden] { display: none; }`;
const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

export function createHud({ rules, staff, onSay = () => {} }) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style); const el = (c) => { const d = document.createElement('div'); d.className = c; document.body.append(d); return d; };
  const box = el('hud'), talk = el('talk'), veil = el('ouch'), ammo = el('ammo'); talk.hidden = ammo.hidden = true; talk.setAttribute('role', 'dialog'); let status = '', clock = 1, target = null, sure = false, pain = 0, drawn = '';
  const ACTS = [['warn', 'Зауваження'], ['bonus', `Премія ${rules.BONUS} $`], ['rest', 'Відпустити на перерву'], ['fire', 'Звільнити']];
  function draw() {
    const s = rules.state, bad = staff.guilty, low = s.tokens < s.budget * .15, seen = s.shop.cameras ? bad.slice(0, 4).map((e) => `<div class="warn">${esc(e.name.split(' ')[0])}: ${staff.place(e)}</div>`).join('') : '';
    const html = s.demo ? `<div class="r"><b>${clockText(s.time)}</b><span>Демо, день ${s.day}</span></div><p class="r"><span>Гроші</span><span>${Math.round(s.money)} $</span></p><div class="r"><span>${s.pause ? s.pause.name : 'Працюють'}</span><span>${s.pause ? '' : `${rules.busy} з ${s.staff.length}`}</span></div>${seen}<div>M: у меню</div>` : `<div class="r"><b>${clockText(s.time)}</b><span>День ${s.day}</span></div><p class="r"><span>Квота</span><span>${Math.round(s.value)} з ${rules.quota} $</span></p><i style="--v:${Math.min(1, s.value / rules.quota)}"></i><p class="r ${low ? 'warn' : ''}"><span>Токени</span><span>${Math.round(s.tokens)}</span></p><i style="--v:${s.budget ? Math.min(1, s.tokens / s.budget) : 0};--c:${low ? '#e2694f' : '#8fb4e0'}"></i><p class="r"><span>Гроші</span><span>${Math.round(s.money)} $</span></p>${s.phase === 'day' ? `<div class="r"><span>${s.pause ? s.pause.name : 'Працюють'}</span><span>${s.pause ? '' : `${rules.busy} з ${s.staff.length}`}</span></div>${seen}` : '<div>День ще не почався</div>'}`;
    const all = html + (status ? `<div class="room">${esc(status)}</div>` : ''); if (all !== drawn) box.innerHTML = drawn = all;
  }
  function drawTalk() { const e = target; talk.setAttribute('aria-label', e.name); talk.innerHTML = `<h2>${esc(e.name)}</h2><p>${rules.jobName(e)}. ${rules.known(e, 'trait') ? rules.traitName(e) : 'Характер невідомий'}. Звички: ${rules.known(e, 'habit') ? HABITS[e.habit].name.toLowerCase() : 'невідомо'}.<br>Довіра ${Math.round(e.loyalty)}, сили ${Math.round(e.energy)}</p>${ACTS.map(([k, t], i) => `<button type="button" data-k="${i}" class="${k === 'fire' ? 'bad' : ''}"><kbd>${i + 1}</kbd>${k === 'fire' && sure ? 'Точно звільнити?' : t}</button>`).join('')}`; }
  function choose(i) { const a = ACTS[i]; if (!a || !target) return; if (a[0] === 'fire' && !sure) { sure = true; return drawTalk(); } const e = target; shut(); onSay(a[0]); staff.act(e, a[0]); }
  function shut() { target = null; sure = false; talk.hidden = true; }
  talk.addEventListener('pointerdown', (e) => { e.stopPropagation(); const b = e.target.closest('button'); if (b) { e.preventDefault(); choose(+b.dataset.k); } });
  // Поки меню відкрите, цифри належать йому, а не слотам.
  addEventListener('keydown', (e) => { if (!target) return; const n = /^Digit([1-9])$/.exec(e.code); if (n) { e.stopImmediatePropagation(); if (!e.repeat) choose(n[1] - 1); } else if (e.code === 'Escape' || (e.code === 'KeyE' && !e.repeat)) { e.stopImmediatePropagation(); shut(); } }, true);
  return {
    status(t) { status = t; }, talk(e) { target = e; sure = false; drawTalk(); talk.hidden = false; }, shut, get talking() { return target; }, ouch() { pain = 1; },
    ammo(n, max, busy) { ammo.hidden = n === null; if (n !== null) { const t = busy ? 'Перезаряджаю' : `${n} з ${max}${n ? '' : ', R перезарядити'}`; if (ammo.textContent !== t) ammo.textContent = t; } },
    update(dt, camera, hidden) { box.style.display = hidden ? 'none' : ''; pain = Math.max(0, pain - dt * 1.4); veil.style.opacity = pain * .8; if (target) { const m = staff.member(target); if (!m || hidden || Math.hypot(m.pos.x - camera.position.x, m.pos.y - camera.position.z) > 3.2) shut(); } if ((clock += dt) < .2) return; clock = 0; draw(); },
  };
}
