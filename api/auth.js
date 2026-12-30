const crypto = require('crypto');

const COOKIE_NAME = 'cpanel_session';
const SESSION_TTL_SEC = 60 * 60 * 24 * 7; // 7 days

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function getSigningSecret() {
  const explicit = process.env.CPANEL_SESSION_SECRET;
  if (explicit) return explicit;
  const pwd = process.env.CPANEL_PASSWORD || '';
  const extra = process.env.GOOGLE_SERVICE_ACCOUNT_JSON || 'flyoval-cpanel';
  return crypto.createHash('sha256').update(`${pwd}::${extra}`).digest('hex');
}

function safeEqualText(a, b) {
  const hashA = crypto.createHash('sha256').update(String(a)).digest();
  const hashB = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function signToken(payloadObj) {
  const secret = getSigningSecret();
  const payload = base64UrlEncode(JSON.stringify(payloadObj));
  const sig = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${payload}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const secret = getSigningSecret();
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  if (!safeEqualText(sig, expectedSig)) return false;

  try {
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
    const decoded = JSON.parse(Buffer.from(normalized + pad, 'base64').toString('utf8'));
    if (!decoded || decoded.role !== 'cpanel') return false;
    if (typeof decoded.exp !== 'number' || decoded.exp < Math.floor(Date.now() / 1000)) return false;
    return true;
  } catch {
    return false;
  }
}

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return cookies;
  cookieHeader.split(';').forEach(pair => {
    const idx = pair.indexOf('=');
    if (idx === -1) return;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    cookies[key] = decodeURIComponent(val);
  });
  return cookies;
}

function isAuthenticatedRequest(req) {
  if (!process.env.CPANEL_PASSWORD) return false;
  const cookies = parseCookies(req.headers && req.headers.cookie);
  return verifyToken(cookies[COOKIE_NAME]);
}

function buildCookieHeader(req, token, maxAgeSec) {
  const proto = String((req.headers && req.headers['x-forwarded-proto']) || '').toLowerCase();
  const host = String((req.headers && req.headers.host) || '').toLowerCase();
  const isLocal = host.startsWith('localhost') || host.startsWith('127.0.0.1');
  const secureFlag = (!isLocal || proto === 'https') ? '; Secure' : '';
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secureFlag}`;
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const configured = Boolean(process.env.CPANEL_PASSWORD);

  if (req.method === 'GET') {
    if (!configured) {
      return res.status(200).json({ configured: false, authenticated: false });
    }
    return res.status(200).json({
      configured: true,
      authenticated: isAuthenticatedRequest(req)
    });
  }

  if (req.method === 'POST') {
    let body = {};
    try {
      body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    } catch {
      return res.status(400).json({ error: 'Invalid JSON body.' });
    }

    const action = body.action || 'login';

    if (action === 'logout') {
      res.setHeader('Set-Cookie', buildCookieHeader(req, '', 0));
      return res.status(200).json({ authenticated: false });
    }

    if (action === 'login') {
      if (!configured) {
        return res.status(503).json({
          error: 'CPANEL_PASSWORD is not configured on Vercel.'
        });
      }
      const expectedUsername = process.env.CPANEL_USERNAME || 'admin';
      const username = String(body.username || '').trim();
      const password = String(body.password || '');
      if (
        !username ||
        !password ||
        !safeEqualText(username, expectedUsername) ||
        !safeEqualText(password, process.env.CPANEL_PASSWORD)
      ) {
        return res.status(401).json({
          error: 'ইউজারনেম বা পাসওয়ার্ড সঠিক নয়। আবার চেষ্টা করুন।'
        });
      }

      const now = Math.floor(Date.now() / 1000);
      const token = signToken({ role: 'cpanel', iat: now, exp: now + SESSION_TTL_SEC });
      res.setHeader('Set-Cookie', buildCookieHeader(req, token, SESSION_TTL_SEC));
      return res.status(200).json({ authenticated: true });
    }

    return res.status(400).json({ error: 'Unknown action.' });
  }

  return res.status(405).json({ error: 'Method not allowed.' });
}

handler.isAuthenticatedRequest = isAuthenticatedRequest;
module.exports = handler;
