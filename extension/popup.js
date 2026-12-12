chrome.storage.local.get('link', (o) => {
  const s = document.getElementById('s');
  if (o.link) { s.className = 'ok'; s.textContent = `Relié au salon ${o.link.code} (${o.link.name}).`; }
  else s.textContent = 'Pas encore relié : ouvre Salon Ciné et entre dans un salon.';
});
