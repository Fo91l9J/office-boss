// Міні-гра щитка: з'єднати обірвані кабелі за кольором і ввімкнути головний автомат.
const WIRES = [['#e5483d', '●', 'червоний'], ['#3f8ff0', '▲', 'синій'], ['#f2b632', '■', 'жовтий'], ['#3fbf6b', '◆', 'зелений'], ['#b86ae0', '✚', 'фіолетовий']];
const CSS = `
.wiring { position: fixed; inset: 0; z-index: 20; display: grid; place-items: center; background: #0b0e10b8; font: inherit; color: #f1f0ea; }
.wiring[hidden] { display: none; }
.wiring .box { position: relative; width: min(680px, 94vw); padding: 20px 24px 22px; border-radius: 8px; background: #2a3034; border: 6px solid #82898c; box-shadow: 0 24px 70px #000a; }
.wiring h2 { margin: 0 0 4px; font-size: 20px; font-weight: 600; } .wiring p { margin: 0 0 14px; color: #c6cac8; font-size: 15px; min-height: 22px; }
.wiring .field { position: relative; height: 340px; border-radius: 4px; background: #15191b; touch-action: none; }
.wiring svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.wiring .end { position: absolute; width: 74px; height: 44px; margin-top: -22px; border: 0; border-radius: 4px; color: #111; font: 700 20px/44px system-ui; cursor: grab; padding: 0; }
.wiring .end.l { left: 0; } .wiring .end.r { right: 0; } .wiring .end[data-done] { opacity: .75; cursor: default; }
.wiring .end:focus-visible, .wiring .main:focus-visible, .wiring .x:focus-visible { outline: 3px solid #fff; outline-offset: 2px; } .wiring .end[aria-pressed=true] { outline: 3px solid #fff; }
.wiring .main { margin-top: 16px; width: 100%; height: 52px; border: 0; border-radius: 4px; background: #4a5256; color: #aeb4b3; font: 600 17px system-ui; }
.wiring .main:enabled { background: #f2b632; color: #1b1f22; cursor: pointer; }
.wiring .x { position: absolute; right: 12px; top: 12px; width: 40px; height: 40px; border: 0; border-radius: 4px; background: transparent; color: #f1f0ea; font-size: 22px; cursor: pointer; }
.wiring.zap .box { animation: zap .28s; } @keyframes zap { 20% { transform: translate(-7px, 3px); } 45% { transform: translate(6px, -4px); } 70% { transform: translate(-4px, 2px); } }
@media (prefers-reduced-motion: reduce) { .wiring.zap .box { animation: none; } }`;
const shuffle = (list) => { for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } return list; };

export function createWiring({ sound, onClose }) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  const root = document.createElement('div'); root.className = 'wiring'; root.hidden = true; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Щиток');
  root.innerHTML = '<div class="box"><button class="x" type="button" aria-label="Закрити">✕</button><h2>Щиток</h2><p aria-live="polite"></p><div class="field"><svg aria-hidden="true"></svg></div><button class="main" type="button" disabled>Увімкнути головний автомат</button></div>'; document.body.append(root);
  const field = root.querySelector('.field'), svg = root.querySelector('svg'), text = root.querySelector('p'), main = root.querySelector('.main'); let left = [], right = [], links = [], picked = -1, drag = null, broken = false, n = WIRES.length, done = null; const title = root.querySelector('h2');
  const y = (i) => (i + .5) / n * field.clientHeight;
  const curve = (x0, y0, x1, y1, c, w = 12) => `<path d="M${x0} ${y0} C${x0 + 150} ${y0 + 26} ${x1 - 150} ${y1 + 26} ${x1} ${y1}" fill="none" stroke="#0008" stroke-width="${w + 5}" stroke-linecap="round"/><path d="M${x0} ${y0} C${x0 + 150} ${y0 + 26} ${x1 - 150} ${y1 + 26} ${x1} ${y1}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
  function draw() { const W = field.clientWidth; svg.setAttribute('viewBox', `0 0 ${W} ${field.clientHeight}`); svg.innerHTML = links.map(([a, b]) => curve(70, y(a), W - 70, y(b), WIRES[left[a]][0])).join('') + (drag ? curve(70, y(drag.i), drag.x, drag.y, WIRES[left[drag.i]][0]) : ''); }
  function join(a, b) {
    if (a < 0 || links.some((l) => l[0] === a || l[1] === b)) return;
    if (left[a] !== right[b]) { sound?.spark?.(null); text.textContent = 'Іскрить! Кольори мають збігатися.'; root.classList.remove('zap'); void root.offsetWidth; root.classList.add('zap'); return; }
    links.push([a, b]); sound?.click?.(null); for (const e of field.querySelectorAll('.end')) if ((e.dataset.side === 'l' && +e.dataset.i === a) || (e.dataset.side === 'r' && +e.dataset.i === b)) e.dataset.done = '';
    const rest = n - links.length; text.textContent = rest ? `Лишилося з'єднати: ${rest}` : 'Кабелі на місці. Вмикай.'; main.disabled = rest > 0; if (!rest) main.focus();
  }
  function pick(i) { picked = i; for (const e of field.querySelectorAll('.end.l')) e.setAttribute('aria-pressed', String(+e.dataset.i === i)); }
  function deal() {
    links = []; picked = -1; drag = null; { const set = shuffle([0, 1, 2, 3, 4]).slice(0, n); left = shuffle([...set]); do right = shuffle([...set]); while (right.every((v, i) => v === left[i])); } field.querySelectorAll('.end').forEach((e) => e.remove());
    if (!broken) { right = [...left]; links = left.map((_, i) => [i, i]); }
    for (const side of ['l', 'r']) (side === 'l' ? left : right).forEach((w, i) => { const b = document.createElement('button'), [c, mark, name] = WIRES[w]; b.type = 'button'; b.className = `end ${side}`; b.dataset.side = side; b.dataset.i = i; b.style.cssText = `top:${(i + .5) / n * 100}%;background:${c}`; b.textContent = mark; b.setAttribute('aria-label', `${side === 'l' ? 'Ліворуч' : 'Праворуч'}: ${name}`); if (!broken) b.dataset.done = ''; field.append(b); });
    text.textContent = broken ? 'Протягни кожен кабель до гнізда того самого кольору.' : 'Усе справно, кабелі на місці.'; main.disabled = true;
  }
  const local = (e) => { const r = field.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  field.addEventListener('pointerdown', (e) => { const b = e.target.closest('.end.l'); if (!b || 'done' in b.dataset) return; const [x, yy] = local(e); drag = { i: +b.dataset.i, x, y: yy }; pick(drag.i); field.setPointerCapture(e.pointerId); draw(); });
  field.addEventListener('pointermove', (e) => { if (!drag) return; [drag.x, drag.y] = local(e); draw(); });
  field.addEventListener('pointerup', (e) => { if (!drag) return; const [x, yy] = local(e), i = drag.i; drag = null; if (x > field.clientWidth - 110) join(i, Math.max(0, Math.min(n - 1, Math.floor(yy / field.clientHeight * n)))); draw(); });
  field.addEventListener('pointercancel', () => { drag = null; draw(); });
  // Те саме двома натисканнями: ліворуч, потім праворуч (клавіатура й сенсор).
  field.addEventListener('click', (e) => { const b = e.target.closest('.end'); if (!b || 'done' in b.dataset) return; if (b.dataset.side === 'l') pick(+b.dataset.i); else { join(picked, +b.dataset.i); pick(-1); } draw(); });
  function close() { if (root.hidden) return; root.hidden = true; onClose?.(); }
  main.addEventListener('click', () => { broken = false; sound?.bump?.(null, 3, 'metal'); const fn = done; close(); fn?.(); }); root.querySelector('.x').addEventListener('click', close);
  root.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.code === 'Escape') close(); if (e.code === 'Tab') { const list = [...root.querySelectorAll('button:enabled')], i = list.indexOf(document.activeElement); if (e.shiftKey ? i <= 0 : i === list.length - 1) { e.preventDefault(); list[e.shiftKey ? list.length - 1 : 0].focus(); } } });
  for (const t of ['pointerdown', 'pointerup', 'click', 'wheel']) root.addEventListener(t, (e) => e.stopPropagation());
  return { /** count: скільки кабелів з'єднувати; fixed викликається після вмикання. */
    open({ isBroken = true, name = 'Щиток', button = 'Увімкнути головний автомат', count = WIRES.length, fixed }) { broken = isBroken; n = count; done = fixed; title.textContent = name; root.setAttribute('aria-label', name); main.textContent = button; field.style.height = `${count * 68}px`; root.hidden = false; deal(); draw(); (field.querySelector('.end.l:not([data-done])') ?? root.querySelector('.x')).focus(); }, close, get active() { return !root.hidden; } };
}
