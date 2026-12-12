// Netflix plante si on change directement la position de la vidéo : on passe par son lecteur.
window.addEventListener('message', (e) => {
  if (e.source !== window || !e.data || typeof e.data.scSeek !== 'number') return;
  try {
    const vp = window.netflix.appContext.state.playerApp.getAPI().videoPlayer;
    const p = vp.getVideoPlayerBySessionId(vp.getAllPlayerSessionIds()[0]);
    p.seek(Math.max(0, Math.round(e.data.scSeek)));
  } catch {}
});
