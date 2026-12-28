// Запасний шлях, коли мережі не пускають гравців напряму: зашифровані повідомлення через публічний сервер MQTT (WebSocket, без реєстрації).
const SERVERS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'], ALIVE = 25_000, MAX = 2_000_000;
const enc = new TextEncoder(), dec = new TextDecoder(), hex = (b) => [...b].map((x) => x.toString(16).padStart(2, '0')).join(''), rnd = (n) => crypto.getRandomValues(new Uint8Array(n));
const str = (s) => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
function packet(head, start, body = new Uint8Array(0)) { const len = []; let n = start.length + body.length; do { let d = n & 127; n >>= 7; if (n) d |= 128; len.push(d); } while (n); const out = new Uint8Array(1 + len.length + start.length + body.length); out[0] = head; out.set(len, 1); out.set(start, 1 + len.length); out.set(body, 1 + len.length + start.length); return out; }
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

/** Одне підключення до сервера; саме відновлюється, доки не закрите. */
function wire(url, topic, onMessage, onReady) {
  let ws = null, ready = false, dead = false, beat = 0, retry = 0, rest = new Uint8Array(0);
  function open() {
    if (dead) return; const mine = ws = new WebSocket(url, 'mqtt'); mine.binaryType = 'arraybuffer'; rest = new Uint8Array(0);
    mine.onopen = () => mine.send(packet(0x10, [...str('MQTT'), 4, 2, 2, 88, ...str('ob' + hex(rnd(8)))]));
    mine.onmessage = ({ data }) => { if (ws === mine) feed(new Uint8Array(data)); };
    mine.onclose = () => { if (ws !== mine) return; ready = false; clearInterval(beat); if (!dead) retry = setTimeout(open, 4000); };
  }
  function feed(chunk) {
    const b = new Uint8Array(rest.length + chunk.length); b.set(rest); b.set(chunk, rest.length); let i = 0;
    while (i + 1 < b.length) {
      let n = 0, s = 0, j = i + 1, d = 128; while (j < b.length && d & 128 && s < 28) { d = b[j++]; n |= (d & 127) << s; s += 7; }
      if (n > MAX) { ws.close(); return; } if (d & 128 || j + n > b.length) break; take(b[i] >> 4, b.subarray(j, j + n)); i = j + n;
    }
    rest = b.slice(i);
  }
  function take(kind, p) {
    if (kind === 2) { if (p[1]) return ws.close(); ws.send(packet(0x82, [0, 1, ...str(topic), 0])); clearInterval(beat); beat = setInterval(() => { if (ws.readyState === 1) ws.send(packet(0xc0, [])); }, ALIVE); }
    else if (kind === 9) { ready = p[2] !== 128; if (ready) onReady?.(); } else if (kind === 3) onMessage(p.slice(2 + (p[0] << 8 | p[1])));
  }
  open();
  return { get ready() { return ready; }, get jam() { return ws?.bufferedAmount ?? 0; }, send(to, bytes) { if (!ready || ws.readyState !== 1) return false; ws.send(packet(0x30, str(to), bytes)); return true; }, close() { dead = true; clearTimeout(retry); clearInterval(beat); ws?.close(); } };
}

/** Назва каналу й ключ виводяться з коду кімнати: сервер бачить лише шифр. */
async function secrets(code) {
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']), bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('office-boss-relay-v1'), iterations: 200_000 }, base, 384));
  return { room: 'ob1/' + hex(bits.slice(32)), key: await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']) };
}

/** З'єднання з тими самими подіями й полями, що в PeerJS. from/to входять у підпис: чуже чи власне повідомлення не пройде. */
function connection(w, key, room, me, you, who) {
  const on = {}, fire = (k, v) => { for (const f of on[k] ?? []) f(v); }; let out = Promise.resolve(), inn = Promise.resolve(), sent = 0, seen = 0, waiting = 0;
  const c = {
    open: false, relay: true, metadata: { who }, dataChannel: { get bufferedAmount() { return w.jam + waiting; } }, on(k, f) { (on[k] ??= []).push(f); },
    send(m) {
      const raw = enc.encode(JSON.stringify([++sent, m])); waiting += raw.length;
      out = out.then(async () => { const iv = rnd(12), body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(me + '>' + you) }, key, await pipe(raw, new CompressionStream('deflate-raw')))), all = new Uint8Array(12 + body.length); all.set(iv); all.set(body, 12); w.send(you === 'h' ? `${room}/h` : `${room}/${you}`, you === 'h' ? new Uint8Array([...enc.encode(me), ...all]) : all); }).catch(() => {}).then(() => { waiting -= raw.length; });
    },
    take(all) {
      inn = inn.then(async () => {
        const [n, m] = JSON.parse(dec.decode(await pipe(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12), additionalData: enc.encode(you + '>' + me) }, key, all.slice(12)), new DecompressionStream('deflate-raw'))));
        if (!(n > seen)) return; if (seen && n > seen + 1) fire('gap'); seen = n; fire('raw', m); if (c.open && !m?.relay) fire('data', m);
      }).catch(() => { /* пошкоджене або чуже */ });
    },
    start() { if (c.open) return; c.open = true; fire('open'); }, close() { if (!c.open) return; c.open = false; fire('close'); },
  };
  return c;
}

export const canRelay = () => typeof CompressionStream === 'function' && !!globalThis.crypto?.subtle;

/** Господар слухає обидва сервери. onLink(з'єднання) спрацьовує для кожного гостя. */
export async function relayHost(code, onLink) {
  const { room, key } = await secrets(code), links = new Map(); let dead = false;
  const wires = SERVERS.map((url, s) => { const w = wire(url, `${room}/h`, (p) => {
    if (dead || p.length < 40) return; const id = dec.decode(p.slice(0, 16)); if (!/^[0-9a-f]{16}$/.test(id)) return; const name = s + id; let c = links.get(name);
    if (!c) { if (links.size > 40) links.delete(links.keys().next().value); c = connection(w, key, room, 'h', id, null); links.set(name, c); c.on('raw', (m) => { if (m?.relay === 'hello') { c.metadata.who = String(m.who); c.send({ relay: 'ok' }); } if (m?.relay === 'go' && !c.open) { onLink(c); c.start(); } }); c.on('close', () => links.delete(name)); }
    c.take(p.slice(16));
  }); return w; });
  return { close() { dead = true; wires.forEach((w) => w.close()); } };
}

/** Гість стукає на обидва сервери й лишається на тому, де господар відповів першим. */
export async function relayJoin(code, who, onLink) {
  const { room, key } = await secrets(code), all = []; let dead = false, chosen = null;
  for (const url of SERVERS) {
    const id = hex(rnd(8)); let c = null, knock = 0; const w = wire(url, `${room}/${id}`, (p) => c?.take(p), () => { clearInterval(knock); if (chosen) return; const hello = () => c.send({ relay: 'hello', who }); hello(); knock = setInterval(hello, 2500); });
    c = connection(w, key, room, id, 'h', who); all.push({ w, stop() { clearInterval(knock); w.close(); } });
    c.on('raw', (m) => { if (m?.relay !== 'ok' || dead || chosen) return; chosen = w; clearInterval(knock); for (const o of all) if (o.w !== w) o.stop(); onLink(c, () => { c.send({ relay: 'go' }); c.start(); }); });
  }
  return { close() { dead = true; all.forEach((o) => o.stop()); } };
}
