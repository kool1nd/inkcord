// Run: node server.js   (Node 18+)
// Optional: HOST=0.0.0.0 PORT=3000 PASSWORD=secret node server.js
const http = require('http'), fs = require('fs'), path = require('path');
const HOST = process.env.HOST || '127.0.0.1';
const PORT = process.env.PORT || 3000;
const PASS = process.env.PASSWORD;
const PUBLIC = path.join(__dirname, 'public');
// 0.0.0.0:8080 is the in-browser preview. Other public binds still need a password.
const previewBind = HOST === '0.0.0.0' && String(PORT) === '8080';

if (HOST !== '127.0.0.1' && !PASS && !previewBind) {
  console.error('Set PASSWORD before exposing to your network');
  process.exit(1);
}

const files = {
  '/': 'index.html',
  '/index.html': 'index.html',
  '/login': 'login.html',
  '/login.html': 'login.html',
  '/style.css': 'style.css',
  '/app.js': 'app.js',
  '/emoji-data.js': 'emoji-data.js',
  '/emoji-art-data.js': 'emoji-art-data.js',
  '/logo.png': 'logo.png',
  '/discord.svg': 'discord.svg',
  '/icon.svg': 'inkcord-icon.svg',
  '/settings.svg': 'settings.svg',
  '/sample.svg': 'sample.svg'
};
// Flag artwork is bundled locally for consistent emoji rendering.
for (const name of fs.readdirSync(path.join(PUBLIC, 'flags'))) {
  if (/^[a-f0-9-]+\.svg$/.test(name)) files['/flags/' + name] = 'flags/' + name;
}
for (const name of fs.readdirSync(path.join(PUBLIC, 'emoji-art'))) {
  if (/^[a-f0-9-]+\.svg$/.test(name)) files['/emoji-art/' + name] = 'emoji-art/' + name;
}
const types = {
  html: 'text/html; charset=utf-8',
  css: 'text/css',
  js: 'text/javascript',
  png: 'image/png',
  svg: 'image/svg+xml'
};
const routes = [
  ['GET', /^\/guilds\/\d+\/threads\/active$/],
  ['GET', /^\/channels\/\d+\/threads\/archived\/public\?(?:limit=50(?:&before=[^&]+)?|before=[^&]+&limit=50)$/],
  ['POST', /^\/channels\/\d+\/threads$/],
  ['GET', /^\/users\/@me(\/guilds|\/channels|\/settings|\/relationships|\/badges)?$/],
  ['PATCH', /^\/users\/@me\/settings$/],
  ['GET', /^\/users\/\d+(\/(profile|badges))?(\?.*)?$/],
  ['GET', /^\/guilds\/\d+\/(channels|roles|emojis)$/],
  ['GET', /^\/guilds\/\d+\/members\/\d+$/],
  ['GET', /^\/channels\/\d+\/messages\?limit=\d+(&before=\d+)?$/],
  ['POST', /^\/channels\/\d+\/messages$/],
  ['PATCH', /^\/channels\/\d+\/messages\/\d+$/],
  ['PUT', /^\/channels\/\d+\/messages\/\d+\/reactions\/[^/?]+\/@me$/],
  ['DELETE', /^\/channels\/\d+\/messages\/\d+\/reactions\/[^/?]+\/@me$/],
  ['POST', /^\/users\/@me\/channels$/],
  // Game / application lookup for Board widgets
  ['GET', /^\/applications\/detectable$/],
  ['GET', /^\/applications\/\d+\/rpc$/]
];

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  header.split(';').forEach(function (part) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}

// remember=true → 30-day persistent cookie; false → session cookie
function cookieHeader(name, value, remember) {
  let c = name + '=' + encodeURIComponent(value) + '; Path=/; HttpOnly; SameSite=Strict';
  if (remember) c += '; Max-Age=' + (60 * 60 * 24 * 30);
  return c;
}

function setAuthCookies(resHeaders, token, remember) {
  const list = [cookieHeader('inkcord_token', token, remember)];
  if (remember) {
    list.push(cookieHeader('inkcord_remember', '1', true));
  } else {
    // clear any previous remember flag
    list.push('inkcord_remember=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0');
  }
  resHeaders['Set-Cookie'] = list;
}

http.createServer(async (req, res) => {
  const send = (code, type, body, extra) => {
    res.writeHead(code, Object.assign({ 'Content-Type': type, 'Cache-Control': 'no-store' }, extra || {}));
    res.end(body);
  };
  const fail = (code, message) => send(code, 'application/json', JSON.stringify({ message }));

  // Optional basic-auth gate when binding outside localhost
  if (PASS) {
    const given = Buffer.from((req.headers.authorization || '').split(' ')[1] || '', 'base64').toString();
    if (given.slice(given.indexOf(':') + 1) !== PASS)
      return send(401, 'text/plain', 'Password required', { 'WWW-Authenticate': 'Basic realm="Inkcord"' });
  } else if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '')) {
    return fail(403, 'Bad host');
  }

  const cookies = parseCookies(req.headers.cookie);
  const token = cookies.inkcord_token || '';
  const remember = cookies.inkcord_remember === '1';
  const urlPath = req.url.split('?')[0];

  // --- Login ---
  if (req.method === 'POST' && urlPath === '/login') {
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 4000) return fail(413, 'Too long');
    }
    let data;
    try { data = JSON.parse(body); } catch (e) { return fail(400, 'Invalid JSON'); }
    const t = (data.token || '').trim();
    const wantRemember = !!data.remember;
    if (!t || t.length < 20) return fail(400, 'Token required');

    try {
      const check = await fetch('https://discord.com/api/v10/users/@me', {
        headers: {
          Authorization: t,
          'User-Agent': 'Mozilla/5.0 (compatible; Inkcord/1.0)'
        }
      });
      if (!check.ok) {
        const err = await check.json().catch(() => ({}));
        return fail(check.status, err.message || 'Invalid token');
      }
    } catch (e) {
      return fail(502, 'Could not reach Discord');
    }

    const headers = {};
    setAuthCookies(headers, t, wantRemember);
    return send(200, 'application/json', JSON.stringify({ ok: true }), headers);
  }

  // --- Logout ---
  if (req.method === 'POST' && urlPath === '/logout') {
    return send(200, 'application/json', JSON.stringify({ ok: true }), {
      'Set-Cookie': [
        'inkcord_token=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0',
        'inkcord_remember=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0'
      ]
    });
  }

  // --- Show own token (only on request from the app itself) ---
  if (req.method === 'POST' && urlPath === '/token') {
    if (req.headers['x-inkcord'] !== '1') return fail(403, 'Forbidden');
    if (!token) return fail(401, 'Not logged in');
    return send(200, 'application/json', JSON.stringify({ token }));
  }

  // --- API proxy (user token from cookie) ---
  if (req.url.startsWith('/api/')) {
    if (req.headers['x-inkcord'] !== '1') return fail(403, 'Forbidden');
    if (!token) return fail(401, 'Not logged in');

    const apiPath = req.url.slice(4);
    if (!routes.some(([m, re]) => m === req.method && re.test(apiPath)))
      return fail(404, 'Unknown route');

    try {
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 10000) return fail(413, 'Too long');
      }
      const reply = await fetch('https://discord.com/api/v10' + apiPath, {
        method: req.method,
        headers: {
          Authorization: token,
          'Content-Type': 'application/json',
          'User-Agent': 'Mozilla/5.0 (compatible; Inkcord/1.0)'
        },
        body: (req.method === 'POST' || req.method === 'PATCH') ? body : undefined
      });

      // Refresh the 30-day cookie on every successful authenticated API call
      const extra = {};
      if (remember) setAuthCookies(extra, token, true);
      return send(reply.status, 'application/json', await reply.text(), extra);
    } catch (e) {
      return fail(502, 'Could not reach Discord');
    }
  }

  // --- Auth gate + cookie refresh for the main app ---
  if (urlPath === '/' || urlPath === '/index.html') {
    if (!token) {
      res.writeHead(302, { Location: '/login', 'Cache-Control': 'no-store' });
      return res.end();
    }
    // Sliding window: refresh 30-day cookie every time the app is loaded
    const headers = { 'Cache-Control': 'no-store' };
    if (remember) setAuthCookies(headers, token, true);
    const file = path.join(PUBLIC, 'index.html');
    return fs.readFile(file, (err, data) => {
      if (err) return fail(404, 'Not found');
      res.writeHead(200, Object.assign({ 'Content-Type': 'text/html; charset=utf-8' }, headers));
      res.end(data);
    });
  }

  // Serve static files from public/
  const name = files[urlPath];
  if (!name) return fail(404, 'Not found');
  fs.readFile(path.join(PUBLIC, name), (err, data) =>
    err ? fail(404, 'Not found') : send(200, types[name.split('.').pop()] || 'application/octet-stream', data));
}).listen(PORT, HOST, () => console.log('Inkcord on http://' + HOST + ':' + PORT));
