// З'єднання двох гравців: PeerJS знайомить браузери за кодом кімнати, далі дані йдуть між ними через WebRTC.
const PREFIX = 'office-boss-v1-', LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', SILENCE = 12_000;
// STUN підказує браузеру його зовнішню адресу. Обхідних серверів (TURN) немає: вбудовані в PeerJS уже не існують, а безкоштовні вимагають реєстрації.
const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] };
export const CODE = /^[A-HJ-NP-Z2-9]{6}$/;
export const tidy = (t) => String(t ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
const newCode = () => [...crypto.getRandomValues(new Uint8Array(6))].map((b) => LETTERS[b % 32]).join('');
let lib = null;
/** Бібліотека вантажиться лише тоді, коли гравець натиснув «Грати з другом». */
const load = () => (lib ??= new Promise((ok, no) => { const s = document.createElement('script'); s.src = new URL('./vendor/peerjs/peerjs.min.js', import.meta.url); s.onload = () => ok(window.Peer); s.onerror = () => { lib = null; no(new Error('lib')); }; document.head.append(s); }));
const WORDS = { 'peer-unavailable': 'Кімнати з таким кодом немає. Перевір код і чи відкрита гра в друга.', network: 'Немає зв’язку із сервером кімнат. Перевір інтернет.', 'server-error': 'Сервер кімнат не відповідає. Спробуй за хвилину.', 'socket-error': 'Немає зв’язку із сервером кімнат. Перевір інтернет.', 'browser-incompatible': 'Цей браузер не вміє з’єднуватися напряму. Спробуй свіжий Chrome, Edge або Firefox.' };
WORDS.slow = 'Кімната є, але ваші мережі не пускають одна одну напряму. Вимкніть VPN або роздайте одному з вас інтернет із телефону.';
const explain = (e) => WORDS[e?.type] ?? 'Не вдалося з’єднатися. Спробуй ще раз.';

/** onOpen(): друг на зв'язку; onData(msg); onLost(): зв'язок зник; onTrouble(text): кімнату не створено або не знайдено. */
export function createNet({ onOpen, onData, onLost, onTrouble }) {
  let peer = null, link = null, heard = 0, watch = 0, role = null;
  function drop(tell = true) { const l = link; link = null; clearInterval(watch); if (!l) return; try { l.close(); } catch { /* уже закрито */ } if (tell) onLost?.(); }
  function adopt(l) {
    l.on('open', () => {
      if (link && link !== l) { l.send({ t: 'full' }); setTimeout(() => l.close(), 800); return; }
      link = l; heard = performance.now(); clearInterval(watch); let tick = heard; watch = setInterval(() => { const now = performance.now(); if (now - tick > 4000) heard = now; tick = now; /* сама вкладка завмирала, друг не винен */ if (now - heard > SILENCE) drop(); else try { l.send({ t: 'ping' }); } catch { drop(); } }, 1500); onOpen?.();
    });
    l.on('data', (d) => { if (link !== l) return; heard = performance.now(); if (d && typeof d === 'object' && d.t !== 'ping') onData?.(d); });
    l.on('close', () => { if (link === l) drop(); }); l.on('error', () => { if (link === l) drop(); });
  }
  async function open(id) {
    const Peer = await load(); peer?.destroy(); const mine = peer = id ? new Peer(id, { debug: 0, config: ICE }) : new Peer({ debug: 0, config: ICE });
    await new Promise((ok, no) => { mine.once('open', ok); mine.once('error', no); setTimeout(() => no({ type: 'network' }), 15_000); });
    // Гра триває без сервера кімнат; він потрібен лише тому, хто ще заходить.
    mine.on('disconnected', () => { if (!mine.destroyed) setTimeout(() => { if (!mine.destroyed && mine.disconnected) mine.reconnect(); }, 3000); }); return mine;
  }
  async function host() {
    role = 'host'; for (let i = 0; i < 4; i++) { const code = newCode(); try { const p = await open(PREFIX + code); p.on('connection', adopt); p.on('error', () => {}); return code; } catch (e) { if (e?.type !== 'unavailable-id') { peer?.destroy(); onTrouble?.(explain(e)); return null; } } } onTrouble?.(explain()); return null;
  }
  async function join(code) {
    role = 'guest'; try {
      const p = await open(null); let done = false; const fail = (e) => { if (done) return; done = true; p.destroy(); onTrouble?.(explain(e)); };
      p.on('error', fail); const l = p.connect(PREFIX + code, { reliable: true }); l.on('open', () => { done = true; }); adopt(l); setTimeout(() => fail({ type: 'slow' }), 20_000);
    } catch (e) { peer?.destroy(); onTrouble?.(explain(e)); }
  }
  addEventListener('pagehide', () => { try { link?.send({ t: 'bye' }); } catch { /* сторінка закривається */ } peer?.destroy(); });
  return {
    host, join, drop, get role() { return role; }, get on() { return !!link; },
    /** Скільки байтів ще чекає на відправку: за затору кадри краще пропускати. */
    get jam() { return link?.dataChannel?.bufferedAmount ?? 0; },
    send(m) { if (!link?.open) return false; try { link.send(m); return true; } catch { return false; } },
    close() { drop(false); peer?.destroy(); peer = null; },
  };
}
