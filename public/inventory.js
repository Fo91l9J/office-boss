const ITEMS = [
  { item: null, name: 'Руки', icon: '<path d="M8 13V6.2a1.6 1.6 0 0 1 3.2 0V11M11.2 11V4.6a1.6 1.6 0 0 1 3.2 0V11M14.4 11V6a1.6 1.6 0 0 1 3.2 0v8.200c0 3.800-2.300 6.300-5.800 6.300-2.700 0-4.200-1.200-5.500-3.400l-2.700-4.500a1.500 1.500 0 0 1 2.500-1.700L8 13.500"/>' },
  { item: 'whip', name: 'Батіг', icon: '<path d="M4 20l5.500-5.500M5.800 21.300 2.700 18.200M9.500 14.500c4-4 9.800-3.200 9.800-7.300 0-2.300-1.800-3.700-3.900-3.700-2.200 0-3.700 1.500-3.700 3.300 0 1.700 1.300 2.800 2.800 2.800 1.300 0 2.200-.9 2.200-2M19 13.500c1.600 1.500 1.900 3.700.6 5.800"/>' },
  { item: 'smoke', name: 'Сигарети', icon: '<path d="M3 16.500h13.500v3H3zM13 16.500v3M19 16.500v3M21.500 16.500v3M19 14c0-1.600-.7-2.400-1.900-3-1.200-.7-1.900-1.500-1.900-3 0-1.300.7-2.100 1.600-2.700M21.500 14c0-2.600-1-3.700-2.300-4.500"/>' },
  { item: 'gun', name: 'Пістолет', icon: '<path d="M3 7.500h17.500v4H12l-1 2.500H9.300L8 20H4.200l1.500-6.500C4 13 3 12 3 10.500zM11.500 11.500c.3 1.200 0 2-.8 2.500"/>' },
  { item: 'ak', name: 'Калаш', shop: true, icon: '<path d="M1.500 9.500l5 .3v-1.300h8.500v1.200h8M6.500 9.800 5 15.500H3l.8-4.500-2.300.7zM9 11.700h6v-2M10.500 11.700c0 3 .8 5.300 2.700 7.300l2-1.200c-1.400-1.800-1.900-3.600-1.900-6.100M8 11.700l-.8 3.300H5.300M20.500 9.700V7.500"/>' },
  { item: 'cigar', name: 'Сигара', shop: true, icon: '<path d="M2.500 15h15.500a2.200 2.200 0 0 1 0 4.500H2.500zM6 15v4.500M8.500 15v4.500M21 12c0-1.700-.7-2.600-1.900-3.300-1.200-.7-1.700-1.500-1.700-3.200"/>' },
  { item: 'whisky', name: 'Віскі', shop: true, icon: '<path d="M10 2.500h4v2h-4zM10.500 4.500v3c0 1-3.500 1.500-3.500 3.500v9.500a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V11c0-2-3.500-2.500-3.500-3.500v-3M7 12.500h10v5H7z"/>' },
];

const CSS = `
.inv { position: fixed; left: 50%; bottom: 20px; transform: translateX(-50%); display: flex; gap: 6px; z-index: 5; transition: bottom .3s; user-select: none; }
.inv button { position: relative; width: 54px; height: 54px; padding: 0; display: grid; place-items: center; border: 2px solid transparent; border-radius: 4px; background: #1b1f22d9; color: #f1f0ea; font: inherit; cursor: pointer; }
.inv button[hidden] { display: none; }
.inv button:hover { background: #1b1f22; }
.inv button[aria-pressed=true] { border-color: #f2b632; color: #f2b632; }
.inv button:focus-visible { outline: 2px solid #f1f0ea; outline-offset: 2px; }
.inv svg { width: 28px; height: 28px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.inv span { position: absolute; left: 5px; top: 2px; font-size: 12px; line-height: 16px; font-weight: 600; }
@media (max-width: 1560px) { #hint:not(.gone) ~ .inv { bottom: 88px; } }
@media (prefers-reduced-motion: reduce) { .inv { transition: none; } }`;

export function createInventory({ onSelect } = {}) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);

  const bar = document.createElement('div');
  bar.className = 'inv';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Інвентар');
  let index = 0;
  const buttons = ITEMS.map((it, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.title = it.name;
    b.setAttribute('aria-label', `${it.name}, клавіша ${i + 1}`);
    b.innerHTML = `<span aria-hidden="true">${i + 1}</span><svg viewBox="0 0 24 24" aria-hidden="true">${it.icon}</svg>`;
    b.addEventListener('click', () => select(i));
    bar.append(b);
    return b;
  });
  // Подія не має дійти до вікна, інакше клік по слоту захопить курсор або вдарить.
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'touchstart'])
    bar.addEventListener(type, e => { e.stopPropagation(); if (type === 'mousedown') e.preventDefault(); });
  document.body.append(bar);

  const mark = () => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
  function select(i) {
    if (!ITEMS[i] || i === index || buttons[i].hidden) return;
    index = i;
    mark();
    onSelect?.(ITEMS[i].item);
  }
  mark();
  /** Куплене з'являється в панелі, скінчене зникає. */
  const hidden = (i) => buttons[i].hidden;
  function stock(has) { ITEMS.forEach((it, i) => { if (it.shop) buttons[i].hidden = !has[it.item]; }); if (hidden(index)) select(0); }
  stock({});

  const typing = e => e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]');
  addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing(e)) return;
    if (e.code === 'Digit1') select(0);
    else if (e.code === 'Digit2') select(1);
    else if (e.code === 'Digit3') select(2);
    else if (/^Digit[4-7]$/.test(e.code)) select(e.code[5] - 1);
  });
  // Тачпад шле десятки дрібних подій за один рух, тому накопичення й пауза.
  let sum = 0, last = 0;
  addEventListener('wheel', e => {
    if (e.ctrlKey) return;
    if (e.timeStamp - last < 220) return;
    sum += e.deltaY;
    if (Math.abs(sum) < 30) return;
    let to = index; do to = (to + Math.sign(sum) + ITEMS.length) % ITEMS.length; while (hidden(to)); select(to);
    sum = 0; last = e.timeStamp;
  }, { passive: true });

  return { select, stock, get current() { return ITEMS[index].item; } };
}
