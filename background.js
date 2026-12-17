// Toolbar button: open (or close) the condense50 panel on the current page.
chrome.action.onClicked.addListener(tab => {
  chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['core.js', 'content.js'] });
});
