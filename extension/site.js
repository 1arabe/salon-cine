// Relie l'extension au salon ouvert sur le site Salon Ciné (aucun réglage à faire).
document.documentElement.dataset.scExt = '1';
let last = '';
setInterval(() => {
  if (new URLSearchParams(location.search).get('embed') === '1') return; // déjà dans le panneau
  const code = new URLSearchParams(location.search).get('salon');
  let p = null, sess = null;
  try { p = JSON.parse(localStorage.getItem('sc-profile')); } catch {}
  try { sess = JSON.parse(sessionStorage.getItem('sc-session')); } catch {}
  const inRoom = !!document.querySelector('#room:not(.hide)');
  if (!inRoom || !code || !p || !p.cid) return; // on garde le dernier salon
  const link = {
    server: location.origin, code: code.toUpperCase(), cid: p.cid, name: p.name, color: p.color || '',
    password: sess && sess.code === code.toUpperCase() ? sess.password || '' : '',
  };
  const key = JSON.stringify(link);
  if (key !== last) { last = key; chrome.storage.local.set({ link }); }
}, 1500);
