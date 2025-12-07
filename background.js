chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set({ watchroom: { roomId: null, displayName: null } });
});


chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === 'setRoom') {
    chrome.storage.local.set({ watchroom: { roomId: msg.roomId, displayName: msg.displayName || 'Anon' } }, () => {
      chrome.tabs.query({}, (tabs) => {
        for (const t of tabs) {
          chrome.tabs.sendMessage(t.id, { type: 'watchroom-room-changed', roomId: msg.roomId });
        }
      });
    });
    sendResponse({ ok: true });
  }
  if (msg?.type === 'clearRoom') {
    chrome.storage.local.set({ watchroom: { roomId: null, displayName: null } }, () => {
      chrome.tabs.query({}, (tabs) => {
        for (const t of tabs) {
          chrome.tabs.sendMessage(t.id, { type: 'watchroom-room-changed', roomId: null });
        }
      });
    });
    sendResponse({ ok: true });
  }
  return true;
});
