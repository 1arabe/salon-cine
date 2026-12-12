// Salon Ciné — serveur de watch party (15 personnes max par salon)
// Salons publics/privés, file d'attente, synchro, chat, réactions, vocal (signalisation WebRTC), modération.
const fs = require('fs');
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;
const MAX = 15;
const MAX_QUEUE = 50;

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 2e6 });
app.use(express.static(path.join(__dirname, 'public')));

// ---------- Extension à télécharger (zip créé au démarrage) ----------
function crc32(buf) {
  let crc = 0xffffffff;
  for (const b of buf) { let c = (crc ^ b) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; crc = (crc >>> 8) ^ c; }
  return (crc ^ 0xffffffff) >>> 0;
}
function makeZip(files) {
  const parts = [], central = []; let off = 0;
  for (const f of files) {
    const name = Buffer.from(f.name), crc = crc32(f.data), n = f.data.length;
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(0x21, 12);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(n, 18); h.writeUInt32LE(n, 22); h.writeUInt16LE(name.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(0x21, 14);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(n, 20); c.writeUInt32LE(n, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(off, 42);
    parts.push(h, name, f.data); central.push(c, name);
    off += 30 + name.length + n;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, e]);
}
let extZip = null;
try {
  const dir = path.join(__dirname, 'extension');
  extZip = makeZip(fs.readdirSync(dir).sort().map((f) => ({ name: 'salon-cine-extension/' + f, data: fs.readFileSync(path.join(dir, f)) })));
} catch (e) { console.log('Extension introuvable :', e.message); }
app.get('/salon-cine-extension.zip', (req, res) => {
  if (!extZip) return res.status(404).send('Extension indisponible');
  res.set({ 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment; filename="salon-cine-extension.zip"' }).send(extZip);
});

const rooms = new Map();
const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => {
  let c;
  do c = Array.from({ length: 6 }, () => ALPH[Math.floor(Math.random() * ALPH.length)]).join('');
  while (rooms.has(c));
  return c;
};
const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const COLORS = ['#ff5a3c', '#ffb020', '#4fd18b', '#3cc8ff', '#8c7bff', '#ff6fb5', '#f4f4f4'];
const CATEGORIES = ['films', 'series', 'anime', 'musique', 'gaming', 'talk'];
const REACTIONS = ['😂', '😍', '😮', '😢', '🔥', '👏', '💀', '❤️'];

// ---------- Médias ----------
const SERVICES = {
  netflix: 'https://www.netflix.com/browse',
  disney: 'https://www.disneyplus.com',
  prime: 'https://www.primevideo.com',
  max: 'https://play.max.com',
  crunchyroll: 'https://www.crunchyroll.com',
  adn: 'https://animationdigitalnetwork.com',
};
const SERVICE_NAMES = { netflix: 'Netflix', disney: 'Disney+', prime: 'Prime Video', max: 'Max', crunchyroll: 'Crunchyroll', adn: 'ADN' };
const HOSTS = {
  netflix: /(^|\.)netflix\.com$/i,
  disney: /(^|\.)disneyplus\.com$/i,
  prime: /(^|\.)(primevideo\.com|amazon\.(com|fr))$/i,
  max: /(^|\.)(max\.com|hbomax\.com)$/i,
  crunchyroll: /(^|\.)crunchyroll\.com$/i,
  adn: /(^|\.)animationdigitalnetwork\.(fr|com)$/i,
};

function ytId(u) {
  try {
    const x = new URL(u);
    const h = x.hostname.replace(/^(www|m|music)\./, '');
    let id = null;
    if (h === 'youtu.be') id = x.pathname.slice(1);
    else if (h === 'youtube.com' || h === 'youtube-nocookie.com')
      id = x.searchParams.get('v') || (x.pathname.match(/^\/(shorts|embed|live)\/([^/?]+)/) || [])[2];
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  } catch { return null; }
}

let uid = 0;
async function ytTitle(id) {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 3000);
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${id}`, { signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    const j = await r.json();
    return str(j.title, 120) || null;
  } catch { return null; }
}

async function parseMedia(m, by) {
  if (!m || typeof m !== 'object') return null;
  const base = { uid: ++uid, by };
  if (m.local) {
    const name = str(m.local, 120);
    return name ? { ...base, kind: 'local', title: name } : null;
  }
  const url = str(m.url, 800);
  if (url) {
    let u;
    try { u = new URL(url); } catch { return null; }
    if (u.protocol !== 'https:') return null;
    const id = ytId(url);
    if (id) return { ...base, kind: 'youtube', id, url: u.href, title: (await ytTitle(id)) || 'Vidéo YouTube' };
    for (const [k, re] of Object.entries(HOSTS)) if (re.test(u.hostname)) return { ...base, kind: 'stream', service: k, url: u.href, title: str(m.title, 120) || SERVICE_NAMES[k] };
    if (/\.(mp4|webm|m4v|mov)$/i.test(u.pathname)) return { ...base, kind: 'video', url: u.href, title: decodeURIComponent(u.pathname.split('/').pop()).slice(0, 120) };
    return { ...base, kind: 'stream', service: 'autre', url: u.href, host: u.hostname, title: str(m.title, 120) || u.hostname };
  }
  const service = str(m.service, 20);
  if (SERVICES[service]) return { ...base, kind: 'stream', service, url: SERVICES[service], title: str(m.title, 120) || SERVICE_NAMES[service] };
  return null;
}

// ---------- Salons ----------
const list = (r) => [...r.members.values()];
const hostSid = (r) => { for (const [sid, m] of r.members) if (m.cid === r.hostCid) return sid; return null; };
const pubRoom = (r) => ({
  code: r.code, name: r.name, isPublic: r.isPublic, hasPassword: !!r.password, control: r.control,
  host: hostSid(r), members: list(r), current: r.current, queue: r.queue, playback: r.playback,
  chat: r.chat, max: MAX, now: Date.now(),
});
const sendMembers = (r) => io.to(r.code).emit('members', { host: hostSid(r), members: list(r) });
const sendQueue = (r) => io.to(r.code).emit('queue', r.queue);
const sendSettings = (r) => io.to(r.code).emit('settings', { name: r.name, isPublic: r.isPublic, hasPassword: !!r.password, control: r.control });
function sysMsg(r, text) {
  const msg = { sys: true, text, ts: Date.now() };
  r.chat.push(msg); if (r.chat.length > 80) r.chat.shift();
  io.to(r.code).emit('chat', msg);
}
function setCurrent(r, media) {
  r.current = media || null;
  r.playback = { playing: false, t: 0, at: Date.now() };
  for (const x of r.members.values()) x.ready = false;
  io.to(r.code).emit('current', { current: r.current, playback: r.playback, now: Date.now() });
  sendMembers(r);
}
function advance(r) {
  const next = r.queue.shift() || null;
  setCurrent(r, next);
  sendQueue(r);
  if (next) sysMsg(r, `À suivre : ${next.title}`);
}
function publicList() {
  return [...rooms.values()].filter((r) => r.isPublic && r.members.size > 0).map((r) => ({
    code: r.code, name: r.name, category: r.category, count: r.members.size, max: MAX, locked: !!r.password,
    watching: r.current ? r.current.title : null, kind: r.current ? (r.current.service || r.current.kind) : null,
  })).sort((a, b) => b.count - a.count).slice(0, 60);
}

// Signalements : écrits dans reports.log pour que le propriétaire du site puisse modérer
function report(r, by, reason) {
  const line = JSON.stringify({ at: new Date().toISOString(), room: r.code, roomName: r.name, by, reason, lastChat: r.chat.slice(-15) }) + '\n';
  fs.appendFile(path.join(__dirname, 'reports.log'), line, () => {});
  console.log(`[SIGNALEMENT] salon ${r.code} par ${by} : ${reason}`);
}

io.on('connection', (s) => {
  let room = null;
  let lastChat = 0, lastReact = 0, lastReport = 0, lastVoiceMsg = 0;
  const me = () => room && room.members.get(s.id);
  const isHost = () => !!(room && me() && me().cid === room.hostCid);
  const canControl = () => !!(room && (isHost() || room.control === 'all'));

  function profile(d) {
    const p = (d && d.profile) || {};
    return {
      cid: str(p.cid, 40) || s.id,
      name: str(p.name, 24),
      color: COLORS.includes(p.color) ? p.color : COLORS[0],
    };
  }

  function enter(r, p) {
    if (r.banned.has(p.cid)) return { error: "Tu as été banni de ce salon par l'hôte." };
    if (r.members.size >= MAX) return { error: `Salon complet : ${MAX} personnes maximum.` };
    room = r;
    s.join(r.code);
    r.members.set(s.id, { id: s.id, cid: p.cid, name: p.name, color: p.color, ready: false, voice: false, muted: false, ext: (r.players.get(p.cid) || 0) > 0 });
    // Même personne ouverte ailleurs (ex. panneau à côté de Netflix) : la nouvelle fenêtre remplace l'ancienne
    for (const [sid, x] of r.members) {
      if (sid === s.id || x.cid !== p.cid) continue;
      r.members.delete(sid);
      if (x.voice) io.to(r.code).emit('voice-gone', sid);
      io.to(sid).emit('kicked', 'Ton salon est maintenant ouvert dans le panneau Salon Ciné, à côté de ta vidéo.');
      io.sockets.sockets.get(sid)?.disconnect(true);
    }
    if (!r.hostCid || !hostSid(r)) r.hostCid = p.cid;
    sendMembers(r);
    sysMsg(r, `${p.name} a rejoint le salon`);
    return { ok: true, you: s.id, state: pubRoom(r) };
  }

  const lastFn = (args) => { const f = args[args.length - 1]; return typeof f === 'function' ? f : null; };
  s.on('time', (...a) => { const cb = lastFn(a); if (cb) cb(Date.now()); });
  s.on('list', (...a) => { const cb = lastFn(a); if (cb) cb(publicList()); });

  s.on('create', (d, cb) => {
    if (typeof cb !== 'function' || room) return;
    const p = profile(d);
    if (!p.name) return cb({ error: 'Choisis un pseudo.' });
    const r = {
      code: newCode(), name: str(d.name, 40) || `Salon de ${p.name}`, isPublic: !!d.isPublic,
      category: CATEGORIES.includes(d.category) ? d.category : 'films',
      password: str(d.password, 40), control: d.control === 'all' ? 'all' : 'host', hostCid: null,
      members: new Map(), current: null, queue: [], playback: { playing: false, t: 0, at: Date.now() },
      chat: [], banned: new Set(), lastCd: 0, players: new Map(),
    };
    rooms.set(r.code, r);
    cb(enter(r, p));
  });

  s.on('join', (d, cb) => {
    if (typeof cb !== 'function' || room) return;
    const p = profile(d);
    if (!p.name) return cb({ error: 'Choisis un pseudo.' });
    const r = rooms.get(str(d.code, 10).toUpperCase());
    if (!r) return cb({ error: 'Salon introuvable. Il a peut-être fermé.' });
    if (r.password && str(d.password, 40) !== r.password) return cb({ error: 'Mot de passe incorrect.', needPassword: true });
    cb(enter(r, p));
  });

  // ---------- Vidéo & file d'attente ----------
  s.on('play', async (d) => {
    if (!canControl()) return s.emit('err', "Seul l'hôte peut changer la vidéo.");
    const m = await parseMedia(d, me().name);
    if (!room) return;
    if (!m) return s.emit('err', 'Lien non reconnu (il doit commencer par https://).');
    setCurrent(room, m);
    sysMsg(room, `${me().name} lance : ${m.title}`);
  });

  s.on('queue-add', async (d) => {
    if (!room) return;
    if (room.queue.length >= MAX_QUEUE) return s.emit('err', "La file d'attente est pleine.");
    const m = await parseMedia(d, me().name);
    if (!room) return;
    if (!m) return s.emit('err', 'Lien non reconnu (il doit commencer par https://).');
    if (!room.current) { setCurrent(room, m); sysMsg(room, `${me().name} lance : ${m.title}`); return; }
    room.queue.push(m);
    sendQueue(room);
    sysMsg(room, `${me().name} a ajouté à la file : ${m.title}`);
  });

  s.on('queue-remove', (u) => {
    if (!room) return;
    const i = room.queue.findIndex((q) => q.uid === u);
    if (i < 0) return;
    if (!canControl() && room.queue[i].by !== me().name) return;
    room.queue.splice(i, 1); sendQueue(room);
  });

  s.on('queue-up', (u) => {
    if (!canControl() || !room) return;
    const i = room.queue.findIndex((q) => q.uid === u);
    if (i > 0) { [room.queue[i - 1], room.queue[i]] = [room.queue[i], room.queue[i - 1]]; sendQueue(room); }
  });

  s.on('next', () => { if (canControl()) advance(room); });

  s.on('ended', (u) => {
    // Une seule fois par vidéo, quel que soit le nombre de personnes qui signalent la fin
    if (!room || !room.current || room.current.uid !== u) return;
    advance(room);
  });

  s.on('playback', (d) => {
    if (!room || !room.current || !d) return;
    if (!canControl()) return s.emit('playback', { ...room.playback, by: null, now: Date.now(), refused: true });
    const t = Number(d.t);
    if (!Number.isFinite(t) || t < 0 || t > 1e6) return;
    room.playback = { playing: !!d.playing, t, at: Date.now() };
    s.to(room.code).emit('playback', { ...room.playback, by: me().name, now: Date.now() });
  });

  s.on('countdown', (d) => {
    if (!room || !room.current || !canControl()) return;
    const resume = !!(d && d.resume);
    if (Date.now() - room.lastCd < 3000) return;
    room.lastCd = Date.now();
    const p = room.playback;
    const t = resume ? (p.playing ? p.t + (Date.now() - p.at) / 1000 : p.t) : 0;
    const startAt = Date.now() + (resume ? 3000 : 5000);
    room.playback = { playing: true, t, at: startAt };
    io.to(room.code).emit('countdown', { startAt, t, by: me().name, now: Date.now() });
  });

  s.on('ready', (v) => { const m = me(); if (!m) return; m.ready = !!v; sendMembers(room); });

  // ---------- Chat & réactions ----------
  s.on('chat', (text) => {
    const m = me(); if (!m) return;
    const t = str(text, 400); if (!t) return;
    if (Date.now() - lastChat < 400) return;
    lastChat = Date.now();
    const msg = { id: s.id, name: m.name, color: m.color, text: t, ts: Date.now() };
    room.chat.push(msg); if (room.chat.length > 80) room.chat.shift();
    io.to(room.code).emit('chat', msg);
  });

  // Messages vocaux : un court enregistrement audio envoyé dans le chat
  s.on('voice-msg', (d) => {
    const m = me(); if (!m || !d) return;
    const audio = d.audio;
    if (!Buffer.isBuffer(audio) || audio.length < 200 || audio.length > 1.5e6) return s.emit('err', 'Message vocal trop long ou vide.');
    const mime = str(d.mime, 60);
    if (!/^audio\/(webm|mp4|ogg|mpeg|aac)/.test(mime)) return;
    if (Date.now() - lastVoiceMsg < 2000) return;
    lastVoiceMsg = Date.now();
    const dur = Math.max(1, Math.min(60, Math.round(Number(d.dur) || 0)));
    const msg = { id: s.id, name: m.name, color: m.color, voice: true, audio, mime, dur, ts: Date.now() };
    room.chat.push(msg);
    // On garde seulement les 10 derniers messages vocaux dans l'historique
    const voices = room.chat.filter((x) => x.voice);
    if (voices.length > 10) { const old = voices[0]; Object.assign(old, { voice: false, audio: undefined, sys: true, text: `Message vocal de ${old.name} (expiré)` }); }
    if (room.chat.length > 80) room.chat.shift();
    io.to(room.code).emit('chat', msg);
  });

  s.on('react', (e) => {
    const m = me(); if (!m || !REACTIONS.includes(e)) return;
    if (Date.now() - lastReact < 250) return;
    lastReact = Date.now();
    io.to(room.code).emit('react', { e, name: m.name, color: m.color });
  });

  s.on('typing', () => { const m = me(); if (m) s.to(room.code).emit('typing', m.name); });

  // ---------- Hôte ----------
  s.on('settings', (d) => {
    if (!isHost() || !d) return;
    if (typeof d.name === 'string' && str(d.name, 40)) room.name = str(d.name, 40);
    if (typeof d.isPublic === 'boolean') room.isPublic = d.isPublic;
    if (typeof d.password === 'string') room.password = str(d.password, 40);
    if (d.control === 'all' || d.control === 'host') room.control = d.control;
    sendSettings(room);
  });

  function target(id) { return room && room.members.get(id) && id !== s.id ? room.members.get(id) : null; }
  s.on('kick', (id) => {
    if (!isHost()) return; const t = target(id); if (!t) return;
    io.to(id).emit('kicked', 'Tu as été retiré du salon par l\'hôte.');
    io.sockets.sockets.get(id)?.disconnect(true);
  });
  s.on('ban', (id) => {
    if (!isHost()) return; const t = target(id); if (!t) return;
    room.banned.add(t.cid);
    io.to(id).emit('kicked', 'Tu as été banni de ce salon par l\'hôte.');
    sysMsg(room, `${t.name} a été banni`);
    io.sockets.sockets.get(id)?.disconnect(true);
  });
  s.on('transfer', (id) => {
    if (!isHost()) return; const t = target(id); if (!t) return;
    room.hostCid = t.cid; sendMembers(room); sysMsg(room, `${t.name} est maintenant l'hôte`);
  });

  s.on('report', (reason) => {
    if (!room || Date.now() - lastReport < 30000) return;
    lastReport = Date.now();
    report(room, me().name, str(reason, 300) || 'sans précision');
    s.emit('err', 'Merci, le salon a été signalé.');
  });

  // ---------- Vocal (WebRTC, signalisation seulement) ----------
  s.on('voice-join', () => {
    const m = me(); if (!m || m.voice) return;
    m.voice = true; m.muted = false;
    const others = list(room).filter((x) => x.voice && x.id !== s.id).map((x) => x.id);
    s.emit('voice-peers', others);           // le nouvel arrivant appelle chacun
    sendMembers(room);
  });
  s.on('voice-leave', () => {
    const m = me(); if (!m || !m.voice) return;
    m.voice = false; s.to(room.code).emit('voice-gone', s.id); sendMembers(room);
  });
  s.on('voice-mute', (v) => { const m = me(); if (m && m.voice) { m.muted = !!v; sendMembers(room); } });
  s.on('signal', (d) => {
    if (!room || !d || typeof d.to !== 'string') return;
    const t = room.members.get(d.to);
    if (!t || !t.voice || !me().voice) return;
    io.to(d.to).emit('signal', { from: s.id, data: d.data });
  });

  // ---------- Extension : le lecteur Netflix/Disney+ de quelqu'un ----------
  let player = null; // { room, cid }
  const markExt = (r, cid) => { const on = (r.players.get(cid) || 0) > 0; for (const x of r.members.values()) if (x.cid === cid) x.ext = on; sendMembers(r); };
  s.on('player-join', (d, cb) => {
    if (typeof cb !== 'function' || room || player) return;
    const r = rooms.get(str(d && d.code, 10).toUpperCase());
    const cid = str(d && d.cid, 40);
    if (!r) return cb({ error: 'salon introuvable (il a peut-être fermé)' });
    const m = [...r.members.values()].find((x) => x.cid === cid);
    if (!m) return cb({ error: "ouvre d'abord le salon sur le site Salon Ciné" });
    player = { room: r, cid };
    s.join(r.code);
    r.players.set(cid, (r.players.get(cid) || 0) + 1);
    markExt(r, cid);
    cb({ ok: true, name: m.name, playback: r.playback, now: Date.now() });
  });
  s.on('player-playback', (d) => {
    if (!player || !d) return;
    const r = player.room, m = [...r.members.values()].find((x) => x.cid === player.cid);
    if (!m || !r.current) return;
    if (!(m.cid === r.hostCid || r.control === 'all')) return s.emit('playback', { ...r.playback, now: Date.now(), refused: true });
    const t = Number(d.t);
    if (!Number.isFinite(t) || t < 0 || t > 1e6) return;
    r.playback = { playing: !!d.playing, t, at: Date.now() };
    s.to(r.code).emit('playback', { ...r.playback, by: m.name, now: Date.now() });
  });

  s.on('leave', () => s.disconnect(true));

  s.on('disconnect', () => {
    if (player) {
      const r = player.room, n = (r.players.get(player.cid) || 1) - 1;
      if (n > 0) r.players.set(player.cid, n); else r.players.delete(player.cid);
      markExt(r, player.cid);
      return;
    }
    if (!room) return;
    const m = me();
    room.members.delete(s.id);
    if (m && m.voice) io.to(room.code).emit('voice-gone', s.id);
    if (room.members.size === 0) { const r = room; setTimeout(() => { if (r.members.size === 0) rooms.delete(r.code); }, 60000); return; }
    if (m) sysMsg(room, `${m.name} a quitté le salon`);
    if (!hostSid(room)) {
      const next = room.members.values().next().value;
      room.hostCid = next.cid;
      sysMsg(room, `${next.name} est maintenant l'hôte`);
    }
    sendMembers(room);
  });
});

if (require.main === module) server.listen(PORT, () => console.log(`Salon Ciné prêt sur http://localhost:${PORT}`));
module.exports = { server, MAX, parseMedia };
