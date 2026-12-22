// Runs on the article page when the toolbar button is clicked: reads the live page and overlays the panel.
(() => {
  const old = document.getElementById('condense50-host');
  if (old) { old.remove(); return; } // second click closes it

  const quote = C50.clean(getSelection().toString()); // text highlighted on the page becomes the quote
  const host = document.createElement('div');
  host.id = 'condense50-host';
  document.documentElement.append(host);
  const close = () => { host.remove(); removeEventListener('keydown', onKey, true); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  addEventListener('keydown', onKey, true);
  // Typing in the panel shouldn't set off the site's own keyboard shortcuts.
  for (const t of ['keydown', 'keypress', 'keyup']) host.addEventListener(t, e => e.stopPropagation());

  const ui = C50.mount(host, { overlay: true, onClose: close });
  const meta = C50.extractMeta(document, location.href);
  const style = C50.styleFromDocument(document, meta.title);
  // The panel's canvases live in this page, so the site's own loaded fonts draw directly.
  // Images are fetched by the extension (background.js) so cross-site photos can be drawn and downloaded.
  const toSrc = url => chrome.runtime.sendMessage({ fetchImage: url }).catch(() => null);
  const images = C50.extractImages(document, location.href, meta.author);
  C50.loadLogo(document, location.href, toSrc).then(logo => C50.show(ui, { doc: document, meta, style, logo, quote, images, toSrc }));
  ui.$('close').focus();
})();
