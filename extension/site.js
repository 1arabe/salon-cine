// Relie l'extension au salon ouvert sur le site Salon Ciné (aucun réglage à faire).
document.documentElement.dataset.scExt = '1';
let last = '';
setInterval(() => {
  const code = new URLSearchParams(location.search).get('salon');
  let p = null;
  try { p = JSON.parse(localStorage.getItem('sc-profile')); } catch {}
  const inRoom = !!document.querySelector('#room:not(.hide)');
  const link = inRoom && code && p && p.cid ? { server: location.origin, code: code.toUpperCase(), cid: p.cid, name: p.name } : null;
  const key = JSON.stringify(link);
  if (key !== last) { last = key; chrome.storage.local.set({ link }); }
}, 1500);
