// Живі екрани: панелі моніторів зі справжньою статистикою та дошка плану в переговорній.
import * as THREE from 'three';
import { canvasTexture, FONT } from './kit.js';

const PW = 768, PH = 432, COLS = 2, ROWS = 3;
const INK = '#10171b', TEXT = '#eef2ef', MUTED = '#93a29d', LINE = '#26323a', YELLOW = '#f2b632', GREEN = '#7fd6a0';
const font = (px, weight = 500, family = FONT) => `${weight} ${px}px ${family}`;
const HAND = '"Comic Sans MS", "Chalkboard SE", cursive';
const fit = (g, value, max) => { const text = String(value ?? ''); let t = text; while (t && g.measureText(t === text ? t : `${t}…`).width > max) t = t.slice(0, -1); return t === text ? t : `${t.trimEnd()}…`; };
const clock = (ts) => new Date(ts).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Kyiv' });
const thousands = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(2).replace('.', ',')} млн` : n >= 1000 ? `${(n / 1000).toFixed(n < 1e5 ? 1 : 0).replace('.', ',')} тис.` : String(n));

export const PANEL = { activity: 0, files: 1, work: 2, tokens: 3, feed: 4, plan: 5 };

export function createPanels() {
  const atlas = canvasTexture(PW * COLS, PH * ROWS), { g } = atlas;
  const material = new THREE.MeshBasicMaterial({ map: atlas.texture });
  const rect = (i) => [(i % COLS) / COLS, 1 - (Math.floor(i / COLS) + 1) / ROWS, 1 / COLS, 1 / ROWS];

  function panel(i, title, note, draw) {
    g.save(); g.translate((i % COLS) * PW, Math.floor(i / COLS) * PH); g.beginPath(); g.rect(0, 0, PW, PH); g.clip();
    g.fillStyle = INK; g.fillRect(0, 0, PW, PH);
    g.fillStyle = TEXT; g.font = font(36, 600); g.fillText(title, 32, 56);
    g.fillStyle = MUTED; g.font = font(24); g.textAlign = 'right'; g.fillText(note, PW - 32, 54); g.textAlign = 'left';
    g.fillStyle = LINE; g.fillRect(32, 78, PW - 64, 2); draw(); g.restore();
  }
  const empty = (text) => { g.fillStyle = MUTED; g.font = font(30); g.fillText(text, 32, 140); };
  function bars(rows, unit = '') {
    const top = Math.max(1, ...rows.map((r) => r[1]));
    rows.slice(0, 6).forEach(([name, n], i) => {
      const y = 118 + i * 52; g.fillStyle = TEXT; g.font = font(28); g.fillText(fit(g, name, 290), 32, y + 8);
      g.fillStyle = LINE; g.fillRect(340, y - 12, 310, 22); g.fillStyle = GREEN; g.fillRect(340, y - 12, 310 * n / top, 22);
      g.fillStyle = TEXT; g.fillText(`${n}${unit}`, 668, y + 8);
    });
  }

  function update({ current = {}, others = [], log = [], stats, plan }) {
    if (!stats) return;
    panel(PANEL.activity, 'Зроблено роботи', 'за сьогодні', () => {
      const v = stats.perMinute, top = Math.max(4, ...v), w = (PW - 64) / v.length;
      g.fillStyle = TEXT; g.font = font(84, 600); g.fillText(v.at(-1), 32, 170); const x = 32 + g.measureText(v.at(-1)).width + 20;
      g.fillStyle = MUTED; g.font = font(28); g.fillText('зараз', x, 168); g.fillText(`усього ${v.reduce((a, b) => a + b, 0)}`, x + 100, 168);
      v.forEach((n, i) => { const h = 190 * n / top; g.fillStyle = i === v.length - 1 ? YELLOW : GREEN; g.fillRect(32 + i * w + 2, PH - 30 - h, w - 4, Math.max(h, 2)); });
    });
    panel(PANEL.files, 'Внесок команди', 'одиниць роботи', () => (stats.files.length ? bars(stats.files.map((f) => [f.name, f.count])) : empty('Ще нічого не зроблено')));
    panel(PANEL.work, 'Чим зайнята команда', 'зараз', () => { const rows = Object.entries(stats.groups).sort((a, b) => b[1] - a[1]); if (rows.length) bars(rows); else empty('Подій ще не було'); });
    panel(PANEL.tokens, 'Токени', current.model || '', () => {
      if (!stats.tokens) return empty('Немає даних');
      g.fillStyle = YELLOW; g.font = font(92, 600); g.fillText(thousands(stats.tokens.output), 32, 190); g.fillStyle = MUTED; g.font = font(28); g.fillText('витрачено сьогодні', 32, 232);
      g.fillStyle = TEXT; g.font = font(48, 600); g.fillText(thousands(stats.tokens.context), 32, 320); g.fillStyle = MUTED; g.font = font(28); g.fillText('лишилося', 32, 360);
      g.fillText(fit(g, current.chat, PW - 64), 32, 406);
    });
    panel(PANEL.feed, 'Журнал', '', () => {
      if (!log.length) return empty('Подій ще не було');
      log.slice(0, 6).forEach((e, i) => {
        const y = 126 + i * 52; g.font = font(24); g.fillStyle = MUTED; g.fillText(clock(e.ts), 32, y);
        g.font = font(28, i ? 500 : 600); g.fillStyle = i ? TEXT : YELLOW; const t = fit(g, e.title, 330); g.fillText(t, 116, y);
        const x = 116 + g.measureText(t).width + 18; g.font = font(24); g.fillStyle = MUTED; g.fillText(fit(g, e.detail, PW - x - 32), x, y);
      });
    });
    panel(PANEL.plan, 'Замовлення', plan ? `${plan.items.filter((i) => i.status === 'completed').length} з ${plan.items.length}` : '', () => {
      if (!plan) return empty('Замовлень немає');
      const done = plan.items.filter((i) => i.status === 'completed').length, now = plan.items.find((i) => i.status === 'in_progress');
      g.fillStyle = TEXT; g.font = font(110, 600); g.fillText(`${Math.round(done / plan.items.length * 100)}%`, 32, 210);
      const w = (PW - 64) / plan.items.length; plan.items.forEach((it, i) => { g.fillStyle = it.status === 'completed' ? GREEN : it.status === 'in_progress' ? YELLOW : LINE; g.fillRect(32 + i * w, 250, w - 6, 26); });
      g.fillStyle = MUTED; g.font = font(28); g.fillText(now ? 'Зараз' : 'Усе зроблено', 32, 330); if (now) { g.fillStyle = TEXT; g.font = font(34, 600); g.fillText(fit(g, now.text, PW - 64), 32, 378); }
    });
    atlas.texture.needsUpdate = true;
  }
  update({ stats: { perMinute: Array(30).fill(0), files: [], groups: {}, startedAt: Date.now(), tokens: null } });
  return { material, rect, update };
}

// Маркерна дошка: пункти з'являються літера за літерою, доки робот стоїть біля неї з маркером.
export function createPlanBoard({ x, y, z, w, h }) {
  const W = 1456, Hh = Math.round(W * h / w), CPS = 26;
  const { texture, g } = canvasTexture(W, Hh);
  const material = new THREE.MeshStandardMaterial({ map: texture, roughness: .22, emissive: '#ffffff', emissiveMap: texture, emissiveIntensity: .12 });
  const pen = new THREE.Vector3(x, 1.4, z);
  const COLORS = { ink: '#25486e', done: '#2f8a57', now: '#c9481f', todo: '#2b3135' };
  const TEXT_W = 900;
  let STEP = 60; // короткий план пишеться більшими літерами
  let plan = null, shown = Infinity, sinceDraw = 1;
  const total = () => (plan ? plan.items.reduce((n, i) => n + i.text.length + 6, 0) : 0);
  const toWorld = (u, v) => pen.set(x + w / 2 - u / W * w, y + h / 2 - v / Hh * h, z);

  function draw() {
    g.fillStyle = '#f7f8f5'; g.fillRect(0, 0, W, Hh); g.lineCap = g.lineJoin = 'round';
    g.fillStyle = COLORS.ink; g.font = font(64, 700, HAND); g.fillText(plan ? 'Замовлення' : 'Замовлень немає', 48, 84);
    if (!plan) { texture.needsUpdate = true; return; }
    g.strokeStyle = COLORS.ink; g.lineWidth = 5; g.beginPath(); g.moveTo(48, 104); g.quadraticCurveTo(130, 96, 215, 106); g.stroke();
    let left = shown;
    plan.items.forEach((it, i) => {
      if (left <= 0) return;
      const v = 128 + (i + .62) * STEP, color = { completed: COLORS.done, in_progress: COLORS.now }[it.status] ?? COLORS.todo;
      g.strokeStyle = g.fillStyle = color; g.lineWidth = 4; g.strokeRect(52, v - 30, 32, 32);
      if (it.status === 'completed') { g.lineWidth = 6; g.beginPath(); g.moveTo(57, v - 14); g.lineTo(68, v - 3); g.lineTo(94, v - 42); g.stroke(); }
      if (it.status === 'in_progress') { g.beginPath(); g.moveTo(60, v - 24); g.lineTo(76, v - 14); g.lineTo(60, v - 4); g.fill(); }
      let size = Math.min(60, Math.round(STEP * .66)); g.font = font(size, 400, HAND); while (g.measureText(it.text).width > TEXT_W && size > 26) g.font = font(--size, 400, HAND);
      const part = it.text.slice(0, Math.max(0, Math.floor(left - 6))); g.fillText(part, 112, v);
      if (left < it.text.length + 6) toWorld(112 + g.measureText(part).width, v - 12);
      left -= it.text.length + 6;
    });
    // Праворуч схема: ланцюжок кроків, що росте разом зі списком.
    const n = plan.items.length, ratio = shown === Infinity ? 1 : Math.min(1, shown / Math.max(1, total())), k = Math.ceil(n * ratio), cols = 3;
    for (let i = 0; i < k; i++) {
      const row = Math.floor(i / cols), at = row % 2 ? cols - 1 - (i % cols) : i % cols, cx = 1120 + at * 120, cy = 210 + row * 120, s = plan.items[i].status;
      if (i) { const pr = Math.floor((i - 1) / cols), pa = pr % 2 ? cols - 1 - ((i - 1) % cols) : (i - 1) % cols; g.strokeStyle = COLORS.ink; g.lineWidth = 4; g.beginPath(); g.moveTo(1120 + pa * 120 + (pr === row ? Math.sign(at - pa) * 36 : 0), 210 + pr * 120 + (pr === row ? 0 : 36)); g.lineTo(cx - (pr === row ? Math.sign(at - pa) * 36 : 0), cy - (pr === row ? 0 : 36)); g.stroke(); }
      g.beginPath(); g.arc(cx, cy, 33, 0, 7); g.fillStyle = { completed: '#bfe5cd', in_progress: '#ffd9a8' }[s] ?? '#fff'; g.fill(); g.strokeStyle = { completed: COLORS.done, in_progress: COLORS.now }[s] ?? COLORS.todo; g.lineWidth = 4; g.stroke();
      g.fillStyle = COLORS.todo; g.font = font(36, 700, HAND); g.textAlign = 'center'; g.fillText(i + 1, cx, cy + 13); g.textAlign = 'left';
    }
    texture.needsUpdate = true;
  }
  draw();
  return {
    material, pen,
    get id() { return plan?.id ?? 0; },
    get finished() { return shown >= total(); },
    // rewrite: новий план пишеться з чистої дошки, інакше оновлюються лише позначки.
    setPlan(next, rewrite) { const same = JSON.stringify(next) === JSON.stringify(plan); plan = next; STEP = (Hh - 150) / Math.max(5, plan?.items.length ?? 5); if (rewrite) { shown = 0; toWorld(112, 128 + STEP * .5); } else if (same) return; draw(); },
    write(dt) { if (shown >= total()) { if (shown !== Infinity) { shown = Infinity; draw(); } return; } shown += dt * CPS; if ((sinceDraw += dt) > .07) { sinceDraw = 0; draw(); } },
    showAll() { shown = Infinity; draw(); },
  };
}

// Великий екран зали: хто зараз працює, що робить, план і стрічка дій.
export function createWall() {
  const W = 1920, Hh = 1000, { texture, g } = canvasTexture(W, Hh), material = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false });
  const TONE = { work: GREEN, think: '#a9b8ff', ask: YELLOW, idle: '#8fb4c4' }, NAME = { work: 'працює', think: 'думає', ask: 'чекає на тебе', idle: 'відпочиває' };
  let state = null, shown = '';
  const ago = (ts) => { const s = Math.max(0, Math.round((Date.now() - ts) / 1000)); return s < 5 ? 'щойно' : s < 60 ? `${s} с` : s < 3600 ? `${Math.floor(s / 60)} хв` : `${Math.floor(s / 3600)} год`; };
  function draw() {
    const { current: c, others, log, plan, stats } = state, tone = TONE[c.mode] ?? TONE.idle;
    g.fillStyle = '#0d1417'; g.fillRect(0, 0, W, Hh);
    // Ліворуч зверху: головна робота великими літерами.
    g.fillStyle = tone; g.beginPath(); g.arc(78, 78, 15, 0, 7); g.fill(); g.font = font(38, 600); g.fillText(NAME[c.mode] ?? NAME.idle, 112, 91);
    g.fillStyle = MUTED; g.font = font(34); g.fillText(fit(g, [c.model, c.chat || c.project].filter(Boolean).join(', '), 760), 420, 91);
    g.fillStyle = TEXT; g.font = font(92, 700); g.fillText(fit(g, c.title, 1120), 60, 210);
    g.fillStyle = '#b9c5c0'; g.font = font(44); g.fillText(fit(g, c.detail, 1120), 60, 278);
    // Ліворуч знизу: стрічка дій.
    g.fillStyle = LINE; g.fillRect(60, 326, 1120, 3); g.fillStyle = MUTED; g.font = font(30, 600); g.fillText('Останні дії', 60, 380);
    log.slice(0, 7).forEach((e, i) => {
      const y = 444 + i * 72; g.fillStyle = i ? '#3a4a50' : tone; g.beginPath(); g.arc(72, y - 12, i ? 8 : 12, 0, 7); g.fill(); if (i < Math.min(log.length, 7) - 1) g.fillRect(70, y + 6, 4, 44);
      g.fillStyle = i ? '#dfe6e2' : TEXT; g.font = font(38, i ? 500 : 700); const t = fit(g, e.title, 460); g.fillText(t, 108, y);
      const x = 108 + g.measureText(t).width + 26; g.fillStyle = MUTED; g.font = font(32); g.fillText(fit(g, e.detail, 1010 - x), x, y); g.textAlign = 'right'; g.fillText(ago(e.ts), 1180, y); g.textAlign = 'left';
    });
    if (!log.length) { g.fillStyle = MUTED; g.font = font(36); g.fillText('Дій ще не було', 60, 450); }
    // Праворуч: план і команда.
    g.fillStyle = '#151f23'; g.fillRect(1240, 0, W - 1240, Hh); const X = 1290, R = W - 1240 - 100;
    const items = plan?.items ?? [], done = items.filter((i) => i.status === 'completed').length;
    g.fillStyle = MUTED; g.font = font(30, 600); g.fillText('Замовлення', X, 88); g.textAlign = 'right'; g.fillText(items.length ? `${done} з ${items.length}` : 'немає', X + R, 88); g.textAlign = 'left';
    if (items.length) {
      g.fillStyle = LINE; g.fillRect(X, 112, R, 14); g.fillStyle = GREEN; g.fillRect(X, 112, R * done / items.length, 14);
      const from = Math.max(0, Math.min(items.length - 7, items.findIndex((i) => i.status !== 'completed') - 2));
      items.slice(from, from + 7).forEach((it, i) => { const y = 182 + i * 54, now = it.status === 'in_progress', ok = it.status === 'completed'; g.strokeStyle = g.fillStyle = ok ? GREEN : now ? YELLOW : '#5a6a70'; g.lineWidth = 4;
        if (ok) { g.beginPath(); g.moveTo(X + 2, y - 12); g.lineTo(X + 10, y - 3); g.lineTo(X + 25, y - 23); g.stroke(); } else { g.beginPath(); g.arc(X + 13, y - 12, 10, 0, 7); if (now) g.fill(); else g.stroke(); }
        g.fillStyle = ok ? MUTED : TEXT; g.font = font(32, now ? 700 : 500); g.fillText(fit(g, it.text, R - 46), X + 46, y); });
    }
    const top = items.length ? 182 + Math.min(items.length, 7) * 54 + 30 : 150; g.fillStyle = LINE; g.fillRect(X, top - 20, R, 3);
    g.fillStyle = MUTED; g.font = font(30, 600); g.fillText(others.length ? `У команді: ${others.length}` : 'Команди ще немає', X, top + 36);
    others.slice(0, Math.max(0, Math.floor((Hh - 150 - top - 70) / 84))).forEach((o, i) => { const y = top + 98 + i * 84; g.fillStyle = TONE[o.mode] ?? TONE.idle; g.fillRect(X, y - 30, 6, 62); g.fillStyle = TEXT; g.font = font(32, 600); g.fillText(fit(g, o.title, R - 26), X + 24, y); g.fillStyle = MUTED; g.font = font(26); g.fillText(fit(g, o.chat || o.project || o.detail, R - 26), X + 24, y + 32); });
    // Дії за хвилину тонкою смугою внизу.
    const v = stats?.perMinute ?? [], peak = Math.max(4, ...v), bw = R / Math.max(1, v.length); v.forEach((n, i) => { const h = 74 * n / peak; g.fillStyle = i === v.length - 1 ? YELLOW : '#3f6b57'; g.fillRect(X + i * bw + 1, Hh - 44 - h, bw - 3, Math.max(2, h)); });
    g.fillStyle = MUTED; g.font = font(24); g.fillText('зроблено роботи за день', X, Hh - 14); texture.needsUpdate = true;
  }
  const key = () => state.log.slice(0, 7).map((e) => ago(e.ts)).join();
  return { material, update(s) { state = { others: [], log: [], ...s }; shown = key(); draw(); }, tick() { if (state && key() !== shown) { shown = key(); draw(); } } };
}
