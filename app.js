// condense50: article URL -> headline + quote slide images, styled like the source site.
// Locally, server.js proxies. Hosted (GitHub Pages), the Cloudflare Worker in worker.js does.
const WORKER_URL = ''; // e.g. 'https://condense50-proxy.yourname.workers.dev/'
const PROXY = location.hostname === 'localhost' ? '/proxy?url=' : WORKER_URL + '?url=';
const px = u => new URL(PROXY + encodeURIComponent(u), location.href).href;
const $ = id => document.getElementById(id);

const SIZES = [
  { ratio: '16x9', W: 1920, H: 1080, mode: 'filled' },
  { ratio: '16x9', W: 1920, H: 1080, mode: 'card' },
  { ratio: '1x1', W: 1080, H: 1080, mode: 'filled' },
  { ratio: '1x1', W: 1080, H: 1080, mode: 'card' },
];
let S = null; // current article state: fonts, logo
const status = t => { $('status').textContent = t; };
const clean = t => (t || '').replace(/\s+/g, ' ').trim();

$('go').addEventListener('submit', async e => {
  e.preventDefault();
  try { await analyze($('url').value.trim()); }
  catch (err) { status('Could not read that page: ' + err.message); console.error(err); }
});

async function analyze(url) {
  if (location.hostname !== 'localhost' && !WORKER_URL) throw new Error('no proxy set up yet (WORKER_URL in app.js is empty)');
  status('Fetching article…');
  const r = await fetch(px(url));
  if (!r.ok) throw new Error(`site answered ${r.status} ${await r.text().catch(() => '')}`.slice(0, 200));
  const base = r.headers.get('X-Final-Url') || url;
  const doc = new DOMParser().parseFromString(await r.text(), 'text/html');

  const meta = extractMeta(doc, base);
  const paras = extractParagraphs(doc);
  status('Reading the site’s fonts and colors…');
  const style = await sniffStyle(doc, base, meta.title);
  const logo = await loadLogo(doc, base);
  S = { style, logo, slug: slugify(meta.title) };

  $('title').value = meta.title;
  $('author').value = meta.author;
  $('site').value = meta.site;
  $('attrib').value = meta.author || meta.site;
  $('bg').value = toHex(style.bg); $('fg').value = toHex(style.fg); $('accent').value = toHex(style.accent);
  $('fontinfo').textContent = style.fontNote;
  $('quote').value = '';
  showCandidates(candidates(paras, doc));
  $('work').hidden = false;
  if (!paras.length) status('Got the headline, but no article text (paywall or app-rendered page?). Paste a quote in by hand.');
  else if (/just a moment|access denied|are you a robot|captcha/i.test(meta.title)) status('The site returned a bot-check page, not the article.');
  else status('');
  render();
}

// ---------- extraction ----------
function extractMeta(doc, base) {
  const m = sel => doc.querySelector(sel)?.getAttribute('content')?.trim();
  const ld = [];
  doc.querySelectorAll('script[type="application/ld+json"]').forEach(s => { try { ld.push(JSON.parse(s.textContent)); } catch {} });
  const items = ld.flat(3).flatMap(x => x?.['@graph'] || [x]).filter(Boolean);
  const art = items.find(i => /Article|Posting|Report|Blog/i.test([].concat(i['@type']).join(' ')));
  const ldAuthor = [].concat(art?.author || []).map(a => typeof a === 'string' ? a : a?.name).filter(Boolean);
  const bylineEl = doc.querySelector('[rel="author"], [class*="byline"] a, [class*="author-name"], [class*="byline"]');
  const author = ldAuthor.join(' and ') || m('meta[name="author"]') || m('meta[property="article:author"]') || clean(bylineEl?.textContent);
  return {
    title: clean(art?.headline || m('meta[property="og:title"]') || doc.querySelector('h1')?.textContent || doc.title),
    author: clean(author).replace(/^by\s+/i, '').replace(/^https?:\/\/\S+$/, ''),
    site: clean(m('meta[property="og:site_name"]') || art?.publisher?.name || new URL(base).hostname.replace(/^www\./, '')),
  };
}

function extractParagraphs(doc) {
  const root = doc.querySelector('article') || doc.querySelector('main') || doc.body;
  const ps = [...root.querySelectorAll('p')].map(p => clean(p.textContent)).filter(t => t.length > 60);
  return ps.length ? ps : [...doc.querySelectorAll('p')].map(p => clean(p.textContent)).filter(t => t.length > 60);
}

function candidates(paras, doc) {
  const out = [], seen = new Set();
  const add = (text, speech) => {
    text = clean(text).replace(/^[“"‘']|[”"’']$/g, '').replace(/,$/, '.');
    const words = text.split(' ').length;
    if (words < 6 || words > 45 || seen.has(text)) return;
    seen.add(text); out.push({ text, speech });
  };
  doc.querySelectorAll('blockquote, [class*="pullquote"], [class*="pull-quote"]').forEach(b => add(b.textContent, true));
  for (const p of paras) for (const q of p.matchAll(/[“"]([^”"]{30,300})[”"]/g)) add(q[1], true);
  for (const p of paras) for (const s of p.split(/(?<=[.!?”"])\s+(?=[A-Z“"])/)) {
    const n = s.split(' ').length;
    if (n >= 8 && n <= 30) add(s, false);
  }
  return out.slice(0, 80);
}

function showCandidates(list) {
  const ol = $('candidates');
  ol.replaceChildren(...list.map(c => {
    const li = document.createElement('li');
    li.textContent = c.text; li.tabIndex = 0;
    if (c.speech) { li.className = 'speech'; li.title = 'Quoted speech / pull quote'; }
    const pick = () => { $('quote').value = c.text; render(); $('quote').focus(); };
    li.onclick = pick; li.onkeydown = e => { if (e.key === 'Enter') pick(); };
    return li;
  }));
}

// ---------- style sniffing ----------
function rewriteUrls(css, from) {
  return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (all, q, u) =>
    u.startsWith('data:') ? all : `url("${px(new URL(u, from).href)}")`);
}

async function sniffStyle(doc, base, title) {
  const clone = doc.cloneNode(true);
  clone.querySelectorAll('script, noscript, iframe, img, picture, video, audio, base').forEach(e => e.remove());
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

  const key = title.slice(0, 25).toLowerCase();
  const h1s = [...idoc.querySelectorAll('h1')];
  const head = h1s.find(h => clean(h.textContent).toLowerCase().includes(key)) || h1s[0] || idoc.querySelector('h2') || idoc.body;
  const root = idoc.querySelector('article') || idoc.querySelector('main') || idoc.body;
  const bodyP = [...root.querySelectorAll('p')].find(p => p.textContent.length > 100) || idoc.body;
  const hs = win.getComputedStyle(head), bs = win.getComputedStyle(bodyP);

  let bg = null;
  for (let n = head; n && !bg; n = n.parentElement) {
    const c = win.getComputedStyle(n).backgroundColor;
    if (!/rgba\(.*,\s*0\)|transparent/.test(c)) bg = c;
  }
  bg = bg || 'rgb(255,255,255)';
  const fg = hs.color;
  const link = bodyP.querySelector?.('a');
  const linkColor = link && win.getComputedStyle(link).color;
  const theme = doc.querySelector('meta[name="theme-color"]')?.getAttribute('content');
  const accent = (linkColor && toHex(linkColor) !== toHex(fg) && toHex(linkColor) !== toHex(bg)) ? linkColor
    : (theme && toHex(theme) !== toHex(bg) ? theme : fg);

  // Copy the site's @font-face rules for the families we use into this page, so canvas can draw with them.
  const wanted = new Set([hs.fontFamily, bs.fontFamily].flatMap(f => f.split(',')).map(unquote));
  const loads = [];
  for (const sheet of idoc.styleSheets) {
    let rules; try { rules = sheet.cssRules; } catch { continue; }
    for (const r of rules) {
      if (!(r instanceof win.CSSFontFaceRule)) continue;
      const fam = unquote(r.style.getPropertyValue('font-family'));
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
  const font = cs => ({ family: cs.fontFamily, weight: cs.fontWeight, style: cs.fontStyle, upper: cs.textTransform === 'uppercase' });
  const headF = font(hs), bodyF = font(bs); // snapshot: computed styles go empty once the frame is removed
  const loaded = new Set((await Promise.race([Promise.all(loads), new Promise(r => setTimeout(() => r([]), 8000))])).filter(Boolean));
  frame.remove();

  const first = f => unquote(f.split(',')[0]);
  const desc = f => `${first(f)}${loaded.has(first(f)) ? '' : isGeneric(first(f)) || systemHas(first(f)) ? '' : ' (not loaded, using fallback)'}`;
  return {
    head: headF, body: bodyF, bg, fg, accent,
    fontNote: `Headline font: ${desc(headF.family)} · Body font: ${desc(bodyF.family)}`,
  };
}
const unquote = s => s.trim().replace(/^["']|["']$/g, '');
const isGeneric = f => /^(serif|sans-serif|monospace|system-ui|-apple-system|cursive)$/i.test(f);
const systemHas = f => document.fonts.check(`16px "${f}"`) && !/^\s*$/.test(f);

async function loadLogo(doc, base) {
  const links = [...doc.querySelectorAll('link[rel~="apple-touch-icon"], link[rel~="icon"]')];
  const size = l => parseInt(l.getAttribute('sizes')) || (/svg/.test(l.getAttribute('type') || l.getAttribute('href')) ? 512 : 16);
  const hrefs = links.sort((a, b) => size(b) - size(a)).map(l => l.getAttribute('href')).concat('/favicon.ico');
  for (const h of hrefs) {
    try {
      const img = new Image();
      img.src = px(new URL(h, base).href);
      await img.decode();
      if (img.naturalWidth >= 16) return img;
    } catch {}
  }
  return null;
}

// ---------- rendering ----------
['title', 'author', 'site', 'attrib', 'quote', 'bg', 'fg', 'accent'].forEach(id => $(id).addEventListener('input', render));

function render() {
  if (!S) return;
  const words = clean($('quote').value).split(' ').filter(Boolean).length;
  $('quotewarn').textContent = words > 25 ? `${words} words. Over-the-shoulder quotes read best under ~25.` : '';
  for (const grid of document.querySelectorAll('.grid')) {
    const kind = grid.dataset.kind;
    if (!grid.children.length) grid.append(...SIZES.map(sz => figure(kind, sz)));
    for (const fig of grid.children) draw(fig.querySelector('canvas'), kind, fig.sz);
  }
}

function figure(kind, sz) {
  const fig = document.createElement('figure');
  fig.sz = sz;
  const c = document.createElement('canvas');
  c.width = sz.W; c.height = sz.H;
  c.setAttribute('role', 'img');
  c.setAttribute('aria-label', `${kind} ${sz.ratio} ${sz.mode} preview`);
  const cap = document.createElement('figcaption');
  const label = document.createElement('span');
  label.textContent = `${sz.ratio.replace('x', ':')} · ${sz.mode === 'filled' ? 'filled' : 'transparent card'}`;
  const btn = document.createElement('button');
  btn.textContent = 'Download PNG';
  btn.onclick = () => c.toBlob(b => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b);
    a.download = `${S.slug}-${kind}-${sz.ratio}-${sz.mode}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  cap.append(label, btn);
  fig.append(c, cap);
  return fig;
}

function draw(canvas, kind, { W, H, mode }) {
  const ctx = canvas.getContext('2d');
  const st = S.style, bg = $('bg').value, fg = $('fg').value, accent = $('accent').value;
  ctx.clearRect(0, 0, W, H);
  ctx.letterSpacing = '0px';

  let box = { x: 0, y: 0, w: W, h: H };
  if (mode === 'card') {
    const w = W * (W > H ? 0.72 : 0.8), h = W > H ? w * 9 / 16 : w;
    box = { x: (W - w) / 2, y: (H - h) / 2, w, h };
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = w * 0.03; ctx.shadowOffsetY = w * 0.008;
    ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(box.x, box.y, box.w, box.h, w * 0.018); ctx.fill();
    ctx.restore();
  } else { ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H); }

  const u = Math.min(box.w, box.h * 16 / 9) / 100; // layout unit
  const pad = u * 7;
  const x = box.x + pad, w = box.w - pad * 2;
  let y = box.y + pad;

  // Header: logo + site name
  const hs = u * 2.6;
  if (S.logo) { ctx.drawImage(S.logo, x, y, hs * 1.6, hs * 1.6); }
  ctx.fillStyle = fg; ctx.textBaseline = 'middle';
  ctx.font = fontStr(st.head, hs, 700);
  ctx.letterSpacing = `${hs * 0.08}px`;
  ctx.fillText($('site').value.toUpperCase(), S.logo ? x + hs * 2.3 : x, y + hs * 0.8, w);
  ctx.letterSpacing = '0px';
  y += hs * 2.6;
  ctx.fillStyle = accent; ctx.fillRect(x, y, u * 7, u * 0.5);
  y += u * 4;

  // Footer: byline
  const fs = u * 2.8, footY = box.y + box.h - pad;
  const byline = kind === 'headline' ? ($('author').value ? `By ${$('author').value}` : '') : ($('attrib').value ? `— ${$('attrib').value}` : '');
  ctx.font = fontStr(st.body, fs); ctx.fillStyle = fg; ctx.textBaseline = 'alphabetic';
  ctx.fillText(byline, x, footY, w);

  // Main text, sized to fill the space between header and footer
  let text = clean(kind === 'headline' ? $('title').value : $('quote').value);
  if (kind === 'quote') {
    if (!text) { ctx.font = fontStr(st.body, fs); ctx.globalAlpha = 0.5; ctx.fillText('Pick a quote on the left', x, y + fs * 2); ctx.globalAlpha = 1; return; }
    text = `“${text}”`;
  }
  if (st.head.upper) text = text.toUpperCase();
  const top = y, maxH = footY - fs * 2.2 - top;
  const fit = fitText(ctx, text, st.head, w, maxH, u * (kind === 'headline' ? 8 : 6.5), u * 2);
  ctx.fillStyle = fg; ctx.textBaseline = 'top';
  ctx.font = fontStr(st.head, fit.size);
  let ty = top + (maxH - fit.lines.length * fit.lh) / 2;
  for (const line of fit.lines) { ctx.fillText(line, x, ty); ty += fit.lh; }
}

function fontStr(f, size, weight) {
  return `${f.style === 'italic' ? 'italic ' : ''}${weight || f.weight} ${Math.round(size)}px ${f.family}`;
}

function wrap(ctx, text, maxW) {
  const lines = []; let line = '';
  for (const word of text.split(' ')) {
    const t = line ? line + ' ' + word : word;
    if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = word; } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}

// Largest font size (between min and max) where the wrapped text fits in w×h.
function fitText(ctx, text, font, w, h, max, min) {
  let lo = min, hi = max, best = null;
  while (hi - lo > 1) {
    const size = (lo + hi) / 2;
    ctx.font = fontStr(font, size);
    const lines = wrap(ctx, text, w), lh = size * 1.18;
    const widest = Math.max(...lines.map(l => ctx.measureText(l).width));
    if (lines.length * lh <= h && widest <= w) { best = { size, lines, lh }; lo = size; } else hi = size;
  }
  if (best) return best;
  ctx.font = fontStr(font, min);
  return { size: min, lines: wrap(ctx, text, w), lh: min * 1.18 };
}

function toHex(c) {
  const x = document.createElement('canvas').getContext('2d');
  x.fillStyle = '#000'; x.fillStyle = c || '#000';
  const v = x.fillStyle; // normalized: #rrggbb or rgba(...)
  if (v.startsWith('#')) return v;
  const [r, g, b] = v.match(/[\d.]+/g).map(Number);
  return '#' + [r, g, b].map(n => Math.round(n).toString(16).padStart(2, '0')).join('');
}

const slugify = t => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'slide';
