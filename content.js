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

  const ui = C50.mount(host, { overlay: true, onClose: close });
  const meta = C50.extractMeta(document, location.href);
  const style = C50.styleFromDocument(document, meta.title);
  // The panel's canvases live in this page, so the site's own loaded fonts draw directly.
  C50.loadLogo(document, location.href, u => u).then(logo => C50.show(ui, { doc: document, meta, style, logo, quote }));
  ui.$('close').focus();
})();
