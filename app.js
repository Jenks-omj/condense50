// Local app: fetch an article by URL through server.js, then hand it to core.js.
const PROXY = '/proxy?url=';
const px = u => new URL(PROXY + encodeURIComponent(u), location.href).href;
const $ = id => document.getElementById(id);
const status = t => { $('status').textContent = t; };
setInterval(() => fetch('/ping').catch(() => {}), 60000); // keeps the local server alive while this tab is open

const ui = C50.mount($('panel'));

$('go').addEventListener('submit', async e => {
  e.preventDefault();
  try { await analyze($('url').value.trim()); }
  catch (err) { status('Could not read that page: ' + err.message); console.error(err); }
});

async function analyze(url) {
  status('Fetching article…');
  const r = await fetch(px(url));
  if (!r.ok) throw new Error(`site answered ${r.status} ${await r.text().catch(() => '')}`.slice(0, 200));
  const base = r.headers.get('X-Final-Url') || url;
  const doc = new DOMParser().parseFromString(await r.text(), 'text/html');

  const meta = C50.extractMeta(doc, base);
  status('Reading the site’s fonts and colors…');
  const { style, fontNote } = await sniffStyle(doc, base, meta.title);
  const logo = await C50.loadLogo(doc, base, px);
  const images = C50.extractImages(doc, base, meta.author);
  const { paragraphs } = C50.show(ui, { doc, meta, style, logo, fontNote, images, toSrc: px, thumbSrc: px });
  $('panel').hidden = false;
  if (!paragraphs) status('Got the headline, but no article text (paywall or app-rendered page?). Paste a quote in by hand, or use the Chrome extension.');
  else if (/just a moment|access denied|are you a robot|captcha/i.test(meta.title)) status('The site returned a bot-check page, not the article. Try the Chrome extension.');
  else status('');
}

function rewriteUrls(css, from) {
  return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (all, q, u) =>
    u.startsWith('data:') || !URL.canParse(u, from) ? all : `url("${px(new URL(u, from).href)}")`);
}

// Render a script-free copy of the page in a hidden frame to read its styles, and copy its web fonts into this page.
async function sniffStyle(doc, base, title) {
  const clone = doc.cloneNode(true);
  clone.querySelectorAll('script, noscript, iframe, object, embed, img, picture, video, audio, base, meta[http-equiv], link:not([rel~="stylesheet"])').forEach(e => e.remove());
  clone.querySelectorAll('style').forEach(s => { s.textContent = rewriteUrls(s.textContent, base); });
  // shortcut: @import inside fetched CSS resolves against the proxy URL and is mostly lost; follow imports if a site needs it.
  await Promise.all([...clone.querySelectorAll('link[rel~="stylesheet"]')].map(async l => {
    try {
      const href = new URL(l.getAttribute('href'), base).href;
      const s = clone.createElement('style');
      s.textContent = rewriteUrls(await (await fetch(px(href))).text(), href);
      l.replaceWith(s);
    } catch { l.remove(); }
  }));

  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin'); // no scripts run
  frame.style.cssText = 'position:fixed;left:-20000px;top:0;width:1280px;height:900px;border:0';
  frame.srcdoc = '<!doctype html>' + clone.documentElement.outerHTML;
  await new Promise(res => { frame.onload = res; document.body.append(frame); });
  const idoc = frame.contentDocument, win = frame.contentWindow;
  const style = C50.styleFromDocument(idoc, title); // plain values, safe after the frame is removed

  const wanted = new Set([style.head.family, style.body.family].flatMap(f => f.split(',')).map(C50.unquote));
  const loads = [];
  for (const sheet of idoc.styleSheets) {
    let rules; try { rules = sheet.cssRules; } catch { continue; }
    for (const r of rules) {
      if (!(r instanceof win.CSSFontFaceRule)) continue;
      const fam = C50.unquote(r.style.getPropertyValue('font-family'));
      if (!wanted.has(fam)) continue;
      const ff = new FontFace(fam, r.style.getPropertyValue('src'), {
        weight: r.style.getPropertyValue('font-weight') || 'normal',
        style: r.style.getPropertyValue('font-style') || 'normal',
        unicodeRange: r.style.getPropertyValue('unicode-range') || 'U+0-10FFFF',
      });
      document.fonts.add(ff);
      loads.push(ff.load().then(() => fam, () => null));
    }
  }
  const loaded = new Set((await Promise.race([Promise.all(loads), new Promise(r => setTimeout(() => r([]), 8000))])).filter(Boolean));
  frame.remove();

  const first = f => C50.unquote(f.split(',')[0]);
  const ok = f => loaded.has(f) || /^(serif|sans-serif|monospace|system-ui|-apple-system|cursive)$/i.test(f) || document.fonts.check(`16px "${f}"`);
  const desc = f => first(f) + (ok(first(f)) ? '' : ' (not loaded, using fallback)');
  return { style, fontNote: `Headline font: ${desc(style.head.family)} · Body font: ${desc(style.body.family)}` };
}
