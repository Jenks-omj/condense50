// Local server: serves the static app and a /proxy?url= endpoint so the browser can read other sites.
// On GitHub Pages the same proxy will run as a Cloudflare Worker instead.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const dns = require('node:dns/promises');
const net = require('node:net');

const PORT = process.env.PORT || 8050;
const ROOT = __dirname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
// A fake Chrome UA gets blocked more often (it mismatches the TLS fingerprint), so be honest.
const UA = 'condense50/1.0 (article slide maker)';

function isPrivateIp(ip) {
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    if (v.startsWith('::ffff:')) return isPrivateIp(v.slice(7));
    return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80');
  }
  const [a, b] = ip.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}

// shortcut: checks DNS before fetch (not pinned), so DNS rebinding could slip through; fine for a local tool, pin IPs if ever exposed publicly.
async function assertPublic(u) {
  if (!/^https?:$/.test(u.protocol)) throw new Error('Only http(s) URLs');
  const addrs = await dns.lookup(u.hostname, { all: true });
  if (addrs.some(a => isPrivateIp(a.address))) throw new Error('Private address not allowed');
}

async function proxy(target, res) {
  let u = new URL(target);
  for (let hops = 0; hops < 6; hops++) {
    await assertPublic(u);
    const r = await fetch(u, { redirect: 'manual', headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' } });
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { u = new URL(r.headers.get('location'), u); continue; }
    const body = Buffer.from(await r.arrayBuffer());
    res.writeHead(r.status, {
      'Content-Type': r.headers.get('content-type') || 'application/octet-stream',
      'Access-Control-Allow-Origin': '*',
      'X-Final-Url': u.href,
      'Access-Control-Expose-Headers': 'X-Final-Url',
    });
    return res.end(body);
  }
  throw new Error('Too many redirects');
}

// The open page pings every minute; with no requests for 5 minutes (tab closed) the server quits on its own.
let lastSeen = Date.now();
const IDLE_MS = 5 * 60 * 1000;

const server = http.createServer(async (req, res) => {
  lastSeen = Date.now();
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/ping') { res.writeHead(204); return res.end(); }
  if (url.pathname === '/proxy') {
    try { await proxy(url.searchParams.get('url'), res); }
    catch (e) { res.writeHead(400, { 'Access-Control-Allow-Origin': '*' }); res.end(String(e.message)); }
    return;
  }
  const file = path.join(ROOT, path.normalize(url.pathname === '/' ? '/index.html' : url.pathname));
  if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});

if (require.main === module) {
  server.listen(PORT, '127.0.0.1', () => console.log(`condense50 on http://localhost:${PORT}`)); // this machine only
  setInterval(() => { if (Date.now() - lastSeen > IDLE_MS) process.exit(0); }, 30000).unref();
}
module.exports = { isPrivateIp };
