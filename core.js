// condense50 core: read an article document, show the picker panel, draw the slide images.
// Shared by the local app (app.js) and the Chrome extension (content.js).
// Guarded so the extension can inject it more than once into the same page.
window.C50 ??= (() => {
const clean = t => (t || '').replace(/\s+/g, ' ').trim();
const unquote = s => s.trim().replace(/^["']|["']$/g, '');
const slugify = t => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'slide';
const SIZES = [
  { ratio: '16x9', W: 1920, H: 1080, mode: 'filled' },
  { ratio: '16x9', W: 1920, H: 1080, mode: 'card' },
  { ratio: '1x1', W: 1080, H: 1080, mode: 'filled' },
  { ratio: '1x1', W: 1080, H: 1080, mode: 'card' },
];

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

// Fonts and colors from a rendered document (the live page, or the app's hidden copy of it).
function styleFromDocument(doc, title) {
  const win = doc.defaultView;
  const key = title.slice(0, 25).toLowerCase();
  const h1s = [...doc.querySelectorAll('h1')];
  const head = h1s.find(h => clean(h.textContent).toLowerCase().includes(key)) || h1s[0] || doc.querySelector('h2') || doc.body;
  const root = doc.querySelector('article') || doc.querySelector('main') || doc.body;
  const bodyP = [...root.querySelectorAll('p')].find(p => p.textContent.length > 100) || doc.body;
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
  const font = cs => ({ family: cs.fontFamily, weight: cs.fontWeight, style: cs.fontStyle, upper: cs.textTransform === 'uppercase' });
  return { head: font(hs), body: font(bs), bg, fg, accent };
}

// toSrc turns an icon URL into something an <img> may load without tainting the canvas.
async function loadLogo(doc, base, toSrc) {
  const links = [...doc.querySelectorAll('link[rel~="apple-touch-icon"], link[rel~="icon"]')];
  const size = l => parseInt(l.getAttribute('sizes')) || (/svg/.test(l.getAttribute('type') || l.getAttribute('href')) ? 512 : 16);
  const hrefs = links.sort((a, b) => size(b) - size(a)).map(l => l.getAttribute('href')).concat('/favicon.ico');
  for (const h of hrefs) {
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = toSrc(new URL(h, base).href);
      await img.decode();
      if (img.naturalWidth >= 16) return img;
    } catch {}
  }
  return null;
}

// ---------- panel ----------
const PANEL_CSS = `
:host { all: initial; }
* { box-sizing: border-box; }
.c50 { font: 15px/1.4 system-ui, sans-serif; color: #1a1a1a; background: #f4f4f2; display: grid; grid-template-columns: 380px 1fr; gap: 24px; padding: 24px 28px; }
.c50.overlay { position: fixed; inset: 0; z-index: 2147483647; overflow: auto; align-content: start; }
.bar { grid-column: 1 / -1; display: flex; justify-content: space-between; align-items: center; }
.bar strong { font-size: 18px; }
button { padding: 10px 16px; font: 15px system-ui; border: 0; border-radius: 6px; background: #1a1a1a; color: #fff; cursor: pointer; }
button:focus-visible, input:focus-visible, textarea:focus-visible, li:focus-visible { outline: 3px solid #2a6df4; outline-offset: 2px; }
label { display: block; margin-bottom: 10px; font-weight: 600; font-size: 13px; }
input:not([type=color]), textarea { display: block; width: 100%; margin-top: 4px; padding: 7px 9px; font: 14px system-ui; color: #1a1a1a; background: #fff; border: 1px solid #bbb; border-radius: 5px; font-weight: 400; }
.colors { display: flex; gap: 14px; }
.colors input { display: block; width: 60px; height: 32px; margin-top: 4px; }
h2 { font-size: 15px; margin: 18px 0 10px; }
h2 small { font-weight: 400; color: #666; }
.muted { color: #666; font-size: 13px; }
.warn { color: #a34800; font-size: 13px; min-height: 1em; margin: 0; }
ol { padding-left: 20px; max-height: 50vh; overflow: auto; }
li { padding: 6px 8px; margin-bottom: 4px; border-radius: 5px; cursor: pointer; background: #fff; }
li:hover { background: #e8eefc; }
li.speech::marker { color: #2a6df4; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 16px; }
figure { margin: 0; background: #fff; padding: 10px; border-radius: 8px; border: 1px solid #ddd; }
figure canvas { width: 100%; height: auto; display: block; background: repeating-conic-gradient(#ddd 0 25%, #fff 0 50%) 0 0 / 20px 20px; }
figcaption { display: flex; justify-content: space-between; align-items: center; margin-top: 8px; font-size: 13px; }
figcaption button { padding: 6px 10px; font-size: 13px; }
[hidden] { display: none !important; }
@media (max-width: 900px) { .c50 { grid-template-columns: 1fr; } }
`;

const PANEL_HTML = `
<div class="bar" id="bar" hidden><strong>condense50</strong><button id="close" aria-label="Close condense50">Close</button></div>
<section>
  <h2>Details <small>(edit anything that came out wrong)</small></h2>
  <label>Title <textarea id="title" rows="2"></textarea></label>
  <label>Author <input id="author"></label>
  <label>Site name <input id="site"></label>
  <label>Quote attribution <input id="attrib"></label>
  <div class="colors">
    <label>Background <input id="bg" type="color"></label>
    <label>Text <input id="fg" type="color"></label>
    <label>Accent <input id="accent" type="color"></label>
  </div>
  <p id="fontinfo" class="muted"></p>
  <h2>Quote</h2>
  <label>Selected quote <textarea id="quote" rows="4" placeholder="Pick one below, then trim it"></textarea></label>
  <p id="quotewarn" class="warn"></p>
  <ol id="candidates"></ol>
</section>
<section>
  <h2>Headline</h2>
  <div class="grid" data-kind="headline"></div>
  <h2>Quote</h2>
  <div class="grid" data-kind="quote"></div>
</section>`;

// Builds the panel inside host's shadow root (keeps page CSS out). onClose shows a Close button (extension).
function mount(host, { overlay = false, onClose } = {}) {
  const shadow = host.attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(PANEL_CSS);
  shadow.adoptedStyleSheets = [sheet];
  const main = document.createElement('div');
  main.className = 'c50' + (overlay ? ' overlay' : '');
  main.innerHTML = PANEL_HTML; // shortcut: pages enforcing Trusted Types would block this; build nodes by hand if one matters.
  shadow.append(main);
  const ui = { $: id => shadow.getElementById(id), shadow, S: null };
  if (onClose) { ui.$('bar').hidden = false; ui.$('close').onclick = onClose; }
  ['title', 'author', 'site', 'attrib', 'quote', 'bg', 'fg', 'accent'].forEach(id => ui.$(id).addEventListener('input', () => render(ui)));
  return ui;
}

// meta: {title, author, site}; style: from styleFromDocument; quote: optional starting quote.
function show(ui, { doc, meta, style, logo, fontNote, quote = '' }) {
  const $ = ui.$;
  ui.S = { style, logo, slug: slugify(meta.title) };
  $('title').value = meta.title;
  $('author').value = meta.author;
  $('site').value = meta.site;
  $('attrib').value = meta.author || meta.site;
  $('bg').value = toHex(style.bg); $('fg').value = toHex(style.fg); $('accent').value = toHex(style.accent);
  $('fontinfo').textContent = fontNote || `Headline font: ${unquote(style.head.family.split(',')[0])} · Body font: ${unquote(style.body.family.split(',')[0])}`;
  $('quote').value = quote;
  const paras = extractParagraphs(doc);
  $('candidates').replaceChildren(...candidates(paras, doc).map(c => {
    const li = document.createElement('li');
    li.textContent = c.text; li.tabIndex = 0;
    if (c.speech) { li.className = 'speech'; li.title = 'Quoted speech / pull quote'; }
    const pick = () => { $('quote').value = c.text; render(ui); $('quote').focus(); };
    li.onclick = pick; li.onkeydown = e => { if (e.key === 'Enter') pick(); };
    return li;
  }));
  render(ui);
  // Redraw once the exact weights we draw with have loaded.
  const f = [fontStr(style.head, 40), fontStr(style.head, 40, 700), fontStr(style.body, 40)];
  Promise.all(f.map(s => document.fonts.load(s).catch(() => {}))).then(() => render(ui));
  return { paragraphs: paras.length };
}

// ---------- rendering ----------
function render(ui) {
  if (!ui.S) return;
  const $ = ui.$;
  const words = clean($('quote').value).split(' ').filter(Boolean).length;
  $('quotewarn').textContent = words > 25 ? `${words} words. Over-the-shoulder quotes read best under ~25.` : '';
  for (const grid of ui.shadow.querySelectorAll('.grid')) {
    const kind = grid.dataset.kind;
    if (!grid.children.length) grid.append(...SIZES.map(sz => figure(ui, kind, sz)));
    for (const fig of grid.children) draw(ui, fig.querySelector('canvas'), kind, fig.sz);
  }
}

function figure(ui, kind, sz) {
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
    a.download = `${ui.S.slug}-${kind}-${sz.ratio}-${sz.mode}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  cap.append(label, btn);
  fig.append(c, cap);
  return fig;
}

function draw(ui, canvas, kind, { W, H, mode }) {
  const $ = ui.$, S = ui.S;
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

return { clean, unquote, extractMeta, extractParagraphs, styleFromDocument, loadLogo, mount, show };
})();
