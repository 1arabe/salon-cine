// Affiche le salon (site Salon Ciné en mode panneau) à côté de la vidéo.
const u = decodeURIComponent(location.hash.slice(1));
if (/^https?:\/\//.test(u)) document.getElementById('f').src = u;
