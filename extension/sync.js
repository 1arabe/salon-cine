// Salon Ciné : synchronise la vidéo de cette page (Netflix, Disney+…) avec le salon.
(() => {
  if (window.__scSync) return;
  window.__scSync = true;
  const NF = location.hostname.endsWith('netflix.com');
  let ws = null, link = null, ackId = 0, connected = false, offset = 0;
  let state = null, video = null, applyingUntil = 0, cdTimer = null;
  const acks = {};
  const now = () => Date.now() + offset;

  // ---- Petit badge d'état ----
  let badge = null, badgeTimer = null;
  function setBadge(text, stay) {
    if (!video) return;
    if (!badge) {
      badge = document.createElement('div');
      badge.style.cssText = 'position:fixed;top:14px;left:14px;z-index:2147483647;background:#110c12;color:#f6eef3;border:2px solid #ff5a3c;border-radius:12px;padding:8px 12px;font:600 14px/1.3 system-ui,sans-serif;pointer-events:none;box-shadow:0 4px 18px rgba(0,0,0,.5);transition:opacity .3s';
      (document.body || document.documentElement).appendChild(badge);
    }
    badge.textContent = text; badge.style.opacity = '1';
    clearTimeout(badgeTimer);
    if (!stay) badgeTimer = setTimeout(() => (badge.style.opacity = '0'), 4000);
  }

  // ---- Panneau du salon à droite de la vidéo (chat, vocal, membres) ----
  let panel = null, panelStyle = null, panelTab = null, panelOpen = true;
  const W = 360;
  function wantPanel() {
    if (window.top !== window || !link || !document.body) return false;
    if (/(^|\.)amazon\./.test(location.hostname) && !/\/gp\/video|\/Amazon-Video/i.test(location.pathname)) return false;
    return true;
  }
  function panelUrl() {
    const q = new URLSearchParams({ salon: link.code, cid: link.cid, name: link.name || 'Invité', color: link.color || '', pass: link.password || '', embed: '1' });
    return chrome.runtime.getURL('panel.html') + '#' + encodeURIComponent(link.server + '/?' + q);
  }
  function layout() {
    panelStyle.textContent = panelOpen
      ? `body{transform:translateZ(0)!important;width:calc(100vw - ${W}px)!important;height:100vh!important;overflow:hidden!important}`
      : '';
    panel.style.transform = panelOpen ? 'none' : `translateX(${W}px)`;
    panelTab.textContent = panelOpen ? '›' : '‹';
    panelTab.title = panelOpen ? 'Cacher le salon' : 'Afficher le salon';
    window.dispatchEvent(new Event('resize'));
  }
  function injectPanel() {
    if (!wantPanel()) return;
    if (panel) {
      const url = panelUrl();
      if (panel.dataset.url !== url) { panel.dataset.url = url; panel.querySelector('iframe').src = url; }
      return;
    }
    panelStyle = document.createElement('style');
    document.documentElement.appendChild(panelStyle);
    panel = document.createElement('div');
    panel.dataset.url = panelUrl();
    panel.style.cssText = `position:fixed;top:0;right:0;width:${W}px;height:100vh;z-index:2147483646;background:#0b0a10;border-left:1px solid #262232;transition:transform .2s`;
    const f = document.createElement('iframe');
    f.src = panel.dataset.url; f.allow = 'microphone; autoplay; clipboard-write';
    f.style.cssText = 'width:100%;height:100%;border:0;display:block';
    panelTab = document.createElement('button');
    panelTab.style.cssText = 'position:absolute;left:-30px;top:50%;transform:translateY(-50%);width:30px;height:64px;border:1px solid #262232;border-right:0;border-radius:12px 0 0 12px;background:#15131d;color:#ecebf2;font:700 18px system-ui;cursor:pointer;padding:0';
    panelTab.onclick = () => { panelOpen = !panelOpen; layout(); };
    panel.append(f, panelTab);
    document.documentElement.appendChild(panel);
    layout();
  }
  // ---- Client socket.io minimal (WebSocket) ----
  function emit(ev, data, cb) {
    if (!ws || ws.readyState !== 1) return;
    if (cb) { const id = ++ackId; acks[id] = cb; ws.send('42' + id + JSON.stringify([ev, data])); }
    else ws.send('42' + JSON.stringify([ev, data]));
  }
  function connect() {
    if (!link || ws) return;
    const u = new URL(link.server);
    ws = new WebSocket((u.protocol === 'https:' ? 'wss://' : 'ws://') + u.host + '/socket.io/?EIO=4&transport=websocket');
    ws.onmessage = (e) => {
      const m = e.data;
      if (typeof m !== 'string') return;
      if (m[0] === '0') return ws.send('40');
      if (m === '2') return ws.send('3');
      if (m.startsWith('40')) return onConnect();
      if (m.startsWith('43')) {
        const i = m.indexOf('['), id = +m.slice(2, i);
        if (acks[id]) { acks[id](...JSON.parse(m.slice(i))); delete acks[id]; }
        return;
      }
      if (m.startsWith('42')) { try { const [ev, data] = JSON.parse(m.slice(m.indexOf('['))); onEvent(ev, data); } catch {} }
    };
    ws.onclose = () => { ws = null; connected = false; if (link) { setBadge('Salon Ciné : reconnexion…'); setTimeout(connect, 3000); } };
  }
  function disconnect() { if (ws) { ws.onclose = null; ws.close(); } ws = null; connected = false; }

  function onConnect() {
    const t0 = Date.now();
    emit('time', 0, (srv) => { offset = srv - (t0 + Date.now()) / 2; });
    emit('player-join', { code: link.code, cid: link.cid }, (r) => {
      if (!r || !r.ok) return setBadge('Salon Ciné : ' + (r ? r.error : 'erreur de connexion'), true);
      connected = true;
      state = r.playback;
      setBadge('Salon Ciné : synchronisé avec le salon ' + link.code + ' ✓');
      apply();
    });
  }

  // ---- Contrôle de la vidéo ----
  function findVideo() {
    let best = null;
    for (const v of document.querySelectorAll('video')) {
      if (v.readyState > 0 && (!best || v.videoWidth * v.videoHeight > best.videoWidth * best.videoHeight)) best = v;
    }
    return best;
  }
  const expected = () => (state.playing ? Math.max(0, state.t + (now() - state.at) / 1000) : state.t);
  function seek(t) { if (NF) window.postMessage({ scSeek: t * 1000 }, '*'); else video.currentTime = t; }
  function apply() {
    if (!video || !state || !connected) return;
    applyingUntil = Date.now() + 1500;
    const t = expected(), go = state.playing && now() >= state.at - 300;
    if (Math.abs(video.currentTime - t) > 1.5) seek(t);
    if (go && video.paused) video.play().catch(() => setBadge('Salon Ciné : appuie sur lecture pour suivre le salon'));
    if (!go && !video.paused) video.pause();
  }
  function report() {
    if (!connected || Date.now() < applyingUntil || !state) return;
    const playing = !video.paused, t = video.currentTime;
    if (state.playing === playing && Math.abs(expected() - t) < 2) return;
    state = { playing, t, at: now() };
    emit('player-playback', { playing, t });
  }
  function attach(v) {
    if (video === v) return;
    video = v;
    ['play', 'pause', 'seeked'].forEach((ev) => v.addEventListener(ev, report));
    if (!link) setBadge('Salon Ciné : ouvre ton salon sur le site pour synchroniser', true);
    connect();
    apply();
  }

  function onEvent(ev, d) {
    if (ev === 'playback') {
      state = { playing: d.playing, t: d.t, at: d.at };
      apply();
      if (d.refused) setBadge("Salon Ciné : seul l'hôte contrôle la lecture");
      else if (d.by) setBadge(`Salon Ciné : ${d.by} a mis ${d.playing ? 'lecture' : 'pause'}`);
    } else if (ev === 'countdown') {
      state = { playing: true, t: d.t, at: d.startAt };
      if (video) { applyingUntil = Date.now() + 1e7; video.pause(); seek(d.t); }
      clearTimeout(cdTimer);
      const wait = Math.max(0, d.startAt - now());
      setBadge(`Salon Ciné : départ dans ${Math.round(wait / 1000)} s…`);
      cdTimer = setTimeout(() => { applyingUntil = 0; apply(); setBadge('Salon Ciné : c’est parti !'); }, wait + 100);
    } else if (ev === 'current') {
      state = d.playback;
    }
  }

  setInterval(() => {
    const v = findVideo();
    if (v) attach(v);
    // Petite correction si quelqu'un a pris du retard
    if (video && connected && state && Date.now() > applyingUntil && state.playing && now() >= state.at + 1000 &&
        (video.paused || Math.abs(video.currentTime - expected()) > 3)) apply();
  }, 1000);

  chrome.storage.local.get('link', (o) => { link = o.link || null; if (video) connect(); injectPanel(); });
  setInterval(injectPanel, 2000);
  chrome.storage.onChanged.addListener((c) => {
    if (!c.link) return;
    link = c.link.newValue || null;
    disconnect();
    injectPanel();
    if (link && video) connect();
  });
})();
