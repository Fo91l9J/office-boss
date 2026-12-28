// Стартовий екран: герой стоїть посеред живого офісу, поруч вибір демо, звичайної гри й самого героя.
import { HEROES } from './doll.js';
import { CODE, tidy } from './net.js';

const CSS = `
.menu { position: fixed; inset: 0; z-index: 25; display: flex; align-items: center; padding: 24px clamp(24px, 7vw, 110px); background: linear-gradient(90deg, #14181ae6 0, #14181ab0 34%, transparent 62%); } .menu[hidden] { display: none; }
.menu > div { width: min(400px, 100%); max-height: 100%; overflow: auto; padding: 4px; } .menu h1 { margin: 0; font-size: clamp(40px, 6vw, 68px); line-height: 1; font-weight: 700; letter-spacing: -.02em; } .menu .line { min-height: 2.8em; margin: 14px 0 20px; font-size: 18px; }
.menu button { display: block; width: 100%; margin-top: 10px; padding: 13px 18px; border: 0; border-radius: 6px; background: #323b40; color: #f1f0ea; font: inherit; text-align: left; cursor: pointer; } .menu button b { display: block; font-size: 18px; font-weight: 650; } .menu button:hover { background: #414c52; } .menu button:focus-visible { outline: 3px solid #fff; outline-offset: 2px; }
.menu .go { background: #f2b632; color: #1b1f22; } .menu .go:hover { background: #ffc84c; } .menu .who { display: flex; gap: 10px; margin-top: 22px; align-items: center; } .menu .who button { margin: 0; padding: 10px 14px; text-align: center; font-weight: 600; } .menu .who [aria-pressed=true] { box-shadow: inset 0 0 0 2px #f2b632; } .menu .note { margin-top: 16px; color: #c4cbc8; font-size: 14px; }
.menu .pane[hidden] { display: none; } .menu .code { margin: 8px 0 4px; font-size: 44px; font-weight: 700; letter-spacing: .12em; user-select: all; } .menu label { display: block; margin-top: 22px; font-weight: 600; } .menu input { box-sizing: border-box; width: 100%; margin-top: 8px; padding: 11px 16px; border: 2px solid #5b676d; border-radius: 6px; background: #14181a; color: #f1f0ea; font: inherit; font-size: 22px; letter-spacing: .12em; text-transform: uppercase; } .menu input:focus { border-color: #f2b632; outline: none; } .menu .say { min-height: 1.4em; margin: 12px 0 0; } .menu .say.bad { color: #ffb39e; } .menu button:disabled { opacity: .55; cursor: default; }
body.in-menu .hud, body.in-menu .inv, body.in-menu #hint, body.in-menu #toast { visibility: hidden; }`;
const LINES = ['Роботи самі себе не насварять. Ходімо!', 'Я бачу, хто курить на терасі. Я все бачу.', 'Щелепа вставна, зате характер свій.', 'Хто знову побився біля кавомашини?!', 'Працюємо! Ну, хоч хтось.'];

/** saved: збережена гра або null. onStart(mode): 'demo' | 'load' | 'new'. */
export function createMenu({ room: invited, onRoom, onJoin, onLeaveRoom, saved, crowd, hero, onHero, onStart, onTalk }) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style); const root = document.createElement('div'); root.className = 'menu'; document.body.append(root); document.body.classList.add('in-menu');
  let open = true, sure = false, next = .6, line = -1; const touch = matchMedia('(hover: none) and (pointer: coarse)').matches;
  const load = saved ? `<button type="button" data-m="load"><b>Продовжити гру</b>День ${saved.day}</button>` : '';
  root.innerHTML = `<div><h1>Бос офісу</h1><p class="line" aria-live="off"></p>
    <div class="pane" data-p="main"><button type="button" class="go" data-m="demo"><b>Демо: повний офіс</b>${crowd} роботів уже працюють, курять і б’ються</button>
    ${load}<button type="button" data-m="new"><b>Нова гра</b><span>Почни з одного робота, наймай і виконуй квоту</span></button>
    <button type="button" data-go="coop"><b>Грати з другом</b>Удвох в одному офісі через інтернет</button></div>
    <div class="pane" data-p="coop" hidden><button type="button" class="go" data-go="create"><b>Створити кімнату</b>Отримаєш код для друга</button>
      <form><label for="room-code">Або введи код друга</label><input id="room-code" maxlength="7" autocomplete="off" autocapitalize="characters" spellcheck="false"><button><b>Зайти до друга</b></button></form><button type="button" data-go="main">Назад</button><p class="note">Код проходить через безкоштовний сервер PeerJS, гра йде напряму між вами, а якщо мережі не пускають, зашифровано через публічний сервер HiveMQ або Mosquitto. Ці сервери, а за прямого з’єднання й друг, бачать твою IP-адресу.</p></div>
    <div class="pane" data-p="host" hidden><p>Код кімнати</p><p class="code"></p><button type="button" data-go="copy"><b>Скопіювати посилання для друга</b></button><p>Обери гру. Друг зайде, щойно вона почнеться, або пізніше.</p>
      <button type="button" class="go" data-m="demo"><b>Демо: повний офіс</b>${crowd} роботів</button>${load}<button type="button" data-m="new"><b>Нова гра</b><span>Один робот і квота на двох</span></button><button type="button" data-go="leave">Закрити кімнату</button></div>
    <p class="say" role="status"></p>
    <div class="who" role="group" aria-label="Герой">${HEROES.map((h, i) => `<button type="button" data-h="${i}" aria-pressed="${i === hero}">${h.name}</button>`).join('')}</div>
    <p class="note">${touch ? 'Для гри потрібні клавіатура й миша: на телефоні вона не керується.' : 'Клавіатура й миша, краще зі звуком. Збереження лежить лише у твоєму браузері.'}</p></div>`;
  const text = root.querySelector('.line'), note = root.querySelector('.say'), input = root.querySelector('input'); let code = '';
  function pane(p) { for (const o of root.querySelectorAll('.pane')) o.hidden = o.dataset.p !== p; root.querySelector(`[data-p=${p}] button, [data-p=${p}] input`)?.focus({ preventScroll: true }); }
  function room(t = '', bad = false) { note.textContent = t; note.classList.toggle('bad', bad); root.querySelectorAll('[data-p=coop] button').forEach((b) => { b.disabled = b.dataset.go !== 'main' && !!t && !bad; }); }
  async function go(to, b) {
    if (to === 'create') { room('Створюю кімнату…'); code = await onRoom() ?? ''; if (!code) return; room(); root.querySelector('.code').textContent = code; pane('host'); }
    else if (to === 'copy') { const link = `${location.origin}${location.pathname}#room=${code}`; try { await navigator.clipboard.writeText(link); room('Скопійовано. Надішли другові.'); } catch { room(link); } }
    else { onLeaveRoom(); room(); pane(to === 'leave' ? 'coop' : to); }
  }
  function join(c) { c = tidy(c); if (!CODE.test(c)) return room('Код має шість літер або цифр.', true); input.value = c; room('З’єднуюся…'); onJoin(c); }
  root.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); join(input.value); });
  function start(mode) { if (mode === 'new' && saved && !sure) { sure = true; for (const o of root.querySelectorAll('[data-m=new] span')) o.textContent = `Точно? Збережений день ${saved.day} зникне. Натисни ще раз`; return; } leave(); onStart(mode); }
  function leave() { open = false; root.hidden = true; document.body.classList.remove('in-menu'); document.activeElement?.blur?.(); }
  root.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.m) return start(b.dataset.m); if (b.dataset.go) return void go(b.dataset.go, b); if (!b.dataset.h) return; for (const o of root.querySelectorAll('[data-h]')) o.setAttribute('aria-pressed', o === b); onHero(+b.dataset.h); next = 0; });
  for (const t of ['pointerdown', 'mousedown', 'pointerup', 'wheel', 'keydown']) root.addEventListener(t, (e) => e.stopPropagation());
  root.querySelector('.go').focus({ preventScroll: true });
  if (invited) { pane('coop'); input.value = tidy(invited); room('Тебе запросили. Обери героя й натисни «Зайти до друга».', true); note.classList.remove('bad'); }
  /** Зв'язок зник: можна зайти ще раз або вийти. */
  function lost(t, c) { const d = document.createElement('div'); d.className = 'menu'; d.innerHTML = '<div role="alertdialog" aria-label="Зв’язок обірвався"><h1>Друга не чути</h1><p class="line"></p><button type="button" class="go"><b>Зайти ще раз</b></button><button type="button">У меню</button></div>'; d.querySelector('.line').textContent = t; const [again, quit] = d.querySelectorAll('button'); again.onclick = () => { location.hash = `room=${c}`; location.reload(); }; quit.onclick = () => { history.replaceState(null, '', location.pathname + location.search); location.reload(); }; for (const e of ['pointerdown', 'mousedown', 'keydown']) d.addEventListener(e, (x) => x.stopPropagation()); document.body.append(d); again.focus(); }
  return { room, leave, lost, get open() { return open; }, start, update(dt) { if (!open || (next -= dt) > 0) return; next = 6; line = (line + 1) % LINES.length; text.textContent = `«${LINES[line]}»`; onTalk(2.2, line); } };
}
