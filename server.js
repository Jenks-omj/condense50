// Local server: serves the app's own files and a /proxy?url= endpoint so the page can read other sites.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const dns = require('node:dns/promises');
const net = require('node:net');

const PORT = process.env.PORT || 8050;
// Only these are served, so the rest of the folder (.git, for one) stays private.
const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/core.js': ['core.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
};
// The hidden copy of the article inherits this too, so it can only load things through /proxy.
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'";
// A fake Chrome UA gets blocked more often (it mismatches the TLS fingerprint), so be honest.
const UA = 'condense50/1.0 (article slide maker)';
const TIMEOUT_MS = 20000;
const MAX_BYTES = 50 * 1024 * 1024;

const PRIVATE = new net.BlockList(); // IPv4 rules also match IPv4-mapped IPv6 addresses
for (const cidr of ['0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16', '172.16.0.0/12', '192.0.0.0/24', '192.168.0.0/16', '198.18.0.0/15', '224.0.0.0/3',
  '::/127', '64:ff9b::/96', '64:ff9b:1::/48', '2002::/16', 'fc00::/7', 'fe80::/10', 'fec0::/10', 'ff00::/8']) {
  const [ip, bits] = cidr.split('/');
  PRIVATE.addSubnet(ip, +bits, net.isIPv6(ip) ? 'ipv6' : 'ipv4');
}
const isPrivateIp = ip => PRIVATE.check(ip, net.isIPv6(ip) ? 'ipv6' : 'ipv4');

// shortcut: checks DNS before fetch (not pinned), so DNS rebinding could slip through; fine for a local tool, pin IPs if ever exposed publicly.
async function assertPublic(u) {
  if (!/^https?:$/.test(u.protocol)) throw new Error('Only http(s) URLs');
  const addrs = await dns.lookup(u.hostname, { all: true });
  if (addrs.some(a => isPrivateIp(a.address))) throw new Error('Private address not allowed');
}

async function proxy(target, res) {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let u = new URL(target);
  for (let hops = 0; hops < 6; hops++) {
    await assertPublic(u);
    const r = await fetch(u, { redirect: 'manual', signal, headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' } });
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { u = new URL(r.headers.get('location'), u); continue; }
    const chunks = [];
    let size = 0;
    for await (const c of r.body ?? []) {
      if ((size += c.length) > MAX_BYTES) throw new Error('File too large');
      chunks.push(c);
    }
    res.writeHead(r.status, {
      'Content-Type': r.headers.get('content-type') || 'application/octet-stream',
      'X-Final-Url': u.href,
      // This is someone else's content on our address: never let it run as a page of ours.
      'Content-Security-Policy': 'sandbox',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'X-Content-Type-Options': 'nosniff',
    });
    return res.end(Buffer.concat(chunks));
  }
  throw new Error('Too many redirects');
}

// The open page pings every minute; with no requests for 5 minutes (tab closed) the server quits on its own.
let lastSeen = Date.now();
const IDLE_MS = 5 * 60 * 1000;

const server = http.createServer(async (req, res) => {
  const send = (status, body) => { res.writeHead(status); res.end(body); };
  // Another site can point its own domain at 127.0.0.1; its requests still carry that domain here.
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host)) return send(403, 'Forbidden');
  if (!URL.canParse(req.url, 'http://localhost')) return send(400, 'Bad request');
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/proxy') {
    // Only our own page may use it: not other websites, and not a link straight to it.
    const from = req.headers['sec-fetch-site'];
    if (from && from !== 'same-origin') return send(403, 'Forbidden');
    lastSeen = Date.now();
    try { await proxy(url.searchParams.get('url'), res); }
    catch (e) { send(400, String(e.message)); }
    return;
  }
  lastSeen = Date.now();
  if (url.pathname === '/ping') return send(204);
  const file = FILES[url.pathname];
  if (!file) return send(404, 'Not found');
  fs.readFile(path.join(__dirname, file[0]), (err, data) => {
    if (err) return send(404, 'Not found');
    res.writeHead(200, { 'Content-Type': file[1], 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
    res.end(data);
  });
});

if (require.main === module) {
  server.listen(PORT, '127.0.0.1', () => console.log(`condense50 on http://localhost:${PORT}`)); // this machine only
  setInterval(() => { if (Date.now() - lastSeen > IDLE_MS) process.exit(0); }, 30000).unref();
}
module.exports = { isPrivateIp, server };
