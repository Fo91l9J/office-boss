// Живлення поверху: випадкова аварія гасить світло й екрани, доки гравець не полагодить щиток.
const rand = (a, b) => a + Math.random() * (b - a);
const EVERY = [280, 700];

export function createPower({ floor, corridor, view, sound, say, torch, calm, active = () => true }) {
  let on = true, next = rand(...EVERY), t = 9, level = 1;
  function apply(k) { level = k; floor.setPower(k); corridor.setPower(k); view.setPower(k); }
  function fail(reason = '') { if (!on) return false; on = false; t = 0; corridor.setBroken(true); sound?.powerDown?.(null); say(`${reason}Вибило світло. Щитова в коридорі за кухнею: полагодь щиток.`); return true; }
  function fix() { if (on) return; on = true; t = 0; next = rand(...EVERY); corridor.setBroken(false); sound?.powerUp?.(null); say('Світло повернулося.'); }
  function update(dt) {
    t += dt; if (on && active() && (next -= dt) < 0) { if (calm()) fail(); else next = 45; }
    if (on ? t < 1.3 : t < 1.1) { const f = Math.random(); apply(on ? (f < .45 ? .1 : f) : f < .55 ? 0 : f * .8); } else if (level !== (on ? 1 : 0)) apply(on ? 1 : 0);
    torch.intensity += ((on ? 0 : 15) - torch.intensity) * (1 - Math.exp(-5 * dt));
  }
  return { update, fail, fix, get on() { return on; } };
}
