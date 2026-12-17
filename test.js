// Run: node test.js
const assert = require('node:assert');
const { isPrivateIp } = require('./server.js');
for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.0.5', '172.20.0.1', '169.254.1.1', '::1', 'fd00::1', '::ffff:127.0.0.1']) assert.ok(isPrivateIp(ip), ip);
for (const ip of ['8.8.8.8', '151.101.1.164', '172.32.0.1', '2606:4700::1']) assert.ok(!isPrivateIp(ip), ip);
console.log('ok');
