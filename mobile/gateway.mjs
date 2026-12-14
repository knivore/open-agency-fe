import { randomBytes, X509Certificate } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { isIPv4 } from 'node:net';
import { networkInterfaces } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const port = 3443;
const upstream = 'localhost:3000';
const local = 'http://' + upstream;
const root = join(
  process.env.LOCALAPPDATA || process.env.HOME,
  'OpenAgency',
  'workspace-wifi'
);
const file = (name) => join(root, name);

export function privateIP(ip) {
  return isIPv4(ip) && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
}

function prepare(ip) {
  const gitSSL = 'C:\\Program Files\\Git\\usr\\bin\\openssl.exe';
  const openssl = existsSync(gitSSL) ? gitSSL : 'openssl';
  const run = (...args) =>
    execFileSync(openssl, args, { cwd: root, windowsHide: true });
  mkdirSync(file('res/raw'), { recursive: true, mode: 0o700 });
  mkdirSync(file('res/values'), { recursive: true });
  const ca = 'res/raw/laptop_ca.pem';
  // Only public resources cross the APK boundary. Retain this CA when DHCP changes the host.
  if (!existsSync(file(ca))) {
    run(
      'req',
      '-x509',
      '-newkey',
      'ec',
      '-pkeyopt',
      'ec_paramgen_curve:prime256v1',
      '-nodes',
      '-keyout',
      'ca.key',
      '-out',
      ca,
      '-days',
      '3650',
      '-subj',
      '/CN=Open Agency Workspace',
      '-addext',
      'basicConstraints=critical,CA:TRUE,pathlen:0',
      '-addext',
      'keyUsage=critical,keyCertSign,cRLSign'
    );
  }
  writeFileSync(
    file('server.ext'),
    'subjectAltName=IP:' +
      ip +
      '\nbasicConstraints=critical,CA:FALSE\nextendedKeyUsage=serverAuth\nkeyUsage=digitalSignature\n'
  );
  run(
    'req',
    '-new',
    '-newkey',
    'ec',
    '-pkeyopt',
    'ec_paramgen_curve:prime256v1',
    '-nodes',
    '-keyout',
    'server.key',
    '-out',
    'server.csr',
    '-subj',
    '/CN=Open Agency'
  );
  run(
    'x509',
    '-req',
    '-in',
    'server.csr',
    '-CA',
    ca,
    '-CAkey',
    'ca.key',
    '-set_serial',
    '0x' + randomBytes(16).toString('hex'),
    '-days',
    '365',
    '-extfile',
    'server.ext',
    '-out',
    'server.pem'
  );
  writeFileSync(
    file('res/values/host.xml'),
    '<resources><string name="laptop" translatable="false">' +
      ip +
      '</string></resources>'
  );
}

// Never expose an arbitrary target or trust forwarding headers supplied by a client.
// The dev server and Auth.js see the same loopback origin as the desktop browser.
export function forwardOptions(req, origin) {
  if (
    req.headers.host !== new URL(origin).host ||
    !/^\/(?![\\/])/.test(req.url) ||
    (req.headers.origin && req.headers.origin !== origin)
  )
    return null;
  const headers = { ...req.headers, host: upstream };
  for (const name of Object.keys(headers)) {
    if (/^(forwarded$|x-forwarded-|x-real-ip|x-middleware-|proxy-)/i.test(name))
      delete headers[name];
  }
  if (headers.origin) headers.origin = local;
  if (headers.referer) headers.referer = local + '/';
  return {
    hostname: '127.0.0.1',
    port: 3000,
    path: req.url,
    method: req.method,
    headers,
  };
}

export function rewriteLocation(location, origin) {
  return location.replace(
    /^http:\/\/(localhost|127\.0\.0\.1):3000(?=\/|$)/,
    origin
  );
}

function serve(ip) {
  const origin = 'https://' + ip + ':' + port;
  const phone = new X509Certificate(readFileSync(file('phone.pem')));
  const server = https.createServer({
    key: readFileSync(file('server.key')),
    cert: readFileSync(file('server.pem')),
    requestCert: true,
    rejectUnauthorized: true,
    ca: phone.toString(),
    minVersion: 'TLSv1.2',
  });
  function options(req) {
    const peer = req.socket.getPeerCertificate();
    if (!req.socket.authorized || peer.fingerprint256 !== phone.fingerprint256)
      return null;
    return forwardOptions(req, origin);
  }
  server.on('request', (req, res) => {
    const target = options(req);
    if (!target) return res.writeHead(403).end();
    const proxy = http.request(target, (response) => {
      const headers = { ...response.headers };
      if (headers.location)
        headers.location = rewriteLocation(headers.location, origin);
      res.writeHead(response.statusCode, headers);
      response.on('error', () => res.destroy());
      response.pipe(res);
      // Record connection health only, never credentials, paths, or conversation data.
      if (req.headers['sec-fetch-dest'] === 'document')
        console.log(
          new Date().toISOString(),
          req.socket.remoteAddress,
          'document',
          response.statusCode
        );
    });
    proxy.on('error', () => {
      if (!res.headersSent) res.writeHead(502);
      res.end();
    });
    res.on('close', () => proxy.destroy());
    req.pipe(proxy);
  });
  server.on('upgrade', (req, socket, head) => {
    const target = options(req);
    if (!target || req.headers.upgrade?.toLowerCase() !== 'websocket')
      return socket.destroy();
    const proxy = http.request(target);
    proxy.on('error', () => socket.destroy());
    proxy.on('response', (response) => {
      response.resume();
      socket.destroy();
    });
    proxy.on('upgrade', (response, other, extra) => {
      const headers = response.rawHeaders;
      socket.write('HTTP/1.1 101 Switching Protocols\r\n');
      for (let i = 0; i < headers.length; i += 2)
        socket.write(headers[i] + ': ' + headers[i + 1] + '\r\n');
      socket.write('\r\n');
      if (head.length) other.write(head);
      if (extra.length) socket.write(extra);
      other.on('error', () => socket.destroy());
      socket.on('close', () => other.destroy());
      other.on('close', () => socket.destroy());
      other.pipe(socket).pipe(other);
    });
    socket.on('error', () => proxy.destroy());
    proxy.end();
  });
  server.on('tlsClientError', (err) =>
    console.warn('TLS handshake failed', err.code)
  );
  server.listen(port, ip, () =>
    console.log('Paired Workspace listening at ' + origin)
  );
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  const [, , action, ip] = process.argv;
  if (
    !privateIP(ip) ||
    !Object.values(networkInterfaces())
      .flat()
      .some((entry) => entry.address === ip)
  )
    throw new Error('Choose a private IPv4 address on this laptop.');
  if (action === 'prepare') prepare(ip);
  else if (action === 'serve') serve(ip);
  else throw new Error('Use prepare or serve.');
}
