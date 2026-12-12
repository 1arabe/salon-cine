// vybe — regarde YouTube avec un inconnu, au hasard.
{
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
function replay(el, cls) { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }

const COLORS = ['#8b7cf6', '#ff6fb5', '#3cc8ff', '#4fd18b', '#ffb020', '#ff7a59', '#f4f4f4'];
const REACTIONS = ['😂', '😍', '😮', '😢', '🔥', '👏', '💀', '❤️'];
const EMOJIS = ['😂', '🤣', '😍', '🥰', '😭', '😮', '😱', '🤔', '😎', '🙄', '😴', '🤡', '🔥', '💀', '👀', '👏', '🙏', '💜', '❤️', '💯', '🍿', '🎬', '✨', '👍'];
const SUGGEST = ['anime', 'rap', 'foot', 'gaming', 'musique', 'films', 'humour', 'manga', 'k-pop', 'science'];
const REASONS = ['Photo inappropriée', 'Contenu sexuel', 'Harcèlement / insultes', 'Racisme / haine', 'Arnaque / pub', 'A l’air mineur', 'Autre'];

// ---------- Profil ----------
const profile = Object.assign({ cid: crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2), name: '', color: COLORS[0], tags: [], blocked: [] }, store.get('vybe-profile', {}));
const save = () => store.set('vybe-profile', profile);
save();
$('name').value = profile.name;
function renderColors() {
  $('colors').innerHTML = COLORS.map((c) => `<button type="button" data-c="${c}" style="background:${c}" aria-label="Couleur ${c}" aria-pressed="${c === profile.color}"></button>`).join('');
}
renderColors();
$('colors').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; profile.color = b.dataset.c; save(); renderColors(); });
$('name').addEventListener('input', () => { profile.name = $('name').value.trim(); save(); });

// ---------- Photo de profil ----------
function renderPhoto() {
  const has = !!profile.photo;
  $('photoImg').classList.toggle('hide', !has); $('photoPh').classList.toggle('hide', has);
  if (has) $('photoImg').src = profile.photo;
  $('photoRemove').classList.toggle('hide', !has);
  $('photoChange').textContent = has ? 'Changer' : 'Choisir une photo';
}
renderPhoto();
const pickPhoto = () => $('photoFile').click();
$('photoPick').addEventListener('click', pickPhoto);
$('photoChange').addEventListener('click', pickPhoto);
$('photoRemove').addEventListener('click', () => { profile.photo = null; save(); renderPhoto(); ready = false; });
$('photoFile').addEventListener('change', async () => {
  const f = $('photoFile').files[0]; $('photoFile').value = '';
  if (!f) return;
  if (!f.type.startsWith('image/')) { $('homeErr').textContent = 'Choisis une image.'; return; }
  try {
    const url = URL.createObjectURL(f);
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const S = 192, side = Math.min(img.naturalWidth, img.naturalHeight);
    const c = document.createElement('canvas'); c.width = c.height = S;
    c.getContext('2d').drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, S, S);
    URL.revokeObjectURL(url);
    let data = c.toDataURL('image/jpeg', 0.8);
    if (data.length > 58000) data = c.toDataURL('image/jpeg', 0.6);
    profile.photo = data; save(); renderPhoto(); ready = false; // renvoyée au serveur au prochain « Commencer »
    $('homeErr').textContent = '';
  } catch { $('homeErr').textContent = 'Impossible de lire cette image. Essaie une autre photo.'; }
});

function renderTags() {
  $('tagBox').querySelectorAll('.tag').forEach((t) => t.remove());
  profile.tags.forEach((t) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'tag'; b.dataset.t = t; b.textContent = t + ' ×';
    $('tagBox').insertBefore(b, $('tagInput'));
  });
  $('suggest').innerHTML = SUGGEST.filter((t) => !profile.tags.includes(t)).slice(0, 6).map((t) => `<button type="button" data-t="${t}">+ ${t}</button>`).join('');
}
function addTag(t) {
  t = t.trim().toLowerCase().slice(0, 20);
  if (!t || profile.tags.includes(t) || profile.tags.length >= 5) return;
  profile.tags.push(t); save(); renderTags();
}
renderTags();
$('tagInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag($('tagInput').value); $('tagInput').value = ''; }
  if (e.key === 'Backspace' && !$('tagInput').value && profile.tags.length) { profile.tags.pop(); save(); renderTags(); }
});
$('tagBox').addEventListener('click', (e) => {
  const b = e.target.closest('.tag'); if (b) { profile.tags = profile.tags.filter((t) => t !== b.dataset.t); save(); renderTags(); }
  else $('tagInput').focus();
});
$('suggest').addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b) addTag(b.dataset.t); });
$('adult').checked = !!store.get('vybe-adult', false);
$('rulesBtn').addEventListener('click', () => $('rulesDlg').showModal());

// ---------- Connexion ----------
const NO_SERVER = typeof io === 'undefined';
const socket = NO_SERVER ? { on() {}, emit() {}, connected: false } : io();
if (NO_SERVER) $('noServer').classList.remove('hide');
let offset = 0, ready = false, state = 'home'; // home | searching | matched
const now = () => Date.now() + offset;
function syncClock() { if (!socket.connected) return; const t0 = Date.now(); socket.emit('time', (srv) => { offset = srv - (t0 + Date.now()) / 2; }); }
setInterval(syncClock, 30000);
socket.on('online', (n) => { $('onlineCount').textContent = n.toLocaleString('fr-FR'); });

function hello(cb) {
  socket.emit('hello', { cid: profile.cid, name: profile.name, color: profile.color, tags: profile.tags, blocked: profile.blocked, photo: profile.photo || null, adult: true }, (res) => {
    if (!res || res.error) { toHome(res ? res.error : 'Connexion impossible.'); return; }
    ready = true; syncClock(); cb && cb();
  });
}
$('startForm').addEventListener('submit', (e) => {
  e.preventDefault();
  if ($('tagInput').value.trim()) { addTag($('tagInput').value); $('tagInput').value = ''; }
  if (!profile.name) { $('homeErr').textContent = 'Choisis un pseudo.'; $('name').focus(); return; }
  if (!$('adult').checked) { $('homeErr').textContent = 'vybe est réservé aux 18 ans et plus : coche la case pour continuer.'; return; }
  if (NO_SERVER || !socket.connected) { $('homeErr').textContent = 'Impossible de joindre le serveur. Recharge la page.'; return; }
  store.set('vybe-adult', true);
  $('homeErr').textContent = '';
  hello(startSearch); // renvoie le profil à jour (pseudo, photo, intérêts)
});
socket.on('connect', () => { if (ready || state !== 'home') { ready = false; hello(() => { if (state !== 'home') startSearch(); }); } });
socket.on('disconnect', () => { if (state !== 'home') showBanner('Connexion perdue… reconnexion en cours.'); });
socket.on('banned', (m) => toHome(m));
socket.on('err', (m) => showBanner(m));
socket.on('info', (m) => showBanner(m, 3500));

// ---------- États ----------
function startSearch() {
  state = 'searching';
  leaveMatchUi();
  $('home').classList.add('hide'); $('chatroom').classList.remove('hide');
  $('searching').classList.remove('hide'); replay($('searching'), 'viewIn');
  $('searchInfo').textContent = profile.tags.length ? `Avec tes centres d'intérêt en priorité : ${profile.tags.join(', ')}` : 'Avec n’importe qui, au hasard';
  socket.emit('search');
}
function toHome(msg) {
  state = 'home';
  leaveMatchUi();
  $('searching').classList.add('hide'); $('chatroom').classList.add('hide'); $('home').classList.remove('hide');
  replay($('home'), 'viewIn');
  $('homeErr').textContent = msg || '';
}
$('cancelSearch').addEventListener('click', () => { socket.emit('stop'); toHome(); });
$('stopBtn').addEventListener('click', () => { socket.emit('stop'); toHome(); });
// « Suivant » demande une confirmation (2e appui dans les 3 s) pour éviter les skips par erreur
let nextArmed = 0, nextTimer = null;
function disarmNext() { nextArmed = 0; clearTimeout(nextTimer); $('nextBtn').classList.remove('confirm'); $('nextTxt').textContent = 'Suivant'; }
// Délai de 5 s avant de pouvoir passer à quelqu'un d'autre
const SKIP_COOLDOWN = 5000;
let matchedAt = 0, coolTimer = null;
function startCooldown() {
  matchedAt = Date.now();
  clearInterval(coolTimer);
  const tick = () => {
    const left = Math.ceil((SKIP_COOLDOWN - (Date.now() - matchedAt)) / 1000);
    if (left > 0 && state === 'matched') { $('nextBtn').classList.add('cool'); $('nextTxt').textContent = `Suivant · ${left}`; }
    else { clearInterval(coolTimer); $('nextBtn').classList.remove('cool'); if (!nextArmed) $('nextTxt').textContent = 'Suivant'; }
  };
  tick(); coolTimer = setInterval(tick, 250);
}
socket.on('next-wait', () => { if (state === 'searching') setTimeout(() => socket.emit('next'), 700); }); // rare : horloge du serveur un peu en avance
$('nextBtn').addEventListener('click', () => {
  if (state !== 'matched') return;
  if (Date.now() - matchedAt < SKIP_COOLDOWN) { replay($('nextBtn'), 'shake'); return; }
  if (Date.now() < nextArmed) { disarmNext(); socket.emit('next'); startSearch(); return; }
  nextArmed = Date.now() + 3000;
  $('nextBtn').classList.add('confirm'); $('nextTxt').textContent = 'Sûr ? Confirme';
  clearTimeout(nextTimer); nextTimer = setTimeout(disarmNext, 3000);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && fsOn) { exitFs(); return; } if (e.key === 'Escape' && state === 'matched' && !document.querySelector('dialog[open]')) $('nextBtn').click(); });

let partner = null, video = null, playback = { playing: false, t: 0, at: 0 };
socket.on('matched', ({ partner: p, common, now: srv }) => {
  offset = srv - Date.now();
  state = 'matched'; partner = p; video = null; playback = { playing: false, t: 0, at: now() };
  $('searching').classList.add('hide');
  $('chat').innerHTML = '';
  renderPartner(false);
  replay($('partner'), 'viewIn');
  startCooldown();
  sys(`Tu parles maintenant avec ${p.name}.${common.length ? ' Point commun : ' + common.join(', ') + ' ✦' : ''} Dites bonjour !`);
  renderStage(); renderNow();
  $('msg').focus();
});
socket.on('partner-left', (reason) => {
  if (state !== 'matched') return;
  const n = partner ? partner.name : 'La personne';
  sys(reason === 'left' ? `${n} s'est déconnecté.` : `${n} est passé à quelqu'un d'autre.`);
  setTimeout(() => { if (state === 'leaving') startSearch(); }, 1600);
  state = 'leaving';
});
function leaveMatchUi() {
  exitFs();
  disarmNext();
  voiceOff(true);
  partner = null; video = null;
  if (yt && yt.destroy) try { yt.destroy(); } catch {}
  yt = null;
  $('stage').innerHTML = ''; $('nowBar').innerHTML = ''; $('typing').textContent = '';
  $('emojiPop').classList.add('hide');
  $('pasteBar').classList.add('hide');
  closeResults();
  hideBanner();
}

function renderPartner(voiceOn) {
  if (!partner) return;
  $('partner').innerHTML = `
    ${partner.photo ? `<img class="av big photo" alt="Photo de ${esc(partner.name)}" src="${esc(partner.photo)}" style="border-color:${esc(partner.color)}">` : `<span class="av big" style="background:${esc(partner.color)}">${esc(partner.name.slice(0, 1).toUpperCase())}</span>`}
    <div class="pinfo"><b>${esc(partner.name)}</b><span>${voiceOn ? '🎙 micro activé' : 'en ligne'}</span>
    ${partner.tags.length ? `<div class="ptags">${partner.tags.map((t) => `<i>${esc(t)}</i>`).join('')}</div>` : ''}</div>`;
}

// ---------- Chat ----------
function sys(text) { const d = document.createElement('div'); d.className = 'sys'; d.textContent = text; $('chat').append(d); $('chat').scrollTop = $('chat').scrollHeight; fsShow(text, 'sys'); }

// ---------- Plein écran avec chat discret ----------
let fsOn = false, fsUnread = 0;
const canRealFs = () => !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
async function enterFs() {
  if (fsOn) return;
  fsOn = true; document.body.classList.add('fsMode'); $('theater').classList.add('fs');
  const el = $('theater');
  try {
    if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
    else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
  } catch {} // iPhone : pas de vrai plein écran pour une page -> la vidéo remplit quand même l'écran
  try { await screen.orientation.lock('landscape'); } catch {}
}
function exitFs() {
  if (!fsOn) return;
  fsOn = false; document.body.classList.remove('fsMode'); $('theater').classList.remove('fs');
  $('fsForm').classList.add('hide'); $('fsMsgs').innerHTML = ''; fsUnread = 0; $('fsBadge').classList.add('hide');
  try { screen.orientation.unlock(); } catch {}
  const fe = document.fullscreenElement || document.webkitFullscreenElement;
  if (fe) (document.exitFullscreen || document.webkitExitFullscreen).call(document).catch?.(() => {});
}
['fullscreenchange', 'webkitfullscreenchange'].forEach((ev) => document.addEventListener(ev, () => {
  if (!(document.fullscreenElement || document.webkitFullscreenElement) && fsOn && canRealFs()) exitFs();
}));
$('fsBtn').addEventListener('click', () => (fsOn ? exitFs() : enterFs()));
// Messages qui apparaissent par-dessus la vidéo puis s'effacent
function fsShow(text, kind, color, name) {
  if (!fsOn) return;
  const d = document.createElement('div'); d.className = 'fsLine ' + kind;
  if (name) { const b = document.createElement('b'); b.textContent = name + ' '; if (color) b.style.color = color; d.append(b); }
  d.append(document.createTextNode(text));
  $('fsMsgs').append(d);
  while ($('fsMsgs').children.length > 4) $('fsMsgs').firstChild.remove();
  setTimeout(() => d.classList.add('gone'), 6000);
  setTimeout(() => d.remove(), 6600);
  if (kind === 'theirs' && $('fsForm').classList.contains('hide')) { fsUnread++; $('fsBadge').textContent = fsUnread; $('fsBadge').classList.remove('hide'); }
}
$('fsToggle').addEventListener('click', () => {
  const open = $('fsForm').classList.toggle('hide') === false;
  if (open) { fsUnread = 0; $('fsBadge').classList.add('hide'); $('fsMsg').focus(); } else $('fsMsg').blur();
});
$('fsForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const t = $('fsMsg').value.trim(); if (!t || state !== 'matched') return;
  socket.emit('chat', t); $('fsMsg').value = '';
});
$('fsMsg').addEventListener('input', () => { if (Date.now() - lastTyping > 2000) { lastTyping = Date.now(); socket.emit('typing'); } });
socket.on('chat', (m) => {
  if (state !== 'matched' && state !== 'leaving') return;
  const d = document.createElement('div'); d.className = 'bubble ' + (m.mine ? 'mine' : 'theirs');
  if (!m.mine && partner) d.style.setProperty('--c', partner.color);
  d.textContent = m.text;
  const t = document.createElement('time'); t.textContent = new Date(m.ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  d.append(t);
  $('chat').append(d); $('chat').scrollTop = $('chat').scrollHeight;
  if (!m.mine) $('typing').textContent = '';
  fsShow(m.text, m.mine ? 'mine' : 'theirs', m.mine ? null : partner && partner.color, m.mine ? 'Toi' : partner && partner.name);
});
$('chatForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const t = $('msg').value.trim(); if (!t || state !== 'matched') return;
  socket.emit('chat', t); $('msg').value = '';
});
let lastTyping = 0, typingTimer = null;
$('msg').addEventListener('input', () => { if (Date.now() - lastTyping > 2000) { lastTyping = Date.now(); socket.emit('typing'); } });
socket.on('typing', () => {
  if (!partner) return;
  $('typing').textContent = `${partner.name} écrit…`;
  clearTimeout(typingTimer); typingTimer = setTimeout(() => ($('typing').textContent = ''), 3500);
});
$('emojiPop').innerHTML = EMOJIS.map((e) => `<button type="button" data-e="${e}">${e}</button>`).join('');
$('emojiBtn').addEventListener('click', () => $('emojiPop').classList.toggle('hide'));
$('emojiPop').addEventListener('click', (e) => { const b = e.target.closest('[data-e]'); if (b) { $('msg').value += b.dataset.e; $('msg').focus(); } });

// ---------- Réactions ----------
$('reactBar').innerHTML = REACTIONS.map((r) => `<button type="button" data-r="${r}" aria-label="Réaction ${r}">${r}</button>`).join('');
$('reactBar').addEventListener('click', (e) => { const b = e.target.closest('[data-r]'); if (b && state === 'matched') { replay(b, 'pop'); socket.emit('react', b.dataset.r); } });
socket.on('react', ({ e, mine }) => {
  const box = document.getElementById('floaters'); if (!box) return;
  const f = document.createElement('div'); f.className = 'floater';
  f.style.left = (mine ? 10 : 55) + Math.random() * 35 + '%';
  f.textContent = e;
  box.append(f); setTimeout(() => f.remove(), 2700);
});

// ---------- YouTube à deux ----------
let yt = null, applyingUntil = 0;
const fmt = (sec) => { sec = Math.max(0, Math.floor(sec)); const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec % 60; return (h ? h + ':' : '') + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0'); };
const expected = () => (playback.playing ? Math.max(0, playback.t + (now() - playback.at) / 1000) : playback.t);

// Un lien YouTube collé -> lancé directement ; sinon on cherche par titre
const YT_LINK = /(?:youtube\.com|youtu\.be|youtube-nocookie\.com)\/\S+/i;
function launch(url) {
  if (state !== 'matched') { showBanner('Attends d’être avec quelqu’un pour lancer une vidéo.', 3000); return false; }
  socket.emit('video', url); closeResults(); $('link').value = ''; $('link').blur();
  return true;
}
let searchSeq = 0;
$('linkForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = $('link').value.trim(); if (!q) return;
  const m = q.match(YT_LINK);
  if (m) { launch((m[0].startsWith('http') ? '' : 'https://') + m[0]); return; }
  const seq = ++searchSeq;
  $('results').classList.remove('hide');
  $('resTitle').textContent = `Résultats pour « ${q} »`;
  $('resList').innerHTML = '<div class="resMsg"><span class="spin"></span>Recherche…</div>';
  $('link').blur();
  socket.emit('yt-search', q, (res) => {
    if (seq !== searchSeq) return;
    if (!res || res.error) { $('resList').innerHTML = `<div class="resMsg">${esc(res ? res.error : 'Erreur.')}</div>`; return; }
    if (!res.items.length) { $('resList').innerHTML = '<div class="resMsg">Aucune vidéo trouvée. Essaie d’autres mots.</div>'; return; }
    $('resList').innerHTML = res.items.map((v) => `
      <button type="button" class="res" data-id="${esc(v.id)}">
        <span class="thumb"><img loading="lazy" alt="" src="https://i.ytimg.com/vi/${esc(v.id)}/mqdefault.jpg">${v.duration ? `<i>${esc(v.duration)}</i>` : ''}</span>
        <span class="meta"><b>${esc(v.title)}</b><span>${esc(v.channel)}${v.views ? ' · ' + esc(v.views) : ''}</span></span>
      </button>`).join('');
  });
});
$('resList').addEventListener('click', (e) => { const b = e.target.closest('.res'); if (b) launch('https://youtu.be/' + b.dataset.id); });
function closeResults() { searchSeq++; $('results').classList.add('hide'); $('resList').innerHTML = ''; }
$('resClose').addEventListener('click', closeResults);

// Aller-retour avec l'appli YouTube : au retour, on propose de coller le lien copié
let wentToYT = false;
$('ytOut').addEventListener('click', () => { wentToYT = true; });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && wentToYT && state === 'matched') { wentToYT = false; $('pasteBar').classList.remove('hide'); }
});
$('pasteClose').addEventListener('click', () => $('pasteBar').classList.add('hide'));
$('pasteBtn').addEventListener('click', async () => {
  let txt = '';
  try { txt = await navigator.clipboard.readText(); } catch {}
  const m = txt && txt.match(YT_LINK);
  if (m) { if (launch((m[0].startsWith('http') ? '' : 'https://') + m[0])) $('pasteBar').classList.add('hide'); }
  else { $('pasteBar').classList.add('hide'); $('link').focus(); showBanner('Aucun lien YouTube trouvé : sur YouTube, touche « Partager » puis « Copier le lien ». Tu peux aussi le coller dans la barre en haut.', 6000); }
});
socket.on('video', ({ video: v, playback: pb, now: srv }) => {
  offset = srv - Date.now();
  video = v; playback = pb;
  sys(`${v.by} lance « ${v.title} »`);
  renderStage(); renderNow();
});
socket.on('playback', (p) => { playback = { playing: p.playing, t: p.t, at: p.at }; applyPlayback(); });

function renderNow() {
  $('nowBar').innerHTML = video ? `<svg viewBox="0 0 24 24"><rect x="2.5" y="5" width="19" height="14" rx="4"/><path d="M10 9l5 3-5 3z"/></svg><b>${esc(video.title)}</b><span class="dim">lancé par ${esc(video.by)}</span>` : '';
}
function renderStage() {
  if (yt && yt.destroy) try { yt.destroy(); } catch {}
  yt = null;
  const st = $('stage');
  const floaters = '<div class="floaters" id="floaters"></div>';
  if (!video) {
    st.innerHTML = `<div class="empty"><div class="emptyIco"><svg viewBox="0 0 24 24"><rect x="2.5" y="5" width="19" height="14" rx="4"/><path d="M10 9l5 3-5 3z"/></svg></div>
      <strong>Lancez une vidéo YouTube</strong><span>Cherche-la par son titre en haut (ou colle un lien) : elle se lancera pour vous deux en même temps.</span></div>` + floaters;
    return;
  }
  st.innerHTML = '<div id="yt"></div>' + floaters;
  showYouTube(video);
}
function loadYT() {
  if (window.YT && YT.Player) return Promise.resolve();
  if (!loadYT.p) loadYT.p = new Promise((res) => { window.onYouTubeIframeAPIReady = res; const sc = document.createElement('script'); sc.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(sc); });
  return loadYT.p;
}
async function showYouTube(v) {
  await loadYT();
  if (!video || video !== v || !document.getElementById('yt')) return;
  const p = new YT.Player('yt', {
    videoId: v.id, playerVars: { playsinline: 1, rel: 0, fs: 0 },
    events: {
      onReady: () => { yt = p; applyPlayback(); },
      onStateChange: (e) => {
        if (e.data === YT.PlayerState.ENDED) { socket.emit('ended'); return; }
        if (Date.now() < applyingUntil) return;
        if (e.data === YT.PlayerState.PLAYING) sendPb(true, p.getCurrentTime());
        else if (e.data === YT.PlayerState.PAUSED) sendPb(false, p.getCurrentTime());
      },
    },
  });
}
function applyPlayback() {
  if (!yt || !yt.seekTo) return;
  applyingUntil = Date.now() + 1200;
  const t = expected();
  if (Math.abs(yt.getCurrentTime() - t) > 1.5) yt.seekTo(t, true);
  playback.playing ? yt.playVideo() : yt.pauseVideo();
}
function sendPb(playing, t) {
  if (playback.playing === playing && Math.abs(expected() - t) < 1.5) return;
  playback = { playing, t, at: now() };
  socket.emit('playback', { playing, t });
}
setInterval(() => {
  if (!yt || !yt.getPlayerState || Date.now() < applyingUntil || !playback.playing) return;
  if (yt.getPlayerState() === YT.PlayerState.PLAYING && Math.abs(yt.getCurrentTime() - expected()) > 2.5) applyPlayback();
}, 1000);

// ---------- Vocal 1 contre 1 ----------
const RTC = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] };
let localStream = null, pc = null, pending = [], remoteAudio = new Audio(), partnerVoice = false;
remoteAudio.autoplay = true;
function makePc() {
  if (pc) return pc;
  pc = new RTCPeerConnection(RTC);
  localStream.getTracks().forEach((t) => pc.addTrack(t, localStream));
  pc.onicecandidate = (e) => e.candidate && socket.emit('signal', { candidate: e.candidate });
  pc.ontrack = (e) => { remoteAudio.srcObject = e.streams[0]; remoteAudio.play().catch(() => {}); };
  return pc;
}
socket.on('voice-call', async () => {
  if (!localStream) return;
  const p = makePc();
  await p.setLocalDescription(await p.createOffer());
  socket.emit('signal', { sdp: p.localDescription });
});
socket.on('signal', async (d) => {
  if (!localStream || !d) return;
  const p = makePc();
  try {
    if (d.sdp) {
      await p.setRemoteDescription(d.sdp);
      for (const c of pending.splice(0)) await p.addIceCandidate(c).catch(() => {});
      if (d.sdp.type === 'offer') { await p.setLocalDescription(await p.createAnswer()); socket.emit('signal', { sdp: p.localDescription }); }
    } else if (d.candidate) {
      if (p.remoteDescription) await p.addIceCandidate(d.candidate).catch(() => {}); else pending.push(d.candidate);
    }
  } catch {}
});
socket.on('partner-voice', (on) => {
  partnerVoice = on;
  renderPartner(on);
  sys(on ? `${partner ? partner.name : 'L’autre'} a activé son micro${localStream ? '.' : ' : active le tien pour parler.'}` : `${partner ? partner.name : 'L’autre'} a coupé son micro.`);
  if (!on && pc) { try { pc.close(); } catch {} pc = null; pending = []; }
});
async function voiceOn() {
  if (state !== 'matched') return;
  if (!navigator.mediaDevices || !window.RTCPeerConnection) return showBanner('Le micro n’est pas disponible sur ce navigateur.');
  try { localStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch { return showBanner('Micro refusé : autorise le micro dans ton navigateur pour parler.'); }
  $('micBtn').classList.add('on'); $('micBtn').title = 'Couper mon micro';
  socket.emit('voice', true);
}
function voiceOff(silent) {
  if (!localStream) return;
  if (!silent) socket.emit('voice', false);
  if (pc) { try { pc.close(); } catch {} pc = null; }
  pending = [];
  localStream.getTracks().forEach((t) => t.stop()); localStream = null;
  remoteAudio.srcObject = null;
  $('micBtn').classList.remove('on'); $('micBtn').title = 'Activer mon micro';
}
$('micBtn').addEventListener('click', () => (localStream ? voiceOff() : voiceOn()));

// ---------- Signaler / bloquer ----------
$('reasons').innerHTML = REASONS.map((r, i) => `<label class="reason"><input type="radio" name="reason" value="${r}" ${i === 0 ? 'checked' : ''}> ${r}</label>`).join('');
$('reportBtn').addEventListener('click', () => { if (state === 'matched') { $('reportTxt').value = ''; $('reportDlg').showModal(); } });
$('reportDlg').addEventListener('close', () => {
  if ($('reportDlg').returnValue !== 'send' || state !== 'matched') return;
  const r = document.querySelector('input[name=reason]:checked');
  socket.emit('report', (r ? r.value : '') + ($('reportTxt').value.trim() ? ' — ' + $('reportTxt').value.trim() : ''));
  startSearch();
});
$('blockBtn').addEventListener('click', () => { if (state === 'matched') { socket.emit('block'); startSearch(); showBanner('Personne bloquée : tu ne la recroiseras plus.', 3000); } });
socket.on('blocked', (cid) => { if (!profile.blocked.includes(cid)) { profile.blocked.push(cid); profile.blocked = profile.blocked.slice(-200); save(); } });

// ---------- Bandeau ----------
let bannerTimer = null;
function showBanner(t, ms) { $('banner').textContent = t; $('banner').classList.remove('hide'); clearTimeout(bannerTimer); if (ms) bannerTimer = setTimeout(hideBanner, ms); }
function hideBanner() { $('banner').classList.add('hide'); }

if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
