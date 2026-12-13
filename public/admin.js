// Portail admin vybe
{
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
try { document.documentElement.dataset.theme = JSON.parse(localStorage.getItem('vybe-theme')) || 'dark'; } catch {}

let token = sessionStorage.getItem('vybe-admin') || '';
let timer = null;

async function api(path, body) {
  const r = await fetch('/admin/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== 'login') { logout('Session expirée, reconnecte-toi.'); throw new Error('401'); }
  if (!r.ok) throw new Error(data.error || 'Erreur ' + r.status);
  return data;
}

// ---------- Connexion ----------
$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('loginErr').textContent = '';
  try {
    const { token: t } = await api('login', { password: $('pw').value });
    token = t; sessionStorage.setItem('vybe-admin', t); $('pw').value = '';
    showDash();
  } catch (err) { $('loginErr').textContent = err.message; }
});
function logout(msg) {
  token = ''; sessionStorage.removeItem('vybe-admin'); clearInterval(timer);
  $('dash').classList.add('hide'); $('login').classList.remove('hide');
  $('loginErr').textContent = msg || '';
}
$('logout').addEventListener('click', () => logout());
function showDash() {
  $('login').classList.add('hide'); $('dash').classList.remove('hide');
  refresh(); clearInterval(timer); timer = setInterval(refresh, 4000);
}

// ---------- Affichage ----------
const ago = (t) => { const s = Math.round((Date.now() - t) / 1000); return s < 60 ? `il y a ${s} s` : s < 3600 ? `il y a ${Math.round(s / 60)} min` : `il y a ${Math.round(s / 3600)} h`; };
const until = (t) => { const m = Math.round((t - Date.now()) / 60000); return m < 60 ? `encore ${m} min` : m < 2880 ? `encore ${Math.round(m / 60)} h` : `encore ${Math.round(m / 1440)} j`; };
const person = (p, label, cls = '') => p ? `<span class="dot2" style="background:${esc(p.color)}"></span><span class="uname">${esc(p.name)}</span><span class="cid">#${esc(p.short)}</span>${label ? `<span class="tag2 ${cls}">${label}</span>` : ''}` : '';
const userActs = (p) => p ? `<button type="button" class="ghost" data-act="kick" data-sid="${esc(p.sid)}" data-name="${esc(p.name)}">Déconnecter</button><button type="button" class="danger" data-act="ban" data-sid="${esc(p.sid)}" data-cid="${esc(p.cid)}" data-name="${esc(p.name)}">Exclure</button>` : '';

async function refresh() {
  let s;
  try { s = await api('state'); } catch { return; }
  const duo = s.rooms.filter((r) => r.guests.length).length;
  $('sOnline').textContent = s.online;
  $('sRooms').textContent = s.rooms.filter((r) => r.host).length;
  $('sDuo').textContent = duo;
  $('sWaiting').textContent = s.waiting.length;
  $('sBans').textContent = s.bans.length;
  $('roomsCount').textContent = s.rooms.length ? `(${s.rooms.length})` : '';
  $('updated').textContent = 'Mis à jour ' + new Date().toLocaleTimeString('fr-FR');

  $('rooms').innerHTML = s.rooms.length ? s.rooms.map((r) => `
    <div class="item">
      <div class="line">${r.host ? person(r.host, 'hôte') : '<span class="tag2">salon entre amis</span>'}</div>
      ${r.guests.map((g) => `<div class="line">${person(g, 'visiteur', 'vis')}</div>`).join('') || '<small>En attente d’un visiteur…</small>'}
      <small>${r.video ? `▶ ${esc(r.video.title)}${r.video.src && r.video.src.startsWith('tw') ? ' (Twitch)' : ''}` : 'Pas de vidéo'}${r.queue ? ` · ${r.queue} dans la file` : ''} · ${ago(r.since)}</small>
      <div class="acts">
        <button type="button" class="danger" data-act="close" data-room="${esc(r.id)}">Fermer le salon</button>
        ${r.host ? userActs(r.host) : ''}${r.guests.map(userActs).join('')}
      </div>
    </div>`).join('') : '<div class="empty2">Aucun salon pour le moment.</div>';

  $('waiting').innerHTML = s.waiting.length ? s.waiting.map((w) => `
    <div class="item"><div class="line">${person(w)}</div><div class="acts">${userActs(w)}</div></div>`).join('') : '<div class="empty2">Personne n’attend.</div>';

  $('reports').innerHTML = s.reports.length ? s.reports.map((r) => `
    <div class="item">
      <div class="line"><span class="uname">${esc(r.target)}</span><span class="cid">#${esc(String(r.targetId).slice(0, 6))}</span><span class="tag2">${r.count} signalement${r.count > 1 ? 's' : ''}</span></div>
      <small>« ${esc(r.reason)} » · par ${esc(r.by)} · ${ago(r.at)}</small>
      <div class="acts"><button type="button" class="danger" data-act="ban" data-cid="${esc(r.targetId)}" data-name="${esc(r.target)}">Exclure</button></div>
    </div>`).join('') : '<div class="empty2">Aucun signalement depuis le dernier redémarrage du serveur.</div>';

  $('bans').innerHTML = s.bans.length ? s.bans.map((b) => `
    <div class="item">
      <div class="line"><span class="uname">${esc(b.name || '?')}</span><span class="cid">#${esc(b.short)}</span></div>
      <small>${esc(b.reason || '')} · ${until(b.until)}</small>
      <div class="acts"><button type="button" class="ghost" data-act="unban" data-cid="${esc(b.cid)}">Lever l’exclusion</button></div>
    </div>`).join('') : '<div class="empty2">Aucune exclusion en cours.</div>';
}

// ---------- Actions ----------
let banTarget = null;
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const { act, sid, cid, name, room } = b.dataset;
  try {
    if (act === 'kick') { if (!confirm(`Déconnecter ${name} ?`)) return; await api('action', { type: 'kick', sid }); }
    if (act === 'close') { if (!confirm('Fermer ce salon ? Les personnes dedans reviendront à l’accueil.')) return; await api('action', { type: 'close', room }); }
    if (act === 'unban') { await api('action', { type: 'unban', cid }); }
    if (act === 'ban') { banTarget = { sid, cid, name }; $('banName').textContent = name; $('banReason').value = ''; $('banDlg').showModal(); return; }
    refresh();
  } catch (err) { if (err.message !== '401') alert(err.message); }
});
$('banDlg').addEventListener('close', async () => {
  if ($('banDlg').returnValue !== 'ok' || !banTarget) return;
  try { await api('action', { type: 'ban', ...banTarget, minutes: Number($('banDur').value), reason: $('banReason').value }); refresh(); }
  catch (err) { if (err.message !== '401') alert(err.message); }
  banTarget = null;
});
$('annForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = $('annText').value.trim(); if (!text) return;
  if (!confirm(`Envoyer cette annonce à toutes les personnes connectées ?\n\n« ${text} »`)) return;
  try { await api('action', { type: 'announce', text }); $('annText').value = ''; $('annMsg').textContent = 'Annonce envoyée ✓'; setTimeout(() => ($('annMsg').textContent = ''), 3000); }
  catch (err) { if (err.message !== '401') $('annMsg').textContent = err.message; }
});

if (token) showDash();
}
