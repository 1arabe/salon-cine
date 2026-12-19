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
const io = new Server(server, { maxHttpBufferSize: 7e5 });
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json({ limit: '10kb' }));

// ---------- Portail admin (mot de passe dans la variable ADMIN_PASSWORD sur Render) ----------
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const adminTokens = new Map(); // jeton -> expiration
const loginTries = new Map();  // ip -> { n, since }
const ADMIN_TTL = 12 * 3600 * 1000;
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));
app.post('/admin/api/login', (req, res) => {
  if (!ADMIN_PASSWORD) return res.status(503).json({ error: 'Le portail admin n’est pas activé : ajoute la variable ADMIN_PASSWORD sur Render.' });
  const ip = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket.remoteAddress;
  const t = loginTries.get(ip) || { n: 0, since: Date.now() };
  if (Date.now() - t.since > 10 * 60 * 1000) { t.n = 0; t.since = Date.now(); }
  if (t.n >= 5) return res.status(429).json({ error: 'Trop d’essais. Réessaie dans 10 minutes.' });
  const pw = Buffer.from(String((req.body && req.body.password) || ''));
  const ok = Buffer.from(ADMIN_PASSWORD);
  if (pw.length !== ok.length || !crypto.timingSafeEqual(pw, ok)) { t.n++; loginTries.set(ip, t); return res.status(401).json({ error: 'Mot de passe incorrect.' }); }
  loginTries.delete(ip);
  const token = crypto.randomBytes(24).toString('hex');
  adminTokens.set(token, Date.now() + ADMIN_TTL);
  res.json({ token });
});
function requireAdmin(req, res, next) {
  const tok = (req.headers.authorization || '').replace(/^Bearer /, '');
  const exp = adminTokens.get(tok);
  if (!exp || exp < Date.now()) { adminTokens.delete(tok); return res.status(401).json({ error: 'Session expirée, reconnecte-toi.' }); }
  next();
}
const who = (u) => u && { sid: u.id, cid: u.cid, short: u.cid.slice(0, 6), name: u.name, color: u.color };
app.get('/admin/api/state', requireAdmin, (req, res) => {
  for (const [cid, t] of bans) if (t < Date.now()) { bans.delete(cid); banInfo.delete(cid); }
  res.json({
    online: io.engine.clientsCount,
    profiles: users.size,
    rooms: [...rooms.values()].map((r) => {
      const host = users.get(r.host);
      return { id: r.id, host: who(host), guests: r.members.filter((x) => x !== r.host).map((x) => who(users.get(x))), video: r.video, queue: r.queue.length, since: r.startedAt };
    }),
    waiting: waiting.map((id) => who(users.get(id))).filter(Boolean),
    reports: reportLog.slice(0, 100),
    bans: [...bans].map(([cid, until]) => ({ cid, short: cid.slice(0, 6), until, ...(banInfo.get(cid) || {}) })),
  });
});
app.post('/admin/api/action', requireAdmin, (req, res) => {
  const d = req.body || {};
  const findByCid = (cid) => [...users.values()].find((x) => x.cid === cid);
  const target = d.sid ? users.get(d.sid) : d.cid ? findByCid(d.cid) : null;
  const sock = target && io.sockets.sockets.get(target.id);
  switch (d.type) {
    case 'kick':
      if (!sock) return res.status(404).json({ error: 'Personne introuvable (déjà partie ?).' });
      sock.emit('banned', 'Tu as été déconnecté par un modérateur.'); sock.disconnect(true);
      return res.json({ ok: true });
    case 'ban': {
      const cid = target ? target.cid : str(d.cid, 40);
      if (!cid) return res.status(400).json({ error: 'Personne introuvable.' });
      const minutes = Math.min(Math.max(Number(d.minutes) || 1440, 5), 60 * 24 * 365);
      bans.set(cid, Date.now() + minutes * 60000);
      banInfo.set(cid, { name: (target && target.name) || str(d.name, 20) || '?', reason: str(d.reason, 100) || 'exclu par un modérateur' });
      if (sock) { sock.emit('banned', 'Tu as été exclu par un modérateur.'); sock.disconnect(true); }
      return res.json({ ok: true });
    }
    case 'unban':
      bans.delete(str(d.cid, 40)); banInfo.delete(str(d.cid, 40)); reports.delete(str(d.cid, 40));
      return res.json({ ok: true });
    case 'close': {
      const r = rooms.get(d.room);
      if (!r) return res.status(404).json({ error: 'Salon introuvable.' });
      for (const x of [...r.members]) { const s2 = io.sockets.sockets.get(x); if (s2) s2.emit('info', 'Ce salon a été fermé par un modérateur.'); }
      for (const x of [...r.members]) { const m = users.get(x); if (m) { leaveRoom(m, 'stop'); io.to(m.id).emit('closed'); } }
      return res.json({ ok: true });
    }
    case 'announce': {
      const text = str(d.text, 200);
      if (!text) return res.status(400).json({ error: 'Écris un message.' });
      io.emit('announce', text);
      return res.json({ ok: true });
    }
  }
  res.status(400).json({ error: 'Action inconnue.' });
});

const str = (v, n) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, n) : '');

// ---------- vybe Premium : abonnement mensuel via Stripe (clé dans STRIPE_SECRET_KEY sur Render) ----------
// Pas de compte ni de base de données : après le paiement, le navigateur garde un « code premium »
// (l'identifiant de l'abonnement Stripe). On redemande à Stripe s'il est toujours actif (avec cache).
const STRIPE_KEY = (process.env.STRIPE_SECRET_KEY || '').trim();
const STRIPE_API = process.env.STRIPE_API_BASE || 'https://api.stripe.com'; // modifiable pour les tests
const PREMIUM_CENTS = Math.max(50, parseInt(process.env.PREMIUM_PRICE_CENTS, 10) || 299);
const PREMIUM_YEAR_CENTS = Math.max(50, parseInt(process.env.PREMIUM_YEAR_PRICE_CENTS, 10) || 2499);
const TRIAL_DAYS = Math.min(30, Math.max(0, parseInt(process.env.PREMIUM_TRIAL_DAYS ?? '0', 10) || 0)); // 0 = pas d'essai
const REF_DAYS = 7; // parrainage : jours offerts au parrain quand son filleul a payé
const euros = (c) => (c / 100).toFixed(2).replace('.', ',') + ' €';
const PREMIUM_LABEL = euros(PREMIUM_CENTS) + '/mois';
const PREMIUM_YEAR_LABEL = euros(PREMIUM_YEAR_CENTS) + '/an';
const PREMIUM_YEAR_MONTHLY = euros(Math.round(PREMIUM_YEAR_CENTS / 12)) + '/mois';
// Lien de parrainage : l'abonnement du parrain, chiffré (on ne montre jamais le code premium lui-même)
const refKey = crypto.createHash('sha256').update('ref:' + SECRET).digest();
function refToken(sub) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', refKey, iv);
  const ct = Buffer.concat([c.update(sub, 'utf8'), c.final()]);
  return Buffer.concat([iv, ct, c.getAuthTag()]).toString('base64url');
}
function refSub(tok) {
  try {
    const b = Buffer.from(String(tok).slice(0, 200), 'base64url');
    const d = crypto.createDecipheriv('aes-256-gcm', refKey, b.subarray(0, 12));
    d.setAuthTag(b.subarray(b.length - 16));
    const sub = Buffer.concat([d.update(b.subarray(12, b.length - 16)), d.final()]).toString('utf8');
    return /^sub_[A-Za-z0-9]{8,80}$/.test(sub) ? sub : null;
  } catch { return null; }
}
const QUEUE_MAX = 25, QUEUE_MAX_PREMIUM = 100;
const premiumCache = new Map(); // code -> { ok, until, at }
const PREMIUM_CODE = /^sub_[A-Za-z0-9]{8,80}$/;
async function stripe(method, pathname, params) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 10000);
  try {
    const body = params ? new URLSearchParams(params).toString() : undefined;
    const r = await fetch(STRIPE_API + pathname + (method === 'GET' && body ? '?' + body : ''), {
      method, signal: ctl.signal,
      headers: { Authorization: 'Bearer ' + STRIPE_KEY, ...(method !== 'GET' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
      body: method !== 'GET' ? body : undefined,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { console.warn('Stripe', pathname, r.status, j.error && j.error.message); return null; }
    return j;
  } catch (e) { console.warn('Stripe', e.message); return null; } finally { clearTimeout(t); }
}
async function checkPremium(code) {
  if (!STRIPE_KEY || typeof code !== 'string' || !PREMIUM_CODE.test(code)) return { ok: false };
  const c = premiumCache.get(code);
  if (c && Date.now() - c.at < (c.ok ? 30 : 2) * 60 * 1000) return c;
  const sub = await stripe('GET', '/v1/subscriptions/' + code, { 'expand[]': 'latest_invoice' });
  if (!sub) return c || { ok: false }; // Stripe ne répond pas : on garde l'ancien résultat
  const item = sub.items && sub.items.data && sub.items.data[0];
  const res = { ok: ['active', 'trialing', 'past_due'].includes(sub.status), until: periodEnd(sub) * 1000, cancelling: !!sub.cancel_at_period_end, trialing: sub.status === 'trialing', interval: (item && item.price && item.price.recurring && item.price.recurring.interval) || 'month', customer: sub.customer, at: Date.now() };
  referralReward(sub); // le filleul a payé ? on offre la semaine au parrain
  if (premiumCache.size > 5000) premiumCache.clear();
  premiumCache.set(code, res);
  return res;
}
function periodEnd(sub) { const it = sub.items && sub.items.data && sub.items.data[0]; return sub.current_period_end || (it && it.current_period_end) || sub.trial_end || 0; }
// Parrainage : quand un filleul a payé sa 1re facture, on décale le prochain paiement du parrain de 7 jours
const rewarding = new Set();
async function referralReward(sub) {
  const md = sub.metadata || {}, ref = md.ref_sub, inv = sub.latest_invoice;
  if (!ref || md.ref_done || ref === sub.id || !PREMIUM_CODE.test(ref) || rewarding.has(sub.id)) return;
  if (!inv || typeof inv !== 'object' || inv.status !== 'paid' || !(inv.amount_paid > 0)) return;
  rewarding.add(sub.id);
  try {
    if (!(await stripe('POST', '/v1/subscriptions/' + sub.id, { 'metadata[ref_done]': '1' }))) return; // marqué d'abord : jamais 2 fois
    const r = await stripe('GET', '/v1/subscriptions/' + ref);
    if (!r || !['active', 'trialing', 'past_due'].includes(r.status)) return;
    const from = Math.max(periodEnd(r), r.trial_end || 0, Math.floor(Date.now() / 1000));
    await stripe('POST', '/v1/subscriptions/' + ref, { trial_end: String(from + REF_DAYS * 86400), proration_behavior: 'none' });
    premiumCache.delete(ref);
    console.log('[PARRAINAGE] +' + REF_DAYS + ' jours pour', ref.slice(0, 12));
  } finally { rewarding.delete(sub.id); }
}
const siteUrl = (req) => (process.env.PUBLIC_URL || `${req.headers['x-forwarded-proto'] || req.protocol}://${req.headers.host}`).replace(/\/$/, '');
const premiumTries = new Map(); // ip -> { n, since } : évite qu'on spamme Stripe
function premiumLimit(req, res, next) {
  const ip = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket.remoteAddress;
  const t = premiumTries.get(ip) || { n: 0, since: Date.now() };
  if (Date.now() - t.since > 60000) { t.n = 0; t.since = Date.now(); }
  if (++t.n > 20) return res.status(429).json({ error: 'Trop de demandes, réessaie dans une minute.' });
  premiumTries.set(ip, t);
  if (premiumTries.size > 10000) premiumTries.clear();
  next();
}
app.get('/api/premium/info', (req, res) => res.json({ enabled: !!STRIPE_KEY, price: PREMIUM_LABEL, yearPrice: PREMIUM_YEAR_LABEL, yearMonthly: PREMIUM_YEAR_MONTHLY, yearSave: Math.max(0, Math.round(100 - (PREMIUM_YEAR_CENTS * 100) / (PREMIUM_CENTS * 12))), trialDays: TRIAL_DAYS, refDays: REF_DAYS }));
// 1) Bouton « Passer Premium » : on crée une page de paiement Stripe
app.post('/api/premium/checkout', premiumLimit, async (req, res) => {
  if (!STRIPE_KEY) return res.status(503).json({ error: 'Le Premium n’est pas encore activé.' });
  const base = siteUrl(req);
  const year = req.body && req.body.plan === 'year';
  const ref = req.body && req.body.ref ? refSub(req.body.ref) : null;
  const extra = {};
  if (TRIAL_DAYS) extra['subscription_data[trial_period_days]'] = String(TRIAL_DAYS);
  if (ref) extra['subscription_data[metadata][ref_sub]'] = ref;
  const s = await stripe('POST', '/v1/checkout/sessions', {
    mode: 'subscription',
    ...extra,
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': 'eur',
    'line_items[0][price_data][unit_amount]': String(year ? PREMIUM_YEAR_CENTS : PREMIUM_CENTS),
    'line_items[0][price_data][recurring][interval]': year ? 'year' : 'month',
    'line_items[0][price_data][product_data][name]': 'vybe Premium',
    client_reference_id: str(req.body && req.body.cid, 40) || 'anonyme',
    allow_promotion_codes: 'true',
    locale: 'fr',
    success_url: base + '/?premium={CHECKOUT_SESSION_ID}',
    cancel_url: base + '/?premium=annule',
  });
  if (!s || !s.url) return res.status(502).json({ error: 'Le paiement ne répond pas. Réessaie dans un instant.' });
  res.json({ url: s.url });
});
// 2) Retour du paiement : on échange l'identifiant de la session contre le code premium
app.post('/api/premium/claim', premiumLimit, async (req, res) => {
  const id = str(req.body && req.body.session, 200);
  if (!STRIPE_KEY || !/^cs_[A-Za-z0-9_]{8,190}$/.test(id)) return res.status(400).json({ error: 'Paiement introuvable.' });
  const s = await stripe('GET', '/v1/checkout/sessions/' + id);
  const sub = s && (typeof s.subscription === 'string' ? s.subscription : s.subscription && s.subscription.id);
  if (!s || s.status !== 'complete' || !sub) return res.status(402).json({ error: 'Le paiement n’est pas terminé.' });
  premiumCache.delete(sub);
  const st = await checkPremium(sub);
  res.json({ code: sub, ...pub(st) });
});
const pub = (st) => ({ premium: !!st.ok, until: st.until || 0, cancelling: !!st.cancelling, trialing: !!st.trialing, interval: st.interval || 'month' });
// 5) Lien de parrainage (réservé aux Premium)
app.post('/api/premium/ref', premiumLimit, async (req, res) => {
  const code = req.body && req.body.code;
  const st = await checkPremium(code);
  if (!st.ok) return res.status(403).json({ error: 'Le parrainage est réservé aux Premium.' });
  res.json({ link: siteUrl(req) + '/?ref=' + refToken(code), days: REF_DAYS });
});
// 3) Statut d'un code (fenêtre Premium, code collé sur un autre appareil)
app.post('/api/premium/status', premiumLimit, async (req, res) => res.json(pub(await checkPremium(req.body && req.body.code))));
// 4) Gérer / résilier : portail client Stripe
app.post('/api/premium/portal', premiumLimit, async (req, res) => {
  const st = await checkPremium(req.body && req.body.code);
  if (!st.customer) return res.status(400).json({ error: 'Code premium inconnu.' });
  const p = await stripe('POST', '/v1/billing_portal/sessions', { customer: st.customer, return_url: siteUrl(req) + '/' });
  if (!p || !p.url) return res.status(502).json({ error: 'Le portail d’abonnement n’est pas disponible. Réessaie plus tard.' });
  premiumCache.delete(req.body.code); // le statut peut changer après un passage au portail
  res.json({ url: p.url });
});

const GOLD = '#e8b84a'; // couleur réservée aux Premium
const FRAMES = ['vybeglow', 'rienflame', 'electric', 'manga', 'barbed', 'chains', 'japan', 'sakura', 'water', 'butterfly', 'crown', 'stars', 'smoke', 'topo', 'gaming', 'cyber', 'glitch', 'flame', 'toxic', 'blood', 'tribal', 'luxury', 'galaxy', 'moon', 'minimal', 'dark', 'dragon', 'rose']; // contours de photo (Premium), images dans public/frames
const COLORS = ['#8b7cf6', '#ff6fb5', '#3cc8ff', '#4fd18b', '#ffb020', '#ff7a59', '#f4f4f4'];
const REACTIONS = ['😂', '😍', '😮', '😢', '🔥', '👏', '💀', '❤️'];
const REACTIONS_PREMIUM = ['👑', '💎', '✨', '🤯']; // réactions réservées aux Premium
const REMATCH_MS = 10 * 60 * 1000; // Premium : « Revoir » possible pendant 10 min

const FRIEND_REQUESTS = false; // demandes d'amis désactivées (mettre true pour les remettre)
const users = new Map();     // socket.id -> { id, cid, name, color, blocked:Set, role, room, partner, ... }
const waiting = [];          // visiteurs qui cherchent un salon
const rooms = new Map();     // roomId -> { id, host, members:[socket.id], video, ended, queue, playback, startedAt }
const reports = new Map();   // cid -> Set(cid des personnes qui ont signalé)
const bans = new Map();      // cid -> fin de l'exclusion
const banInfo = new Map();   // cid -> { name, reason } (affiché dans le portail admin)
const reportLog = [];        // derniers signalements (portail admin)
let roomSeq = 0;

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
// Twitch : live d'une chaîne, rediffusion (VOD) ou clip
const TW_RESERVED = new Set(['directory', 'videos', 'settings', 'search', 'p', 'downloads', 'jobs', 'turbo', 'subscriptions', 'inventory', 'wallet', 'friends', 'messages', 'login', 'signup']);
function twitchMedia(u) {
  try {
    const x = new URL(u);
    const h = x.hostname.replace(/^(www|m|go)\./, '');
    const parts = x.pathname.split('/').filter(Boolean);
    if (h === 'clips.twitch.tv' && /^[\w-]{4,100}$/.test(parts[0] || '')) return { src: 'tw-clip', id: parts[0], title: 'Clip Twitch' };
    if (h !== 'twitch.tv') return null;
    if (parts[0] === 'videos' && /^\d{5,15}$/.test(parts[1] || '')) return { src: 'tw-vod', id: parts[1], title: `Rediffusion Twitch n° ${parts[1]}` };
    if (parts[1] === 'clip' && /^[\w-]{4,100}$/.test(parts[2] || '')) return { src: 'tw-clip', id: parts[2], title: `Clip Twitch de ${parts[0]}` };
    if (parts.length === 1 && /^\w{3,25}$/.test(parts[0]) && !TW_RESERVED.has(parts[0].toLowerCase())) return { src: 'tw-live', id: parts[0].toLowerCase(), title: `Live de ${parts[0]} sur Twitch` };
  } catch {}
  return null;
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
const cleanChat = (t) => t.replace(LINK, (m) => (/youtu\.?be|twitch\.tv/i.test(m) ? m : '[lien retiré]'));

// ---------- GIFs : KLIPY (gratuit) ou GIPHY, clé dans les variables d'environnement ----------
const KLIPY_KEY = (process.env.KLIPY_KEY || '').trim(), GIPHY_KEY = (process.env.GIPHY_KEY || '').trim();
const GIF_PROVIDER = KLIPY_KEY ? 'KLIPY' : GIPHY_KEY ? 'GIPHY' : null;
const GIF_HOST = /^https:\/\/[a-z0-9.-]+\//i; // l'URL doit venir de notre propre recherche (gifSeen), voir plus bas
const gifSeen = new Map(); // seuls les GIFs que NOTRE serveur a proposés peuvent être envoyés dans le chat
const gifCache = new Map();
const rememberGif = (g) => { gifSeen.delete(g.url); gifSeen.set(g.url, { w: g.w, h: g.h }); if (gifSeen.size > 20000) gifSeen.delete(gifSeen.keys().next().value); };
function deepMedia(o, depth = 0) { // secours si le format de réponse change : 1re URL .gif/.webp trouvée
  if (!o || typeof o !== 'object' || depth > 4) return null;
  if (typeof o.url === 'string' && /\.(gif|webp)(\?|$)/i.test(o.url)) return { url: o.url, w: o.width | 0, h: o.height | 0 };
  for (const k of Object.keys(o)) { const r = deepMedia(o[k], depth + 1); if (r) return r; }
  return null;
}
function klipyItem(it) {
  if (!it || it.type === 'ad') return null;
  const f = it.file || it.files || {};
  for (const size of ['sm', 'md', 'xs', 'hd']) for (const fmt of ['gif', 'webp']) { const v = f[size] && f[size][fmt]; if (v && v.url) return { url: v.url, w: v.width | 0, h: v.height | 0 }; }
  return deepMedia(f);
}
function giphyItem(it) {
  const i = (it && it.images) || {};
  const v = i.fixed_width || i.downsized || i.original;
  return v && v.url ? { url: v.url, w: +v.width || 0, h: +v.height || 0 } : null;
}
async function gifSearch(q, uid) {
  const key = q.toLowerCase();
  const c = gifCache.get(key);
  if (c && Date.now() - c.at < 10 * 60 * 1000) { c.items.forEach(rememberGif); return c.items; }
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000);
  try {
    let url;
    if (KLIPY_KEY) url = `https://api.klipy.com/api/v1/${encodeURIComponent(KLIPY_KEY)}/gifs/${q ? 'search' : 'trending'}?per_page=24&page=1&locale=fr&content_filter=medium&customer_id=${encodeURIComponent(uid)}${q ? '&q=' + encodeURIComponent(q) : ''}`;
    else url = `https://api.giphy.com/v1/gifs/${q ? 'search' : 'trending'}?api_key=${encodeURIComponent(GIPHY_KEY)}&limit=24&rating=pg-13&lang=fr${q ? '&q=' + encodeURIComponent(q) : ''}`;
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) { console.warn('GIF', GIF_PROVIDER, r.status); return null; }
    const j = await r.json();
    const list = KLIPY_KEY ? (j && j.data && (Array.isArray(j.data.data) ? j.data.data : Array.isArray(j.data) ? j.data : [])) || [] : (j && j.data) || [];
    const items = list.map(KLIPY_KEY ? klipyItem : giphyItem).filter((g) => g && GIF_HOST.test(g.url) && g.url.length < 600).slice(0, 24);
    items.forEach(rememberGif);
    if (gifCache.size > 400) gifCache.clear();
    gifCache.set(key, { at: Date.now(), items });
    return items;
  } catch (e) { console.warn('GIF', e.message); return null; } finally { clearTimeout(t); }
}

const online = () => io.engine.clientsCount;
const byPid = new Map();    // identifiant public -> socket.id (pour joindre ses amis)
const invites = new Map();  // socket.id invité -> { from: socket.id, at }
const publicUser = (u) => ({ pid: u.pid, name: u.name, color: u.color, tags: u.tags, photo: u.photo, premium: !!u.premium, frame: u.frame });
// Photo de profil : petite image JPEG/WebP en base64 (redimensionnée par le navigateur), rien d'autre
const PHOTO = /^data:image\/(jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;
const cleanPhoto = (p) => (typeof p === 'string' && p.length < (p.startsWith('data:image/gif') ? 560000 : 60000) && PHOTO.test(p) ? p : null); // GIF animé : ~400 Ko max
const partnerOf = (u) => (u && u.partner ? users.get(u.partner) : null);
const isBanned = (cid) => { const t = bans.get(cid); if (!t) return false; if (Date.now() > t) { bans.delete(cid); return false; } return true; };

function unqueue(id) { const i = waiting.indexOf(id); if (i >= 0) waiting.splice(i, 1); }

// Ambiances de salon : on met ensemble les gens qui veulent regarder le même genre de vidéos
const THEMES = ['musique', 'gaming', 'drole', 'films', 'anime', 'docu', 'sport'];
const THEME_WAIT = 20000; // après 20 s sans salon de la même ambiance, on élargit à tous les salons
const cleanTheme = (t) => (THEMES.includes(t) ? t : null);
const relaxed = (v) => Date.now() - (v.searchingSince || 0) > THEME_WAIT;
const themeOk = (v, r) => !v.theme || !r.theme || v.theme === r.theme || relaxed(v);
const sameTheme = (v, r) => !!v.theme && v.theme === r.theme;
function canMatch(a, b) {
  return a.id !== b.id && a.cid !== b.cid && !a.blocked.has(b.cid) && !b.blocked.has(a.cid) && a.last !== b.cid && b.last !== a.cid;
}

// ---------- Salons ----------
const roomOf = (u) => (u && u.room ? rooms.get(u.room) : null);
const emitRoom = (r, ev, data) => { for (const x of r.members) io.to(x).emit(ev, data); };
const roomState = (r) => ({ video: r.video, playback: r.playback, queue: r.queue, hosted: !!r.host, theme: r.theme || null });
function newRoom(host) {
  const r = { id: 'r' + ++roomSeq, host: host ? host.id : null, theme: host ? host.theme || null : null, members: [], video: null, ended: false, queue: [], qSeq: 0, playback: { playing: false, t: 0, at: Date.now() }, startedAt: Date.now() };
  rooms.set(r.id, r);
  return r;
}
// L'hôte ouvre son salon et attend des visiteurs
function openRoom(h) {
  leaveRoom(h, 'left');
  unqueue(h.id);
  const r = newRoom(h);
  r.members.push(h.id); h.room = r.id; h.role = 'host';
  io.to(h.id).emit('hosting', { room: roomState(r), now: Date.now() });
  fillRoom(r);
}
// Met deux personnes dans le même salon
function joinRoom(v, r, friends) {
  const other = users.get(r.members[0]);
  r.members.push(v.id); v.room = r.id;
  r.startedAt = Date.now();
  for (const [x, y] of [[v, other], [other, v]]) {
    x.partner = y.id; x.voice = false; x.friendReqFrom = null;
    x.micOk = !!friends; x.micPending = false; x.micAskAt = 0; x.micNoAt = 0; // micro : il faut l'accord de l'autre (sauf entre amis)
    io.to(x.id).emit('matched', { partner: publicUser(y), role: r.host === x.id ? 'host' : r.host ? 'visitor' : 'friend', friends: !!friends, room: roomState(r), now: Date.now() });
  }
}
const isOpen = (r) => !!r.host && r.members.length === 1;
// Un visiteur tombe au hasard sur un salon libre
function tryMatch(v) {
  const open = [...rooms.values()].filter((r) => isOpen(r) && canMatch(v, users.get(r.host)) && themeOk(v, r));
  if (!open.length) return false;
  const same = open.filter((r) => sameTheme(v, r)); // même ambiance d'abord
  const pool = same.length ? same : open;
  joinRoom(v, pool[Math.floor(Math.random() * pool.length)], false);
  return true;
}
// Un salon se libère : on y envoie un visiteur qui attend
function fillRoom(r) {
  if (!rooms.has(r.id) || !isOpen(r)) return;
  const h = users.get(r.host);
  const ok = (id) => { const v = users.get(id); return v && canMatch(v, h) && themeOk(v, r); };
  const same = (id) => sameTheme(users.get(id), r);
  const prem = (id) => users.get(id).premium;
  // ordre : Premium de la même ambiance, même ambiance, Premium, puis tout le monde
  let i = waiting.findIndex((id) => ok(id) && same(id) && prem(id));
  if (i < 0) i = waiting.findIndex((id) => ok(id) && same(id));
  if (i < 0) i = waiting.findIndex((id) => ok(id) && prem(id)); // les Premium passent en premier
  if (i < 0) i = waiting.findIndex(ok);
  if (i < 0) return;
  const v = users.get(waiting.splice(i, 1)[0]);
  joinRoom(v, r, false);
}
function search(v) {
  if (v.room) return;
  v.role = 'visitor';
  unqueue(v.id);
  v.searchingSince = Date.now();
  if (!tryMatch(v)) waiting.push(v.id);
}
// Quelqu'un quitte son salon. Si c'est l'hôte, le salon ferme ; si c'est le visiteur, l'hôte reste et attend le suivant.
function leaveRoom(u, reason, notify = true) {
  const r = roomOf(u);
  if (!r) return;
  const o = partnerOf(u);
  r.members = r.members.filter((x) => x !== u.id);
  u.room = null; u.partner = null; u.voice = false; u.micOk = false; u.micPending = false;
  if (o) {
    o.partner = null; o.voice = false; o.micOk = false; o.micPending = false;
    o.last = u.cid; u.last = o.cid; // pas de re-rencontre immédiate
    // Premium : on retient la dernière personne pour pouvoir la revoir
    u.prev = { cid: o.cid, name: o.name, at: Date.now() };
    o.prev = { cid: u.cid, name: u.name, at: Date.now() };
    for (const x of [u, o]) if (x.premium && !x.blocked.has(x.prev.cid)) io.to(x.id).emit('can-rematch', { name: x.prev.name });
  }
  const hostStays = !!o && r.host === o.id;
  if (!hostStays) { rooms.delete(r.id); if (o) o.room = null; }
  if (o && notify) io.to(o.id).emit('partner-left', { reason, stay: hostStays, name: u.name });
  if (hostStays) setTimeout(() => fillRoom(r), 1500);
}
function sendQueue(p, added) { emitRoom(p, 'queue', { queue: p.queue, added }); }
function playItem(p, item, autoplay, skippedBy) {
  p.video = { src: item.src || 'yt', id: item.id, title: item.title, by: item.by };
  p.ended = false;
  p.playback = { playing: !!autoplay, t: 0, at: Date.now() };
  emitRoom(p, 'video', { video: p.video, playback: p.playback, queue: p.queue, skippedBy, now: Date.now() });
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
// Nombre de salons ouverts (affiché aux visiteurs qui cherchent)
setInterval(() => io.emit('rooms', [...rooms.values()].filter(isOpen).length), 5000);
setInterval(() => io.emit('online', online()), 10000);

function logReport(entry) {
  reportLog.unshift({ at: Date.now(), ...entry }); if (reportLog.length > 200) reportLog.pop();
  fs.appendFile(path.join(__dirname, 'reports.log'), JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n', () => {});
  console.log('[SIGNALEMENT]', JSON.stringify(entry));
}

io.on('connection', (s) => {
  let u = null;
  let lastChat = 0, lastNext = 0, lastReact = 0;
  const pairOf = () => roomOf(u);
  const isHost = () => { const r = roomOf(u); return !!r && r.host === u.id; };
  const toPartner = (ev, data) => { const p = partnerOf(u); if (p) io.to(p.id).emit(ev, data); };

  s.emit('online', online());

  s.on('hello', async (d, cb) => {
    if (typeof cb !== 'function' || (u && (u.room || waiting.includes(u.id)))) return;
    const prem = await checkPremium(d && d.premium);
    if (!s.connected || (u && (u.room || waiting.includes(u.id)))) return;
    const cid = str(d && d.cid, 40) || s.id;
    if (isBanned(cid)) return cb({ error: `Tu es exclu de vybe jusqu’au ${new Date(bans.get(cid)).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.` });
    if (!(d && d.adult === true)) return cb({ error: 'vybe est réservé aux personnes de 18 ans et plus.' });
    const name = str(d.name, 20) || 'Inconnu';
    const tags = Array.isArray(d.tags) ? [...new Set(d.tags.map((t) => str(t, 20).toLowerCase()).filter(Boolean))].slice(0, 5) : [];
    const blocked = new Set(Array.isArray(d.blocked) ? d.blocked.slice(0, 200).map((x) => str(x, 40)) : []);
    u = { id: s.id, cid, name, color: COLORS.includes(d.color) || (prem.ok && d.color === GOLD) ? d.color : COLORS[0], premium: !!prem.ok, frame: prem.ok && FRAMES.includes(d.frame) ? d.frame : null, tags, blocked, photo: cleanPhoto(d.photo), invisible: !!d.invisible, pid: pubId(cid), friendReqFrom: null, role: 'visitor', room: null, partner: null, last: null, voice: false, searchingSince: 0 };
    const old = users.get(s.id);
    if (old) { u.last = old.last; old.blocked.forEach((c) => u.blocked.add(c)); }
    users.set(s.id, u);
    byPid.set(u.pid, s.id);
    cb({ ok: true, online: online(), pid: u.pid, gifs: GIF_PROVIDER, premium: u.premium });
  });

  s.on('time', (...a) => { const cb = a[a.length - 1]; if (typeof cb === 'function') cb(Date.now()); });

  s.on('search', (th) => { if (u) { u.theme = cleanTheme(th); search(u); } });
  s.on('host-open', (th) => { if (u) { u.theme = cleanTheme(th); openRoom(u); } });
  // Hôte : renvoie le visiteur actuel. Visiteur : passe à un autre salon.
  s.on('next', () => {
    if (!u || Date.now() - lastNext < 1200) return;
    const p = pairOf();
    if (p && u.partner && !u.premium && Date.now() - p.startedAt < SKIP_COOLDOWN - 500) return s.emit('next-wait'); // petite marge pour le réseau
    lastNext = Date.now();
    if (isHost()) { const v = partnerOf(u); if (v) { leaveRoom(v, 'kicked', false); io.to(v.id).emit('partner-left', { reason: 'kicked', stay: false, name: u.name }); } return; }
    leaveRoom(u, 'next');
    search(u);
  });
  s.on('stop', () => { if (!u) return; unqueue(u.id); leaveRoom(u, 'stop'); });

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
  let lastGifSearch = 0;
  s.on('gif-search', async (q, cb) => {
    if (typeof cb !== 'function' || !u) return;
    if (!GIF_PROVIDER) return cb({ error: 'Les GIFs ne sont pas encore activés.' });
    q = str(q, 60);
    if (Date.now() - lastGifSearch < 400) return cb({ error: 'Doucement 🙂' });
    lastGifSearch = Date.now();
    const items = await gifSearch(q, u.pid);
    if (!items) return cb({ error: 'Les GIFs ne répondent pas. Réessaie.' });
    cb({ items, by: GIF_PROVIDER });
  });
  s.on('gif', (url) => {
    if (!u || !u.partner || typeof url !== 'string' || !GIF_HOST.test(url) || !gifSeen.has(url)) return;
    if (Date.now() - lastChat < 500) return;
    lastChat = Date.now();
    const g = gifSeen.get(url);
    const msg = { gif: { url, w: g.w, h: g.h }, ts: Date.now() };
    s.emit('chat', { ...msg, mine: true });
    toPartner('chat', { ...msg, mine: false });
  });
  s.on('typing', () => { if (u && u.partner) toPartner('typing'); });
  s.on('react', (e) => {
    if (!u || !u.partner || !(REACTIONS.includes(e) || (u.premium && REACTIONS_PREMIUM.includes(e))) || Date.now() - lastReact < 250) return;
    lastReact = Date.now();
    s.emit('react', { e, mine: true }); toPartner('react', { e, mine: false });
  });

  // ---------- YouTube à deux ----------
  s.on('video', async (url) => {
    const p = pairOf(); if (!p) return;
    url = str(url, 400);
    let media = null;
    const yid = ytId(url);
    if (yid) media = { src: 'yt', id: yid, title: (await ytTitle(yid)) || 'Vidéo YouTube' };
    else media = twitchMedia(url);
    if (!media) return s.emit('err', 'Colle un lien YouTube (youtube.com, youtu.be) ou Twitch (chaîne, rediffusion ou clip).');
    if (pairOf() !== p) return;
    const { src, id, title } = media;
    const item = { qid: ++p.qSeq, src, id, title, by: u.name };
    if (p.video && !p.ended) { // une vidéo est en cours -> file d'attente
      const max = u.premium ? QUEUE_MAX_PREMIUM : QUEUE_MAX;
      if (p.queue.length >= max) return s.emit('err', `La file d’attente est pleine (${max} vidéos).` + (u.premium ? '' : ' Avec Premium, c’est 100.'));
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
    if (p.queue.length) { const cur = p.video; setTimeout(() => { if (rooms.get(p.id) === p && p.video === cur) playItem(p, p.queue.shift(), true); }, 1200); }
  });

  // ---------- Vocal 1 contre 1 ----------
  // Demande pour activer son micro : l'autre accepte ou refuse
  s.on('mic-request', () => {
    if (!u || !u.partner) return;
    if (u.micOk) return s.emit('mic-answer', { ok: true, name: partnerOf(u)?.name || '' });
    const now = Date.now();
    if (u.micPending && now - u.micAskAt < 30000) return s.emit('mic-cancel', 'Ta demande est déjà envoyée, attends sa réponse.');
    if (now - u.micNoAt < 20000) return s.emit('mic-cancel', 'Ta demande vient d’être refusée : attends un peu avant de redemander.');
    u.micPending = true; u.micAskAt = now;
    toPartner('mic-request', { name: u.name });
  });
  s.on('mic-answer', (ok) => {
    const p = partnerOf(u);
    if (!p || !p.micPending) return;
    p.micPending = false;
    if (ok) p.micOk = true; else p.micNoAt = Date.now();
    io.to(p.id).emit('mic-answer', { ok: !!ok, name: u.name });
  });
  s.on('voice', (on) => {
    if (!u || !u.partner) return;
    if (on && !u.micOk) return s.emit('mic-locked');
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
      bans.set(p.cid, Date.now() + BAN_MS); banInfo.set(p.cid, { name: p.name, reason: `${set.size} signalements` });
      io.to(p.id).emit('banned', 'Tu as été exclu temporairement après plusieurs signalements.');
      io.sockets.sockets.get(p.id)?.disconnect(true);
    }
    s.emit('info', 'Merci, la personne a été signalée et tu ne la recroiseras plus.');
    removePartner('report');
  });
  s.on('block', () => {
    const p = partnerOf(u); if (!p) return;
    u.blocked.add(p.cid);
    s.emit('blocked', p.cid);
    removePartner('next');
  });
  // Après un signalement ou un blocage : l'hôte garde son salon, le visiteur part ailleurs
  function removePartner(reason) {
    const p = partnerOf(u); if (!p) return;
    if (isHost()) { leaveRoom(p, reason, false); io.to(p.id).emit('partner-left', { reason: 'kicked', stay: false, name: u.name }); }
    else { leaveRoom(u, reason); search(u); }
  }

  // ---------- Amis ----------
  s.on('presence', (on) => { if (u) u.invisible = !on; });
  let lastFriendReq = 0, lastInvite = 0;
  s.on('friend-request', () => {
    if (!FRIEND_REQUESTS) return; // demandes d'amis désactivées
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
    io.to(o.id).emit('invite', { pid: u.pid, name: u.name, color: u.color, photo: u.photo, premium: !!u.premium, frame: u.frame });
    cb({ ok: true });
  });
  // Premium : liste des personnes déjà vues (gardée dans le navigateur) → qui est en ligne, et réinviter
  s.on('seen-status', (list, cb) => {
    if (typeof cb !== 'function' || !u || !u.premium || !Array.isArray(list)) return typeof cb === 'function' && cb({});
    const res = {};
    for (const pid of list.slice(0, 40)) if (typeof pid === 'string' && pid.length < 80) {
      const o = users.get(byPid.get(pid));
      res[pid] = !o || o.invisible ? 'off' : o.partner ? 'busy' : 'on';
    }
    cb(res);
  });
  let lastReinvite = 0;
  s.on('reinvite', (d, cb) => {
    if (typeof cb !== 'function' || !u || !d || typeof d.pid !== 'string') return;
    if (!u.premium) return cb({ error: 'Réinviter les gens déjà vus est réservé aux Premium ✦' });
    if (Date.now() - lastReinvite < 4000) return cb({ error: 'Attends un peu avant de renvoyer une invitation.' });
    const o = users.get(byPid.get(d.pid));
    if (!o || o.invisible || o.cid === u.cid) return cb({ error: 'Cette personne n’est pas en ligne.' });
    if (u.blocked.has(o.cid) || o.blocked.has(u.cid) || isBanned(o.cid)) return cb({ error: 'Tu ne peux pas inviter cette personne.' });
    if (o.partner === u.id) return cb({ error: `Tu es déjà avec ${o.name}.` });
    lastReinvite = Date.now();
    invites.set(o.id, { from: u.id, at: Date.now() });
    io.to(o.id).emit('invite', { pid: u.pid, name: u.name, color: u.color, photo: u.photo, premium: !!u.premium, frame: u.frame, rematch: true });
    cb({ ok: true, name: o.name });
  });
  // Premium : « Revoir » la dernière personne (elle reçoit une invitation qu'elle peut refuser)
  let lastRematch = 0;
  s.on('rematch', (cb) => {
    if (typeof cb !== 'function' || !u) return;
    if (!u.premium) return cb({ error: 'Revoir la dernière personne est réservé aux Premium ✦' });
    const p = u.prev;
    if (!p || Date.now() - p.at > REMATCH_MS) return cb({ error: 'C’est trop tard pour revoir cette personne.' });
    if (Date.now() - lastRematch < 5000) return cb({ error: 'Attends un peu avant de redemander.' });
    const o = [...users.values()].find((x) => x.cid === p.cid);
    if (!o || o.cid === u.cid) return cb({ error: `${p.name} n’est plus en ligne.` });
    if (u.blocked.has(o.cid) || o.blocked.has(u.cid) || isBanned(o.cid)) return cb({ error: `Tu ne peux pas revoir ${p.name}.` });
    if (o.partner === u.id) return cb({ ok: true });
    lastRematch = Date.now();
    invites.set(o.id, { from: u.id, at: Date.now() });
    io.to(o.id).emit('invite', { pid: u.pid, name: u.name, color: u.color, photo: u.photo, premium: !!u.premium, frame: u.frame, rematch: true });
    cb({ ok: true, name: o.name });
  });
  s.on('invite-answer', (d) => {
    if (!u || !d) return;
    const inv = invites.get(u.id);
    const from = inv && users.get(inv.from);
    if (!inv || !from || from.pid !== d.pid || Date.now() - inv.at > INVITE_MS) return s.emit('info', 'Cette invitation a expiré.');
    invites.delete(u.id);
    if (!d.yes) return io.to(from.id).emit('invite-declined', { name: u.name });
    // On se retrouve dans le salon de celui qui est hôte (son visiteur actuel part), sinon dans un salon à deux
    let r = null, guest = null;
    for (const [h, g] of [[from, u], [u, from]]) {
      const hr = roomOf(h);
      if (hr && hr.host === h.id) { r = hr; guest = g; break; }
    }
    if (r) {
      const host = users.get(r.host), cur = partnerOf(host);
      if (cur && cur !== guest) { leaveRoom(cur, 'kicked', false); io.to(cur.id).emit('partner-left', { reason: 'kicked', stay: false, name: host.name }); }
      if (partnerOf(guest) !== host) { unqueue(guest.id); leaveRoom(guest, 'left'); } else return;
      joinRoom(guest, r, true);
    } else {
      for (const x of [u, from]) { unqueue(x.id); leaveRoom(x, 'left'); }
      r = newRoom(null); r.members.push(from.id); from.room = r.id;
      joinRoom(u, r, true);
    }
  });

  s.on('disconnect', () => {
    if (!u) return;
    if (byPid.get(u.pid) === s.id) byPid.delete(u.pid);
    invites.delete(s.id);
    unqueue(u.id);
    leaveRoom(u, 'left');
    users.delete(s.id);
  });
});

if (require.main === module) server.listen(PORT, () => console.log(`vybe prêt sur http://localhost:${PORT}`));
module.exports = { server };
