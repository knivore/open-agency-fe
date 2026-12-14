import assert from 'node:assert/strict';
import { test } from 'node:test';
import { forwardOptions, privateIP, rewriteLocation } from './gateway.mjs';

const host = '192.168.1.23:3443';
const origin = 'https://' + host;
const request = (url, headers = {}) => ({
  url,
  method: 'GET',
  headers: { host, ...headers },
});

test('requires an RFC 1918 address, never a wildcard or public listener', () => {
  for (const ip of ['192.168.1.23', '172.16.0.9', '172.31.255.254', '10.0.0.7'])
    assert.equal(privateIP(ip), true);
  for (const ip of [
    '127.0.0.1',
    '0.0.0.0',
    '172.32.0.1',
    '192.168.0.500',
    '8.8.8.8',
    'localhost',
    '::',
  ])
    assert.equal(privateIP(ip), false);
});

test('keeps the frontend session and sends requests only to the loopback frontend', () => {
  const options = forwardOptions(
    request('/workspace?view=runs', {
      cookie: 'session=example',
      origin,
      referer: origin + '/workspace',
      'x-forwarded-host': 'example.org',
      'x-real-ip': '203.0.113.4',
      'x-middleware-subrequest': 'ignored',
    }),
    origin
  );
  assert.deepEqual(options, {
    hostname: '127.0.0.1',
    port: 3000,
    method: 'GET',
    path: '/workspace?view=runs',
    headers: {
      host: 'localhost:3000',
      cookie: 'session=example',
      origin: 'http://localhost:3000',
      referer: 'http://localhost:3000/',
    },
  });
});

test('refuses mismatched hosts, foreign origins and non-local targets', () => {
  for (const req of [
    request('/', { host: 'other.local' }),
    request('/', { origin: 'https://other.local' }),
    request('//example.org'),
    request('/\\example.org'),
    request('https://example.org/'),
  ])
    assert.equal(forwardOptions(req, origin), null);
});

test('redirects the sign-in page back to the paired gateway', () => {
  for (const local of ['http://localhost:3000', 'http://127.0.0.1:3000']) {
    const path = '/login?callbackUrl=%2Fworkspace';
    assert.equal(rewriteLocation(local + path, origin), origin + path);
  }
  for (const path of [
    '/workspace',
    'https://example.org',
    'http://localhost:30001/',
  ])
    assert.equal(rewriteLocation(path, origin), path);
});
