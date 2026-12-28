// Увесь звук офісу синтезується на льоту: жодних файлів. Гучність від відстані рахуємо самі,
// PannerNode дає лише напрям, тому кожен звук має точний радіус, за яким він не створює вузлів.
import { Vector3 } from 'three';

const { min, max, hypot, random } = Math;
const clamp = (v, a, b) => min(b, max(a, v));
const rand = (a, b) => a + random() * (b - a);
// Палітра навмисно м'яка: рожевий і коричневий шум, загасаючі синуси-моди, спільна коротка кімната.
const SPEED_OF_SOUND = 343;

/** context: готовий контекст для перевірки (OfflineAudioContext); у грі не потрібен. */
export function createSound({ context = null } = {}) {
  let ctx = null, master = null, room = null, pink = null, brown = null, moped = null;
  const ear = new Vector3(), ahead = new Vector3(0, 0, -1), top = new Vector3(0, 1, 0), loops = new Set();

  function noiseBuffer(next) {
    const b = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate), d = b.getChannelData(0); let e = 0;
    for (let i = 0; i < d.length; i++) { d[i] = next(random() * 2 - 1); e += d[i] * d[i]; }
    const k = .25 / Math.sqrt(e / d.length); for (let i = 0; i < d.length; i++) d[i] *= k;
    // Стик петлі зводимо, щоб довгі звуки не клацали.
    const n = 2048; for (let i = 0; i < n; i++) { const w = i / n, j = d.length - n + i; d[j] = d[j] * (1 - w) + d[0] * w; }
    return b;
  }
  function build(c) {
    ctx = c;
    let a = 0, b = 0, q = 0, z = 0;
    pink = noiseBuffer((w) => { a = .99765 * a + w * .099046; b = .963 * b + w * .2965164; q = .57 * q + w * 1.0526913; return a + b + q + w * .1848; });
    brown = noiseBuffer((w) => (z = (z + .1 * w) / 1.1));
    const soft = ctx.createBiquadFilter(), low = ctx.createBiquadFilter(), squash = ctx.createDynamicsCompressor(), limit = ctx.createWaveShaper(), curve = new Float32Array(1025);
    // Загальний тембр: пологий спад верхів, як у теплих колонок.
    soft.type = 'highshelf'; soft.frequency.value = 2600; soft.gain.value = -9; low.type = 'lowpass'; low.frequency.value = 6500; low.Q.value = .5;
    squash.threshold.value = -20; squash.knee.value = 24; squash.ratio.value = 4; squash.attack.value = .004; squash.release.value = .22;
    for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x) * .8 / Math.tanh(1); } limit.curve = curve;
    master = ctx.createGain(); master.gain.value = .62; master.connect(soft).connect(low).connect(squash).connect(limit).connect(ctx.destination);
    // Кімната: згенерований імпульс, хвіст темнішає з часом.
    const n = Math.floor(ctx.sampleRate * .55), ir = ctx.createBuffer(2, n, ctx.sampleRate), conv = ctx.createConvolver();
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let y = 0; for (let i = 0; i < n; i++) { const t = i / n; y += (random() * 2 - 1 - y) * (.32 - .26 * t); d[i] = y * min(1, i / 300) * Math.exp(-6.2 * t); } }
    conv.buffer = ir; room = ctx.createGain(); room.gain.value = .55; room.connect(conv).connect(master);
    // Мотор шахеда: імпульси з гармоніками до 1,4 кГц і невеликим горбом біля 1 кГц, як на записах.
    const re = new Float32Array(15), im = new Float32Array(15); for (let k = 1; k < 15; k++) { const v = k ** -.6 * Math.exp(-(((k - 1) / 11) ** 2)) + .24 * Math.exp(-(((k - 10) / 2.2) ** 2)), ph = k * .5; re[k] = v * Math.cos(ph); im[k] = v * Math.sin(ph); }
    moped = ctx.createPeriodicWave(re, im);
  }
  if (context) build(context);
  else {
    const wake = () => {
      try { if (!ctx) build(new (window.AudioContext ?? window.webkitAudioContext)()); } catch { return; }
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
    };
    for (const type of ['pointerdown', 'keydown']) addEventListener(type, wake, { capture: true });
  }
  const live = () => !!ctx && (!!context || ctx.state === 'running');

  const setPanner = (p, pos) => { if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z); };
  function panner(pos) {
    const p = ctx.createPanner(); p.panningModel = 'equalpower'; p.distanceModel = 'linear'; p.rolloffFactor = 0; setPanner(p, pos); return p;
  }
  // Спад 1/d із плавним сходженням у нуль на межі reach.
  const loudness = (d, ref, reach) => (d >= reach ? 0 : ref / (ref + d) * (1 - (d / reach) ** 2));

  /** Один звук із кількох шарів. wet = частка кімнати, spread = випадкова зміна висоти. null = нечутно. */
  function voice(pos, { ref = 1.5, reach = 14, gain = 1, spread = .08, late = 0, cut = 0, wet = .3 } = {}) {
    if (!live()) return null;
    const v = gain * (pos ? loudness(ear.distanceTo(pos), ref, reach) : 1) * rand(.85, 1.1); if (!(v > .002)) return null;
    const bus = ctx.createGain(), k = 1 + rand(-spread, spread), base = ctx.currentTime + late + .002; bus.gain.value = v;
    let end = bus;
    if (cut) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut; f.Q.value = .3; end = end.connect(f); }
    if (pos) end = end.connect(panner(pos));
    end.connect(master); if (wet) { const w = ctx.createGain(); w.gain.value = wet; end.connect(w).connect(room); }
    // Плавний підйом і експоненційний хвіст без обриву.
    const shape = (node, t, peak, attack, length) => { const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + attack); g.gain.setTargetAtTime(0, t + attack, length / 4.5); node.connect(g).connect(bus); return t + attack + length * 1.5; };
    const self = {
      /** Шум: 'pink' шурхіт, 'brown' глухий об'єм. */
      air(colour, type, f0, f1, peak, attack, length, delay = 0, q = .6) {
        const t = base + delay, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(); src.buffer = colour === 'pink' ? pink : brown; src.loop = true; f.type = type; f.Q.value = q;
        f.frequency.setValueAtTime(f0 * k, t); f.frequency.exponentialRampToValueAtTime(f1 * k, t + attack + length);
        const stop = shape(src.connect(f), t, peak, attack, length); src.start(t, random() * 2.5); src.stop(stop); return self;
      },
      /** Синус із ковзанням висоти. */
      sine(f0, f1, peak, attack, length, delay = 0) {
        const t = base + delay, o = ctx.createOscillator(); o.frequency.setValueAtTime(f0 * k, t); o.frequency.exponentialRampToValueAtTime(f1 * k, t + attack + length);
        const stop = shape(o, t, peak, attack, length); o.start(t); o.stop(stop); return self;
      },
      /** Тіло предмета: 2–4 загасаючі моди, кожен удар трохи інший. */
      body(f, peak, length, modes, delay = 0, attack = .003) { modes.forEach((m, i) => { const h = f * m * rand(.985, 1.015); self.sine(h, h * .995, peak * rand(.7, 1.1) / (1 + i * 1.6), attack, length / (1 + i * .8), delay); }); return self; },
    };
    return self;
  }
  const WOOD = [1, 2.57, 4.1], PLASTIC = [1, 1.83, 3.2], METAL = [1, 2.32, 3.7], GLASS = [1, 2.1];

  // ---------- постійні звуки ----------
  const osc = (type, f, v, to, stops) => { const o = ctx.createOscillator(), g = ctx.createGain(); if (typeof type === 'string') o.type = type; else o.setPeriodicWave(type); o.frequency.value = f; g.gain.value = v; o.connect(g).connect(to); o.start(); stops.push(o); return o; };
  const wind = (colour, type, f, v, to, stops) => { const n = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); n.buffer = colour === 'pink' ? pink : brown; n.loop = true; b.type = type; b.frequency.value = f; b.Q.value = .5; g.gain.value = v; n.connect(b).connect(g).connect(to); n.start(0, random() * 2); stops.push(n); };
  const muffle = (d) => clamp(2800 / (1 + d / 95), 230, 2800);
  const LOOPS = {
    servers: { ref: 1.3, reach: 6, gain: .11, make(out) {
      const stops = []; wind('brown', 'lowpass', 520, .7, out, stops); wind('pink', 'bandpass', 700, .12, out, stops);
      osc('sine', 118, .1, out, stops); osc('sine', 118.7, .08, out, stops); osc('sine', 236, .025, out, stops);
      return { stops, pitch: () => {} };
    } },
    // Виміряне на записах: крейсерські 5500–6000 об/хв (92–100 Гц), крок гармонік до 107 Гц, енергія до ~1,3 кГц.
    shahed: { ref: 30, reach: 1100, gain: .62, make(out, filter) {
      const f0 = rand(92, 105), stops = [], pitched = [], chop = ctx.createGain(), puff = ctx.createGain();
      const add = (type, k, v, to = chop) => { const o = osc(type, f0 * k, v, to, stops); pitched.push([o.frequency, f0 * k]); return o; };
      chop.gain.value = .74; puff.gain.value = .3;
      const motors = [add(moped, 1, .5), add(moped, 1.004, .3), add('sine', .5, .16)];
      // Оберти повільно плавають, кожен мотор по-своєму.
      for (const [f, cents] of [[rand(.17, .3), 22], [rand(.8, 1.3), 9], [rand(5, 7), 5]]) { const g = ctx.createGain(); g.gain.value = cents; osc('sine', f, 1, g, stops); for (const o of motors) g.connect(o.detune); }
      osc('sine', rand(9, 12), .1, chop.gain, stops); osc('sine', rand(1.4, 2.2), .07, chop.gain, stops);
      // Вихлоп: шум, що пихкає в такт мотору.
      add('sine', 1, .26, puff.gain); wind('pink', 'bandpass', 480, .4, puff, stops); puff.connect(chop); chop.connect(filter); filter.connect(out);
      return { stops, pitch(k) { const t = ctx.currentTime; for (const [p, f] of pitched) p.setTargetAtTime(f * k, t, .1); }, far(d) { filter.frequency.setTargetAtTime(muffle(d), ctx.currentTime, .12); } };
    } },
    water: { ref: 3, reach: 24, gain: .5, make(out) {
      const stops = []; wind('pink', 'bandpass', 1500, .34, out, stops); wind('brown', 'lowpass', 520, .5, out, stops); return { stops, pitch: () => {} };
    } },
    siren: { ref: 3.2, reach: 45, gain: .13, make(out) {
      // М'який двотон: синуси, що плавно переходять між нотами.
      const stops = [], warm = ctx.createBiquadFilter(), lfo = ctx.createOscillator(), depth = ctx.createGain(); warm.type = 'lowpass'; warm.frequency.value = 900; warm.connect(out);
      lfo.frequency.value = .55; depth.gain.value = 58; lfo.connect(depth); lfo.start(); stops.push(lfo);
      for (const [type, f, v] of [['sine', 392, .5], ['triangle', 393.5, .22], ['sine', 196, .16]]) depth.connect(osc(type, f, v, warm, stops).frequency);
      return { stops, pitch: () => {} };
    } },
  };
  // Характер лепету: діапазон, темп складів, нахил мелодії, пауза.
  const MOODS = {
    happy: { f: [330, 540], beat: [.09, .16], bend: 1.28, end: 1.3, gap: .03 }, sad: { f: [200, 290], beat: [.22, .38], bend: .82, end: .68, gap: .08 },
    angry: { f: [140, 215], beat: [.08, .14], bend: .78, end: .7, gap: .02 }, curious: { f: [280, 430], beat: [.11, .2], bend: 1.18, end: 1.55, gap: .05 },
    sleepy: { f: [150, 210], beat: [.32, .52], bend: .87, end: .74, gap: .18 },
  };
  function loop(kind, pos) {
    const def = LOOPS[kind], at = new Vector3().copy(pos), vel = new Vector3(), away = new Vector3(); let node = null, dead = false;
    function shut(fade = .15) {
      if (!node) return; const n = node, t = ctx.currentTime; node = null;
      n.gain.gain.cancelScheduledValues(t); n.gain.gain.setTargetAtTime(0, t, fade / 3); n.stops.forEach((s) => s.stop(t + fade * 2));
    }
    function sync() {
      if (dead || !live()) return;
      const d = ear.distanceTo(at), v = def.gain * loudness(d, def.ref, def.reach);
      if (v < .001) return shut();
      if (!node) {
        const gain = ctx.createGain(), pan = panner(at), filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = muffle(d); gain.gain.value = 0; gain.connect(pan).connect(master);
        node = { gain, pan, ...def.make(gain, filter) };
      }
      setPanner(node.pan, at); node.gain.gain.setTargetAtTime(v, ctx.currentTime, .15); node.far?.(d);
      const out = d > .01 ? away.subVectors(at, ear).divideScalar(d).dot(vel) : 0;
      node.pitch(clamp(SPEED_OF_SOUND / (SPEED_OF_SOUND + out), .7, 1.4));
    }
    const self = { sync, move(p, v) { at.copy(p); if (v) vel.copy(v); else vel.set(0, 0, 0); sync(); }, stop() { if (dead) return; shut(); dead = true; loops.delete(self); } };
    loops.add(self); sync(); return self;
  }

  function listen(camera) {
    camera.getWorldPosition(ear); if (!live()) return;
    camera.getWorldDirection(ahead); top.set(0, 1, 0).applyQuaternion(camera.quaternion);
    const l = ctx.listener;
    if (l.positionX) { l.positionX.value = ear.x; l.positionY.value = ear.y; l.positionZ.value = ear.z; l.forwardX.value = ahead.x; l.forwardY.value = ahead.y; l.forwardZ.value = ahead.z; l.upX.value = top.x; l.upY.value = top.y; l.upZ.value = top.z; }
    else { l.setPosition(ear.x, ear.y, ear.z); l.setOrientation(ahead.x, ahead.y, ahead.z, top.x, top.y, top.z); }
    for (const l2 of loops) l2.sync();
  }

  // ---------- разові звуки ----------
  const NEAR = { ref: 1.1, reach: 6 };
  const bumps = {
    ball: (s, v) => s.sine(132, 82, .5 * v, .004, .2).body(265, .07 * v, .16, PLASTIC).air('brown', 'lowpass', 500, 200, .3 * v, .003, .07),
    box: (s, v) => s.air('brown', 'lowpass', 620, 180, .8 * v, .004, .13).body(118, .22 * v, .12, WOOD).air('pink', 'lowpass', 1300, 600, .1 * v, .01, .09, .01),
    soft: (s, v) => s.air('brown', 'lowpass', 360, 130, .8 * v, .014, .2).air('pink', 'lowpass', 900, 400, .06 * v, .02, .16),
    pot: (s, v) => s.body(410, .22 * v, .14, [1, 1.9, 3.1]).air('brown', 'lowpass', 700, 200, .5 * v, .003, .09),
    duck: (s, v) => { s.air('brown', 'lowpass', 600, 260, .4 * v, .003, .06); if (v > .3) s.sine(420, 610, .1 * v, .02, .1, .02).sine(600, 400, .08 * v, .02, .13, .13); return s; },
    metal: (s, v) => s.body(250, .26 * v, .42, METAL).air('brown', 'lowpass', 700, 200, .5 * v, .003, .1),
    crate: (s, v) => { s.air('brown', 'lowpass', 700, 200, .6 * v, .004, .1).body(165, .15 * v, .1, WOOD); for (let i = 0; i < 3; i++) s.body(rand(900, 1350), .08 * v, .14, GLASS, rand(.01, .09)); return s; },
  };
  let lastSteps = []; // кроки роботів: не більше трьох одночасно

  return {
    listen, loop,
    get running() { return live(); },

    step(pos, { kind = 'player', run = false, surface = 'wood' } = {}) {
      const deck = surface === 'deck';
      if (kind === 'robot') {
        const now = live() ? ctx.currentTime : 0; lastSteps = lastSteps.filter((t) => now - t < .28 && now >= t); if (lastSteps.length > 2 || now - (lastSteps.at(-1) ?? -1) < .05) return;
        const s = voice(pos, { ref: 1.2, reach: 6.5, gain: run ? .5 : .36, spread: .18, wet: .2 }); if (!s) return; lastSteps.push(now);
        // Гумова подушечка й ледь чутний сервопривод.
        s.sine(deck ? 128 : 112, 76, .3, .006, .08).air('brown', 'lowpass', 420, 200, .5, .006, .07).sine(290, 350, .018, .05, .1, .02); return;
      }
      const s = voice(pos, { ref: 1.4, reach: 14, gain: run ? .62 : .42, spread: .16, wet: .22 }); if (!s) return;
      // М'яка підошва: глухий низ, потім легкий шурхіт перекату.
      s.body(205, .035, .07, WOOD, .006, .008).sine(deck ? 98 : 84, deck ? 62 : 55, .2, .008, deck ? .12 : .09).air('brown', 'lowpass', deck ? 420 : 340, 150, .62, .007, .09).air('pink', 'bandpass', rand(700, 950), 480, .05, .03, .11, .035, .5);
      if (deck) s.body(150, .05, .1, WOOD, .004, .006);
    },
    key(pos) {
      const s = voice(pos, { ...NEAR, gain: 1.5, spread: .16, wet: .12 }); if (!s) return;
      s.body(rand(185, 235), .17, .055, WOOD, 0, .003).air('brown', 'lowpass', 900, 350, .4, .003, .035).air('pink', 'lowpass', 1300, 800, .035, .004, .03, rand(.06, .09));
    },
    mouse(pos) {
      const s = voice(pos, { ...NEAR, gain: 2.2, spread: .06, wet: .1 }); if (!s) return;
      for (const [d, v] of [[0, 1], [.085, .55]]) s.body(520, .1 * v, .025, PLASTIC, d, .002).air('pink', 'lowpass', 1500, 800, .12 * v, .002, .018, d);
    },
    marker(pos) {
      const s = voice(pos, { ...NEAR, gain: 1.7, spread: .2, wet: .15 }); if (!s) return;
      const l = rand(.12, .22), up = random() < .5 ? 1.15 : .87; s.air('pink', 'bandpass', 950, 950 * up, .3, .035, l, 0, 1.1).air('brown', 'lowpass', 420, 300, .14, .03, l);
    },
    gulp(pos) {
      const s = voice(pos, { ref: 1.1, reach: 7, gain: .6, spread: .1, wet: .15 }); if (!s) return;
      for (let i = 0; i < 3; i++) { const d = i * .42 + rand(0, .06); s.sine(150, 255, .22, .03, .08, d).sine(235, 115, .24, .02, .12, d + .09).air('brown', 'lowpass', 480, 260, .16, .03, .1, d + .06); }
    },
    open(pos) {
      const s = voice(pos, { ref: 1.5, reach: 10, gain: 1.4, spread: .07 }); if (!s) return;
      s.sine(310, 160, .34, .004, .07).air('brown', 'lowpass', 900, 400, .3, .003, .05).air('pink', 'bandpass', 2100, 1500, .16, .025, .6, .03, .5).body(1050, .03, .16, GLASS, .09).body(1220, .022, .12, GLASS, .48);
    },
    fridge(pos) {
      const s = voice(pos, { ref: 1.5, reach: 9, gain: .7 }); if (!s) return;
      s.air('brown', 'lowpass', 480, 180, .7, .02, .16).sine(88, 60, .24, .01, .15).air('pink', 'lowpass', 500, 900, .06, .1, .3, .06); for (const d of [.18, .27]) s.body(rand(950, 1250), .025, .18, GLASS, d);
    },
    shot(pos) {
      voice(pos, { ref: 4, reach: 160, gain: .85, spread: .08, cut: 1800, wet: .5 })?.air('brown', 'lowpass', 1500, 200, 1.3, .003, .13).sine(128, 52, .5, .004, .13).air('pink', 'lowpass', 1400, 300, .22, .003, .07).air('brown', 'lowpass', 420, 120, .24, .04, .4, .03);
    },
    boom(pos, size = 1) {
      const d = pos ? ear.distanceTo(pos) : 0, big = clamp(size, .3, 3), l = .9 + big * .7;
      voice(pos, { ref: 40 * big, reach: 1400, gain: .72 * min(1.2, .7 + big * .3), late: min(3, d / SPEED_OF_SOUND), cut: clamp(1700 / (1 + d / 120), 200, 1700), spread: .12, wet: .6 })
        ?.air('brown', 'lowpass', 700, 60, 1.5, .016, l).sine(66, 28, .85, .014, l * .8).sine(104, 40, .3, .01, .34).air('brown', 'lowpass', 240, 60, .8, .2, l * 1.8, .12);
    },
    fall(pos, strength = 1) {
      const v = clamp(strength, .12, 1.3), s = voice(pos, { ref: 2, reach: 18, gain: 1.15 * v, spread: .16 }); if (!s) return;
      s.sine(102, 50, .55, .006, .2).air('brown', 'lowpass', 520, 140, .95, .005, .15).body(225, .11, .17, PLASTIC, .004, .005);
      if (v > .4) for (let i = 0; i < 2; i++) s.body(rand(260, 420), .055 / (1 + i), .1, PLASTIC, .09 + i * .09 + rand(0, .05), .004).air('brown', 'lowpass', 500, 200, .24 / (1 + i), .005, .07, .09 + i * .09);
    },
    bump(pos, strength = 1, kind = 'box') {
      const v = clamp(strength, 0, 1.2), s = voice(pos, { ref: 1.8, reach: 14, gain: 1.4, spread: .12 }); if (s && v > .03) (bumps[kind] ?? bumps.box)(s, v);
    },
    beep(pos, v = 1) { voice(pos, { ref: 6, reach: 40, gain: .34 * v, spread: .005, wet: .4 })?.sine(1180, 1180, .4, .008, .12).sine(1180, 1180, .3, .008, .1, .18); },
    click(pos) { voice(pos, { gain: .7, spread: .08 })?.body(620, .16, .06, PLASTIC).body(980, .08, .05, PLASTIC, .05); },
    flush(pos) { voice(pos, { ref: 2, reach: 16, gain: 1, spread: .05, wet: .6 })?.body(420, .12, .06, METAL).air('brown', 'lowpass', 500, 1500, .8, .35, 2.2, .1).air('pink', 'bandpass', 700, 380, .4, .5, 2.6, .2, .5).air('brown', 'lowpass', 900, 220, .35, .8, 3.4, 2.2); },
    /** Дзюрчання струменя у воду: рівне шипіння й бульбашки, тон яких злітає вгору. */
    trickle(pos, sec = 1) {
      const s = voice(pos, { ref: 1.6, reach: 11, gain: 1.15, spread: .05, wet: .55 }); if (!s) return;
      s.air('pink', 'bandpass', 1500, 1350, .3, .1, sec, 0, .7).air('pink', 'bandpass', 620, 700, .34, .1, sec, 0, .9).air('brown', 'lowpass', 420, 380, .4, .12, sec);
      for (let t = .03; t < sec; t += rand(.03, .085)) { const f = rand(420, 1150); s.sine(f, f * rand(1.25, 1.7), rand(.03, .085), .004, rand(.03, .07), t); }
    },
    tap(pos) { voice(pos, { ref: 1.4, reach: 10, gain: .55, wet: .4 })?.air('pink', 'bandpass', 1500, 1300, .3, .1, 3, 0, .5).air('brown', 'lowpass', 700, 500, .3, .1, 3); },
    powerDown(pos) { voice(pos, { gain: 1, spread: .02, wet: .6 })?.body(150, .5, .22, METAL).sine(190, 34, .4, .02, 1.5, .05).air('brown', 'lowpass', 600, 70, .5, .01, 1.1); },
    powerUp(pos) { voice(pos, { gain: .9, spread: .02, wet: .6 })?.body(190, .4, .16, METAL).sine(48, 170, .3, .5, .9, .06).air('brown', 'lowpass', 120, 700, .3, .4, .7, .05); },
    ding(pos) { voice(pos, { ref: 4, reach: 34, gain: .5, spread: .01, wet: .5 })?.body(784, .3, .9, [1, 2.01, 3.02], 0, .004).body(587, .3, 1.1, [1, 2.01, 3.02], .34, .004); },
    spark(pos) { voice(pos, { ref: 1.4, reach: 12, gain: .3, spread: .2 })?.air('pink', 'bandpass', 2100, 1300, .5, .002, .05).air('pink', 'bandpass', 1700, 1100, .35, .002, .06, .07); },
    /** Мультяшна метушня: удар, стукіт, дзенькіт або «боїнь». */
    scuffle(pos) {
      const s = voice(pos, { ref: 3, reach: 26, gain: .6, spread: .3, wet: .3 }), k = random(); if (!s) return;
      if (k < .34) s.sine(170, 62, .5, .004, .13).air('brown', 'lowpass', 700, 200, .7, .004, .1); else if (k < .58) s.body(330, .2, .13, WOOD, 0, .003).body(300, .16, .12, WOOD, .11, .003); else if (k < .78) s.body(rand(520, 860), .14, .3, METAL, 0, .003); else s.sine(210, 520, .22, .01, .16).sine(520, 240, .18, .02, .2, .15);
    },
    pack(pos) { voice(pos, { ref: 1.4, reach: 8, gain: .5, spread: .1 })?.air('pink', 'lowpass', 1500, 700, .3, .02, .07).body(410, .06, .05, WOOD, .09, .003); },
    lighter(pos) { voice(pos, { ref: 1.4, reach: 9, gain: .5, spread: .08 })?.air('pink', 'bandpass', 1500, 2200, .4, .004, .06).body(900, .07, .06, METAL, .05, .002).air('brown', 'lowpass', 500, 320, .4, .05, .5, .09); },
    inhale(pos) { voice(pos, { ref: 1.2, reach: 7, gain: .34, spread: .1 })?.air('pink', 'bandpass', 700, 1250, .3, .35, .45, 0, .6); },
    exhale(pos) { voice(pos, { ref: 1.2, reach: 7, gain: .38, spread: .1 })?.air('pink', 'bandpass', 900, 380, .34, .14, 1, 0, .5); },
    grab() { voice(null, { gain: .5, spread: .14, wet: .1 })?.air('brown', 'lowpass', 600, 280, .6, .02, .12).air('pink', 'lowpass', 1100, 700, .08, .03, .13, .02); },
    toss() { voice(null, { gain: 1, spread: .14, wet: .15 })?.air('pink', 'bandpass', 300, 800, .4, .1, .2, 0, .6).air('brown', 'lowpass', 400, 200, .3, .03, .14); },

    /** Лепет робота: length складів із випадковою мелодією, м'який «мугикальний» тембр. */
    voice(pos, { pitch = 1, mood = 'happy', length = 3 } = {}) {
      const m = MOODS[mood] ?? MOODS.happy, s = voice(pos, { ref: 1.6, reach: 10, gain: .5, spread: .05, wet: .35 }); if (!s) return;
      const n = clamp(Math.round(length), 1, 6), p = clamp(pitch, .5, 2); let t = 0;
      for (let i = 0; i < n; i++) {
        const l = rand(...m.beat), f = rand(...m.f) * p, to = f * (i === n - 1 ? m.end : m.bend ** rand(-.6, 1.2)), v = rand(.2, .28);
        s.sine(f, to, v, l * .3, l * .9, t).sine(f * 2.003, to * 2.003, v * .22, l * .35, l * .7, t).sine(f * .5, to * .5, v * .25, l * .3, l, t).air('pink', 'bandpass', rand(500, 900) * p, rand(600, 1300) * p, .05, l * .3, l, t, 2.5);
        t += l * 1.15 + rand(0, m.gap * 2);
      }
    },
    bang(pos) { voice(pos, { ref: 3, reach: 30, gain: 1, spread: .14, wet: .5 })?.sine(88, 46, .6, .006, .28).air('brown', 'lowpass', 480, 130, 1, .005, .15).body(150, .14, .4, METAL, .003, .006); },
    door(pos) {
      const s = voice(pos, { ref: 2.6, reach: 22, gain: .85, wet: .4 }); if (!s) return;
      s.air('brown', 'lowpass', 300, 420, .55, .16, .6).air('pink', 'bandpass', 380, 520, .12, .18, .55).sine(80, 44, .55, .007, .26, .62).air('brown', 'lowpass', 520, 150, .8, .005, .13, .62).body(190, .08, .26, METAL, .625, .005);
      s.body(360, .1, .12, METAL, .9, .003).sine(118, 74, .26, .005, .1, .905);
    },
    /** Двері: swing клацання клямки, slide рейка, metal важке полотно, shut зачинилися. */
    latch(pos, kind = 'swing') {
      const s = voice(pos, { ref: 1.8, reach: 15, gain: .7, spread: .08, wet: .4 }); if (!s) return;
      if (kind === 'slide') s.air('brown', 'lowpass', 420, 620, .6, .12, .5).air('pink', 'bandpass', 600, 850, .1, .12, .45).sine(96, 62, .2, .01, .1, .52);
      else if (kind === 'shut') s.sine(104, 58, .5, .004, .14).air('brown', 'lowpass', 620, 190, .7, .004, .1).body(310, .05, .1, METAL, .02, .003);
      else s.body(kind === 'metal' ? 250 : 420, .07, .1, METAL, 0, .003).air('brown', 'lowpass', 700, 300, .35, .01, .08).air('brown', 'lowpass', 260, 380, .3, .12, .4, .06);
    },
    switch(pos) { voice(pos, { ref: 2.2, reach: 18, gain: .85, wet: .4 })?.air('brown', 'lowpass', 400, 700, .24, .06, .08).sine(112, 56, .55, .005, .2, .13).air('brown', 'lowpass', 900, 260, .6, .003, .08, .13).body(240, .13, .36, METAL, .13, .004); },
    /** 0 вимкнули автомат, 1 сервери стихають, 2 запускаються. */
    reboot(pos, stage = 0) {
      const s = voice(pos, { ref: 3.2, reach: 26, gain: .6, spread: .03, wet: .4 }); if (!s) return;
      if (stage === 0) s.sine(104, 50, .65, .005, .22).air('brown', 'lowpass', 850, 240, .7, .003, .09).body(270, .13, .3, METAL, 0, .004);
      else if (stage === 1) s.sine(330, 38, .26, .06, 1.8).sine(166, 30, .3, .06, 1.9).air('brown', 'lowpass', 900, 80, .6, .05, 1.9);
      else { s.sine(48, 330, .2, 1.1, 1).sine(60, 165, .26, 1.1, 1.1).air('brown', 'lowpass', 120, 800, .45, 1.1, 1.1); [392, 494, 587, 784].forEach((f, i) => s.body(f, .16, .5, [1, 2.01], 1.5 + i * .14, .012)); }
    },
    punch() { voice(null, { gain: .85, spread: .14, wet: .2 })?.sine(94, 44, .6, .005, .2).air('brown', 'lowpass', 420, 120, 1, .005, .13).air('brown', 'lowpass', 240, 110, .24, .04, .24, .06); },
    glass(pos) {
      const s = voice(pos, { ref: 4, reach: 40, gain: .85, wet: .5 }); if (!s) return;
      s.sine(92, 42, .6, .006, .3).air('brown', 'lowpass', 800, 160, 1, .005, .24).air('pink', 'lowpass', 2300, 900, .22, .005, .22).body(170, .1, .4, METAL, 0, .005);
      for (let i = 0; i < 11; i++) s.body(rand(1100, 2400), rand(.05, .11), rand(.08, .2), GLASS, .05 + random() ** 1.5 * .9);
    },

    // Удари гравця: без позиції, бо звучать біля самої камери.
    whoosh(delay = 0) { voice(null, { gain: .6, spread: .12, wet: .15 })?.air('pink', 'bandpass', 260, 1050, .42, .15, .12, delay, .7).air('brown', 'lowpass', 300, 500, .24, .12, .12, delay); },
    // Ляск батога: коротка тепла хвиля з кімнатою замість пронизливого клацання.
    crack() { voice(null, { gain: .95, spread: .07, wet: .75 })?.air('pink', 'bandpass', 2700, 1100, 2, .0015, .05, 0, .6).sine(480, 150, .36, .002, .06).air('brown', 'lowpass', 1000, 220, .7, .003, .1).air('pink', 'lowpass', 1200, 400, .09, .02, .26, .02); },
    push(delay = 0) { voice(null, { gain: .5, spread: .12, wet: .1 })?.air('pink', 'bandpass', 240, 650, .34, .07, .12, delay); },
    slap() { voice(null, { gain: .95, spread: .12, wet: .35 })?.air('pink', 'lowpass', 2600, 900, 1.1, .002, .07).sine(215, 118, .34, .003, .09).air('brown', 'lowpass', 700, 220, .6, .003, .08).body(300, .06, .12, PLASTIC, .004); },
    thunk(distance = 0) { voice(null, { gain: .95 / (1 + distance * .25), spread: .12 })?.sine(142, 70, .4, .004, .16).air('brown', 'lowpass', 560, 180, .7, .004, .1).body(245, .07, .14, PLASTIC, .003, .004); },
    paper(kind) {
      const s = voice(null, { gain: .55, spread: .14, wet: .15 }); if (!s) return;
      if (kind === 'slide') s.air('brown', 'lowpass', 520, 320, .5, .09, .26).air('pink', 'bandpass', 700, 450, .12, .1, .24); else s.air('pink', 'bandpass', 1100, 1800, .3, .06, .16, 0, .5).air('pink', 'lowpass', 900, 500, .26, .03, .12, .19);
    },
  };
}
