const PROD = true; 

const SERVER_HTTP = PROD
  ? "https://popparty-server-production.up.railway.app"
  : "http://localhost:3000";

  
const createBtn = document.getElementById('createBtn');
const joinBtn = document.getElementById('joinBtn');
const leaveBtn = document.getElementById('leaveBtn');
const joinInput = document.getElementById('joinInput');
const roomPanel = document.getElementById('roomPanel');
const roomIdSpan = document.getElementById('roomId');
const nameInput = document.getElementById('name');
const chatPanel = document.getElementById('chatPanel');
const chatLog = document.getElementById('chatLog');
const chatInput = document.getElementById('chatInput');
const sendChat = document.getElementById('sendChat');



function appendChat(msg) {
  const el = document.createElement('div');
  el.className = "chat-line";
  el.textContent = `${msg.displayName}: ${msg.text}`;
  
  chatLog.appendChild(el);
  chatLog.scrollTop = chatLog.scrollHeight;
}



chrome.storage.local.get(["watchroom", "chatHistory"], (s) => {
    const room = s.watchroom?.roomId;
    if (!room) return;

    const history = s.chatHistory?.[room] || [];

    for (const msg of history) appendChat(msg);
});



chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === "incoming-chat") {
        appendChat(msg.payload);
    }
});



function setRoomUI(roomId) {
  if (roomId) {
    roomPanel.style.display = 'block';
    roomIdSpan.textContent = roomId;
    chatPanel.style.display = 'block';
  } else {
    roomPanel.style.display = 'none';
    roomIdSpan.textContent = '';
    chatPanel.style.display = 'none';
  }
}



createBtn.addEventListener('click', async () => {
  const resp = await fetch(SERVER_HTTP + '/room', { method: 'POST' });
  const data = await resp.json();
  const roomId = data.roomId;
  const displayName = nameInput.value || 'Anon';

  chrome.runtime.sendMessage({ type: 'setRoom', roomId, displayName }, () => {
    setRoomUI(roomId);
    chatLog.innerHTML = ""; 
  });
});



joinBtn.addEventListener('click', async () => {
  const id = joinInput.value.trim();
  if (!id) return;

  const displayName = nameInput.value || 'Anon';

  const resp = await fetch(SERVER_HTTP + '/room/' + id);
  if (!resp.ok) {
    alert('Room introuvable');
    return;
  }

  chrome.runtime.sendMessage({ type: 'setRoom', roomId: id, displayName }, () => {
    setRoomUI(id);
    chatLog.innerHTML = "";
  });
});



leaveBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'clearRoom' }, () => {
    setRoomUI(null);
    chatLog.innerHTML = "";
  });
});



sendChat.addEventListener('click', () => {
  const txt = chatInput.value.trim();
  if (!txt) return;

  chrome.storage.local.get(["watchroom", "chatHistory"], (s) => {
    const room = s.watchroom?.roomId;
    const displayName = s.watchroom?.displayName || "Me";
    if (!room) return;

    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      chrome.tabs.sendMessage(
        tabs[0].id, 
        { type: 'chat', text: txt }, 
        (resp) => {
          if (resp && resp.ok) {

            const hist = s.chatHistory || {};
            if (!hist[room]) hist[room] = [];

            const entry = { displayName, text: txt, ts: Date.now() };
            hist[room].push(entry);

            chrome.storage.local.set({ chatHistory: hist });

            appendChat({ displayName, text: txt });
            chatInput.value = '';
          } 
          else {
            alert('Impossible d\'envoyer (pas connecté)');
          }
        }
      );
    });
  });
});



document.querySelectorAll('.emoteBtn').forEach(b => {
  b.addEventListener('click', () => {
    const emote = b.textContent;

    chrome.storage.local.get("watchroom", (s) => {
      const displayName = s.watchroom?.displayName || "Me";

      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        chrome.tabs.sendMessage(
          tabs[0].id, 
          { type: 'emote', emote, displayName }, 
          (resp) => {
            if (!resp || !resp.ok) alert('Impossible d\'envoyer (pas connecté)');
          }
        );
      });
    });
  });
});




chrome.storage.local.get('watchroom', (s) => {
  const r = s.watchroom?.roomId;
  const n = s.watchroom?.displayName;

  if (r) setRoomUI(r);
  if (n) nameInput.value = n;
});
