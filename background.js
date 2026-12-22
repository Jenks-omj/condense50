// Toolbar button: open (or close) the condense50 panel on the current page.
chrome.action.onClicked.addListener(tab => {
  chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['core.js', 'content.js'] })
    .catch(() => {}); // Chrome's own pages and the Web Store don't allow it
});

// Photos and logos often live on another domain that doesn't allow reuse in a canvas.
// The extension can fetch them itself and hand the page a data: URL, which draws and downloads fine.
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg?.fetchImage || !/^https?:\/\//.test(msg.fetchImage)) return;
  fetch(msg.fetchImage, { credentials: 'omit', signal: AbortSignal.timeout(15000) })
    .then(r => (r.ok && /^image\//.test(r.headers.get('content-type') || '')) ? r.arrayBuffer().then(b => [b, r.headers.get('content-type')]) : null)
    .then(res => {
      if (!res) return reply(null);
      const bytes = new Uint8Array(res[0]);
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      reply(`data:${res[1]};base64,${btoa(bin)}`);
    })
    .catch(() => reply(null));
  return true; // reply comes later
});
