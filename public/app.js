// vybe — application cliente
{
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = (u) => (typeof u === 'string' && u.startsWith('https://') ? u : '#');
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

const SVC = {
  youtube:     { label: 'YouTube',     mark: '▶',  color: '#c4302b', site: 'https://www.youtube.com' },
  netflix:     { label: 'Netflix',     mark: 'N',  color: '#8f0a10', site: 'https://www.netflix.com/browse', login: 'https://www.netflix.com/login' },
  disney:      { label: 'Disney+',     mark: 'D+', color: '#0b2b6b', site: 'https://www.disneyplus.com', login: 'https://www.disneyplus.com/login' },
  prime:       { label: 'Prime Video', mark: 'P',  color: '#0f4f73', site: 'https://www.primevideo.com', login: 'https://www.primevideo.com' },
  max:         { label: 'Max',         mark: 'M',  color: '#1a2fb8', site: 'https://play.max.com', login: 'https://auth.max.com/login' },
  crunchyroll: { label: 'Crunchyroll', mark: 'C',  color: '#b4470d', site: 'https://www.crunchyroll.com', login: 'https://sso.crunchyroll.com/login' },
  adn:         { label: 'ADN',         mark: 'A',  color: '#0d5d6b', site: 'https://animationdigitalnetwork.com', login: 'https://animationdigitalnetwork.com' },
  fichier:     { label: 'Fichier',     mark: '⇪',  color: '#3b2f45', site: '' },
  autre:       { label: 'Lien',        mark: '⛓', color: '#3b2f45', site: '' },
};
// Icône d'une plateforme. Si tu déposes son logo officiel dans public/logos/<nom>.png
// (ex. netflix.png), il remplace automatiquement la lettre de couleur.
const ico = (k, big) => `<span class="ico${big ? ' big' : ''}" style="background:${SVC[k].color}">${SVC[k].mark}<img src="logos/${k}.png" alt="" onload="this.parentNode.classList.add('hasLogo')" onerror="this.remove()"></span>`;
const TABS = ['youtube', 'netflix', 'disney', 'prime', 'max', 'crunchyroll', 'adn', 'fichier', 'autre'];
const STREAMING = ['netflix', 'disney', 'prime', 'max', 'crunchyroll', 'adn'];
const REACTIONS = ['😂', '😍', '😮', '😢', '🔥', '👏', '💀', '❤️'];
const CATS = [['tout', 'Tout'], ['films', 'Films'], ['series', 'Séries'], ['anime', 'Anime'], ['musique', 'Musique'], ['gaming', 'Gaming'], ['talk', 'Discussion']];
const ART = {
  films: 'radial-gradient(90% 90% at 80% 20%,#3a2a55 0%,transparent 60%),linear-gradient(135deg,#1a1626,#2b2140 60%,#151220)',
  series: 'radial-gradient(80% 90% at 20% 20%,#2b3a5a 0%,transparent 60%),linear-gradient(135deg,#131826,#232c45 60%,#12141f)',
  anime: 'radial-gradient(90% 80% at 75% 25%,#4a2a50 0%,transparent 60%),linear-gradient(135deg,#1b1424,#33203f 60%,#160f1d)',
  musique: 'radial-gradient(90% 90% at 30% 80%,#3b2552 0%,transparent 60%),linear-gradient(135deg,#17131f,#2a1d3b 60%,#120e19)',
  gaming: 'radial-gradient(80% 80% at 70% 70%,#203a4d 0%,transparent 60%),linear-gradient(135deg,#10161d,#1c2b3a 60%,#0e131a)',
  talk: 'radial-gradient(80% 80% at 50% 30%,#4a2640 0%,transparent 60%),linear-gradient(135deg,#1a1118,#30182a 60%,#150d13)',
};
const GLYPH = {
  films: '<path d="M4 6h16v12H4z"/><path d="M4 10h16M8 6v4M12 6v4M16 6v4"/>',
  series: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M9 21h6M8 3l4 3 4-3"/>',
  anime: '<path d="M12 3l2.6 5.6L20 10l-4.2 3.8L17 20l-5-3-5 3 1.2-6.2L4 10l5.4-1.4z"/>',
  musique: '<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  gaming: '<path d="M6 9h12a3 3 0 0 1 3 3l-1 5a2 2 0 0 1-3.5 1L15 16H9l-1.5 2A2 2 0 0 1 4 17l-1-5a3 3 0 0 1 3-3z"/><path d="M8 11v3M6.5 12.5h3"/>',
  talk: '<path d="M4 5h16v11H9l-5 4z"/>',
};
const catName = (k) => (CATS.find((c) => c[0] === k) || ['', 'Salon'])[1];
const COLORS = ['#ff5a3c', '#ffb020', '#4fd18b', '#3cc8ff', '#8c7bff', '#ff6fb5', '#f4f4f4'];

// ---------- Profil ----------
const profile = store.get('sc-profile', null) || { cid: (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2)), name: '', color: COLORS[0] };
store.set('sc-profile', profile);
$('name').value = profile.name;
function renderColors() {
  $('colors').innerHTML = COLORS.map((c) => `<button type="button" data-c="${c}" style="background:${c}" aria-label="Couleur ${c}" aria-pressed="${c === profile.color}"></button>`).join('');
}
renderColors();
$('colors').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  profile.color = b.dataset.c; store.set('sc-profile', profile); renderColors();
});
$('name').addEventListener('input', () => { profile.name = $('name').value.trim(); store.set('sc-profile', profile); });
$('profileForm').addEventListener('submit', (e) => e.preventDefault());

// ---------- Mode panneau (affiché par l'extension à côté de Netflix / Disney+) ----------
const EMBED = new URLSearchParams(location.search).get('embed') === '1';
if (EMBED) {
  const q = new URLSearchParams(location.search);
  document.body.classList.add('embed');
  Object.assign(profile, { cid: q.get('cid') || profile.cid, name: (q.get('name') || 'Invité').slice(0, 24), color: COLORS.includes(q.get('color')) ? q.get('color') : profile.color });
}
function embedJoin() {
  const q = new URLSearchParams(location.search);
  socket.emit('join', { profile, code: q.get('salon'), password: q.get('pass') || '' }, (res) => {
    if (res && res.ok) return enterRoom(res, q.get('pass') || '');
    document.body.innerHTML = '';
    const d = document.createElement('div'); d.className = 'embedErr';
    d.textContent = 'vybe : ' + (res ? res.error : 'connexion impossible') + ' Rouvre ton salon sur le site.';
    document.body.append(d);
  });
}

// ---------- Connexion ----------
const NO_SERVER = typeof io === 'undefined';
const socket = NO_SERVER ? { on() {}, emit() {}, connect() {}, connected: false } : io();
const SERVER_HELP = location.protocol === 'file:'
  ? "Le serveur n'est pas lancé : tu as ouvert index.html directement. Ferme cette page et double-clique sur « lancer-windows.bat » (Windows) ou « lancer-mac.command » (Mac)."
  : 'Impossible de joindre le serveur. Vérifie que la fenêtre du serveur est ouverte, puis recharge la page.';
// Rejoue une animation d'entrée sur un élément
function replay(el, cls) { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
const homeErr = (t) => { $('homeErr').textContent = t || ''; };
if (NO_SERVER) { $('noServer').classList.remove('hide'); $('publicRooms').innerHTML = ''; ['createBtn', 'joinBtn', 'refreshBtn'].forEach((id) => ($(id).disabled = true)); }

function ask(ev, data, cb) {
  if (NO_SERVER || !socket.connected) return homeErr(SERVER_HELP);
  let done = false;
  const t = setTimeout(() => { if (!done) homeErr(SERVER_HELP); }, 6000);
  socket.emit(ev, data, (res) => { done = true; clearTimeout(t); cb(res); });
}

let offset = 0;
const now = () => Date.now() + offset;
function syncClock() {
  if (!socket.connected) return;
  const t0 = Date.now();
  socket.emit('time', (srv) => { offset = srv - (t0 + Date.now()) / 2; });
}
setInterval(syncClock, 30000);

let S = null;          // état du salon
let session = null;    // {code, password} pour se reconnecter tout seul
let tab = 'youtube';

// ---------- Accueil ----------
const params = new URLSearchParams(location.search);
if (params.get('salon')) $('code').value = params.get('salon').toUpperCase();

function needName() {
  if (!profile.name) { homeErr('Choisis d’abord un pseudo.'); $('name').focus(); return true; }
  return false;
}
$('createForm').addEventListener('submit', (e) => {
  e.preventDefault();
  if (needName()) return;
  homeErr('Création…');
  ask('create', {
    profile, name: $('roomName').value, isPublic: $('isPublic').checked, category: newCat,
    password: $('roomPass').value, control: $('allControl').checked ? 'all' : 'host',
  }, (res) => enterRoom(res, $('roomPass').value.trim()));
});
$('joinForm').addEventListener('submit', (e) => { e.preventDefault(); join($('code').value, $('joinPass').value); });
function join(code, password) {
  if (needName()) return;
  if (!String(code).trim()) return homeErr('Entre le code du salon.');
  homeErr('Connexion…');
  ask('join', { profile, code, password }, (res) => {
    if (res && res.needPassword) {
      $('code').value = code;
      $('joinPass').classList.remove('hide'); $('joinPassLabel').classList.remove('hide'); $('joinPass').focus();
    }
    enterRoom(res, password);
  });
}

// Catégories : filtre de l'accueil et choix à la création
let filterCat = 'tout', newCat = 'films', lastRooms = [];
function renderCats() {
  $('cats').innerHTML = CATS.map(([k, n]) => `<button type="button" data-c="${k}" aria-pressed="${k === filterCat}">${n}</button>`).join('');
  $('roomCat').innerHTML = CATS.slice(1).map(([k, n]) => `<button type="button" data-c="${k}" aria-pressed="${k === newCat}">${n}</button>`).join('');
}
renderCats();
$('cats').addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); if (!b) return; filterCat = b.dataset.c; renderCats(); renderRooms(); });
$('roomCat').addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); if (!b) return; newCat = b.dataset.c; renderCats(); });
$('search').addEventListener('input', renderRooms);

function renderRooms() {
  const q = $('search').value.trim().toLowerCase();
  const list = lastRooms.filter((r) => (filterCat === 'tout' || r.category === filterCat) &&
    (!q || (r.name + ' ' + (r.watching || '')).toLowerCase().includes(q)));
  const person = '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6"/></svg>';
  $('publicRooms').innerHTML = list.length ? list.map((r, i) => `
    <button class="roomCard" data-code="${esc(r.code)}" data-locked="${r.locked}" style="--i:${i};--art:${ART[r.category] || ART.films}">
      <span class="badges"><span class="pill live">● LIVE</span><span class="pill">${person}${r.count}/${r.max}</span>${r.locked ? '<span class="pill">Mot de passe</span>' : ''}</span>
      <b>${esc(r.name)}</b>
      <span class="meta">${esc(catName(r.category))} · ${r.watching ? esc(r.watching) : 'choisit une vidéo…'}</span>
      <span class="play"><svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z"/></svg></span>
      <svg class="glyph" viewBox="0 0 24 24" aria-hidden="true">${GLYPH[r.category] || GLYPH.films}</svg>
    </button>`).join('')
    : `<div class="empty2">${lastRooms.length ? 'Aucun salon ne correspond.' : 'Aucun salon public pour l’instant. Crée le premier et coche « Public ».'}</div>`;
}
function loadRooms() {
  if (S || NO_SERVER || !socket.connected) return;
  socket.emit('list', (rooms) => {
    if (JSON.stringify(rooms) === JSON.stringify(lastRooms) && $('publicRooms').querySelector('.roomCard, .empty2')) return; // rien de nouveau : pas d'animation inutile
    lastRooms = rooms; renderRooms();
  });
}
// Navigation de la barre latérale
document.querySelector('.nav').addEventListener('click', (e) => {
  const a = e.target.closest('a'); if (!a || !a.getAttribute('href').startsWith('#')) return;
  document.querySelectorAll('.nav a').forEach((x) => x.classList.toggle('on', x === a));
});
$('publicRooms').addEventListener('click', (e) => {
  const b = e.target.closest('.roomCard'); if (!b) return;
  $('code').value = b.dataset.code;
  if (b.dataset.locked === 'true') {
    $('joinPass').classList.remove('hide'); $('joinPassLabel').classList.remove('hide'); $('joinPass').focus();
    homeErr('Ce salon a un mot de passe.');
    $('joinForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
  } else join(b.dataset.code, '');
});
$('refreshBtn').addEventListener('click', loadRooms);
setInterval(loadRooms, 10000);

// Installer l'appli
let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; $('installBtn').classList.remove('hide'); });
$('installBtn').addEventListener('click', async () => { if (!installEvt) return; installEvt.prompt(); installEvt = null; $('installBtn').classList.add('hide'); });
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
if (/iphone|ipad|ipod/i.test(navigator.userAgent) && !standalone) $('iosHint').classList.remove('hide');
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});

// ---------- Entrer / sortir ----------
function enterRoom(res, password) {
  if (!res || res.error) { homeErr(res ? res.error : SERVER_HELP); return; }
  homeErr('');
  S = res.state; S.you = res.you;
  offset = S.now - Date.now(); syncClock();
  session = { code: S.code, password: password || '' };
  try { if (!EMBED) sessionStorage.setItem('sc-session', JSON.stringify(session)); } catch {}
  if (!EMBED) history.replaceState(null, '', '?salon=' + S.code);
  $('home').classList.add('hide'); $('room').classList.remove('hide'); replay($('room'), 'viewIn');
  $('chat').innerHTML = '';
  S.chat.forEach(addChat);
  hideBanner();
  renderHeader(); renderMembers(); renderTabs(); renderNow(); renderQueue(); renderStage();
}
function toHome(msg) {
  voiceLeave(true);
  if (EMBED) {
    S = null; session = null; document.body.innerHTML = '';
    const d = document.createElement('div'); d.className = 'embedErr'; d.textContent = msg || 'Tu as quitté le salon.'; document.body.append(d);
    return;
  }
  S = null; session = null;
  history.replaceState(null, '', location.pathname);
  $('room').classList.add('hide'); $('home').classList.remove('hide'); replay($('home'), 'viewIn');
  $('stage').innerHTML = '';
  homeErr(msg || '');
  loadRooms();
}
$('leaveBtn').addEventListener('click', () => { toHome(); socket.emit('leave'); });
socket.on('kicked', (msg) => { toHome(msg); });
socket.on('connect', () => {
  syncClock();
  if (S && session) { // reconnexion automatique dans le même salon
    voiceLeave(true);
    socket.emit('join', { profile, code: session.code, password: session.password }, (res) => {
      if (res && res.ok) { enterRoom(res, session.password); showBanner('Reconnecté.'); setTimeout(hideBanner, 2000); }
      else toHome(res ? res.error : 'Connexion perdue.');
    });
  } else if (EMBED) embedJoin();
  else loadRooms();
});
socket.on('disconnect', (reason) => {
  if (reason === 'io server disconnect') { if (S) toHome('Tu as quitté le salon.'); socket.connect(); return; }
  if (S) showBanner('Connexion perdue… reconnexion en cours.');
});
socket.on('err', (m) => (S ? showBanner(m) : homeErr(m)));

// ---------- En-tête & réglages ----------
const me = () => S && S.members.find((m) => m.id === S.you);
const isHost = () => !!S && S.host === S.you;
const canControl = () => isHost() || (S && S.control === 'all');

function renderHeader() {
  $('roomTitle').textContent = S.name;
  $('roomCode').textContent = S.code;
  $('roomMeta').textContent = `${S.isPublic ? 'Public' : 'Privé'}${S.hasPassword ? ' · mot de passe' : ''} · ${S.control === 'all' ? 'tout le monde contrôle' : "l'hôte contrôle"}`;
  $('settingsBtn').classList.toggle('hide', !isHost());
  $('panelTitle').textContent = S.name;
}
$('copyBtn').addEventListener('click', async () => {
  const link = location.origin + '/?salon=' + S.code;
  try { await navigator.clipboard.writeText(link); $('copyBtn').textContent = 'Lien copié !'; }
  catch { showBanner('Lien d’invitation : ' + link); }
  setTimeout(() => ($('copyBtn').textContent = 'Inviter'), 2500);
});
$('settingsBtn').addEventListener('click', () => {
  $('sName').value = S.name; $('sPublic').checked = S.isPublic; $('sAll').checked = S.control === 'all';
  $('sPass').value = session.password || '';
  $('settingsDlg').showModal();
});
$('settingsDlg').addEventListener('close', () => {
  if ($('settingsDlg').returnValue !== 'save') return;
  session.password = $('sPass').value.trim();
  socket.emit('settings', { name: $('sName').value, isPublic: $('sPublic').checked, password: $('sPass').value, control: $('sAll').checked ? 'all' : 'host' });
});
socket.on('settings', (st) => {
  if (!S) return;
  Object.assign(S, st); renderHeader(); renderPick(); renderNow(); renderQueue();
  if (S.current && S.current.kind === 'stream') renderStage();
});
$('reportBtn').addEventListener('click', () => { $('reportTxt').value = ''; $('reportDlg').showModal(); });
$('reportDlg').addEventListener('close', () => {
  if ($('reportDlg').returnValue === 'send') socket.emit('report', $('reportTxt').value);
});

// ---------- Membres ----------
let memberTarget = null;
function renderMembers() {
  $('count').textContent = `${S.members.length}/${S.max}`;
  $('panelMeta').textContent = `${S.members.length} membre${S.members.length > 1 ? 's' : ''} · ${S.isPublic ? 'Public' : 'Privé'}`;
  const av = (m) => `<span class="av${speaking.has(m.id) ? ' speaking' : ''}" data-mid="${esc(m.id)}" style="background:${esc(m.color)}" title="${esc(m.name)}">${esc(m.name.slice(0, 1).toUpperCase())}</span>`;
  $('panelAvs').innerHTML = S.members.slice(0, 3).map(av).join('');
  $('avRow').innerHTML = S.members.slice(0, 7).map(av).join('') + (S.members.length > 7 ? `<span class="av more">+${S.members.length - 7}</span>` : '');
  const needReady = S.current && S.current.kind === 'stream';
  $('members').innerHTML = S.members.map((m) => `<li data-id="${esc(m.id)}" data-mid="${esc(m.id)}" class="${isHost() && m.id !== S.you ? 'click' : ''}${speaking.has(m.id) ? ' speaking' : ''}" ${isHost() && m.id !== S.you ? 'tabindex="0" role="button"' : ''}>
      <span class="av" style="background:${esc(m.color)}">${esc(m.name.slice(0, 1).toUpperCase())}</span>
      <span>${esc(m.name)}</span>
      ${m.id === S.host ? '<span class="tag">hôte</span>' : ''}
      ${m.id === S.you ? '<span class="tag you">toi</span>' : ''}
      ${m.voice ? `<span class="tag mic">${m.muted ? 'micro coupé' : 'vocal'}</span>` : ''}
      ${m.ext ? '<span class="tag ext" title="Extension installée : sa vidéo suit le salon">synchro auto</span>' : ''}
      ${needReady ? `<span class="dot ${m.ready ? 'on' : ''}" title="${m.ready ? 'Connecté et prêt' : 'Pas encore prêt'}"></span>` : ''}
    </li>`).join('');
  const rc = document.getElementById('readyCount');
  if (rc) rc.textContent = `${S.members.filter((m) => m.ready).length}/${S.members.length} prêts`;
}
function openMember(li) {
  if (!li || !isHost() || li.dataset.id === S.you) return;
  const m = S.members.find((x) => x.id === li.dataset.id); if (!m) return;
  memberTarget = m.id; $('mdName').textContent = m.name; $('memberDlg').showModal();
}
$('members').addEventListener('click', (e) => openMember(e.target.closest('li')));
$('members').addEventListener('keydown', (e) => { if (e.key === 'Enter') openMember(e.target.closest('li')); });
$('memberDlg').addEventListener('close', () => {
  const v = $('memberDlg').returnValue;
  if (memberTarget && ['transfer', 'kick', 'ban'].includes(v)) socket.emit(v, memberTarget);
  memberTarget = null;
});
socket.on('members', ({ host, members }) => {
  if (!S) return;
  const wasHost = isHost(), hadExt = !!(me() && me().ext);
  S.host = host; S.members = members;
  renderMembers();
  if (hadExt !== !!(me() && me().ext) && S.current && S.current.kind === 'stream') renderStage();
  if (wasHost !== isHost()) { renderHeader(); renderPick(); renderNow(); renderQueue(); if (S.current && S.current.kind === 'stream') renderStage(); }
});

// ---------- Onglets / choix de la vidéo ----------
function renderTabs() {
  $('tabs').innerHTML = TABS.map((k) => `<button class="tab" role="tab" data-k="${k}" aria-selected="${k === tab}" aria-label="${SVC[k].label}">
      ${ico(k)}<span>${SVC[k].label}</span>${STREAMING.includes(k) && isLogged(k) ? '<span class="ok" title="Connecté">✓</span>' : ''}</button>`).join('');
  renderPick();
}
$('tabs').addEventListener('click', (e) => {
  const b = e.target.closest('.tab'); if (!b) return;
  tab = b.dataset.k; renderTabs();
});
// Connexion aux plateformes : chacun se connecte à SON compte avant d'y accéder.
// (Le site ne voit jamais ton mot de passe : la connexion se fait sur le site officiel.)
const isLogged = (k) => !!store.get('sc-login-' + k, false);
const pendingLogin = new Set();
function loginGate(k, where) {
  const s = SVC[k];
  return `<div class="gate">
    ${ico(k, true)}
    <div><b>Connecte-toi à ${esc(s.label)} pour y accéder</b>
    <p>La page de connexion officielle ${esc(s.label)} s'ouvre dans un nouvel onglet. Pas de compte ${esc(s.label)} = pas d'accès.</p>
    <div class="row">
      <a class="btn" data-login="${k}" href="${s.login}" target="_blank" rel="noopener noreferrer">Se connecter à ${esc(s.label)} ↗</a>
      <button type="button" class="ghost" data-logged="${k}" ${pendingLogin.has(k) ? '' : 'disabled'}>C'est fait, je suis connecté(e)</button>
    </div></div></div>`;
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-login]');
  if (a) { pendingLogin.add(a.dataset.login); setTimeout(() => { renderPick(); if (S && S.current && S.current.service === a.dataset.login) renderStage(); }, 300); }
  const b = e.target.closest('[data-logged]');
  if (b && !b.disabled) {
    store.set('sc-login-' + b.dataset.logged, true); pendingLogin.delete(b.dataset.logged);
    renderTabs(); if (S && S.current && S.current.service === b.dataset.logged) renderStage();
  }
  const o = e.target.closest('[data-logout]');
  if (o) { store.set('sc-login-' + o.dataset.logout, false); renderTabs(); if (S && S.current && S.current.service === o.dataset.logout) renderStage(); }
});

function renderPick() {
  const s = SVC[tab], ctl = canControl();
  if (STREAMING.includes(tab)) {
    if (!isLogged(tab)) { $('pick').innerHTML = loginGate(tab); return; }
    $('pick').innerHTML = `<p>Connecté(e) à ${esc(s.label)}. ${ctl ? `Lance ${esc(s.label)} pour tout le salon : chacun devra aussi être connecté à son propre compte.` : "Tu peux proposer ce qu'on regarde : ça ira dans la file d'attente."}</p>
      <form class="row" id="svcForm">
        <input type="text" id="svcTitle" maxlength="120" placeholder="Qu'est-ce qu'on regarde ? (ex. One Piece épisode 1000)" autocomplete="off">
        ${ctl ? `<button value="play">Lancer ${esc(s.label)}</button>` : ''}
        <button value="queue" class="${ctl ? 'ghost' : ''}">Ajouter à la file</button>
      </form>
      <div class="row" style="margin-top:10px">
        <a class="btn ghost" href="${s.site}" target="_blank" rel="noopener noreferrer">Ouvrir ${esc(s.label)} ↗</a>
        <button type="button" class="ghost" data-logout="${tab}">Changer de compte</button>
      </div>`;
    $('svcForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const action = e.submitter && e.submitter.value === 'play' ? 'play' : 'queue-add';
      socket.emit(action, { service: tab, title: $('svcTitle').value.trim() });
      $('svcTitle').value = '';
    });
    return;
  }
  if (tab === 'fichier') {
    $('pick').innerHTML = `<p>Un fichier vidéo de ton appareil (film, épisode…). <strong>Chaque personne doit avoir le même fichier</strong> : on le choisit chacun de son côté, et la lecture est synchronisée.</p>
      <div class="row">${ctl ? '<button id="fileNow">Choisir et lire maintenant</button>' : ''}<button class="${ctl ? 'ghost' : ''}" id="fileQueue">Choisir et ajouter à la file</button></div>`;
    $('fileQueue').addEventListener('click', () => pickFile('queue-add'));
    if (ctl) $('fileNow').addEventListener('click', () => pickFile('play'));
    return;
  }
  const hint = {
    youtube: 'Colle le lien d’une vidéo YouTube : elle est lue ici, synchronisée pour tout le monde.',
    autre: 'N’importe quel lien : une vidéo .mp4/.webm est lue ici en synchro ; un autre site (animés, films…) s’ouvre chez chacun.',
  }[tab];
  $('pick').innerHTML = `<p>${hint}${ctl ? '' : " Tu peux proposer des vidéos : elles vont dans la file d'attente."}</p>
    <form class="row" id="linkForm">
      <input type="text" id="link" inputmode="url" placeholder="https://…" autocomplete="off">
      ${ctl ? '<button value="play">Lire maintenant</button>' : ''}
      <button value="queue" class="${ctl ? 'ghost' : ''}">Ajouter à la file</button>
    </form>
    <div class="row" style="margin-top:10px">
      ${s.site ? `<a class="btn ghost" href="${s.site}" target="_blank" rel="noopener noreferrer">Chercher sur ${esc(s.label)} ↗</a>` : ''}
    </div>`;
  $('linkForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const url = $('link').value.trim(); if (!url) return;
    const action = e.submitter && e.submitter.value === 'play' ? 'play' : 'queue-add';
    socket.emit(action, { url });
    $('link').value = '';
  });
}

// Fichiers locaux : on garde l'URL du fichier choisi pour ne pas le redemander
const localFiles = new Map();
let fileAction = null;
function pickFile(action) { fileAction = action; $('fileInput').value = ''; $('fileInput').click(); }
$('fileInput').addEventListener('change', () => {
  const f = $('fileInput').files[0]; if (!f) return;
  localFiles.set(f.name, URL.createObjectURL(f));
  if (fileAction) socket.emit(fileAction, { local: f.name });
  else renderStage();
  fileAction = null;
});

// ---------- Lecture en cours & file ----------
function renderNow() {
  const c = S.current;
  $('nowBar').innerHTML = c
    ? `<b>${esc(c.title)}</b><span class="dim">proposé par ${esc(c.by)}</span>${canControl() ? `<button class="ghost small" id="nextBtn">${S.queue.length ? 'Vidéo suivante' : 'Arrêter'}</button>` : ''}`
    : '';
  const nb = document.getElementById('nextBtn');
  if (nb) nb.addEventListener('click', () => socket.emit('next'));
}
function renderQueue() {
  $('queueCount').textContent = S.queue.length ? `(${S.queue.length})` : '';
  const ctl = canControl(), myName = me() && me().name;
  $('queue').innerHTML = S.queue.length ? S.queue.map((q, i) => `<li>
      <span>${esc(q.title)}</span><small>${esc(q.by)}</small>
      ${ctl && i > 0 ? `<button class="ghost" data-up="${q.uid}" aria-label="Monter">↑</button>` : ''}
      ${ctl || q.by === myName ? `<button class="ghost" data-rm="${q.uid}" aria-label="Retirer">✕</button>` : ''}
    </li>`).join('') : '<li class="dim">Vide. Ajoute des vidéos : elles se lancent l’une après l’autre.</li>';
}
$('queue').addEventListener('click', (e) => {
  const up = e.target.closest('[data-up]'), rm = e.target.closest('[data-rm]');
  if (up) socket.emit('queue-up', Number(up.dataset.up));
  if (rm) socket.emit('queue-remove', Number(rm.dataset.rm));
});
socket.on('queue', (q) => { if (!S) return; S.queue = q; renderQueue(); renderNow(); });

// ---------- Scène (lecteur) ----------
let yt = null, video = null, applyingUntil = 0;
const fmt = (sec) => { sec = Math.max(0, Math.floor(sec)); const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec % 60; return (h ? h + ':' : '') + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0'); };
function expected() { const p = S.playback; return p.playing ? Math.max(0, p.t + (now() - p.at) / 1000) : p.t; }

function renderStage() {
  if (yt && yt.destroy) try { yt.destroy(); } catch {}
  yt = null; video = null;
  if (EMBED) return; // dans le panneau, la vidéo est déjà sur la page Netflix / Disney+
  const m = S.current, st = $('stage');
  st.classList.toggle('free', !!m && m.kind === 'stream');
  const floaters = '<div class="floaters" id="floaters"></div>';
  if (!m) { st.innerHTML = `<div class="empty"><strong>Aucune vidéo pour l'instant</strong>${canControl() ? 'Choisis un onglet en dessous ou colle un lien.' : 'Propose une vidéo en dessous : elle ira dans la file.'}</div>` + floaters; return; }
  if (m.kind === 'youtube') { st.innerHTML = '<div id="yt"></div>' + floaters; return showYouTube(m); }
  if (m.kind === 'video' || m.kind === 'local') {
    const src = m.kind === 'video' ? m.url : localFiles.get(m.title);
    if (!src) {
      st.innerHTML = `<div class="localPick"><strong>Fichier : ${esc(m.title)}</strong><p class="dim">Choisis ce même fichier sur ton appareil pour regarder en synchro.</p><button id="localBtn">Choisir le fichier</button></div>` + floaters;
      $('localBtn').addEventListener('click', () => pickFile(null));
      return;
    }
    st.innerHTML = '<video controls playsinline></video>' + floaters;
    video = st.querySelector('video'); video.src = src;
    video.addEventListener('loadedmetadata', applyPlayback, { once: true });
    ['play', 'pause', 'seeked'].forEach((ev) => video.addEventListener(ev, () => { if (Date.now() > applyingUntil) sendPb(!video.paused, video.currentTime); }));
    video.addEventListener('ended', () => socket.emit('ended', m.uid));
    return;
  }
  // Plateformes avec compte : chacun regarde sur son compte
  const s = SVC[m.service] || SVC.autre;
  const name = m.service === 'autre' ? (m.host || 'le site') : s.label;
  const mine = me();
  if (STREAMING.includes(m.service) && !isLogged(m.service)) {
    st.innerHTML = `<div class="stream" style="--svc:${s.color}"><h2>${esc(m.title)}</h2>${loginGate(m.service)}</div>` + floaters;
    return;
  }
  st.innerHTML = `<div class="stream" style="--svc:${s.color}">
    <h2>${esc(m.title)}</h2>
    <p>${STREAMING.includes(m.service) ? `Ouvre ${esc(name)}, mets ${m.title !== name ? '« ' + esc(m.title) + ' »' : 'la vidéo choisie'} au début en pause, puis coche « prêt ». L'hôte lance le décompte et tout le monde appuie sur lecture en même temps.` : `Chacun regarde sur <strong>son propre compte ${esc(name)}</strong>. Ouvre le lien, mets la vidéo au début en pause, puis coche « prêt ».`}</p>
    <div class="row"><a class="btn" href="${esc(safeUrl(m.url))}" target="_blank" rel="noopener noreferrer">Ouvrir ${esc(name)} ↗</a>${STREAMING.includes(m.service) ? `<button type="button" class="ghost" data-logout="${m.service}">Changer de compte</button>` : ''}</div>
    <label><input type="checkbox" id="readyBox" ${mine && mine.ready ? 'checked' : ''}> Je suis connecté(e) et prêt(e)</label>
    ${STREAMING.includes(m.service) ? (mine && mine.ext
      ? '<p class="extOk">✓ Synchro automatique active : lecture, pause et avance suivent le salon tout seuls.</p>'
      : `<p class="extTip">Pour que ${esc(name)} se synchronise tout seul (comme sur Rave), installe l'<a href="extension.html" target="_blank" rel="noopener">extension vybe</a> sur ordinateur. Sans elle, utilisez le décompte.</p>`) : ''}
    <div class="clock"><span id="readyCount"></span> · Chrono commun : <strong id="clock">00:00</strong> <span id="clockState"></span></div>
    <div class="ctrls">${canControl() ? `
      <button class="main" id="startBtn">Lancer ensemble (décompte 5 s)</button>
      <button id="pauseBtn">Pause pour tout le monde</button>
      <button id="resumeBtn">Reprendre ensemble</button>` : '<span class="dim">L’hôte lance le décompte quand tout le monde est prêt.</span>'}
    </div>
  </div>` + floaters;
  $('readyBox').addEventListener('change', (e) => socket.emit('ready', e.target.checked));
  if (canControl()) {
    $('startBtn').addEventListener('click', () => socket.emit('countdown', { resume: false }));
    $('pauseBtn').addEventListener('click', () => {
      const t = expected(); S.playback = { playing: false, t, at: now() };
      socket.emit('playback', { playing: false, t });
      showBanner(`Pause à ${fmt(t)} pour tout le monde — mets pause sur ${name} aussi.`);
    });
    $('resumeBtn').addEventListener('click', () => socket.emit('countdown', { resume: true }));
  }
  renderMembers();
}

function loadYT() {
  if (window.YT && YT.Player) return Promise.resolve();
  if (!loadYT.p) loadYT.p = new Promise((res) => {
    window.onYouTubeIframeAPIReady = res;
    const sc = document.createElement('script'); sc.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(sc);
  });
  return loadYT.p;
}
async function showYouTube(m) {
  await loadYT();
  if (!S || !S.current || S.current.uid !== m.uid || !document.getElementById('yt')) return;
  const p = new YT.Player('yt', {
    videoId: m.id,
    playerVars: { playsinline: 1, rel: 0 },
    events: {
      onReady: () => { yt = p; applyPlayback(); },
      onStateChange: (e) => {
        if (e.data === YT.PlayerState.ENDED) return socket.emit('ended', m.uid);
        if (Date.now() < applyingUntil) return;
        if (e.data === YT.PlayerState.PLAYING) sendPb(true, p.getCurrentTime());
        else if (e.data === YT.PlayerState.PAUSED) sendPb(false, p.getCurrentTime());
      },
    },
  });
}
function applyPlayback() {
  const t = expected(), playing = S.playback.playing && now() >= S.playback.at;
  applyingUntil = Date.now() + 1200;
  if (yt && yt.seekTo) {
    if (Math.abs(yt.getCurrentTime() - t) > 1.5) yt.seekTo(t, true);
    playing ? yt.playVideo() : yt.pauseVideo();
  } else if (video) {
    if (Math.abs(video.currentTime - t) > 1.5) video.currentTime = t;
    playing ? video.play().catch(() => showBanner('Touche lecture pour rejoindre la vidéo.')) : video.pause();
  }
}
function sendPb(playing, t) {
  if (S.playback.playing === playing && Math.abs(expected() - t) < 1.5) return;
  S.playback = { playing, t, at: now() };
  socket.emit('playback', { playing, t });
}
setInterval(() => {
  if (!S || !S.current) return;
  if (Date.now() > applyingUntil && S.playback.playing && now() >= S.playback.at) {
    if (yt && yt.getPlayerState && yt.getPlayerState() === YT.PlayerState.PLAYING && Math.abs(yt.getCurrentTime() - expected()) > 2.5) applyPlayback();
    if (video && !video.paused && Math.abs(video.currentTime - expected()) > 2.5) applyPlayback();
  }
  const c = document.getElementById('clock');
  if (c) {
    const p = S.playback, waiting = p.playing && now() < p.at;
    c.textContent = fmt(expected());
    $('clockState').textContent = waiting ? '(départ imminent)' : p.playing ? '▶ en lecture' : '⏸ en pause';
  }
}, 1000);

socket.on('current', ({ current, playback, now: srv }) => {
  if (!S) return;
  offset = srv - Date.now();
  S.current = current; S.playback = playback;
  S.members.forEach((m) => (m.ready = false));
  hideBanner(); renderStage(); renderNow(); renderMembers();
});
socket.on('playback', (p) => {
  if (!S || !S.current) return;
  S.playback = { playing: p.playing, t: p.t, at: p.at };
  applyPlayback();
  if (p.refused) return showBanner("Seul l'hôte contrôle la lecture dans ce salon.");
  if (S.current.kind === 'stream') showBanner(p.playing ? `${p.by} a relancé à ${fmt(p.t)}.` : `${p.by} a mis pause à ${fmt(p.t)} — mets pause aussi.`);
});

// ---------- Décompte ----------
let cdTimer = null;
socket.on('countdown', ({ startAt, t, by }) => {
  if (!S || !S.current) return;
  S.playback = { playing: true, t, at: startAt };
  hideBanner();
  const ext = S.current.kind === 'stream';
  if (!ext) {
    applyingUntil = Date.now() + 99999;
    if (yt && yt.seekTo) { yt.pauseVideo(); yt.seekTo(t, true); }
    if (video) { video.pause(); video.currentTime = t; }
  }
  $('overlay').classList.remove('hide');
  $('ovTxt').textContent = ext ? `Lancé par ${by} — mets ta vidéo à ${fmt(t)}` : `Lancé par ${by}`;
  clearInterval(cdTimer);
  cdTimer = setInterval(() => {
    const left = Math.ceil((startAt - now()) / 1000);
    if (left > 0) { if ($('ovNum').textContent !== String(left)) { $('ovNum').textContent = left; replay($('ovNum'), 'tick'); } return; }
    $('ovNum').textContent = '▶'; replay($('ovNum'), 'tick');
    $('ovTxt').textContent = ext ? 'Appuie sur LECTURE maintenant !' : 'C’est parti !';
    clearInterval(cdTimer);
    if (!ext) { applyingUntil = 0; applyPlayback(); }
    setTimeout(() => $('overlay').classList.add('hide'), 1800);
  }, 100);
});

// ---------- Réactions ----------
$('reactBar').innerHTML = REACTIONS.map((r) => `<button type="button" data-r="${r}" aria-label="Réaction ${r}">${r}</button>`).join('');
$('reactBar').addEventListener('click', (e) => { const b = e.target.closest('[data-r]'); if (b) { replay(b, 'pop'); socket.emit('react', b.dataset.r); } });
socket.on('react', ({ e, name, color }) => {
  const box = document.getElementById('floaters'); if (!box) return;
  const f = document.createElement('div');
  f.className = 'floater';
  f.style.left = 8 + Math.random() * 80 + '%';
  f.textContent = e;
  const sm = document.createElement('small'); sm.textContent = name; sm.style.color = color; f.append(sm);
  box.append(f);
  setTimeout(() => f.remove(), 2700);
});

// ---------- Chat ----------
function addChat(m) {
  const d = document.createElement('div');
  if (m.sys) { d.className = 'sys'; d.textContent = m.text; }
  else {
    d.className = 'msg';
    const av = document.createElement('span'); av.className = 'av'; av.style.background = m.color || '#8b7cf6';
    av.textContent = (m.name || '?').slice(0, 1).toUpperCase();
    const body = document.createElement('div');
    const who = document.createElement('div'); who.className = 'who';
    const b = document.createElement('b'); b.textContent = m.name; b.style.color = m.color || '#a99cff';
    const tm = document.createElement('time'); tm.textContent = new Date(m.ts || Date.now()).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    who.append(b, tm); body.append(who);
    if (m.voice) {
      const sm = document.createElement('div'); sm.className = 'txt dim'; sm.textContent = `Message vocal · ${fmt(m.dur)}`;
      const au = document.createElement('audio'); au.controls = true; au.preload = 'metadata';
      au.src = URL.createObjectURL(new Blob([m.audio], { type: m.mime }));
      body.append(sm, au);
    } else {
      const t = document.createElement('div'); t.className = 'txt'; t.textContent = m.text; body.append(t);
    }
    d.append(av, body);
  }
  $('chat').append(d); $('chat').scrollTop = $('chat').scrollHeight;
}
socket.on('chat', (m) => { if (S) { addChat(m); if (m.name) clearTyping(m.name); } });
$('chatForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const t = $('msg').value.trim(); if (!t) return;
  socket.emit('chat', t); $('msg').value = '';
});
// Enregistrer un message vocal (60 s max)
let rec = null, recChunks = [], recStart = 0, recTimer = null, recCancel = false;
function recMime() {
  const c = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'];
  return window.MediaRecorder ? c.find((t) => MediaRecorder.isTypeSupported(t)) || '' : '';
}
async function startRec() {
  if (!window.MediaRecorder || !navigator.mediaDevices) return showBanner('Les messages vocaux ne marchent pas sur ce navigateur.');
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch { return showBanner('Micro refusé : autorise le micro pour envoyer un message vocal.'); }
  const mime = recMime();
  rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : undefined);
  recChunks = []; recCancel = false; recStart = Date.now();
  rec.ondataavailable = (e) => e.data.size && recChunks.push(e.data);
  rec.onstop = async () => {
    stream.getTracks().forEach((t) => t.stop());
    clearInterval(recTimer); $('recBar').classList.add('hide'); $('chatForm').classList.remove('hide');
    const dur = (Date.now() - recStart) / 1000;
    if (recCancel || dur < 0.8) return;
    const blob = new Blob(recChunks, { type: rec.mimeType || mime || 'audio/webm' });
    socket.emit('voice-msg', { audio: await blob.arrayBuffer(), mime: blob.type.split(';')[0], dur });
  };
  rec.start(250);
  $('chatForm').classList.add('hide'); $('recBar').classList.remove('hide');
  $('recTime').textContent = '0:00';
  recTimer = setInterval(() => {
    const t = (Date.now() - recStart) / 1000;
    $('recTime').textContent = fmt(t).replace(/^0/, '');
    if (t >= 60) stopRec(false);
  }, 250);
}
function stopRec(cancel) { if (!rec || rec.state === 'inactive') return; recCancel = cancel; rec.stop(); }
$('recBtn').addEventListener('click', startRec);
$('recSend').addEventListener('click', () => stopRec(false));
$('recCancel').addEventListener('click', () => stopRec(true));

let lastTyping = 0;
$('msg').addEventListener('input', () => { if (Date.now() - lastTyping > 2000) { lastTyping = Date.now(); socket.emit('typing'); } });
const typers = new Map();
function renderTyping() { const n = [...typers.keys()]; $('typing').textContent = n.length ? `${n.join(', ')} ${n.length > 1 ? 'écrivent' : 'écrit'}…` : ''; }
function clearTyping(n) { clearTimeout(typers.get(n)); typers.delete(n); renderTyping(); }
socket.on('typing', (n) => { clearTimeout(typers.get(n)); typers.set(n, setTimeout(() => clearTyping(n), 3500)); renderTyping(); });

// ---------- Vocal (WebRTC) ----------
const RTC = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] };
let localStream = null, muted = false;
const peers = new Map(); // id -> {pc, audio, pending:[]}
let actx = null;
const speaking = new Set(), meters = new Map();
function watchLevel(stream, id) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const an = actx.createAnalyser(); an.fftSize = 512;
    actx.createMediaStreamSource(stream).connect(an);
    meters.set(id, an);
  } catch {}
}
setInterval(() => {
  if (!S || !meters.size) return;
  const buf = new Uint8Array(256);
  for (const [id, an] of meters) {
    an.getByteTimeDomainData(buf);
    let sum = 0; for (const v of buf) sum += (v - 128) ** 2;
    const on = Math.sqrt(sum / buf.length) > 6 && !(id === S.you && muted);
    if (on !== speaking.has(id)) { on ? speaking.add(id) : speaking.delete(id); document.querySelectorAll(`[data-mid="${CSS.escape(id)}"]`).forEach((el) => el.classList.toggle('speaking', on)); }
  }
}, 150);

function peer(id) {
  if (peers.has(id)) return peers.get(id);
  const pc = new RTCPeerConnection(RTC);
  localStream.getTracks().forEach((t) => pc.addTrack(t, localStream));
  const audio = new Audio(); audio.autoplay = true;
  const p = { pc, audio, pending: [] };
  pc.onicecandidate = (e) => e.candidate && socket.emit('signal', { to: id, data: { candidate: e.candidate } });
  pc.ontrack = (e) => { audio.muted = deaf; audio.srcObject = e.streams[0]; audio.play().catch(() => {}); watchLevel(e.streams[0], id); };
  pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState)) dropPeer(id); };
  peers.set(id, p);
  return p;
}
async function rtcCall(id) {
  const { pc } = peer(id);
  await pc.setLocalDescription(await pc.createOffer());
  socket.emit('signal', { to: id, data: { sdp: pc.localDescription } });
}
socket.on('voice-peers', (ids) => ids.forEach((id) => rtcCall(id).catch(() => {})));
socket.on('signal', async ({ from, data }) => {
  if (!localStream || !data) return;
  const p = peer(from);
  try {
    if (data.sdp) {
      await p.pc.setRemoteDescription(data.sdp);
      for (const c of p.pending.splice(0)) await p.pc.addIceCandidate(c).catch(() => {});
      if (data.sdp.type === 'offer') {
        await p.pc.setLocalDescription(await p.pc.createAnswer());
        socket.emit('signal', { to: from, data: { sdp: p.pc.localDescription } });
      }
    } else if (data.candidate) {
      if (p.pc.remoteDescription) await p.pc.addIceCandidate(data.candidate).catch(() => {});
      else p.pending.push(data.candidate);
    }
  } catch {}
});
socket.on('voice-gone', dropPeer);
function dropPeer(id) {
  const p = peers.get(id); if (!p) return;
  try { p.pc.close(); } catch {}
  p.audio.srcObject = null; peers.delete(id); meters.delete(id); speaking.delete(id);
}
async function voiceJoin() {
  if (!navigator.mediaDevices || !window.RTCPeerConnection) return showBanner('Le vocal n’est pas disponible sur ce navigateur.');
  try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume(); } catch {}
  try { localStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch { return showBanner('Micro refusé : autorise le micro dans ton navigateur pour parler (le site doit être en https).'); }
  muted = false;
  watchLevel(localStream, S.you);
  if (actx && actx.state === 'suspended') actx.resume();
  socket.emit('voice-join');
  $('voiceBtn').classList.add('on'); $('voiceBtn').title = 'Quitter le chat vocal'; $('voiceBtn').setAttribute('aria-label', 'Quitter le chat vocal');
  $('muteBtn').disabled = false; $('muteBtn').classList.remove('cut');
  peers.forEach((p) => (p.audio.muted = deaf));
}
function voiceLeave(silent) {
  if (!localStream) return;
  if (!silent) socket.emit('voice-leave');
  [...peers.keys()].forEach(dropPeer);
  localStream.getTracks().forEach((t) => t.stop()); localStream = null;
  meters.clear(); speaking.clear();
  $('voiceBtn').classList.remove('on'); $('voiceBtn').title = 'Rejoindre le chat vocal'; $('voiceBtn').setAttribute('aria-label', 'Rejoindre le chat vocal');
  $('muteBtn').disabled = true; $('muteBtn').classList.remove('cut');
}
$('voiceBtn').addEventListener('click', () => (localStream ? voiceLeave() : voiceJoin()));
$('muteBtn').addEventListener('click', () => {
  if (!localStream) return;
  muted = !muted;
  localStream.getAudioTracks().forEach((t) => (t.enabled = !muted));
  socket.emit('voice-mute', muted);
  $('muteBtn').classList.toggle('cut', muted);
  $('muteBtn').title = muted ? 'Réactiver mon micro' : 'Couper mon micro';
});
// Couper le son des autres, émojis, liste des membres
let deaf = false;
$('deafBtn').addEventListener('click', () => {
  deaf = !deaf;
  peers.forEach((p) => (p.audio.muted = deaf));
  $('deafBtn').classList.toggle('cut', deaf);
  $('deafBtn').title = deaf ? 'Remettre le son des autres' : 'Couper le son des autres';
});
const EMOJIS = ['😂', '🤣', '😍', '🥰', '😭', '😮', '😱', '🤔', '😎', '🙄', '😴', '🤡', '🔥', '💀', '👀', '👏', '🙏', '💜', '❤️', '💯', '🍿', '🎬', '✨', '👍'];
$('emojiPop').innerHTML = EMOJIS.map((e) => `<button type="button" data-e="${e}" aria-label="${e}">${e}</button>`).join('');
$('emojiBtn').addEventListener('click', () => { $('emojiPop').classList.toggle('hide'); $('emojiBtn').classList.toggle('active', !$('emojiPop').classList.contains('hide')); });
$('emojiPop').addEventListener('click', (e) => {
  const b = e.target.closest('[data-e]'); if (!b) return;
  const i = $('msg'); i.value += b.dataset.e; i.focus();
});
$('peopleBtn').addEventListener('click', () => {
  const box = $('membersBox'); box.classList.toggle('hide');
  $('peopleBtn').classList.toggle('active', !box.classList.contains('hide'));
});

// ---------- Bandeau ----------
function showBanner(t) { $('banner').textContent = t; $('banner').classList.remove('hide'); }
function hideBanner() { $('banner').classList.add('hide'); }
}
