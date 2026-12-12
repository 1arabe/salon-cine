// vybe — rencontres 1 contre 1 au hasard pour regarder YouTube ensemble.
// Chat écrit, vocal (signalisation WebRTC), synchro de la vidéo, signalement, blocage et exclusion.
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;
const REPORTS_TO_BAN = 3;            // signalements de personnes différentes avant exclusion
const BAN_MS = 24 * 3600 * 1000;     // durée de l'exclusion
const SKIP_COOLDOWN = 5000;
// Amis : identifiants publics et liens d'amitié signés (rien n'est stocké sur le serveur)
const SECRET = process.env.FRIEND_SECRET || (console.warn('FRIEND_SECRET absent : les amitiés seront perdues au prochain redémarrage'), crypto.randomBytes(32).toString('hex'));
const sign = (s, n) => crypto.createHmac('sha256', SECRET).update(s).digest('base64url').slice(0, n);
const pubId = (cid) => sign('id:' + cid, 16);
const friendToken = (a, b) => sign('f:' + [a, b].sort().join('|'), 24);
const INVITE_MS = 60000;          // délai avant de pouvoir passer à quelqu'un d'autre

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1e5 });
app.use(express.static(path.join(__dirname, 'public')));

const str = (v, n) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, n) : '');
const COLORS = ['#8b7cf6', '#ff6fb5', '#3cc8ff', '#4fd18b', '#ffb020', '#ff7a59', '#f4f4f4'];
const REACTIONS = ['😂', '😍', '😮', '😢', '🔥', '👏', '💀', '❤️'];

const users = new Map();     // socket.id -> { id, cid, name, color, tags, blocked:Set, partner, pair, searchingSince }
const waiting = [];          // socket ids en recherche
const pairs = new Map();     // pairId -> { a, b, video, playback, lastCd }
const reports = new Map();   // cid -> Set(cid des personnes qui ont signalé)
const bans = new Map();      // cid -> fin de l'exclusion
let pairSeq = 0;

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
async function ytTitle(id) {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 3000);
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${id}`, { signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    return str((await r.json()).title, 120) || null;
  } catch { return null; }
}

// Recherche YouTube par titre (sans clé API) : on lit la page de résultats
const searchCache = new Map();
function collectVideos(node, out) {
  if (!node || typeof node !== 'object' || out.length >= 15) return;
  if (Array.isArray(node)) { for (const x of node) collectVideos(x, out); return; }
  const v = node.videoRenderer;
  if (v && v.videoId && /^[\w-]{11}$/.test(v.videoId)) {
    const txt = (o) => (o && (o.simpleText || (o.runs || []).map((r) => r.text).join(''))) || '';
    if (!out.some((x) => x.id === v.videoId)) out.push({
      id: v.videoId,
      title: str(txt(v.title), 140),
      channel: str(txt(v.ownerText || v.longBylineText), 60),
      duration: str(txt(v.lengthText), 12),
      views: str(txt(v.shortViewCountText || v.viewCountText), 30),
    });
    return;
  }
  for (const k in node) collectVideos(node[k], out);
}
async function ytSearch(q) {
  const key = q.toLowerCase();
  const c = searchCache.get(key);
  if (c && Date.now() - c.at < 15 * 60 * 1000) return c.items;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&hl=fr&gl=FR`, {
      signal: ctl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
        'Accept-Language': 'fr-FR,fr;q=0.9',
        Cookie: 'CONSENT=YES+cb; SOCS=CAI',
      },
    });
    const html = await r.text();
    const m = html.match(/var ytInitialData\s*=\s*(\{.+?\});\s*<\/script>/s) || html.match(/window\["ytInitialData"\]\s*=\s*(\{.+?\});/s);
    if (!m) return null;
    const out = [];
    collectVideos(JSON.parse(m[1]), out);
    if (searchCache.size > 500) searchCache.clear();
    searchCache.set(key, { at: Date.now(), items: out });
    return out;
  } catch { return null; } finally { clearTimeout(t); }
}

// Liens interdits dans le chat (anti-arnaque), sauf YouTube
const LINK = /\b((https?:\/\/|www\.)\S+|\S+\.(com|fr|net|org|io|gg|me|ly|xyz|ru|info|biz|co|app|link|site|online|tk)\b\S*)/gi;
const cleanChat = (t) => t.replace(LINK, (m) => (/youtu\.?be/i.test(m) ? m : '[lien retiré]'));

const online = () => io.engine.clientsCount;
const byPid = new Map();    // identifiant public -> socket.id (pour joindre ses amis)
const invites = new Map();  // socket.id invité -> { from: socket.id, at }
const publicUser = (u) => ({ pid: u.pid, name: u.name, color: u.color, tags: u.tags, photo: u.photo });
// Photo de profil : petite image JPEG/WebP en base64 (redimensionnée par le navigateur), rien d'autre
const PHOTO = /^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const cleanPhoto = (p) => (typeof p === 'string' && p.length < 60000 && PHOTO.test(p) ? p : null);
const partnerOf = (u) => (u && u.partner ? users.get(u.partner) : null);
const isBanned = (cid) => { const t = bans.get(cid); if (!t) return false; if (Date.now() > t) { bans.delete(cid); return false; } return true; };

function unqueue(id) { const i = waiting.indexOf(id); if (i >= 0) waiting.splice(i, 1); }

function canMatch(a, b) {
  return a.id !== b.id && a.cid !== b.cid && !a.blocked.has(b.cid) && !b.blocked.has(a.cid) && a.last !== b.cid && b.last !== a.cid;
}

function tryMatch(u) {
  // D'abord quelqu'un qui a un centre d'intérêt en commun, sinon n'importe qui
  let best = -1, bestScore = -1;
  for (let i = 0; i < waiting.length; i++) {
    const o = users.get(waiting[i]);
    if (!o || !canMatch(u, o)) continue;
    const common = u.tags.filter((t) => o.tags.includes(t)).length;
    const waited = Date.now() - o.searchingSince;
    const score = common * 10 + Math.min(waited / 1000, 9);
    if (common === 0 && u.tags.length && o.tags.length && waited < 4000) continue; // on laisse 4 s pour trouver un intérêt commun
    if (score > bestScore) { best = i; bestScore = score; }
  }
  if (best < 0) return false;
  const o = users.get(waiting.splice(best, 1)[0]);
  makePair(u, o, false);
  return true;
}

function sendQueue(p, added) {
  for (const x of [p.a, p.b]) io.to(x).emit('queue', { queue: p.queue, added });
}
function playItem(p, item, autoplay, skippedBy) {
  p.video = { id: item.id, title: item.title, by: item.by };
  p.ended = false;
  p.playback = { playing: !!autoplay, t: 0, at: Date.now() };
  for (const x of [p.a, p.b]) io.to(x).emit('video', { video: p.video, playback: p.playback, queue: p.queue, skippedBy, now: Date.now() });
}

function makePair(u, o, friends) {
  const pairId = 'p' + ++pairSeq;
  const pair = { a: u.id, b: o.id, video: null, ended: false, queue: [], qSeq: 0, playback: { playing: false, t: 0, at: Date.now() }, lastCd: 0, startedAt: Date.now() };
  pairs.set(pairId, pair);
  for (const [x, y] of [[u, o], [o, u]]) {
    x.partner = y.id; x.pair = pairId; x.voice = false; x.friendReqFrom = null;
    const common = x.tags.filter((t) => y.tags.includes(t));
    io.to(x.id).emit('matched', { partner: publicUser(y), common, friends, now: Date.now() });
  }
}

function search(u) {
  if (u.partner) return;
  unqueue(u.id);
  u.searchingSince = Date.now();
  if (!tryMatch(u)) waiting.push(u.id);
}

function endPair(u, reason) {
  const p = partnerOf(u);
  const pairId = u.pair;
  u.partner = null; u.pair = null; u.voice = false;
  if (pairId) pairs.delete(pairId);
  if (p) {
    p.partner = null; p.pair = null; p.voice = false;
    p.last = u.cid; u.last = p.cid; // pas de re-rencontre immédiate
    io.to(p.id).emit('partner-left', reason);
  }
}

// Les personnes en attente retentent régulièrement (pour élargir aux gens sans intérêt commun)
setInterval(() => {
  for (const id of [...waiting]) {
    const u = users.get(id);
    if (!u) { unqueue(id); continue; }
    if (!waiting.includes(id)) continue;
    unqueue(id);
    if (!tryMatch(u)) waiting.push(id);
  }
}, 1500);
setInterval(() => io.emit('online', online()), 10000);

function logReport(entry) {
  fs.appendFile(path.join(__dirname, 'reports.log'), JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n', () => {});
  console.log('[SIGNALEMENT]', JSON.stringify(entry));
}

io.on('connection', (s) => {
  let u = null;
  let lastChat = 0, lastNext = 0, lastReact = 0;
  const pairOf = () => (u && u.pair ? pairs.get(u.pair) : null);
  const toPartner = (ev, data) => { const p = partnerOf(u); if (p) io.to(p.id).emit(ev, data); };

  s.emit('online', online());

  s.on('hello', (d, cb) => {
    if (typeof cb !== 'function' || (u && (u.partner || waiting.includes(u.id)))) return;
    const cid = str(d && d.cid, 40) || s.id;
    if (isBanned(cid)) return cb({ error: 'Tu as été exclu temporairement après plusieurs signalements. Réessaie demain.' });
    if (!(d && d.adult === true)) return cb({ error: 'vybe est réservé aux personnes de 18 ans et plus.' });
    const name = str(d.name, 20) || 'Inconnu';
    const tags = Array.isArray(d.tags) ? [...new Set(d.tags.map((t) => str(t, 20).toLowerCase()).filter(Boolean))].slice(0, 5) : [];
    const blocked = new Set(Array.isArray(d.blocked) ? d.blocked.slice(0, 200).map((x) => str(x, 40)) : []);
    u = { id: s.id, cid, name, color: COLORS.includes(d.color) ? d.color : COLORS[0], tags, blocked, photo: cleanPhoto(d.photo), invisible: !!d.invisible, pid: pubId(cid), friendReqFrom: null, partner: null, pair: null, last: null, voice: false, searchingSince: 0 };
    const old = users.get(s.id);
    if (old) { u.last = old.last; old.blocked.forEach((c) => u.blocked.add(c)); }
    users.set(s.id, u);
    byPid.set(u.pid, s.id);
    cb({ ok: true, online: online(), pid: u.pid });
  });

  s.on('time', (...a) => { const cb = a[a.length - 1]; if (typeof cb === 'function') cb(Date.now()); });

  s.on('search', () => { if (u) search(u); });
  s.on('next', () => {
    if (!u || Date.now() - lastNext < 1200) return;
    const p = pairOf();
    if (p && Date.now() - p.startedAt < SKIP_COOLDOWN - 500) return s.emit('next-wait'); // petite marge pour le réseau
    lastNext = Date.now();
    endPair(u, 'next');
    search(u);
  });
  s.on('stop', () => { if (!u) return; unqueue(u.id); endPair(u, 'stop'); });

  // ---------- Chat ----------
  s.on('chat', (text) => {
    if (!u || !u.partner) return;
    const t = cleanChat(str(text, 500)); if (!t) return;
    if (Date.now() - lastChat < 500) return;
    lastChat = Date.now();
    const msg = { text: t, ts: Date.now() };
    s.emit('chat', { ...msg, mine: true });
    toPartner('chat', { ...msg, mine: false });
  });
  s.on('typing', () => { if (u && u.partner) toPartner('typing'); });
  s.on('react', (e) => {
    if (!u || !u.partner || !REACTIONS.includes(e) || Date.now() - lastReact < 250) return;
    lastReact = Date.now();
    s.emit('react', { e, mine: true }); toPartner('react', { e, mine: false });
  });

  // ---------- YouTube à deux ----------
  s.on('video', async (url) => {
    const p = pairOf(); if (!p) return;
    const id = ytId(str(url, 400));
    if (!id) return s.emit('err', 'Colle un lien YouTube valide (youtube.com ou youtu.be).');
    const title = (await ytTitle(id)) || 'Vidéo YouTube';
    if (pairOf() !== p) return;
    const item = { qid: ++p.qSeq, id, title, by: u.name };
    if (p.video && !p.ended) { // une vidéo est en cours -> file d'attente
      if (p.queue.length >= 25) return s.emit('err', 'La file d’attente est pleine (25 vidéos).');
      p.queue.push(item);
      return sendQueue(p, { title, by: u.name });
    }
    playItem(p, item, false);
  });
  // Gérer la file : lancer maintenant, retirer, passer à la suivante
  s.on('queue-op', (d) => {
    const p = pairOf(); if (!p || !d) return;
    const i = p.queue.findIndex((q) => q.qid === Number(d.qid));
    if (d.op === 'remove' && i >= 0) { p.queue.splice(i, 1); return sendQueue(p); }
    if (d.op === 'play' && i >= 0) { const [it] = p.queue.splice(i, 1); return playItem(p, it, true, u.name); }
    if (d.op === 'skip' && p.queue.length) return playItem(p, p.queue.shift(), true, u.name);
  });
  s.on('playback', (d) => {
    const p = pairOf(); if (!p || !p.video || !d) return;
    const t = Number(d.t);
    if (!Number.isFinite(t) || t < 0 || t > 1e6) return;
    p.playback = { playing: !!d.playing, t, at: Date.now() };
    toPartner('playback', { ...p.playback, now: Date.now() });
  });
  let lastSearch = 0;
  s.on('yt-search', async (q, cb) => {
    if (typeof cb !== 'function' || !u) return;
    q = str(q, 100);
    if (!q) return cb({ items: [] });
    if (Date.now() - lastSearch < 1000) return cb({ error: 'Doucement 🙂 réessaie dans une seconde.' });
    lastSearch = Date.now();
    const items = await ytSearch(q);
    if (!items) return cb({ error: 'La recherche YouTube ne répond pas. Réessaie, ou colle un lien.' });
    cb({ items });
  });
  s.on('ended', (vid) => {
    const p = pairOf(); if (!p || !p.video || p.ended || (vid && vid !== p.video.id)) return; // les 2 navigateurs l'envoient : on ne le traite qu'une fois
    p.ended = true;
    p.playback = { playing: false, t: 0, at: Date.now() };
    if (p.queue.length) { const cur = p.video; setTimeout(() => { if (pairs.get(u && u.pair) === p && p.video === cur) playItem(p, p.queue.shift(), true); }, 1200); }
  });

  // ---------- Vocal 1 contre 1 ----------
  s.on('voice', (on) => {
    if (!u || !u.partner) return;
    u.voice = !!on;
    const p = partnerOf(u);
    toPartner('partner-voice', u.voice);
    if (u.voice && p && p.voice) io.to(u.id).emit('voice-call'); // le dernier arrivé appelle
  });
  s.on('signal', (data) => {
    const p = partnerOf(u);
    if (!p || !u.voice || !p.voice) return;
    io.to(p.id).emit('signal', data);
  });

  // ---------- Sécurité ----------
  s.on('report', (reason) => {
    const p = partnerOf(u); if (!p) return;
    const set = reports.get(p.cid) || new Set();
    set.add(u.cid); reports.set(p.cid, set);
    logReport({ by: u.name, target: p.name, targetId: p.cid, reason: str(reason, 200) || 'sans précision', count: set.size });
    u.blocked.add(p.cid);
    if (set.size >= REPORTS_TO_BAN) {
      bans.set(p.cid, Date.now() + BAN_MS);
      io.to(p.id).emit('banned', 'Tu as été exclu temporairement après plusieurs signalements.');
      io.sockets.sockets.get(p.id)?.disconnect(true);
    }
    endPair(u, 'report');
    s.emit('info', 'Merci, la personne a été signalée et tu ne la recroiseras plus.');
    search(u);
  });
  s.on('block', () => {
    const p = partnerOf(u); if (!p) return;
    u.blocked.add(p.cid);
    s.emit('blocked', p.cid);
    endPair(u, 'next');
    search(u);
  });

  // ---------- Amis ----------
  s.on('presence', (on) => { if (u) u.invisible = !on; });
  let lastFriendReq = 0, lastInvite = 0;
  s.on('friend-request', () => {
    const p = partnerOf(u);
    if (!p || Date.now() - lastFriendReq < 5000) return;
    lastFriendReq = Date.now();
    p.friendReqFrom = u.pid;
    io.to(p.id).emit('friend-request', { name: u.name });
  });
  s.on('friend-answer', (yes) => {
    const p = partnerOf(u);
    if (!p || u.friendReqFrom !== p.pid) return;
    u.friendReqFrom = null;
    if (!yes) return io.to(p.id).emit('friend-declined', { name: u.name });
    const token = friendToken(u.pid, p.pid);
    io.to(u.id).emit('friend-added', { pid: p.pid, name: p.name, color: p.color, token });
    io.to(p.id).emit('friend-added', { pid: u.pid, name: u.name, color: u.color, token });
  });
  const validFriend = (f) => f && typeof f.pid === 'string' && typeof f.token === 'string' && u && friendToken(u.pid, f.pid) === f.token;
  // Qui parmi mes amis est en ligne ?
  s.on('friends-status', (list, cb) => {
    if (typeof cb !== 'function' || !u || !Array.isArray(list)) return;
    const res = {};
    for (const f of list.slice(0, 100)) if (validFriend(f)) {
      const o = users.get(byPid.get(f.pid));
      res[f.pid] = !o || o.invisible ? 'off' : o.partner ? 'busy' : 'on';
    }
    cb(res);
  });
  s.on('invite', (f, cb) => {
    if (typeof cb !== 'function' || !u) return;
    if (!validFriend(f)) return cb({ error: 'Cet ami n’est pas reconnu.' });
    if (Date.now() - lastInvite < 3000) return cb({ error: 'Attends un peu avant de renvoyer une invitation.' });
    lastInvite = Date.now();
    const o = users.get(byPid.get(f.pid));
    if (!o || o.invisible) return cb({ error: 'Ton ami n’est pas en ligne.' });
    invites.set(o.id, { from: u.id, at: Date.now() });
    io.to(o.id).emit('invite', { pid: u.pid, name: u.name, color: u.color, photo: u.photo });
    cb({ ok: true });
  });
  s.on('invite-answer', (d) => {
    if (!u || !d) return;
    const inv = invites.get(u.id);
    const from = inv && users.get(inv.from);
    if (!inv || !from || from.pid !== d.pid || Date.now() - inv.at > INVITE_MS) return s.emit('info', 'Cette invitation a expiré.');
    invites.delete(u.id);
    if (!d.yes) return io.to(from.id).emit('invite-declined', { name: u.name });
    for (const x of [u, from]) { unqueue(x.id); endPair(x, 'left'); }
    makePair(from, u, true);
  });

  s.on('disconnect', () => {
    if (!u) return;
    if (byPid.get(u.pid) === s.id) byPid.delete(u.pid);
    invites.delete(s.id);
    unqueue(u.id);
    endPair(u, 'left');
    users.delete(s.id);
  });
});

if (require.main === module) server.listen(PORT, () => console.log(`vybe prêt sur http://localhost:${PORT}`));
module.exports = { server };
