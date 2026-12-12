// Salon Ciné — application cliente
{
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = (u) => (typeof u === 'string' && u.startsWith('https://') ? u : '#');
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

const SVC = {
  youtube:     { label: 'YouTube',     color: '#c4302b', site: 'https://www.youtube.com' },
  netflix:     { label: 'Netflix',     color: '#8f0a10', site: 'https://www.netflix.com/browse' },
  disney:      { label: 'Disney+',     color: '#0b2b6b', site: 'https://www.disneyplus.com' },
  prime:       { label: 'Prime Video', color: '#0f4f73', site: 'https://www.primevideo.com' },
  max:         { label: 'Max',         color: '#1a2fb8', site: 'https://play.max.com' },
  crunchyroll: { label: 'Crunchyroll', color: '#b4470d', site: 'https://www.crunchyroll.com' },
  adn:         { label: 'ADN',         color: '#0d5d6b', site: 'https://animationdigitalnetwork.com' },
  fichier:     { label: 'Fichier',     color: '#3b2f45', site: '' },
  autre:       { label: 'Lien',        color: '#3b2f45', site: '' },
};
const TABS = ['youtube', 'netflix', 'disney', 'prime', 'max', 'crunchyroll', 'adn', 'fichier', 'autre'];
const STREAMING = ['netflix', 'disney', 'prime', 'max', 'crunchyroll', 'adn'];
const REACTIONS = ['😂', '😍', '😮', '😢', '🔥', '👏', '💀', '❤️'];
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

// ---------- Connexion ----------
const NO_SERVER = typeof io === 'undefined';
const socket = NO_SERVER ? { on() {}, emit() {}, connect() {}, connected: false } : io();
const SERVER_HELP = location.protocol === 'file:'
  ? "Le serveur n'est pas lancé : tu as ouvert index.html directement. Ferme cette page et double-clique sur « lancer-windows.bat » (Windows) ou « lancer-mac.command » (Mac)."
  : 'Impossible de joindre le serveur. Vérifie que la fenêtre du serveur est ouverte, puis recharge la page.';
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
    profile, name: $('roomName').value, isPublic: $('isPublic').checked,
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

function loadRooms() {
  if (S || NO_SERVER || !socket.connected) return;
  socket.emit('list', (rooms) => {
    $('publicRooms').innerHTML = rooms.length ? rooms.map((r) => `
      <button class="roomCard" data-code="${esc(r.code)}" data-locked="${r.locked}" style="--k:${(SVC[r.kind] || SVC.autre).color}">
        <b>${esc(r.name)}</b>
        <span class="dim">${r.watching ? 'Regarde : ' + esc(r.watching) : 'Choisit une vidéo…'}</span>
        <span class="meta"><span>${r.count}/${r.max} personnes</span><span>${r.locked ? 'Mot de passe' : 'Ouvert'}</span></span>
      </button>`).join('')
      : '<p class="dim">Aucun salon public pour l’instant. Crée le premier et coche « Public ».</p>';
  });
}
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
  history.replaceState(null, '', '?salon=' + S.code);
  $('home').classList.add('hide'); $('room').classList.remove('hide');
  $('chat').innerHTML = '';
  S.chat.forEach(addChat);
  hideBanner();
  renderHeader(); renderMembers(); renderTabs(); renderNow(); renderQueue(); renderStage();
}
function toHome(msg) {
  voiceLeave(true);
  S = null; session = null;
  history.replaceState(null, '', location.pathname);
  $('room').classList.add('hide'); $('home').classList.remove('hide');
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
  } else loadRooms();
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
  const needReady = S.current && S.current.kind === 'stream';
  $('members').innerHTML = S.members.map((m) => `<li data-id="${esc(m.id)}" class="${isHost() && m.id !== S.you ? 'click' : ''}" ${isHost() && m.id !== S.you ? 'tabindex="0" role="button"' : ''}>
      <span class="av" style="background:${esc(m.color)}">${esc(m.name.slice(0, 1).toUpperCase())}</span>
      <span>${esc(m.name)}</span>
      ${m.id === S.host ? '<span class="tag">hôte</span>' : ''}
      ${m.id === S.you ? '<span class="tag you">toi</span>' : ''}
      ${m.voice ? `<span class="tag mic">${m.muted ? 'micro coupé' : 'vocal'}</span>` : ''}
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
  const wasHost = isHost();
  S.host = host; S.members = members;
  renderMembers();
  if (wasHost !== isHost()) { renderHeader(); renderPick(); renderNow(); renderQueue(); if (S.current && S.current.kind === 'stream') renderStage(); }
});

// ---------- Onglets / choix de la vidéo ----------
function renderTabs() {
  $('tabs').innerHTML = TABS.map((k) => `<button class="tab" role="tab" data-k="${k}" aria-selected="${k === tab}">${SVC[k].label}</button>`).join('');
  renderPick();
}
$('tabs').addEventListener('click', (e) => {
  const b = e.target.closest('.tab'); if (!b) return;
  tab = b.dataset.k; renderTabs();
});
function renderPick() {
  const s = SVC[tab], ctl = canControl();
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
  }[tab] || `Colle le lien exact du film ou de l’épisode ${s.label}, ou choisis ${s.label} sans lien. Chacun regarde sur <strong>son propre compte</strong>.`;
  $('pick').innerHTML = `<p>${hint}${ctl ? '' : " Tu peux proposer des vidéos : elles vont dans la file d'attente."}</p>
    <form class="row" id="linkForm">
      <input type="text" id="link" inputmode="url" placeholder="https://…" autocomplete="off">
      ${ctl ? '<button value="play">Lire maintenant</button>' : ''}
      <button value="queue" class="${ctl ? 'ghost' : ''}">Ajouter à la file</button>
    </form>
    <div class="row" style="margin-top:10px">
      ${ctl && STREAMING.includes(tab) ? `<button type="button" class="ghost" id="svcBtn">Choisir ${esc(s.label)} sans lien</button>` : ''}
      ${s.site ? `<a class="btn ghost" href="${s.site}" target="_blank" rel="noopener noreferrer">Chercher sur ${esc(s.label)} ↗</a>` : ''}
    </div>`;
  $('linkForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const url = $('link').value.trim(); if (!url) return;
    const action = e.submitter && e.submitter.value === 'play' ? 'play' : 'queue-add';
    socket.emit(action, { url });
    $('link').value = '';
  });
  const sb = document.getElementById('svcBtn');
  if (sb) sb.addEventListener('click', () => socket.emit('play', { service: tab }));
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
  st.innerHTML = `<div class="stream" style="--svc:${s.color}">
    <h2>${esc(m.title)}</h2>
    <p>Chacun regarde sur <strong>son propre compte ${esc(name)}</strong> : pas de compte, pas de visionnage. Ouvre le lien, mets la vidéo au début en pause, puis coche « prêt ».</p>
    <a class="btn" href="${esc(safeUrl(m.url))}" target="_blank" rel="noopener noreferrer">Ouvrir sur mon compte ${esc(name)} ↗</a>
    <label><input type="checkbox" id="readyBox" ${mine && mine.ready ? 'checked' : ''}> Je suis connecté(e) et prêt(e)</label>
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
    if (left > 0) { $('ovNum').textContent = left; return; }
    $('ovNum').textContent = '▶';
    $('ovTxt').textContent = ext ? 'Appuie sur LECTURE maintenant !' : 'C’est parti !';
    clearInterval(cdTimer);
    if (!ext) { applyingUntil = 0; applyPlayback(); }
    setTimeout(() => $('overlay').classList.add('hide'), 1800);
  }, 100);
});

// ---------- Réactions ----------
$('reactBar').innerHTML = REACTIONS.map((r) => `<button type="button" data-r="${r}" aria-label="Réaction ${r}">${r}</button>`).join('');
$('reactBar').addEventListener('click', (e) => { const b = e.target.closest('[data-r]'); if (b) socket.emit('react', b.dataset.r); });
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
    const b = document.createElement('b'); b.textContent = m.name + ' : '; b.style.color = m.color || '#ffb199';
    d.append(b, document.createTextNode(m.text));
  }
  $('chat').append(d); $('chat').scrollTop = $('chat').scrollHeight;
}
socket.on('chat', (m) => { if (S) { addChat(m); if (m.name) clearTyping(m.name); } });
$('chatForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const t = $('msg').value.trim(); if (!t) return;
  socket.emit('chat', t); $('msg').value = '';
});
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

function peer(id) {
  if (peers.has(id)) return peers.get(id);
  const pc = new RTCPeerConnection(RTC);
  localStream.getTracks().forEach((t) => pc.addTrack(t, localStream));
  const audio = new Audio(); audio.autoplay = true;
  const p = { pc, audio, pending: [] };
  pc.onicecandidate = (e) => e.candidate && socket.emit('signal', { to: id, data: { candidate: e.candidate } });
  pc.ontrack = (e) => { audio.srcObject = e.streams[0]; audio.play().catch(() => {}); };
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
  p.audio.srcObject = null; peers.delete(id);
}
async function voiceJoin() {
  if (!navigator.mediaDevices || !window.RTCPeerConnection) return showBanner('Le vocal n’est pas disponible sur ce navigateur.');
  try { localStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch { return showBanner('Micro refusé : autorise le micro dans ton navigateur pour parler (le site doit être en https).'); }
  muted = false;
  socket.emit('voice-join');
  $('voiceBtn').textContent = 'Quitter le vocal'; $('voiceBtn').classList.add('on');
  $('muteBtn').classList.remove('hide'); $('muteBtn').textContent = 'Couper mon micro';
}
function voiceLeave(silent) {
  if (!localStream) return;
  if (!silent) socket.emit('voice-leave');
  [...peers.keys()].forEach(dropPeer);
  localStream.getTracks().forEach((t) => t.stop()); localStream = null;
  $('voiceBtn').textContent = 'Rejoindre le vocal'; $('voiceBtn').classList.remove('on');
  $('muteBtn').classList.add('hide');
}
$('voiceBtn').addEventListener('click', () => (localStream ? voiceLeave() : voiceJoin()));
$('muteBtn').addEventListener('click', () => {
  if (!localStream) return;
  muted = !muted;
  localStream.getAudioTracks().forEach((t) => (t.enabled = !muted));
  socket.emit('voice-mute', muted);
  $('muteBtn').textContent = muted ? 'Réactiver mon micro' : 'Couper mon micro';
});

// ---------- Bandeau ----------
function showBanner(t) { $('banner').textContent = t; $('banner').classList.remove('hide'); }
function hideBanner() { $('banner').classList.add('hide'); }
}
