// Run: node test.js
const assert = require('node:assert');
const http = require('node:http');
const { isPrivateIp, server } = require('./server.js');
for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.0.5', '172.20.0.1', '169.254.1.1', '224.0.0.1', '255.255.255.255', '::', '::1', 'fd00::1', 'fe90::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '64:ff9b::7f00:1']) assert.ok(isPrivateIp(ip), ip);
for (const ip of ['8.8.8.8', '151.101.1.164', '172.32.0.1', '2606:4700::1', '::ffff:8.8.8.8']) assert.ok(!isPrivateIp(ip), ip);

server.listen(0, '127.0.0.1', async () => {
  const get = (path, headers) => new Promise((ok, fail) => http.get({ host: '127.0.0.1', port: server.address().port, path, headers }, r => { r.resume(); ok(r.statusCode); }).on('error', fail));
  assert.equal(await get('/'), 200);
  assert.equal(await get('/core.js'), 200);
  assert.equal(await get('/.git/config'), 404);
  assert.equal(await get('/server.js'), 404);
  assert.equal(await get('/', { Host: 'evil.example' }), 403);
  assert.equal(await get('//'), 400); // used to crash the server
  assert.equal(await get('/ping'), 204);
  const proxied = '/proxy?url=' + encodeURIComponent('http://127.0.0.1/');
  assert.equal(await get(proxied, { 'Sec-Fetch-Site': 'cross-site' }), 403);
  assert.equal(await get(proxied, { 'Sec-Fetch-Site': 'none' }), 403);
  assert.equal(await get(proxied, { 'Sec-Fetch-Site': 'same-origin' }), 400); // private address
  console.log('ok');
  server.close();
  server.closeAllConnections();
});
