// vybe — regarde YouTube avec un inconnu, au hasard.
{
const FRIEND_REQUESTS = false; // demandes d'amis désactivées (mettre true pour les remettre)
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
function replay(el, cls) { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }

const COLORS = ['#8b7cf6', '#ff6fb5', '#3cc8ff', '#4fd18b', '#ffb020', '#ff7a59', '#f4f4f4'];
const REACTIONS = ['😂', '😍', '😮', '😢', '🔥', '👏', '💀', '❤️'];
const REACTIONS_PREMIUM = ['👑', '💎', '✨', '🤯'];
// Contours de photo de profil (Premium), façon Discord
const FRAMES = []; // contours de photo retirés
const EMOJIS = ['😂', '🤣', '😍', '🥰', '😭', '😮', '😱', '🤔', '😎', '🙄', '😴', '🤡', '🔥', '💀', '👀', '👏', '🙏', '💜', '❤️', '💯', '🍿', '🎬', '✨', '👍'];
const REASONS = ['Photo inappropriée', 'Contenu sexuel', 'Harcèlement / insultes', 'Racisme / haine', 'Arnaque / pub', 'A l’air mineur', 'Autre'];

// ---------- Profil ----------
const profile = Object.assign({ cid: crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2), name: '', color: COLORS[0], tags: [], blocked: [] }, store.get('vybe-profile', {}));
profile.frame = null; // contours de photo retirés
profile.blocked = []; // le blocage a été retiré : tout le monde est débloqué
const save = () => store.set('vybe-profile', profile);
save();
$('name').value = profile.name;
// ---------- Premium (état local) ----------
const GOLD = '#e8b84a';
let premiumCode = store.get('vybe-premium-code', null), isPremium = !!premiumCode && store.get('vybe-premium-on', false);
function renderColors() {
  $('colors').innerHTML = (isPremium ? [...COLORS, GOLD] : COLORS).map((c) => `<button type="button" data-c="${c}" style="background:${c}" aria-label="Couleur ${c}" aria-pressed="${c === profile.color}"></button>`).join('');
}
renderColors();
$('colors').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; profile.color = b.dataset.c; save(); renderColors(); if (typeof renderPhoto === 'function') renderPhoto(); });
$('name').addEventListener('input', () => { profile.name = $('name').value.trim(); save(); renderPhoto(); });

// ---------- Avatar par défaut : l'initiale du pseudo ----------
// Photo si la personne en a mis une, sinon l'initiale de son pseudo
// Photo de profil par défaut : silhouette de la couleur choisie sur fond sombre
const COLOR_OK = /^#[0-9a-f]{6}$/i;
// fond = la même couleur en plus sombre (30 % de la couleur sur un gris très foncé)
const shade = (c) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(c.slice(i, i + 2), 16) * 0.3 + 0x1c * 0.7).toString(16).padStart(2, '0')).join('');
const silhouette = (c) => { c = COLOR_OK.test(c) ? c : '#8e8e8e';
  return `<svg class="sil" viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="${shade(c)}"/><circle cx="50" cy="42" r="19" fill="${c}"/><ellipse cx="50" cy="97" rx="34" ry="29" fill="${c}"/></svg>`; };
function avatar(p, size = 'big') {
  if (p.frame && FRAMES.some((f) => f.id === p.frame)) return `<span class="pf pf-${size}" style="--m:url(frames/${p.frame}.m.webp)">${avatar({ ...p, frame: null }, size)}<img class="pfImg" src="frames/${p.frame}.webp" alt="" loading="lazy" decoding="async"></span>`; // contour Premium : la photo remplit exactement l'intérieur du contour
  if (p.photo) return `<img class="av ${size} photo" alt="" src="${esc(p.photo)}" style="border-color:${esc(p.color)}">`;
  return `<span class="av ${size} silAv">${silhouette(p.color)}</span>`;
}

// ---------- Photo de profil ----------
function renderPhoto() {
  const has = !!profile.photo;
  $('photoImg').classList.toggle('hide', !has); $('photoPh').classList.toggle('hide', has);
  $('photoPh').innerHTML = silhouette(profile.color); $('photoPick').style.background = has ? '' : shade(COLOR_OK.test(profile.color) ? profile.color : '#8e8e8e'); $('photoPick').style.setProperty('--ppc', profile.color);
  if (has) $('photoImg').src = profile.photo;
  $('photoRemove').classList.toggle('hide', !has);
  $('photoChange').textContent = has ? 'Changer' : 'Choisir une photo';
  // contour Premium sur ma photo (accueil)
  const pp = $('photoPick'), fr = typeof isPremium !== 'undefined' && isPremium && profile.frame;
  if (!pp.querySelector('.pfImg')) pp.insertAdjacentHTML('beforeend', '<img class="pfImg" alt="">');
  const pi = pp.querySelector('.pfImg'); pi.classList.toggle('hide', !fr); if (fr) pi.src = `frames/${profile.frame}.webp`;
  pp.classList.toggle('pfOn', !!fr); pp.style.setProperty('--m', fr ? `url(frames/${profile.frame}.m.webp)` : '');
}
renderPhoto();
const pickPhoto = () => $('photoFile').click();
$('photoPick').addEventListener('click', pickPhoto);
$('photoChange').addEventListener('click', pickPhoto);
$('photoRemove').addEventListener('click', () => { profile.photo = null; save(); renderPhoto(); ready = false; });
// GIF animé en photo de profil : gardé tel quel s'il est léger, sinon recadré et réduit (128 px) image par image
const GIF_MAX = 400 * 1024;
const readData = (b) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); });
async function gifAvatar(f) {
  const tooBig = { msg: 'Ce GIF est trop lourd. Essaie un GIF plus court ou plus petit.' };
  if (f.size <= GIF_MAX * 0.9) {
    const head = new Uint8Array(await f.slice(0, 10).arrayBuffer());
    const w = head[6] | (head[7] << 8), h = head[8] | (head[9] << 8);
    if (w <= 320 && h <= 320 && Math.abs(w - h) <= Math.max(w, h) * 0.15) return readData(f); // déjà petit et presque carré
  }
  if (typeof ImageDecoder === 'undefined') { if (f.size <= GIF_MAX * 0.9) return readData(f); throw tooBig; }
  const { GIFEncoder, quantize, applyPalette } = await import('/gifenc.js');
  const dec = new ImageDecoder({ data: await f.arrayBuffer(), type: 'image/gif' });
  await dec.tracks.ready;
  const total = dec.tracks.selectedTrack.frameCount || 1;
  for (const [S, maxFrames] of [[128, 60], [112, 40], [96, 30]]) {
    const step = Math.max(1, Math.ceil(total / maxFrames));
    const c = document.createElement('canvas'); c.width = c.height = S;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    const enc = GIFEncoder();
    for (let i = 0; i < total; i += step) {
      const { image } = await dec.decode({ frameIndex: i });
      const iw = image.displayWidth, ih = image.displayHeight, side = Math.min(iw, ih);
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, S, S);
      ctx.drawImage(image, (iw - side) / 2, (ih - side) / 2, side, side, 0, 0, S, S);
      const delay = Math.max(20, Math.round(((image.duration || 100000) / 1000) * step));
      image.close();
      const px = ctx.getImageData(0, 0, S, S).data;
      const palette = quantize(px, 128);
      enc.writeFrame(applyPalette(px, palette), S, S, { palette, delay });
    }
    enc.finish();
    const out = new Blob([enc.bytes()], { type: 'image/gif' });
    if (out.size <= GIF_MAX) { dec.close(); return readData(out); }
  }
  dec.close(); throw tooBig;
}
$('photoFile').addEventListener('change', async () => {
  const f = $('photoFile').files[0]; $('photoFile').value = '';
  if (!f) return;
  if (!f.type.startsWith('image/')) { $('homeErr').textContent = 'Choisis une image.'; return; }
  if (f.type === 'image/gif') {
    $('homeErr').textContent = 'Préparation du GIF…';
    try { profile.photo = await gifAvatar(f); save(); renderPhoto(); ready = false; $('homeErr').textContent = ''; }
    catch (e) { $('homeErr').textContent = e && e.msg ? e.msg : 'Impossible de lire ce GIF. Essaie un autre.'; }
    return;
  }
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

$('adult').checked = !!store.get('vybe-adult', false);
$('rulesBtn').addEventListener('click', () => $('rulesDlg').showModal());

// ---------- Réglages : thème et statut ----------
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  $('themeSeg').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.theme === t));
  syncThemeColor();
}
function syncThemeColor() { const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#0b0a10'; }
const ACCENTS = ['violet', 'ocean', 'rose', 'menthe', 'soleil', 'rubis', 'noel'];
function applyAccent(a) {
  if (!ACCENTS.includes(a)) a = 'violet';
  if (a === 'violet') delete document.documentElement.dataset.accent; else document.documentElement.dataset.accent = a;
  $('accentPick').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.accent === a));
  if (a === 'noel') letItSnow();
  syncThemeColor();
}
function letItSnow() {
  const box = $('snow'); if (box.childElementCount) return;
  const n = innerWidth < 600 ? 28 : 50; let h = '';
  for (let i = 0; i < n; i++) {
    const s = (2 + Math.random() * 4).toFixed(1), d = (9 + Math.random() * 12).toFixed(1);
    h += `<i style="left:${(Math.random() * 100).toFixed(1)}%;--s:${s}px;--o:${(0.35 + Math.random() * 0.55).toFixed(2)};--d:${d}s;--dl:-${(Math.random() * d).toFixed(1)}s;--x:${(Math.random() * 60 - 30).toFixed(0)}px"></i>`;
  }
  box.innerHTML = h;
}
applyAccent(store.get('vybe-accent', 'noel')); // thème Noël par défaut
$('accentPick').addEventListener('click', (e) => { const b = e.target.closest('[data-accent]'); if (b) { store.set('vybe-accent', b.dataset.accent); applyAccent(b.dataset.accent); } });
applyTheme(store.get('vybe-theme', 'dark'));
$('themeSeg').addEventListener('click', (e) => { const b = e.target.closest('[data-theme]'); if (b) { store.set('vybe-theme', b.dataset.theme); applyTheme(b.dataset.theme); } });
function renderStatus() {
  const off = !!profile.invisible;
  $('statusSeg').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', (b.dataset.st === 'off') === off));
  $('statusHint').textContent = off ? 'Tes amis te voient hors ligne et ne peuvent pas t’inviter. Tu peux quand même utiliser vybe.' : 'Tes amis voient quand tu es là et peuvent t’inviter.';
  $('onlinePill').classList.toggle('invisible', off);
  $('onlinePill').title = off ? 'Tu apparais hors ligne pour tes amis' : '';
}
$('statusSeg').addEventListener('click', (e) => {
  const b = e.target.closest('[data-st]'); if (!b) return;
  profile.invisible = b.dataset.st === 'off'; save(); renderStatus();
  socket.emit('presence', !profile.invisible);
});
$('settingsBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  const open = $('settings').classList.toggle('hide') === false;
  $('settingsBtn').setAttribute('aria-expanded', open);
});
document.addEventListener('click', (e) => { if (!$('settings').classList.contains('hide') && !e.target.closest('#settings')) { $('settings').classList.add('hide'); $('settingsBtn').setAttribute('aria-expanded', false); } });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('settings').classList.add('hide'); });

// ---------- Connexion ----------
const NO_SERVER = typeof io === 'undefined';
const socket = NO_SERVER ? { on() {}, emit() {}, connected: false } : io();
if (NO_SERVER) $('noServer').classList.remove('hide');
let offset = 0, ready = false, state = 'home', role = 'visitor'; // state : home | searching | hosting (hôte seul) | matched | leaving
const now = () => Date.now() + offset;
function syncClock() { if (!socket.connected) return; const t0 = Date.now(); socket.emit('time', (srv) => { offset = srv - (t0 + Date.now()) / 2; }); }
setInterval(syncClock, 30000);
socket.on('online', (n) => { $('onlineCount').textContent = n.toLocaleString('fr-FR'); });

function hello(cb) {
  socket.emit('hello', { cid: profile.cid, premium: premiumCode, frame: profile.frame || null, name: profile.name, color: profile.color, tags: [], blocked: profile.blocked, photo: profile.photo || null, invisible: !!profile.invisible, adult: true }, (res) => {
    if (!res || res.error) { toHome(res ? res.error : 'Connexion impossible.'); return; }
    ready = true; myPid = res.pid; gifsOn(res.gifs); setPremium(!!res.premium); syncClock(); refreshFriends(); refreshSeen(); cb && cb();
  });
}
$('startForm').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!profile.name) { $('homeErr').textContent = 'Choisis un pseudo.'; $('name').focus(); return; }
  if (!$('adult').checked) { $('homeErr').textContent = 'vybe est réservé aux 18 ans et plus : coche la case pour continuer.'; return; }
  if (NO_SERVER || !socket.connected) { $('homeErr').textContent = 'Impossible de joindre le serveur. Recharge la page.'; return; }
  store.set('vybe-adult', true);
  $('homeErr').textContent = '';
  const want = (e.submitter && e.submitter.dataset.role) || 'visitor';
  hello(want === 'host' ? startHosting : startSearch); // renvoie le profil à jour (pseudo, photo)
});
socket.on('connect', () => {
  if (ready || state !== 'home') { ready = false; hello(() => { if (state === 'home') return; if (role === 'host') startHosting(); else startSearch(); }); }
  else if (profile.name && store.get('vybe-adult', false)) hello(); // pour que tes amis puissent t'inviter depuis l'accueil
});
socket.on('disconnect', () => { if (state !== 'home') showBanner('Connexion perdue… reconnexion en cours.'); });
let myBuild = null, buildWarned = false;
socket.on('build', (b) => { // le site a été mis à jour pendant que la page était ouverte
  if (!myBuild) { myBuild = b; return; }
  if (b === myBuild) return;
  if (state === 'home') { location.reload(); return; }
  if (!buildWarned) { buildWarned = true; sys('🔄 vybe vient d’être mis à jour : recharge la page pour que tout marche bien (images…).'); }
});
socket.on('banned', (m) => toHome(m));
socket.on('err', (m) => showBanner(m));
socket.on('info', (m) => showBanner(m, 3500));
// Annonce envoyée par un modérateur à tout le monde
socket.on('announce', (t) => { if (state === 'home') { $('homeErr').textContent = '📢 ' + t; } else { showBanner('📢 ' + t, 10000); sys('📢 Annonce : ' + t); } });
socket.on('closed', () => { if (state !== 'home') toHome('Ce salon a été fermé par un modérateur.'); });

// ---------- États ----------
function startSearch() {
  state = 'searching'; role = 'visitor';
  leaveMatchUi();
  $('home').classList.add('hide'); $('chatroom').classList.remove('hide');
  $('searching').classList.remove('hide'); replay($('searching'), 'viewIn');
  renderRoomsInfo();
  socket.emit('search');
}
// Visiteur : combien de salons sont ouverts en ce moment
let openRooms = null;
socket.on('rooms', (n) => { openRooms = n; renderRoomsInfo(); renderGoVisit(); });
// Hôte qui attend : combien d'AUTRES salons sont ouverts (le sien compte dans le total)
function renderGoVisit() {
  const el = $('goVisitN'); if (!el || openRooms === null) return;
  const others = Math.max(0, openRooms - 1);
  el.textContent = others ? `${others} salon${others > 1 ? 's' : ''} ouvert${others > 1 ? 's' : ''}` : 'aucun autre salon pour l’instant';
}
// Hôte qui attend : ferme son salon et part en visiteur chez quelqu'un d'autre
$('partner').addEventListener('click', (e) => {
  if (!e.target.closest('#goVisit') || state !== 'hosting' || partner) return;
  socket.emit('stop'); startSearch();
});
function renderRoomsInfo() {
  $('searchInfo').textContent = openRooms === 0 ? 'Aucun salon libre pour l’instant… dès qu’un hôte en ouvre un, tu y entres.' : 'Tu vas entrer au hasard chez quelqu’un';
}
$('becomeHost').addEventListener('click', () => { socket.emit('stop'); startHosting(); });
// Hôte : ouvre son salon et attend les visiteurs
function startHosting() {
  state = 'hosting'; role = 'host';
  leaveMatchUi();
  $('home').classList.add('hide'); $('chatroom').classList.remove('hide'); $('searching').classList.add('hide');
  $('chat').innerHTML = '';
  renderWaiting();
  sys('Ton salon est ouvert ✦ Lance une vidéo : les visiteurs arriveront en plein dedans.');
  socket.emit('host-open');
}
socket.on('hosting', ({ room, now: srv }) => { offset = srv - Date.now(); if (room && room.video) { video = room.video; playback = room.playback; renderStage(); renderNow(); } });
function renderWaiting() {
  partner = null;
  $('partner').innerHTML = `<span class="av big waitAv"><span class="spinRing"></span></span>
    <div class="pinfo"><b>En attente d’un visiteur…</b><span class="dim">Ton salon est ouvert · les visiteurs arrivent au hasard</span></div>
    <button type="button" class="ghost goVisit" id="goVisit" title="Fermer ton salon et entrer au hasard chez un autre hôte"><span class="miniIco"><svg class="icoDice" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.2 20.8 7 12 11.8 3.2 7z"/><path d="M3.2 7 12 11.8v10L3.2 17z"/><path d="M20.8 7 12 11.8v10l8.8-4.8z"/><path d="M12 2.2 20.8 7v10L12 21.8 3.2 17V7zM3.2 7 12 11.8 20.8 7M12 11.8v10" fill="none" stroke-width="1.1"/><circle cx="12" cy="7" r=".9"/><circle cx="6" cy="11.4" r=".95"/><circle cx="9.2" cy="16.6" r=".95"/><circle cx="15.2" cy="13" r=".95"/><circle cx="18" cy="16.2" r=".95"/></svg></span><span>Aller chez quelqu’un</span><small id="goVisitN"></small></button>`;
  renderGoVisit();
  clearInterval(coolTimer); disarmNext();
  $('nextBtn').classList.add('cool'); $('nextTxt').textContent = 'En attente…';
}
function toHome(msg) {
  state = 'home';
  leaveMatchUi();
  $('searching').classList.add('hide'); $('chatroom').classList.add('hide'); $('home').classList.remove('hide');
  replay($('home'), 'viewIn');
  $('homeErr').textContent = msg || '';
  refreshFriends();
}
$('cancelSearch').addEventListener('click', () => { socket.emit('stop'); toHome(); });
$('stopBtn').addEventListener('click', () => { socket.emit('stop'); toHome(role === 'host' ? 'Ton salon est fermé.' : ''); });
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
    const left = isPremium ? 0 : Math.ceil((SKIP_COOLDOWN - (Date.now() - matchedAt)) / 1000);
    if (left > 0 && state === 'matched') { $('nextBtn').classList.add('cool'); $('nextTxt').textContent = `Suivant · ${left}`; }
    else { clearInterval(coolTimer); $('nextBtn').classList.remove('cool'); if (!nextArmed) $('nextTxt').textContent = 'Suivant'; }
  };
  tick(); coolTimer = setInterval(tick, 250);
}
socket.on('next-wait', () => { if (state === 'searching') setTimeout(() => socket.emit('next'), 700); }); // rare : horloge du serveur un peu en avance
$('nextBtn').addEventListener('click', () => {
  if (state !== 'matched') return;
  if (!isPremium && Date.now() - matchedAt < SKIP_COOLDOWN) { replay($('nextBtn'), 'shake'); return; }
  if (Date.now() < nextArmed) {
    disarmNext(); socket.emit('next');
    if (role === 'host') { const n = partner ? partner.name : 'Le visiteur'; state = 'hosting'; voiceOff(true); renderWaiting(); sys(`Tu as fait sortir ${n}. En attente du prochain visiteur…`); }
    else startSearch();
    return;
  }
  nextArmed = Date.now() + 3000;
  $('nextBtn').classList.add('confirm'); $('nextTxt').textContent = 'Sûr ? Confirme';
  clearTimeout(nextTimer); nextTimer = setTimeout(disarmNext, 3000);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && fsOn) { exitFs(); return; } if (e.key === 'Escape' && state === 'matched' && !document.querySelector('dialog[open]')) $('nextBtn').click(); });

let partner = null, video = null, playback = { playing: false, t: 0, at: 0 };
socket.on('matched', ({ partner: p, role: r, friends, room, now: srv }) => {
  offset = srv - Date.now();
  rememberSeen(p);
  const keepRoom = r === 'host' && state === 'hosting'; // l'hôte garde sa vidéo et sa file
  if (keepRoom) { friendReqSent = false; disarmNext(); voiceOff(true); }
  else if (state !== 'searching') leaveMatchUi();
  micReset(!!friends);
  role = r === 'host' ? 'host' : 'visitor';
  partnerIsHost = r === 'visitor'; // je suis chez quelqu'un : l'autre est l'hôte
  state = 'matched'; partner = p;
  if (!keepRoom) { video = room && room.video; playback = (room && room.playback) || { playing: false, t: 0, at: now() }; queue = (room && room.queue) || []; }
  $('home').classList.add('hide'); $('chatroom').classList.remove('hide');
  $('searching').classList.add('hide');
  if ($('inviteDlg').open) $('inviteDlg').close();
  $('friendMsg').textContent = ''; pendingInvite = null;
  $('chat').innerHTML = '';
  renderPartner(false);
  replay($('partner'), 'viewIn');
  startCooldown();
  sys(friends ? `Tu es avec ton ami ${p.name} ✦` : r === 'host' ? `${p.name} vient d’entrer dans ton salon. Dis bonjour !` : `Tu es dans le salon de ${p.name}. Dis bonjour !`);
  if (!keepRoom) { renderStage(); renderNow(); renderQueue(); }
  if (video && !keepRoom) sys(`En cours : « ${video.title} »`);
  $('msg').focus();
});
socket.on('partner-left', (d) => {
  if (state !== 'matched') return;
  const { reason, stay } = typeof d === 'string' ? { reason: d } : d || {};
  const n = partner ? partner.name : 'La personne';
  if (stay) { // je suis l'hôte : je garde mon salon
    state = 'hosting'; voiceOff(true); friendReqSent = false;
    sys(reason === 'left' ? `${n} s’est déconnecté. En attente du prochain visiteur…` : `${n} est parti. En attente du prochain visiteur…`);
    renderWaiting();
    return;
  }
  sys({ kicked: `${n} t’a fait sortir de son salon.`, stop: `${n} a fermé son salon.`, left: `${n} s’est déconnecté.` }[reason] || `${n} est parti.`);
  setTimeout(() => { if (state === 'leaving') startSearch(); }, 1600);
  state = 'leaving';
});
function leaveMatchUi() {
  partnerIsHost = false;
  micReset(false);
  friendReqSent = false;
  exitFs();
  disarmNext();
  voiceOff(true);
  partner = null; video = null; queue = []; renderQueue();
  if (yt && yt.destroy) try { yt.destroy(); } catch {}
  yt = null;
  $('stage').innerHTML = ''; $('nowBar').innerHTML = ''; $('typing').textContent = '';
  $('emojiPop').classList.add('hide'); closeGifs();
  $('pasteBar').classList.add('hide');
  closeResults();
  hideBanner();
}

// Petite couronne pour l'hôte du salon
const CROWN = '<svg class="crown" viewBox="0 0 24 16" aria-hidden="true"><path d="M2 5.5 7 9.5 12 2l5 7.5 5-4-2 9.5H4z" fill="#f5c542" stroke="#b8860b" stroke-width="1.2" stroke-linejoin="round"/><circle cx="2" cy="5.5" r="1.6" fill="#f5c542"/><circle cx="12" cy="2" r="1.6" fill="#f5c542"/><circle cx="22" cy="5.5" r="1.6" fill="#f5c542"/></svg>';
let partnerIsHost = false;
function renderPartner(voiceOn) {
  if (!partner) return;
  $('partner').innerHTML = `
    ${avatar(partner)}
    <div class="pinfo"><b>${esc(partner.name)}</b><span>${voiceOn ? '🎙 micro activé' : 'en ligne'}</span></div>
    ${isFriend(partner.pid) ? '<span class="friendTag">Ami ✓</span>' : !FRIEND_REQUESTS ? '' : `<button type="button" class="addFriend" id="addFriend" ${friendReqSent ? 'disabled' : ''}>${friendReqSent ? 'Demande envoyée' : '+ Ajouter en ami'}</button>`}`;
}

// ---------- Amis ----------
let myPid = null, friendReqSent = false, pendingInvite = null, friendStatus = {};
profile.friends = Array.isArray(profile.friends) ? profile.friends : [];
const isFriend = (pid) => !!pid && profile.friends.some((f) => f.pid === pid);
$('partner').addEventListener('click', (e) => {
  if (!e.target.closest('#addFriend') || state !== 'matched' || friendReqSent) return;
  friendReqSent = true; socket.emit('friend-request'); renderPartner(false);
  sys(`Demande d’ami envoyée à ${partner.name}.`);
});
socket.on('friend-request', ({ name }) => {
  if (state !== 'matched') return;
  const d = document.createElement('div'); d.className = 'sys friendAsk';
  d.innerHTML = `<span>${esc(name)} veut t’ajouter en ami</span><div class="row"><button type="button" data-a="1">Accepter</button><button type="button" class="ghost" data-a="0">Refuser</button></div>`;
  d.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    socket.emit('friend-answer', b.dataset.a === '1'); d.querySelector('.row').remove();
    if (b.dataset.a !== '1') d.querySelector('span').textContent = 'Demande refusée.';
  });
  $('chat').append(d); $('chat').scrollTop = $('chat').scrollHeight;
  fsShow(`${name} veut t’ajouter en ami (réponds dans le chat)`, 'sys');
});
socket.on('friend-added', (f) => {
  profile.friends = profile.friends.filter((x) => x.pid !== f.pid);
  profile.friends.push({ pid: f.pid, name: f.name, color: f.color, token: f.token });
  profile.friends = profile.friends.slice(-100); save();
  sys(`${f.name} et toi êtes maintenant amis ✦ Tu pourras l’inviter depuis l’accueil.`);
  renderPartner(false); renderFriends();
});
socket.on('friend-declined', ({ name }) => sys(`${name} a refusé ta demande d’ami.`));

function renderFriends() {
  $('friendsBox').classList.toggle('hide', !profile.friends.length);
  const order = { on: 0, busy: 1, off: 2 };
  const list = [...profile.friends].sort((a, b) => (order[friendStatus[a.pid] || 'off'] - order[friendStatus[b.pid] || 'off']) || a.name.localeCompare(b.name));
  $('friendList').innerHTML = list.map((f) => {
    const st = friendStatus[f.pid] || 'off';
    const label = { on: 'en ligne', busy: 'en train de regarder', off: 'hors ligne' }[st];
    return `<div class="friend"><i class="dot ${st}"></i>${avatar(f, 'small')}
      <span class="fname"><b>${esc(f.name)}</b><small>${label}</small></span>
      <button type="button" class="inviteBtn" data-pid="${esc(f.pid)}" ${st === 'off' ? 'disabled' : ''}>Inviter</button>
      <button type="button" class="iconBtn rmFriend" data-rm="${esc(f.pid)}" aria-label="Retirer ${esc(f.name)} de mes amis" title="Retirer">✕</button></div>`;
  }).join('');
}
function refreshFriends() {
  renderFriends();
  if (!ready || !profile.friends.length) return;
  socket.emit('friends-status', profile.friends.map((f) => ({ pid: f.pid, token: f.token })), (res) => { friendStatus = res || {}; renderFriends(); });
}
setInterval(() => { if (state === 'home') refreshFriends(); }, 10000);
renderFriends();
$('friendList').addEventListener('click', (e) => {
  const rm = e.target.closest('[data-rm]');
  if (rm) {
    const f = profile.friends.find((x) => x.pid === rm.dataset.rm);
    if (f && confirm(`Retirer ${f.name} de tes amis ?`)) { profile.friends = profile.friends.filter((x) => x !== f); save(); renderFriends(); }
    return;
  }
  const b = e.target.closest('.inviteBtn'); if (!b) return;
  const f = profile.friends.find((x) => x.pid === b.dataset.pid); if (!f) return;
  if (!profile.name || !$('adult').checked) { $('homeErr').textContent = 'Choisis un pseudo et coche la case 18 ans d’abord.'; return; }
  store.set('vybe-adult', true);
  const send = () => socket.emit('invite', { pid: f.pid, token: f.token }, (res) => {
    if (!res || res.error) { $('friendMsg').textContent = res ? res.error : 'Erreur.'; return; }
    pendingInvite = f.pid;
    $('friendMsg').textContent = `Invitation envoyée à ${f.name}… dès qu’il accepte, vous serez ensemble.`;
    setTimeout(() => { if (pendingInvite === f.pid && state === 'home') { pendingInvite = null; $('friendMsg').textContent = `${f.name} n’a pas répondu.`; } }, 60000);
  });
  ready ? send() : hello(send);
});
// ---------- Premium : « Déjà vus » (historique gardé dans ce navigateur) ----------
let seen = store.get('vybe-seen', []), seenStatus = {};
if (!Array.isArray(seen)) seen = [];
function rememberSeen(p) {
  if (!p || !p.pid || p.pid === myPid) return;
  seen = [{ pid: p.pid, name: p.name, color: p.color, at: Date.now() }, ...seen.filter((x) => x.pid !== p.pid)].slice(0, 30);
  store.set('vybe-seen', seen); renderSeen();
}
const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'à l’instant' : m < 60 ? `il y a ${m} min` : m < 1440 ? `il y a ${Math.round(m / 60)} h` : `il y a ${Math.round(m / 1440)} j`; };
function renderSeen() {
  $('seenBox').classList.toggle('hide', !seen.length);
  $('seenBox').classList.toggle('locked', !isPremium);
  if (!isPremium) {
    $('seenHint').textContent = 'Retrouve les personnes avec qui tu as regardé et réinvite-les';
    $('seenList').innerHTML = seen.slice(0, 3).map((f) => `<div class="friend blur">${avatar(f, 'small')}<span class="fname"><b>${esc(f.name)}</b><small>${ago(f.at)}</small></span></div>`).join('')
      + `<button type="button" class="seenUnlock" id="seenUnlock">✦ Débloquer avec Premium</button>`;
    return;
  }
  $('seenHint').textContent = 'Les personnes avec qui tu as regardé : réinvite-les';
  const order = { on: 0, busy: 1, off: 2 };
  const list = [...seen].sort((a, b) => (order[seenStatus[a.pid] || 'off'] - order[seenStatus[b.pid] || 'off']) || b.at - a.at);
  $('seenList').innerHTML = list.map((f) => {
    const st = seenStatus[f.pid] || 'off';
    const label = { on: 'en ligne', busy: 'en train de regarder', off: 'hors ligne' }[st];
    return `<div class="friend"><i class="dot ${st}"></i>${avatar(f, 'small')}
      <span class="fname"><b>${esc(f.name)}</b><small>${label} · vu ${ago(f.at)}</small></span>
      <button type="button" class="inviteBtn" data-seen="${esc(f.pid)}" ${st === 'off' ? 'disabled' : ''}>Réinviter</button>
      <button type="button" class="iconBtn rmFriend" data-rmseen="${esc(f.pid)}" aria-label="Retirer ${esc(f.name)} de la liste" title="Retirer">✕</button></div>`;
  }).join('');
}
function refreshSeen() {
  renderSeen();
  if (!ready || !isPremium || !seen.length) return;
  socket.emit('seen-status', seen.map((f) => f.pid), (res) => { seenStatus = res || {}; renderSeen(); });
}
setInterval(() => { if (state === 'home') refreshSeen(); }, 10000);
renderSeen();
$('seenList').addEventListener('click', (e) => {
  if (e.target.closest('#seenUnlock')) return $('premiumBtn').click();
  const rm = e.target.closest('[data-rmseen]');
  if (rm) { seen = seen.filter((x) => x.pid !== rm.dataset.rmseen); store.set('vybe-seen', seen); return renderSeen(); }
  const b = e.target.closest('[data-seen]'); if (!b) return;
  const f = seen.find((x) => x.pid === b.dataset.seen); if (!f) return;
  if (!profile.name || !$('adult').checked) { $('homeErr').textContent = 'Choisis un pseudo et coche la case 18 ans d’abord.'; return; }
  store.set('vybe-adult', true);
  const send = () => socket.emit('reinvite', { pid: f.pid }, (res) => {
    if (!res || res.error) { $('seenMsg').textContent = res ? res.error : 'Erreur.'; return; }
    pendingInvite = f.pid;
    $('seenMsg').textContent = `Invitation envoyée à ${f.name}… dès qu’il accepte, vous serez ensemble.`;
    setTimeout(() => { if (pendingInvite === f.pid && state === 'home') { pendingInvite = null; $('seenMsg').textContent = `${f.name} n’a pas répondu.`; } }, 60000);
  });
  ready ? send() : hello(send);
});
socket.on('invite-declined', ({ name }) => { pendingInvite = null; $('seenMsg').textContent = `${name} a refusé ton invitation.`; $('friendMsg').textContent = `${name} a refusé ton invitation.`; if (state !== 'home') showBanner(`${name} a refusé ton invitation.`, 3500); });
let inviteFrom = null, inviteTimer = null;
socket.on('invite', (f) => {
  inviteFrom = f.pid;
  $('inviteWho').innerHTML = `${avatar(f)}
    <div><b>${esc(f.name)}</b> ${f.rematch ? 'voudrait te revoir pour regarder ensemble' : 't’invite à regarder YouTube ensemble'}${state === 'matched' || state === 'hosting' ? '<br><span class="dim">Si tu acceptes, tu quittes la personne avec qui tu es.</span>' : ''}</div>`;
  if (fsOn) exitFs();
  if (!$('inviteDlg').open) $('inviteDlg').showModal();
  clearTimeout(inviteTimer); inviteTimer = setTimeout(() => { if ($('inviteDlg').open) $('inviteDlg').close('no'); }, 60000);
});
$('inviteDlg').addEventListener('close', () => {
  if (!inviteFrom) return;
  socket.emit('invite-answer', { pid: inviteFrom, yes: $('inviteDlg').returnValue === 'yes' });
  inviteFrom = null;
});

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
function fsShow(text, kind, color, name, gifUrl) {
  if (!fsOn) return;
  const d = document.createElement('div'); d.className = 'fsLine ' + kind;
  if (name) { const b = document.createElement('b'); b.textContent = name + ' '; if (color) b.style.color = color; d.append(b); }
  if (gifUrl) { const im = new Image(); im.className = 'fsGif'; im.alt = 'GIF'; im.referrerPolicy = 'no-referrer'; im.src = gifUrl; d.append(im); } else d.append(document.createTextNode(text));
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
  if (m.img) {
    d.classList.add('gifMsg', 'imgMsg');
    const im = new Image(); im.alt = 'Image'; im.decoding = 'async';
    im.width = m.img.w; im.height = m.img.h;
    im.addEventListener('load', () => { const c = $('chat'); if (c.scrollHeight - c.scrollTop - c.clientHeight < 400) c.scrollTop = c.scrollHeight; });
    im.src = m.img.src; d.append(im);
    if (!m.mine) { // image reçue floutée jusqu'au clic
      d.classList.add('veiled');
      const v = document.createElement('span'); v.className = 'imgVeil'; v.textContent = 'Appuie pour voir l’image'; d.append(v);
    }
    d.addEventListener('click', () => {
      if (d.classList.contains('veiled')) { d.classList.remove('veiled'); return; }
      fetch(m.img.src).then((r) => r.blob()).then((b) => window.open(URL.createObjectURL(b), '_blank'));
    });
  } else if (m.gif) {
    d.classList.add('gifMsg');
    const im = new Image(); im.alt = 'GIF'; im.loading = 'lazy'; im.decoding = 'async'; im.referrerPolicy = 'no-referrer';
    if (m.gif.w && m.gif.h) { im.width = m.gif.w; im.height = m.gif.h; }
    im.addEventListener('load', () => { const c = $('chat'); if (c.scrollHeight - c.scrollTop - c.clientHeight < 400) c.scrollTop = c.scrollHeight; });
    im.src = m.gif.url; d.append(im);
  } else d.textContent = m.text;
  const t = document.createElement('time'); t.textContent = new Date(m.ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  d.append(t);
  $('chat').append(d); $('chat').scrollTop = $('chat').scrollHeight;
  if (!m.mine) $('typing').textContent = '';
  if (m.img) fsShow(m.mine ? '🖼 Image' : '🖼 Image reçue : sors du plein écran pour la voir', m.mine ? 'mine' : 'theirs', m.mine ? null : partner && partner.color, m.mine ? 'Toi' : partner && partner.name, m.mine ? m.img.src : null); else
  fsShow(m.gif ? 'GIF' : m.text, m.mine ? 'mine' : 'theirs', m.mine ? null : partner && partner.color, m.mine ? 'Toi' : partner && partner.name, m.gif && m.gif.url);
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
$('emojiBtn').addEventListener('click', () => { closeGifs(); $('emojiPop').classList.toggle('hide'); });

// ---------- Images (Premium) ----------
$('imgBtn').addEventListener('click', () => {
  if (state !== 'matched') return;
  if (!isPremium) { premiumMsg('Envoyer des images est réservé aux Premium ✦'); renderPremium(); $('premiumDlg').showModal(); refreshPremium(); return; }
  $('imgFile').value = ''; $('imgFile').click();
});
async function shrinkImage(f) { // redimensionne (1280 px max) et compresse en JPEG < ~450 Ko
  const bmp = await createImageBitmap(f);
  let max = 1280, q = 0.82, out = null, w = 0, h = 0;
  for (let i = 0; i < 6; i++) {
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height)); w = Math.max(1, Math.round(bmp.width * k)); h = Math.max(1, Math.round(bmp.height * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(bmp, 0, 0, w, h);
    out = c.toDataURL('image/jpeg', q);
    if (out.length < 450000) break;
    max = Math.round(max * 0.8); q = Math.max(0.6, q - 0.06);
  }
  bmp.close && bmp.close();
  return out.length < 590000 ? { src: out, w, h } : null;
}
$('imgFile').addEventListener('change', async () => {
  const f = $('imgFile').files[0]; if (!f || state !== 'matched') return;
  if (!/^image\//.test(f.type)) return sys('Ce fichier n’est pas une image.');
  try { const r = await shrinkImage(f); if (!r) return sys('Image trop lourde.'); socket.emit('img', r); }
  catch { sys('Impossible de lire cette image.'); }
});
socket.on('img-slow', () => sys('Attends un peu avant d’envoyer une autre image.'));

// ---------- GIFs ----------
let gifQ = null, gifTimer = null, gifSeq = 0;
function gifsOn(by) { $('gifBtn').classList.toggle('hide', !by); }
function closeGifs() { $('gifPop').classList.add('hide'); $('gifBtn').classList.remove('on'); }
function loadGifs(q) {
  if (q === gifQ) return;
  gifQ = q; const seq = ++gifSeq;
  $('gifGrid').innerHTML = '<p class="gifInfo">Chargement…</p>';
  socket.emit('gif-search', q, (r) => {
    if (seq !== gifSeq) return;
    if (!r || r.error || !r.items) { gifQ = null; $('gifGrid').innerHTML = `<p class="gifInfo">${esc((r && r.error) || 'Erreur.')}</p>`; return; }
    if (r.by) $('gifBy').textContent = 'via ' + r.by;
    if (!r.items.length) { $('gifGrid').innerHTML = '<p class="gifInfo">Aucun GIF trouvé 🤷</p>'; return; }
    $('gifGrid').innerHTML = r.items.map((g) => `<button type="button" data-u="${esc(g.url)}" aria-label="Envoyer ce GIF"><img src="${esc(g.url)}" alt="" loading="lazy" referrerpolicy="no-referrer"></button>`).join('');
  });
}
$('gifBtn').addEventListener('click', () => {
  const open = $('gifPop').classList.contains('hide');
  $('emojiPop').classList.add('hide');
  if (!open) return closeGifs();
  $('gifPop').classList.remove('hide'); $('gifBtn').classList.add('on');
  loadGifs($('gifQ').value.trim());
  if (matchMedia('(hover: hover)').matches) $('gifQ').focus();
});
$('gifQ').addEventListener('input', () => { clearTimeout(gifTimer); gifTimer = setTimeout(() => loadGifs($('gifQ').value.trim()), 450); });
$('gifQ').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(gifTimer); loadGifs($('gifQ').value.trim()); } if (e.key === 'Escape') closeGifs(); });
$('gifGrid').addEventListener('click', (e) => {
  const b = e.target.closest('[data-u]'); if (!b || state !== 'matched') return;
  socket.emit('gif', b.dataset.u); closeGifs();
});
$('emojiPop').addEventListener('click', (e) => { const b = e.target.closest('[data-e]'); if (b) { $('msg').value += b.dataset.e; $('msg').focus(); } });

// ---------- Réactions ----------
function renderReactBar() {
  $('reactBar').innerHTML = REACTIONS.map((r) => `<button type="button" data-r="${r}" aria-label="Réaction ${r}">${r}</button>`).join('')
    ;
}
renderReactBar();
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
const YT_LINK = /(?:youtube\.com|youtu\.be|youtube-nocookie\.com|twitch\.tv)\/\S+/i; // liens YouTube et Twitch
function launch(url) {
  if (state !== 'matched' && state !== 'hosting') { showBanner('Attends d’être dans un salon pour lancer une vidéo.', 3000); return false; }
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
  $('resTitle').textContent = video ? `« ${q} » · touche une vidéo pour l’ajouter à la file` : `Résultats pour « ${q} »`;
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
  if (document.visibilityState === 'visible' && wentToYT && (state === 'matched' || state === 'hosting')) { wentToYT = false; $('pasteBar').classList.remove('hide'); }
});
$('pasteClose').addEventListener('click', () => $('pasteBar').classList.add('hide'));
$('pasteBtn').addEventListener('click', async () => {
  let txt = '';
  try { txt = await navigator.clipboard.readText(); } catch {}
  const m = txt && txt.match(YT_LINK);
  if (m) { if (launch((m[0].startsWith('http') ? '' : 'https://') + m[0])) $('pasteBar').classList.add('hide'); }
  else { $('pasteBar').classList.add('hide'); $('link').focus(); showBanner('Aucun lien YouTube ou Twitch trouvé : touche « Partager » puis « Copier le lien ». Tu peux aussi le coller dans la barre en haut.', 6000); }
});
socket.on('video', ({ video: v, playback: pb, queue: q, skippedBy, now: srv }) => {
  offset = srv - Date.now();
  video = v; playback = pb; queue = q || [];
  sys(skippedBy ? `${skippedBy} lance « ${v.title} » (file d’attente)` : pb.playing ? `Vidéo suivante : « ${v.title} » (ajoutée par ${v.by})` : `${v.by} lance « ${v.title} »`);
  renderStage(); renderNow(); renderQueue();
});

// ---------- File d'attente (partagée entre les deux) ----------
let queue = [];
socket.on('queue', ({ queue: q, added }) => {
  queue = q || [];
  if (added) sys(`${added.by} a ajouté « ${added.title} » à la file d’attente`);
  renderQueue();
});
function renderQueue() {
  $('queueBox').classList.toggle('hide', !queue.length);
  $('qCount').textContent = queue.length ? `(${queue.length})` : '';
  $('qList').innerHTML = queue.map((q, i) => `
    <div class="qItem">
      <span class="qNum">${i + 1}</span>
      ${thumbHtml(q, 'qThumb')}
      <span class="meta"><b>${esc(q.title)}</b><span>ajoutée par ${esc(q.by)}</span></span>
      <button type="button" class="iconBtn" data-qplay="${q.qid}" aria-label="Lancer maintenant" title="Lancer maintenant">▶</button>
      <button type="button" class="iconBtn" data-qrm="${q.qid}" aria-label="Retirer de la file" title="Retirer">✕</button>
    </div>`).join('');
}
$('qList').addEventListener('click', (e) => {
  const p = e.target.closest('[data-qplay]'), r = e.target.closest('[data-qrm]');
  if (p) socket.emit('queue-op', { op: 'play', qid: p.dataset.qplay });
  if (r) socket.emit('queue-op', { op: 'remove', qid: r.dataset.qrm });
});
$('qSkip').addEventListener('click', () => socket.emit('queue-op', { op: 'skip' }));
socket.on('playback', (p) => { playback = { playing: p.playing, t: p.t, at: p.at }; applyPlayback(); });

function renderNow() {
  const tw = video && video.src && video.src.startsWith('tw');
  $('nowBar').innerHTML = video ? `${tw ? '<span class="twBadge">Twitch</span>' : '<svg viewBox="0 0 24 24"><rect x="2.5" y="5" width="19" height="14" rx="4"/><path d="M10 9l5 3-5 3z"/></svg>'}<b>${esc(video.title)}</b><span class="dim">lancé par ${esc(video.by)}</span>` : '';
}
function renderStage() {
  if (yt && yt.destroy) try { yt.destroy(); } catch {}
  yt = null;
  const st = $('stage');
  const floaters = '<div class="floaters" id="floaters"></div>';
  if (!video) {
    st.innerHTML = `<div class="empty"><div class="emptyIco"><svg viewBox="0 0 24 24"><rect x="2.5" y="5" width="19" height="14" rx="4"/><path d="M10 9l5 3-5 3z"/></svg></div>
      <strong>Lancez une vidéo</strong><span>Cherche une vidéo YouTube par son titre en haut, ou colle un lien YouTube ou Twitch : elle se lancera pour vous deux en même temps.</span></div>` + floaters;
    return;
  }
  st.innerHTML = '<div id="yt"></div>' + floaters;
  if (video.src && video.src.startsWith('tw')) showTwitch(video); else showYouTube(video);
}
// Miniature d'une vidéo de la file (Twitch n'en fournit pas sans clé : on met son logo)
function thumbHtml(q, cls) {
  if (!q.src || q.src === 'yt') return `<img class="${cls}" loading="lazy" alt="" src="https://i.ytimg.com/vi/${esc(q.id)}/mqdefault.jpg">`;
  if (q.src === 'tw-live') return `<img class="${cls}" loading="lazy" alt="" src="https://static-cdn.jtvnw.net/previews-ttv/live_user_${esc(q.id)}-320x180.jpg">`;
  return `<span class="${cls} twThumb">Twitch</span>`;
}

// ---------- Twitch ----------
// Live : tout le monde voit le direct (pas de synchro). Rediffusion : synchro comme YouTube. Clip : simple lecture.
function loadTwitch() {
  if (window.Twitch && Twitch.Player) return Promise.resolve();
  if (!loadTwitch.p) loadTwitch.p = new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'https://player.twitch.tv/js/embed/v1.js'; sc.onload = res; sc.onerror = rej; document.head.appendChild(sc); });
  return loadTwitch.p;
}
async function showTwitch(v) {
  const host = location.hostname;
  if (v.src === 'tw-clip') {
    $('yt').innerHTML = `<iframe src="https://clips.twitch.tv/embed?clip=${encodeURIComponent(v.id)}&parent=${encodeURIComponent(host)}&autoplay=true" allowfullscreen allow="autoplay; fullscreen"></iframe>`;
    return;
  }
  try { await loadTwitch(); } catch { showBanner('Impossible de charger le lecteur Twitch. Recharge la page.'); return; }
  if (!video || video !== v || !document.getElementById('yt')) return;
  const opts = { width: '100%', height: '100%', parent: [host], autoplay: v.src === 'tw-live' || !!playback.playing, muted: false };
  if (v.src === 'tw-live') opts.channel = v.id; else opts.video = v.id;
  const tp = new Twitch.Player('yt', opts);
  if (v.src === 'tw-live') return; // un live n'a pas besoin de synchro
  tp.addEventListener(Twitch.Player.READY, () => {
    // Même interface que le lecteur YouTube, pour réutiliser la synchro
    yt = {
      getCurrentTime: () => tp.getCurrentTime(),
      getPlayerState: () => (tp.isPaused() ? 2 : 1),
      playVideo: () => tp.play(),
      pauseVideo: () => tp.pause(),
      seekTo: (t) => { // Twitch ne sait sauter qu'en lecture : on lance, on saute, puis on remet en pause si besoin
        if (!tp.isPaused()) return tp.seek(t);
        tp.play(); setTimeout(() => { tp.seek(t); if (!playback.playing) setTimeout(() => tp.pause(), 400); }, 300);
      },
      destroy: () => { const el = document.getElementById('yt'); if (el) el.innerHTML = ''; },
    };
    applyPlayback();
  });
  tp.addEventListener(Twitch.Player.PLAY, () => { if (yt && Date.now() >= applyingUntil) sendPb(true, tp.getCurrentTime()); });
  tp.addEventListener(Twitch.Player.PAUSE, () => { if (yt && Date.now() >= applyingUntil) sendPb(false, tp.getCurrentTime()); });
  tp.addEventListener(Twitch.Player.ENDED, () => socket.emit('ended', video && video.id));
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
        if (e.data === YT.PlayerState.ENDED) { socket.emit('ended', video && video.id); return; }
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
  if (yt.getPlayerState() === 1 && Math.abs(yt.getCurrentTime() - expected()) > 2.5) applyPlayback(); // 1 = en lecture
}, 1000);

// ---------- Vocal 1 contre 1 ----------
const RTC = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] };
let localStream = null, pc = null, pending = [], remoteAudio = new Audio(), partnerVoice = false;
remoteAudio.autoplay = true;
function makePc() {
  if (pc) return pc;
  pc = new RTCPeerConnection(RTC);
  if (localStream) localStream.getTracks().forEach((t) => pc.addTrack(t, localStream));
  pc.onicecandidate = (e) => e.candidate && socket.emit('signal', { candidate: e.candidate });
  pc.ontrack = (e) => { remoteAudio.srcObject = e.streams[0] || new MediaStream([e.track]); playRemote(); };
  return pc;
}
let soundTapArmed = false;
function playRemote() { // le navigateur peut bloquer le son tant qu'on n'a pas touché la page
  remoteAudio.play().catch(() => {
    if (soundTapArmed) return; soundTapArmed = true;
    showBanner('🔊 Touche l’écran pour entendre ' + (partner ? partner.name : 'l’autre'));
    document.addEventListener('pointerdown', () => { soundTapArmed = false; hideBanner(); remoteAudio.play().catch(() => {}); }, { once: true });
  });
}
function closePc() { if (pc) { try { pc.close(); } catch {} pc = null; } pending = []; }
socket.on('voice-reset', () => { closePc(); remoteAudio.srcObject = null; });
socket.on('voice-call', async () => {
  if (state !== 'matched') return;
  const p = makePc();
  if (!localStream) p.addTransceiver('audio', { direction: 'recvonly' });
  await p.setLocalDescription(await p.createOffer());
  socket.emit('signal', { sdp: p.localDescription });
});
socket.on('signal', async (d) => {
  if (state !== 'matched' || !d) return;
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
  sys(on ? `🔊 ${partner ? partner.name : 'L’autre'} a activé son micro : tu l’entends${localStream ? '.' : micAllowed ? '. Active le tien si tu veux parler aussi.' : '. Appuie sur ton micro si tu veux parler aussi.'}` : `${partner ? partner.name : 'L’autre'} a coupé son micro.`);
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
  if (!localStream) { if (silent) { closePc(); remoteAudio.srcObject = null; } return; }
  if (!silent) socket.emit('voice', false); // le serveur refait la connexion si l'autre parle encore
  else { closePc(); remoteAudio.srcObject = null; }
  localStream.getTracks().forEach((t) => t.stop()); localStream = null;
  $('micBtn').classList.remove('on'); $('micBtn').title = 'Activer mon micro';
}
// Micro sur demande : il faut que l'autre accepte (sauf entre amis)
let micAllowed = false, micPending = false, micNoAt = 0;
function micReset(allowed) { micAllowed = !!allowed; micPending = false; micNoAt = 0; $('micBtn').classList.remove('ask'); $('micBtn').title = 'Activer mon micro'; }
$('micBtn').addEventListener('click', () => {
  remoteAudio.play().catch(() => {}); // débloque le son sur iPhone pendant le clic
  if (localStream) return voiceOff();
  if (state !== 'matched') return;
  if (micAllowed) return voiceOn();
  if (micPending) return showBanner('Demande envoyée : attends sa réponse.', 2500);
  if (Date.now() - micNoAt < 20000) return showBanner('Ta demande vient d’être refusée : attends un peu avant de redemander.', 3000);
  micPending = true; $('micBtn').classList.add('ask'); $('micBtn').title = 'Demande envoyée…';
  socket.emit('mic-request');
  sys(`Demande envoyée à ${partner ? partner.name : 'l’autre'} pour activer ton micro…`);
});
socket.on('mic-request', ({ name }) => {
  if (state !== 'matched') return;
  const d = document.createElement('div'); d.className = 'sys friendAsk micAsk';
  d.innerHTML = `<span>🎙️ ${esc(name)} veut activer son micro</span><div class="row"><button type="button" data-a="1">Accepter</button><button type="button" class="ghost" data-a="0">Refuser</button></div>`;
  d.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    remoteAudio.play().catch(() => {});
    socket.emit('mic-answer', b.dataset.a === '1'); d.querySelector('.row').remove();
    d.querySelector('span').textContent = b.dataset.a === '1' ? `Tu as accepté : ${name} peut parler au micro.` : `Tu as refusé le micro de ${name}.`;
  });
  $('chat').append(d); $('chat').scrollTop = $('chat').scrollHeight;
  fsShow(`${name} veut activer son micro (réponds dans le chat)`, 'sys');
});
socket.on('mic-answer', ({ ok, name }) => {
  micPending = false; $('micBtn').classList.remove('ask'); $('micBtn').title = 'Activer mon micro';
  if (state !== 'matched') return;
  if (ok) { micAllowed = true; sys(`${name} a accepté : ton micro s’active.`); voiceOn(); }
  else { micNoAt = Date.now(); sys(`${name} a refusé que tu actives ton micro.`); }
});
socket.on('mic-cancel', (m) => { micPending = false; $('micBtn').classList.remove('ask'); $('micBtn').title = 'Activer mon micro'; showBanner(m, 3000); });
socket.on('mic-locked', () => { voiceOff(true); micReset(false); showBanner('Demande d’abord à l’autre personne pour activer ton micro.', 3000); });

// ---------- Signaler / bloquer ----------
$('reasons').innerHTML = REASONS.map((r, i) => `<label class="reason"><input type="radio" name="reason" value="${r}" ${i === 0 ? 'checked' : ''}> ${r}</label>`).join('');
$('reportBtn').addEventListener('click', () => { if (state === 'matched') { $('reportTxt').value = ''; $('reportDlg').showModal(); } });
$('reportDlg').addEventListener('close', () => {
  if ($('reportDlg').returnValue !== 'send' || state !== 'matched') return;
  const r = document.querySelector('input[name=reason]:checked');
  socket.emit('report', (r ? r.value : '') + ($('reportTxt').value.trim() ? ' — ' + $('reportTxt').value.trim() : ''));
  if (role === 'host') { state = 'hosting'; voiceOff(true); renderWaiting(); } else startSearch();
});

// ---------- Bandeau ----------
let bannerTimer = null;
function showBanner(t, ms) { $('banner').textContent = t; $('banner').classList.remove('hide'); clearTimeout(bannerTimer); if (ms) bannerTimer = setTimeout(hideBanner, ms); }
function hideBanner() { $('banner').classList.add('hide'); }

// ---------- vybe Premium : abonnement Stripe ----------
let premiumInfo = { enabled: false, price: '' }, premiumUntil = 0, premiumCancelling = false, premiumTrial = false, premiumInterval = 'month', premPlan = 'month', refLink = '';
// Arrivé par un lien de parrainage : on le garde pour le paiement
{ const r = new URLSearchParams(location.search).get('ref'); if (r && /^[\w-]{20,200}$/.test(r)) { store.set('vybe-ref', r); if (!new URLSearchParams(location.search).get('premium')) history.replaceState(null, '', location.pathname); } }
const api = (url, body) => fetch(url, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  .then((r) => r.json().then((j) => (r.ok ? j : Promise.reject(new Error(j.error || 'Erreur')))));
function setPremium(on, st) {
  isPremium = !!on && !!premiumCode;
  store.set('vybe-premium-on', isPremium);
  if (st) { premiumUntil = st.until || 0; premiumCancelling = !!st.cancelling; premiumTrial = !!st.trialing; premiumInterval = st.interval || 'month'; }
  if (!isPremium && profile.color === GOLD) { profile.color = COLORS[0]; save(); renderPhoto(); }
  document.body.classList.toggle('isPremium', isPremium);
  $('premiumBtn').innerHTML = isPremium ? '✦ Premium' : '✦ Passer Premium';
  renderColors(); renderPremium(); renderReactBar(); renderPhoto();
  if (!isPremium) hideRematch();
  if (typeof refreshSeen === 'function' && $('seenBox')) try { refreshSeen(); } catch {}
}
// Premium : bouton « Revoir » après avoir quitté quelqu'un
let rematchTimer = null;
function hideRematch() { $('rematchBtn').classList.add('hide'); clearTimeout(rematchTimer); }
socket.on('can-rematch', ({ name }) => {
  if (!isPremium) return;
  $('rematchName').textContent = name;
  $('rematchBtn').disabled = false;
  $('rematchBtn').classList.remove('hide'); replay($('rematchBtn'), 'viewIn');
  clearTimeout(rematchTimer); rematchTimer = setTimeout(hideRematch, 2 * 60 * 1000);
});
socket.on('matched', hideRematch);
$('rematchBtn').addEventListener('click', () => {
  $('rematchBtn').disabled = true;
  socket.emit('rematch', (res) => {
    if (!res || res.error) { showBanner((res && res.error) || 'Impossible pour le moment.', 4000); $('rematchBtn').disabled = false; return; }
    showBanner(`Invitation envoyée à ${res.name || $('rematchName').textContent} ✦`, 4000);
    if (state === 'home') $('friendMsg').textContent = `Invitation envoyée à ${res.name || $('rematchName').textContent} ✦`;
    hideRematch();
  });
});
function renderPremium() {
  const d = (t) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const price = premPlan === 'year' ? premiumInfo.yearPrice : premiumInfo.price;
  const trial = premiumInfo.trialDays;
  $('planMonth').textContent = premiumInfo.price || '';
  $('planYear').textContent = premiumInfo.yearPrice || '';
  $('planYearM').textContent = premiumInfo.yearMonthly ? `soit ${premiumInfo.yearMonthly}` : '';
  $('planSave').textContent = premiumInfo.yearSave ? `−${premiumInfo.yearSave} %` : '';
  document.querySelectorAll('.premPlan').forEach((b) => b.classList.toggle('on', b.dataset.plan === premPlan));
  $('premPlans').classList.toggle('hide', isPremium || !premiumInfo.enabled);
  $('premPrice').textContent = isPremium || !price ? '' : (trial ? `${trial} jours gratuits, puis ${price}. ` : '') + 'Sans engagement, résiliable à tout moment.' + (store.get('vybe-ref', null) ? ' Invité par un ami ✦' : '');
  $('premPrice').classList.toggle('hide', !$('premPrice').textContent);
  $('premBuy').classList.toggle('hide', isPremium || !premiumInfo.enabled);
  $('premBuy').textContent = trial ? `Essayer ${trial} jours gratuits` : `Passer Premium · ${price}`;
  $('premOff').classList.toggle('hide', premiumInfo.enabled);
  $('premMine').classList.toggle('hide', !isPremium);
  const plan = premiumInterval === 'year' ? 'Formule annuelle' : 'Formule mensuelle';
  $('premState').textContent = !isPremium ? '' : !premiumUntil ? 'Ton Premium est actif.'
    : premiumCancelling ? `${plan} · ton Premium s’arrête le ${d(premiumUntil)}.`
    : premiumTrial ? `${plan} · gratuit jusqu’au ${d(premiumUntil)}, ensuite ${premiumInterval === 'year' ? premiumInfo.yearPrice : premiumInfo.price}.`
    : `${plan} · prochain renouvellement le ${d(premiumUntil)}.`;
  renderFramePick();
  $('refTxt').textContent = `Envoie ce lien : quand un ami s’abonne et paie, tu gagnes ${premiumInfo.refDays || 7} jours de Premium offerts.`;
  $('refLink').value = refLink || 'Chargement…';
  if (isPremium && !refLink) loadRefLink();
  $('premCode').value = premiumCode || '';
  $('premRestore').classList.toggle('hide', isPremium);
}
function renderFramePick() {
  const me = { name: profile.name || '?', color: profile.color, photo: profile.photo };
  const cur = isPremium ? profile.frame || null : null;
  $('pfPick').innerHTML = [{ id: null, name: 'Aucun' }, ...FRAMES].map((f) =>
    `<button type="button" class="pfOpt${cur === f.id ? ' on' : ''}${!isPremium && f.id ? ' locked' : ''}" data-f="${f.id || ''}" title="${f.name}">${avatar({ ...me, frame: f.id }, 'big')}<small>${f.name}</small></button>`).join('');
}
$('pfPick').addEventListener('click', (e) => {
  const b = e.target.closest('[data-f]'); if (!b) return;
  if (!isPremium) { premiumMsg(b.dataset.f ? 'Les contours sont réservés aux Premium ✦' : ''); return; }
  profile.frame = b.dataset.f || null; save(); renderFramePick(); renderPhoto();
  premiumMsg(profile.frame ? 'Contour choisi ✦ Il s’affichera à ta prochaine rencontre.' : 'Contour retiré.', true);
  if (ready && state === 'home') hello();
});
let refLoading = false;
async function loadRefLink() {
  if (refLoading || !premiumCode) return; refLoading = true;
  try { refLink = (await api('/api/premium/ref', { code: premiumCode })).link; $('refLink').value = refLink; } catch { $('refLink').value = 'Indisponible pour le moment'; }
  refLoading = false;
}
$('refCopy').addEventListener('click', async () => {
  if (!refLink) return;
  try { await navigator.clipboard.writeText(refLink); premiumMsg('Lien de parrainage copié 🎁', true); } catch { $('refLink').select(); }
  if (navigator.share) navigator.share({ title: 'vybe', text: 'Viens regarder YouTube avec moi sur vybe ✦', url: refLink }).catch(() => {});
});
document.querySelectorAll('.premPlan').forEach((b) => b.addEventListener('click', () => { premPlan = b.dataset.plan; renderPremium(); }));
function premiumMsg(t, ok) { $('premMsg').textContent = t || ''; $('premMsg').classList.toggle('ok', !!ok); }
async function refreshPremium() {
  if (!premiumCode) return setPremium(false);
  try { const st = await api('/api/premium/status', { code: premiumCode }); setPremium(st.premium, st); } catch {}
}
$('premiumBtn').addEventListener('click', () => { premiumMsg(''); renderPremium(); $('premiumDlg').showModal(); refreshPremium(); });
$('premClose').addEventListener('click', () => $('premiumDlg').close());
$('premBuy').addEventListener('click', async () => {
  $('premBuy').disabled = true; premiumMsg('Ouverture du paiement sécurisé…', true);
  try { const { url } = await api('/api/premium/checkout', { cid: profile.cid, plan: premPlan, ref: store.get('vybe-ref', null) }); location.href = url; }
  catch (e) { premiumMsg(e.message); $('premBuy').disabled = false; }
});
$('premManage').addEventListener('click', async () => {
  premiumMsg('Ouverture…', true);
  try { const { url } = await api('/api/premium/portal', { code: premiumCode }); location.href = url; } catch (e) { premiumMsg(e.message); }
});
$('premCopy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(premiumCode); premiumMsg('Code copié. Garde-le pour toi : il donne accès à ton Premium.', true); }
  catch { $('premCode').select(); premiumMsg('Sélectionne le code et copie-le.'); }
});
$('premRestore').addEventListener('submit', async (e) => {
  e.preventDefault();
  const code = $('premRestoreCode').value.trim();
  if (!code) return;
  try {
    const st = await api('/api/premium/status', { code });
    if (!st.premium) return premiumMsg('Ce code ne correspond à aucun abonnement actif.');
    premiumCode = code; store.set('vybe-premium-code', code); setPremium(true, st);
    $('premRestoreCode').value = ''; premiumMsg('Premium activé sur cet appareil ✦', true);
    if (ready && state === 'home') hello();
  } catch (err) { premiumMsg(err.message); }
});
// Retour depuis la page de paiement Stripe
(async () => {
  try { premiumInfo = await api('/api/premium/info'); } catch {}
  const q = new URLSearchParams(location.search).get('premium');
  if (q) history.replaceState(null, '', location.pathname);
  if (q && q.startsWith('cs_')) {
    $('premiumDlg').showModal(); premiumMsg('Validation du paiement…', true);
    try {
      const st = await api('/api/premium/claim', { session: q });
      premiumCode = st.code; store.set('vybe-premium-code', st.code); store.set('vybe-ref', null); setPremium(st.premium, st);
      premiumMsg(st.premium ? 'Merci ! Ton Premium est actif ✦' : 'Paiement reçu, activation en cours… recharge la page dans une minute.', st.premium);
      if (ready && state === 'home') hello();
    } catch (e) { premiumMsg(e.message); }
  } else if (q === 'annule') { $('premiumDlg').showModal(); premiumMsg('Paiement annulé, rien n’a été débité.'); }
  if (premiumCode) refreshPremium(); else setPremium(false);
})();

renderStatus();
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
