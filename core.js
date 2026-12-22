// condense50 core: read an article document, show the picker panel, draw the slide images.
// Shared by the local app (app.js) and the Chrome extension (content.js).
// Guarded so the extension can inject it more than once into the same page.
window.C50 ??= (() => {
const clean = t => String(t || '').replace(/\s+/g, ' ').trim();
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
  const site = clean(m('meta[property="og:site_name"]') || art?.publisher?.name || new URL(base).hostname.replace(/^www\./, ''));
  const title = clean(art?.headline || m('meta[property="og:title"]') || doc.querySelector('h1')?.textContent || doc.title);
  return {
    title: title.match(new RegExp(`^(.*\\S)\\s+[-|–—:]\\s*${site.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'))?.[1] || title, // "Headline - Site"
    author: clean(author).replace(/^by\s+/i, '').replace(/^https?:\/\/\S+$/, ''),
    site,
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

// Article photos: the share image first, then large images in the article body.
function extractImages(doc, base, author = '') {
  const urls = [];
  const add = u => {
    try { u = new URL(u, base).href; } catch { return; }
    if (/^https?:/.test(u) && !/\.svg(\?|$)|logo|avatar|icon|sprite|pixel/i.test(u) && !urls.includes(u)) urls.push(u);
  };
  const largest = el => {
    const ss = el.getAttribute('srcset') || el.getAttribute('data-srcset');
    if (ss) {
      const c = ss.split(/,\s+/).map(s => s.trim().split(/\s+/)).map(([u, d]) => [u, parseFloat(d) || 0]).sort((a, b) => b[1] - a[1]);
      if (c[0]?.[0]) return c[0][0];
    }
    return el.getAttribute('data-src') || el.getAttribute('src');
  };
  const root = doc.querySelector('article') || doc.querySelector('main') || doc.body;
  for (const img of root.querySelectorAll('img')) {
    const w = img.naturalWidth || parseInt(img.getAttribute('width')) || 0;
    if (w && w < 300) continue; // icons, ad pixels
    if (img.closest('[class*="byline"], [class*="author"], [class*="contributor"], [class*="avatar"]')) continue; // headshots
    if (author && clean(img.alt) && author.includes(clean(img.alt))) continue; // headshot labelled with the writer's name
    const u = largest(img) || largest(img.closest('picture')?.querySelector('source') || img);
    const qw = u && URL.canParse(u, base) && new URL(u, base).searchParams.get('width');
    if (u && !(qw && +qw < 300)) add(u); // ?width=180 means a thumbnail
  }
  // The share image last: it's often the lead photo again, sometimes with the site's logo burned in.
  const og = doc.querySelector('meta[property="og:image"], meta[name="twitter:image"]')?.getAttribute('content');
  if (og) add(og);
  return urls.slice(0, 12);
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

// toSrc turns an image URL into something an <img> may load without tainting the canvas (may be async).
async function loadImage(url, toSrc) {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = (await toSrc(url)) || url;
  await img.decode();
  return img;
}

async function loadLogo(doc, base, toSrc) {
  const links = [...doc.querySelectorAll('link[rel~="apple-touch-icon"], link[rel~="icon"]')];
  const size = l => parseInt(l.getAttribute('sizes')) || (/svg/.test(l.getAttribute('type') || l.getAttribute('href')) ? 512 : 16);
  const hrefs = links.sort((a, b) => size(b) - size(a)).map(l => l.getAttribute('href')).concat('/favicon.ico');
  for (const h of hrefs) {
    try {
      const img = await loadImage(new URL(h, base).href, toSrc);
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
.photos { display: flex; flex-wrap: wrap; gap: 6px; }
.photos button { padding: 0; width: 90px; height: 62px; background: #fff; color: #1a1a1a; font-size: 12px; border: 3px solid transparent; border-radius: 6px; overflow: hidden; }
.photos button[aria-pressed="true"] { border-color: #2a6df4; }
.photos button:disabled { opacity: 0.3; cursor: not-allowed; }
.photos img { width: 100%; height: 100%; object-fit: cover; display: block; }
h2 .again { margin-left: 10px; padding: 4px 10px; font-size: 12px; font-weight: 600; background: #fff; color: #1a1a1a; border: 1px solid #bbb; }
h2 .again:hover { background: #e8eefc; }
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
  <h2>Photo <small>(for the photo versions)</small></h2>
  <div id="photos" class="photos" role="group" aria-label="Article photos"></div>
  <h2>Quote</h2>
  <label>Selected quote <textarea id="quote" rows="4" placeholder="Pick one below, then trim it"></textarea></label>
  <p id="quotewarn" class="warn"></p>
  <ol id="candidates"></ol>
</section>
<section>
  <h2>Headline</h2>
  <div class="grid" data-kind="headline"></div>
  <h2 class="ph">Hero image · fade <button class="again" title="Swap in a different photo from the article">↻ Different photo</button></h2>
  <div class="grid ph" data-kind="headline" data-hero="fade"></div>
  <h2 class="ph">Hero image · darkened <button class="again" title="Swap in a different photo from the article">↻ Different photo</button></h2>
  <div class="grid ph" data-kind="headline" data-hero="scrim"></div>
  <h2 class="ph">Hero image · band <button class="again" title="Swap in a different photo from the article">↻ Different photo</button></h2>
  <div class="grid ph" data-kind="headline" data-hero="band"></div>
  <h2 class="ph">Headline + photo <button class="again" title="Swap in a different photo from the article">↻ Different photo</button></h2>
  <div class="grid ph" data-kind="headline" data-photo></div>
  <h2 class="pc">Headline + photo collage <button class="again" title="Swap in a different photo from the article">↻ Different photo</button></h2>
  <div class="grid pc" data-kind="headline" data-collage></div>
  <h2>Quote</h2>
  <div class="grid" data-kind="quote"></div>
  <h2 class="ph">Quote + photo <button class="again" title="Swap in a different photo from the article">↻ Different photo</button></h2>
  <div class="grid ph" data-kind="quote" data-photo></div>
</section>`;

// Builds the panel inside host's shadow root (keeps page CSS out). Closed, so the article page can't reach
// the canvases: they hold images the extension fetched from sites the page itself isn't allowed to read. onClose shows a Close button (extension).
function mount(host, { overlay = false, onClose } = {}) {
  const shadow = host.attachShadow({ mode: 'closed' });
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
// images: photo URLs; toSrc loads one for drawing (see loadImage); thumbSrc gives a URL just for the thumbnail.
function show(ui, { doc, meta, style, logo, fontNote, quote = '', images = [], toSrc = u => u, thumbSrc = u => u }) {
  const $ = ui.$;
  ui.S = { style, logo, slug: slugify(meta.title), photo: null };
  ui.toSrc = toSrc;
  const thumbs = images.map(url => {
    const b = document.createElement('button');
    const img = document.createElement('img');
    img.src = thumbSrc(url); img.alt = ''; img.onerror = () => b.remove();
    b.append(img);
    b.setAttribute('aria-label', 'Use this photo');
    b.onclick = () => selectPhoto(ui, url, b);
    return b;
  });
  const none = document.createElement('button');
  none.textContent = 'No photo';
  none.onclick = () => selectPhoto(ui, null, none);
  $('photos').replaceChildren(...thumbs, none);
  selectPhoto(ui, images[0] || null, thumbs[0] || none);
  loadPics(ui, images);
  ui.shadow.querySelectorAll('h2 .again').forEach(b => {
    const grid = b.parentElement.nextElementSibling;
    b.onclick = () => { grid.dataset.offset = (+grid.dataset.offset || 0) + 1; render(ui); };
  });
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

async function selectPhoto(ui, url, btn) {
  ui.shadow.querySelectorAll('#photos button').forEach(b => b.setAttribute('aria-pressed', b === btn));
  ui.photoUrl = url;
  let img = null;
  if (url) {
    try { img = await loadImage(url, ui.toSrc); }
    catch { btn.disabled = true; btn.title = 'This site doesn’t allow this photo to be reused'; }
  }
  if (ui.photoUrl !== url) return; // a different photo was picked meanwhile
  ui.S.photo = img;
  ui.shadow.querySelectorAll('.grid').forEach(g => { delete g.dataset.offset; });
  render(ui);
}

// All usable, different-looking photos: for the collage and the "Different photo" buttons.
// (The share image is often the lead photo again, resized or with a logo stamped on a corner.)
async function loadPics(ui, images) {
  const S = ui.S;
  const timeout = new Promise(r => setTimeout(r, 15000, null)); // a stuck photo shouldn't hold up the rest
  const imgs = (await Promise.all(images.slice(0, 10).map(u => Promise.race([loadImage(u, ui.toSrc).catch(() => null), timeout])))).filter(Boolean);
  const picked = [], sigs = [];
  for (const img of imgs) {
    const s = signature(img);
    // same photo if at most a quarter of the 8x8 cells differ noticeably
    if (sigs.some(t => t.filter((v, i) => Math.abs(v - s[i]) > 30).length <= 16)) continue;
    picked.push(img); sigs.push(s);
  }
  if (ui.S !== S) return; // a different article was loaded meanwhile
  S.pics = picked;
  render(ui);
}

// The photo(s) a section draws: the picked photo, moved along by that section's "Different photo" clicks.
function gridPics(ui, grid) {
  const { pics = [], photo } = ui.S, off = +grid.dataset.offset || 0;
  if (grid.hasAttribute('data-collage')) return pics.length < 2 ? [] : pics.map((_, i) => pics[(i + off) % pics.length]).slice(0, 3);
  if (!grid.hasAttribute('data-photo') && !grid.dataset.hero) return [];
  if (!photo) return [];
  if (!off || !pics.length) return [photo];
  return [pics[(Math.max(0, pics.indexOf(photo)) + off) % pics.length]];
}

// 8x8 grayscale thumbnail, to spot the same photo at different sizes.
function signature(img) {
  const c = document.createElement('canvas'); c.width = c.height = 8;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, 8, 8);
  const d = x.getImageData(0, 0, 8, 8).data, out = [];
  for (let i = 0; i < d.length; i += 4) out.push((d[i] + d[i + 1] + d[i + 2]) / 3);
  return out;
}

// ---------- rendering ----------
function render(ui) {
  if (!ui.S) return;
  const $ = ui.$;
  const words = clean($('quote').value).split(' ').filter(Boolean).length;
  $('quotewarn').textContent = words > 25 ? `${words} words. Over-the-shoulder quotes read best under ~25.` : '';
  ui.shadow.querySelectorAll('.ph').forEach(e => { e.hidden = !ui.S.photo; });
  ui.shadow.querySelectorAll('.pc').forEach(e => { e.hidden = !(ui.S.pics?.length >= 2); });
  ui.shadow.querySelectorAll('h2 .again').forEach(b => { b.hidden = !(ui.S.pics?.length >= 2); });
  for (const grid of ui.shadow.querySelectorAll('.grid')) {
    const kind = grid.dataset.kind, photo = grid.hasAttribute('data-photo'), collage = grid.hasAttribute('data-collage'), hero = grid.dataset.hero;
    if (!grid.children.length) grid.append(...SIZES.map(sz => figure(ui, kind, { ...sz, photo, collage, hero })));
    if (grid.hidden) continue;
    const pics = gridPics(ui, grid);
    for (const fig of grid.children) draw(ui, fig.querySelector('canvas'), kind, fig.sz, pics);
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
    a.download = `${ui.S.slug}-${kind}${sz.hero ? '-hero-' + sz.hero : sz.photo ? '-photo' : sz.collage ? '-collage' : ''}-${sz.ratio}-${sz.mode}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  cap.append(label, btn);
  fig.append(c, cap);
  return fig;
}

function draw(ui, canvas, kind, { W, H, mode, hero }, pics) {
  const $ = ui.$, S = ui.S;
  const ctx = canvas.getContext('2d');
  const st = S.style, bg = $('bg').value, accent = $('accent').value;
  let fg = $('fg').value;
  ctx.reset(); // clears pixels and leftover shadow/alignment state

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
  const clipToBox = () => { ctx.beginPath(); ctx.roundRect(box.x, box.y, box.w, box.h, mode === 'card' ? box.w * 0.018 : 0); ctx.clip(); };
  let tb = box, pad = u * 7, center = false, shadow = false, compact = false, headerOnPhoto = false;
  if (hero && pics.length) {
    // Hero versions: the photo fills everything and the title sits on top of it.
    ctx.save(); clipToBox();
    drawCover(ctx, pics[0], box);
    if (hero === 'fade') { // dark fade at the bottom, title bottom-left
      const g = ctx.createLinearGradient(0, box.y + box.h * 0.25, 0, box.y + box.h);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.88)');
      ctx.fillStyle = g; ctx.fillRect(box.x, box.y, box.w, box.h);
      tb = { ...box, y: box.y + box.h * 0.3, h: box.h * 0.7 };
      fg = '#ffffff'; shadow = true; compact = true; pad = u * 5;
    } else if (hero === 'scrim') { // whole photo darkened, title centered
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(box.x, box.y, box.w, box.h);
      fg = '#ffffff'; shadow = true; center = true;
    } else { // band: a strip in the site's colors across the bottom
      const bh = box.h * (box.w > box.h ? 0.44 : 0.5);
      tb = { ...box, y: box.y + box.h - bh, h: bh };
      ctx.fillStyle = bg; ctx.fillRect(tb.x, tb.y, tb.w, tb.h);
      ctx.fillStyle = accent; ctx.fillRect(tb.x, tb.y, tb.w, u * 0.8);
      compact = true; headerOnPhoto = true; pad = u * 4.5;
    }
    ctx.restore();
  } else if (pics.length) {
    // Photo versions: photo(s) fill the left half (16:9) or top half (1:1); text goes in the rest.
    const wide = box.w > box.h;
    const pr = wide ? { ...box, w: box.w / 2 } : { ...box, h: box.h / 2 };
    ctx.save(); clipToBox();
    tiles(pr, pics.length, u * 0.6).forEach((t, i) => drawCover(ctx, pics[i], t));
    ctx.restore();
    tb = wide ? { ...box, x: box.x + pr.w, w: box.w - pr.w } : { ...box, y: box.y + pr.h, h: box.h - pr.h };
    pad = u * 5;
  }

  const x0 = tb.x + pad, w = tb.w - pad * 2, cx = tb.x + tb.w / 2, X = center ? cx : x0;
  if (shadow) { ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = u * 1.2; }
  let y = tb.y + pad;

  // Header: logo + site name (on the photo, in white, for the band version)
  const hs = u * 2.6, site = $('site').value.toUpperCase();
  ctx.font = fontStr(st.head, hs, 700);
  ctx.letterSpacing = `${hs * 0.08}px`;
  const logoW = S.logo ? hs * 2.3 : 0;
  const hx = center ? cx - (logoW + Math.min(ctx.measureText(site).width, w - logoW)) / 2 : headerOnPhoto ? box.x + pad : x0;
  const hy = headerOnPhoto ? box.y + pad : y;
  if (headerOnPhoto) { ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = u * 1.2; }
  if (S.logo) ctx.drawImage(S.logo, hx, hy, hs * 1.6, hs * 1.6);
  ctx.fillStyle = headerOnPhoto ? '#ffffff' : fg; ctx.textBaseline = 'middle';
  ctx.fillText(site, hx + logoW, hy + hs * 0.8, w - logoW);
  if (headerOnPhoto) ctx.restore();
  ctx.letterSpacing = '0px';
  if (!headerOnPhoto) {
    y += hs * (compact ? 2.1 : 2.6);
    ctx.fillStyle = accent; ctx.fillRect(center ? cx - u * 3.5 : x0, y, u * 7, u * 0.5);
    y += u * (compact ? 2.5 : 4);
  }

  // Footer: byline
  ctx.textAlign = center ? 'center' : 'left';
  const fs = u * 2.8, footY = tb.y + tb.h - pad;
  const byline = kind === 'headline' ? ($('author').value ? `By ${$('author').value}` : '') : ($('attrib').value ? `— ${$('attrib').value}` : '');
  ctx.font = fontStr(st.body, fs); ctx.fillStyle = fg; ctx.textBaseline = 'alphabetic';
  ctx.fillText(byline, X, footY, w);

  // Main text, sized to fill the space between header and footer
  let text = clean(kind === 'headline' ? $('title').value : $('quote').value);
  if (kind === 'quote') {
    if (!text) { ctx.font = fontStr(st.body, fs); ctx.globalAlpha = 0.5; ctx.fillText('Pick a quote on the left', X, y + fs * 2); ctx.globalAlpha = 1; return; }
    text = `“${text}”`;
  }
  if (st.head.upper) text = text.toUpperCase();
  const top = y, maxH = footY - fs * 2.2 - top;
  const fit = fitText(ctx, text, st.head, w, maxH, u * (kind === 'headline' ? 8 : 6.5), u * 2);
  ctx.fillStyle = fg; ctx.textBaseline = 'top';
  ctx.font = fontStr(st.head, fit.size);
  // Hero fade and band sit the title low, next to the byline; the rest center it in the space.
  let ty = top + (maxH - fit.lines.length * fit.lh) * (hero === 'fade' || hero === 'band' ? 1 : 0.5);
  for (const line of fit.lines) { ctx.fillText(line, X, ty); ty += fit.lh; }
}

// Split rect r into n tiles (1–3) with gap g: halves along the long side, then the second half splits again.
function tiles(r, n, g) {
  if (n <= 1) return [r];
  const tall = r.h > r.w, half = ((tall ? r.h : r.w) - g) / 2;
  const a = tall ? { ...r, h: half } : { ...r, w: half };
  const b = tall ? { ...r, y: r.y + half + g, h: half } : { ...r, x: r.x + half + g, w: half };
  return n === 2 ? [a, b] : [a, ...tiles(b, 2, g)];
}

// Fill rect r with the image, cropped like CSS object-fit: cover, biased up so faces stay in frame.
function drawCover(ctx, img, r) {
  const s = Math.max(r.w / img.naturalWidth, r.h / img.naturalHeight);
  const w = r.w / s, h = r.h / s;
  ctx.drawImage(img, (img.naturalWidth - w) / 2, (img.naturalHeight - h) * 0.35, w, h, r.x, r.y, r.w, r.h);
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

return { clean, unquote, extractMeta, extractParagraphs, extractImages, styleFromDocument, loadLogo, mount, show };
})();
