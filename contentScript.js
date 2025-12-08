const PROD = true;  

const SERVER_WS = PROD
  ? "wss://popparty-server-production.up.railway.app/ws"
  : "ws://localhost:3000/ws";

let ws = null;
let roomId = null;
let displayName = 'Anon';
let attachedMedia = null;
let suppressEmit = false;
let reconnectTimeout = null;


function log(...args) { console.debug('[watchroom]', ...args); }


function findMedia() {
  const m = document.querySelector('video, audio');
  return m;
}

function attachMedia(element) {
  if (!element) return;
  if (attachedMedia === element) return;
  detachMedia();
  attachedMedia = element;

  
  element.addEventListener('play', onPlay);
  element.addEventListener('pause', onPause);
  element.addEventListener('seeked', onSeeked);
  element.addEventListener('ratechange', onRateChange);

  
  log('attached to media', element);
}

function detachMedia() {
  if (!attachedMedia) return;
  attachedMedia.removeEventListener('play', onPlay);
  attachedMedia.removeEventListener('pause', onPause);
  attachedMedia.removeEventListener('seeked', onSeeked);
  attachedMedia.removeEventListener('ratechange', onRateChange);
  attachedMedia = null;
}

function onPlay() {
  if (suppressEmit) return;
  emitSync({ action: 'play', time: attachedMedia.currentTime, rate: attachedMedia.playbackRate, paused: false });
}

function onPause() {
  if (suppressEmit) return;
  emitSync({ action: 'pause', time: attachedMedia.currentTime, rate: attachedMedia.playbackRate, paused: true });
}

function onSeeked() {
  if (suppressEmit) return;
  emitSync({ action: 'seek', time: attachedMedia.currentTime, rate: attachedMedia.playbackRate, paused: attachedMedia.paused });
}

function onRateChange() {
  if (suppressEmit) return;
  emitSync({ action: 'ratechange', time: attachedMedia.currentTime, rate: attachedMedia.playbackRate, paused: attachedMedia.paused });
}

function emitSync(payload) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify({ type: 'sync', roomId, payload }));
}

function applyRemoteSync(payload) {
  if (!attachedMedia) {
    if (payload.action === 'navigate' && payload.url) {
      if (location.href !== payload.url) {
        suppressEmit = true;
        location.href = payload.url;
      }
    }
    return;
  }

  suppressEmit = true;

  try {
    if (payload.action === 'navigate' && payload.url) {
      if (location.href !== payload.url) {
        location.href = payload.url;
        return;
      }
    }

    if (payload.action === 'source' && payload.src) {
      if (attachedMedia.currentSrc !== payload.src) {
        attachedMedia.src = payload.src;
        attachedMedia.load();
      }
    }

    if (typeof payload.time === 'number') {
      const local = attachedMedia.currentTime;
      if (Math.abs(local - payload.time) > 0.6) {
        attachedMedia.currentTime = payload.time;
      }
    }

    if (payload.action === 'play') {
      attachedMedia.play().catch(() => {});
    }
    else if (payload.action === 'pause') {
      attachedMedia.pause();
    }

    if (payload.action === 'ratechange' && payload.rate) {
      attachedMedia.playbackRate = payload.rate;
    }
  }
  finally {
    setTimeout(() => { suppressEmit = false; }, 200);
  }
}



function connectWs() {
  if (!roomId) return;
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;

  try {
    ws = new WebSocket(SERVER_WS);
  } catch (e) {
    console.error('ws connect error', e);
    scheduleReconnect();
    return;
  }

  ws.addEventListener('open', () => {
    log('ws open, joining', roomId);
    chrome.storage.local.get('watchroom', (s) => {
        if (s.watchroom) {
            roomId = s.watchroom.roomId;
            displayName = s.watchroom.displayName || displayName;
        }

      ws.send(JSON.stringify({ type: 'join', roomId, payload: { displayName } }));
    });
  });

  ws.addEventListener('message', (evt) => {
    let msg;
    try { msg = JSON.parse(evt.data); } catch (e) { return; }
    const { type, payload } = msg;

    if (type === 'sync') {
        applyRemoteSync(payload);
    }
    else if (type === 'stateResponse') {
        applyRemoteSync(payload);
    }
    else if (type === 'chat') {
        console.log('[watchroom chat recv]', payload);

        chrome.storage.local.get('chatHistory', (s) => {
            const hist = s.chatHistory || {};
            if (!hist[roomId]) hist[roomId] = [];
            hist[roomId].push(payload);

            chrome.storage.local.set({ chatHistory: hist });
        });

        try {
            chrome.runtime.sendMessage({ type: 'incoming-chat', payload });
        } catch (e) {
            console.warn('could not forward chat', e);
        }

        showInPageChat(payload);
    }

    else if (type === 'emote') {
        showEmote(payload.emote);

        try { chrome.runtime.sendMessage({ type: 'incoming-emote', payload }); } catch (e) {}
    }
  });

  function showInPageChat(payload) {
    if (!payload || !payload.text) return;
    const el = document.createElement('div');
    el.textContent = `${payload.displayName || 'Anon'}: ${payload.text}`;
    Object.assign(el.style, {
        position: 'fixed',
        right: '10px',
        bottom: (10 + Math.random()*120) + 'px',
        background: 'rgba(0,0,0,0.7)',
        color: '#fff',
        padding: '6px 10px',
        borderRadius: '8px',
        zIndex: 2147483647,
        fontSize: '13px',
        pointerEvents: 'none'
    });
    document.documentElement.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.remove(); }, 4500);
  }



  ws.addEventListener('close', () => {
    log('ws closed');
    scheduleReconnect();
  });

  ws.addEventListener('error', (e) => {
    console.error('ws error', e);
    scheduleReconnect();
  });
}

function scheduleReconnect() {
  if (reconnectTimeout) return;
  reconnectTimeout = setTimeout(() => {
    reconnectTimeout = null;
    if (roomId) {
        disconnectWs();
        connectWs();
    }
  }, 2000);
}

function disconnectWs() {
  if (ws) {
    try {
      ws.send(JSON.stringify({ type: 'leave', roomId }));
    } catch (e) {}
    ws.close();
    ws = null;
  }
}


function showEmote(emote) {
  const d = document.createElement('div');
  d.textContent = emote;
  Object.assign(d.style, {
    position: 'fixed',
    bottom: (10 + Math.random()*80) + 'px',
    left: (10 + Math.random()*80) + '%',
    fontSize: '40px',
    zIndex: 2147483647,
    pointerEvents: 'none',
    transform: 'translateY(30px)',
    opacity: '0',
    transition: 'opacity 200ms, transform 600ms'
  });
  document.documentElement.appendChild(d);
  requestAnimationFrame(() => {
    d.style.opacity = '1';
    d.style.transform = 'translateY(0)';
  });
  setTimeout(() => { d.style.opacity = '0'; d.style.transform = 'translateY(-40px)'; }, 1400);
  setTimeout(() => d.remove(), 2000);
}


const mo = new MutationObserver(() => {
  const m = findMedia();
  if (m && m !== attachedMedia) attachMedia(m);
});
mo.observe(document, { childList: true, subtree: true });


setTimeout(() => {
  const m = findMedia();
  if (m) attachMedia(m);
}, 1000);


chrome.storage.local.get('watchroom', (s) => {
  if (s.watchroom && s.watchroom.roomId) {
    roomId = s.watchroom.roomId;
    displayName = s.watchroom.displayName || displayName;
    connectWs();
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.watchroom) {
    const newv = changes.watchroom.newValue || { roomId: null };
    if (newv.roomId !== roomId) {
      roomId = newv.roomId;
      displayName = newv.displayName || displayName;
      if (roomId) connectWs(); else disconnectWs();
    }
  }
});


chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === 'chat' && ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'chat', roomId, payload: { displayName, text: msg.text, ts: Date.now() } }));
    sendResponse({ ok: true });
  } else if (msg?.type === 'emote' && ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'emote', roomId, payload: { displayName, emote: msg.emote, ts: Date.now() } }));
    sendResponse({ ok: true });
  } else {
    sendResponse({ ok: false, reason: 'no-ws' });
  }
  return true;
});


const videoObserver = new MutationObserver((mutList) => {
  if (!attachedMedia) return;

  for (const m of mutList) {
    if (m.type === "attributes" && m.attributeName === "src") {
      if (!suppressEmit) {
        emitSync({ 
          action: 'source', 
          src: attachedMedia.currentSrc 
        });
      }
    }
  }
});

function attachMedia(element) {
  if (!element) return;
  if (attachedMedia === element) return;

  detachMedia();
  attachedMedia = element;

  element.addEventListener('play', onPlay);
  element.addEventListener('pause', onPause);
  element.addEventListener('seeked', onSeeked);
  element.addEventListener('ratechange', onRateChange);

  
  videoObserver.observe(element, { attributes: true, attributeFilter: ['src'] });

  log('attached to media', element);
}

function detachMedia() {
  if (!attachedMedia) return;

  attachedMedia.removeEventListener('play', onPlay);
  attachedMedia.removeEventListener('pause', onPause);
  attachedMedia.removeEventListener('seeked', onSeeked);
  attachedMedia.removeEventListener('ratechange', onRateChange);

  videoObserver.disconnect();
  attachedMedia = null;
}

let lastUrl = location.href;

setInterval(() => {
  if (location.href !== lastUrl) {
    const oldUrl = lastUrl;
    lastUrl = location.href;

    
    if (roomId && !suppressEmit) {
      emitSync({
        action: 'navigate',
        url: location.href
      });
    }

    
  }
}, 500);