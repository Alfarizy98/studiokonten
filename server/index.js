import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  clearSessionCache,
  getBrandKit,
  getMasterTemplates,
  getSessionCache,
  getSettings,
  saveBrandKit,
  saveMasterTemplates,
  saveSettings,
  setSessionCache,
} from './storage.js';
import { crawlVillageWebsite } from './crawler.js';
import { generateAiContent } from './aiWriter.js';
import { safeFetch } from './safeFetch.js';
import {
  extractBearerToken,
  getUserByToken,
  loginUser,
  registerUser,
  revokeToken,
} from './auth.js';

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const API_KEY_FIELDS = ['geminiApiKey', 'openaiApiKey'];

function maskApiKey(key) {
  return key ? `••••••••${String(key).slice(-4)}` : '';
}

// API key tidak pernah dikirim utuh ke browser; hanya versi tersamar.
function publicSettings(settings) {
  const out = { ...settings };
  for (const field of API_KEY_FIELDS) out[field] = maskApiKey(settings[field]);
  return out;
}

// Nilai tersamar yang dikirim balik dari form berarti "jangan ubah key yang tersimpan".
function mergeIncomingSettings(current, incoming) {
  const next = { ...incoming };
  for (const field of API_KEY_FIELDS) {
    if (!(field in next) || next[field] === maskApiKey(current[field])) {
      next[field] = current[field];
    } else {
      next[field] = typeof next[field] === 'string' ? next[field].trim() : '';
    }
  }
  if ('sessionTtlMinutes' in next) {
    const ttl = Number(next.sessionTtlMinutes);
    next.sessionTtlMinutes = Number.isFinite(ttl) ? Math.min(Math.max(Math.round(ttl), 5), 1440) : 60;
  }
  return next;
}

function requireAdmin(user) {
  if (!user?.isAdmin) {
    throw new HttpError(403, 'Hanya admin yang dapat mengubah pengaturan ini.');
  }
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const PORT = Number(process.env.PORT || 3001);
const MAX_BODY_BYTES = 15 * 1024 * 1024; // 15 MB

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

const VENDOR_FILES = {
  '/vendor/jszip.min.js': path.join(ROOT_DIR, 'node_modules/jszip/dist/jszip.min.js'),
  '/vendor/mp4-muxer.mjs': path.join(ROOT_DIR, 'node_modules/mp4-muxer/build/mp4-muxer.mjs'),
};

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function sendText(res, statusCode, text) {
  res.writeHead(statusCode, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
  });
  res.end(text);
}

function sendFile(res, filePath, cacheControl = 'no-cache') {
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    return false;
  }
  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  const buf = fs.readFileSync(filePath);
  res.writeHead(200, {
    'Content-Type': mime,
    'Content-Length': buf.length,
    'Cache-Control': cacheControl,
  });
  res.end(buf);
  return true;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new HttpError(413, 'Payload terlalu besar (maksimal 15 MB).'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      let parsed;
      try {
        parsed = JSON.parse(Buffer.concat(chunks).toString('utf-8'));
      } catch {
        return reject(new HttpError(400, 'Format JSON tidak valid.'));
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return reject(new HttpError(400, 'Body permintaan harus berupa objek JSON.'));
      }
      resolve(parsed);
    });
    req.on('error', reject);
  });
}

function getAuthenticatedUser(req) {
  const token = extractBearerToken(req);
  return getUserByToken(token);
}

async function handleApi(req, res, urlObj) {
  const { pathname, searchParams } = urlObj;
  const method = req.method || 'GET';

  if (method === 'GET' && pathname === '/api/health') {
    return sendJson(res, 200, {
      ok: true,
      mode: 'ai-content-generator-studio-native',
      persistentContentDb: false,
    });
  }

  // ---- Auth routes ----
  if (method === 'POST' && pathname === '/api/auth/login') {
    const body = await readJsonBody(req);
    const result = loginUser(body);
    if (!result.ok) return sendJson(res, result.status || 401, { error: result.error });
    return sendJson(res, 200, { token: result.token, user: result.user });
  }

  if (method === 'POST' && pathname === '/api/auth/register') {
    const body = await readJsonBody(req);
    const result = registerUser(body);
    if (!result.ok) return sendJson(res, result.status || 400, { error: result.error });
    return sendJson(res, 200, { token: result.token, user: result.user });
  }

  if (method === 'GET' && pathname === '/api/auth/me') {
    const user = getAuthenticatedUser(req);
    if (!user) return sendJson(res, 401, { authenticated: false });
    return sendJson(res, 200, { authenticated: true, user });
  }

  if (method === 'POST' && pathname === '/api/auth/logout') {
    revokeToken(extractBearerToken(req));
    return sendJson(res, 200, { ok: true });
  }

  // ---- Image proxy (for Canvas CORS-safe rendering) ----
  if (method === 'GET' && pathname === '/api/proxy-image') {
    const targetUrl = searchParams.get('url');
    if (!targetUrl) return sendText(res, 400, 'Missing url');
    try {
      let parsed;
      try {
        parsed = new URL(targetUrl);
      } catch {
        return sendText(res, 400, 'Invalid URL');
      }
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        return sendText(res, 400, 'Invalid or blocked URL');
      }
      let upstream;
      try {
        upstream = await safeFetch(parsed.href, {
          timeoutMs: 10000,
          maxBytes: 10 * 1024 * 1024,
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; StudioKontenDesaTobadak/1.0)' },
        });
      } catch (err) {
        if (err?.code === 'EBLOCKED') return sendText(res, 400, 'Invalid or blocked URL');
        throw err;
      }
      if (!upstream.ok) return sendText(res, 502, 'Image fetch failed');
      const contentType = String(upstream.headers['content-type'] || 'image/jpeg');
      if (!contentType.startsWith('image/')) return sendText(res, 400, 'Not an image');
      const buffer = upstream.body;
      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': buffer.length,
        'Cache-Control': 'no-store',
      });
      return res.end(buffer);
    } catch {
      return sendText(res, 502, 'Proxy error');
    }
  }

  // ---- Protected routes ----
  const user = getAuthenticatedUser(req);
  if (!user) {
    return sendJson(res, 401, { error: 'Silakan login terlebih dahulu untuk mengakses studio.' });
  }

  // Permanent Brand Kit
  if (pathname === '/api/permanent/brand-kit') {
    if (method === 'GET') return sendJson(res, 200, getBrandKit());
    if (method === 'PUT') {
      requireAdmin(user);
      return sendJson(res, 200, saveBrandKit(await readJsonBody(req)));
    }
  }

  // Permanent Settings
  if (pathname === '/api/permanent/settings') {
    if (method === 'GET') return sendJson(res, 200, publicSettings(getSettings()));
    if (method === 'PUT') {
      requireAdmin(user);
      const incoming = await readJsonBody(req);
      const saved = saveSettings(mergeIncomingSettings(getSettings(), incoming));
      return sendJson(res, 200, publicSettings(saved));
    }
  }

  // Permanent Master Templates
  if (pathname === '/api/permanent/templates') {
    if (method === 'GET') return sendJson(res, 200, getMasterTemplates());
    if (method === 'POST') {
      const current = getMasterTemplates();
      const tpl = await readJsonBody(req);
      if (!tpl || !tpl.name) {
        return sendJson(res, 400, { error: 'Nama template wajib diisi.' });
      }
      const newTpl = { ...tpl, id: tpl.id || `tpl-${Date.now()}` };
      const idx = current.findIndex((t) => t.id === newTpl.id);
      if (idx >= 0) current[idx] = newTpl;
      else current.push(newTpl);
      saveMasterTemplates(current);
      return sendJson(res, 200, current);
    }
  }

  if (method === 'DELETE' && pathname.startsWith('/api/permanent/templates/')) {
    requireAdmin(user);
    const id = decodeURIComponent(pathname.slice('/api/permanent/templates/'.length));
    const filtered = getMasterTemplates().filter((t) => t.id !== id);
    saveMasterTemplates(filtered);
    return sendJson(res, 200, filtered);
  }

  // Radar Berita (Crawler)
  if (method === 'POST' && pathname === '/api/crawl') {
    const { url, sessionId } = await readJsonBody(req);
    const settings = getSettings();
    try {
      const result = await crawlVillageWebsite(url);
      if (sessionId) {
        setSessionCache(sessionId, 'crawledArticles', result.articles, settings.sessionTtlMinutes);
      }
      return sendJson(res, 200, {
        method: result.method,
        articles: result.articles,
        ephemeral: true,
        ttlMinutes: settings.sessionTtlMinutes,
      });
    } catch (err) {
      return sendJson(res, 400, {
        error: err?.message || 'Gagal melakukan crawling website desa.',
      });
    }
  }

  // Session cache
  if (pathname.startsWith('/api/session/')) {
    const sessionId = decodeURIComponent(pathname.slice('/api/session/'.length));
    if (method === 'GET') {
      const entry = getSessionCache(sessionId);
      if (!entry) return sendJson(res, 200, { active: false, data: {} });
      return sendJson(res, 200, { active: true, expiresAt: entry.expiresAt, data: entry.data });
    }
    if (method === 'DELETE') {
      clearSessionCache(sessionId);
      return sendJson(res, 200, { cleared: true });
    }
  }

  // AI Writer
  if (method === 'POST' && pathname === '/api/ai/generate') {
    const body = await readJsonBody(req);
    try {
      const settings = getSettings();
      const brandKit = getBrandKit();
      const result = await generateAiContent(
        {
          ...body,
          villageName: body?.villageName || brandKit.villageName,
          regencyName: body?.regencyName || brandKit.regencyName,
        },
        settings
      );
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, 500, { error: err?.message || 'Gagal menghasilkan konten AI.' });
    }
  }

  return sendJson(res, 404, { error: 'Endpoint API tidak ditemukan.' });
}

const server = http.createServer(async (req, res) => {
  setCorsHeaders(res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const urlObj = new URL(req.url || '/', `http://${req.headers.host || `localhost:${PORT}`}`);
  const { pathname } = urlObj;

  try {
    if (pathname.startsWith('/api/')) {
      await handleApi(req, res, urlObj);
      return;
    }

    // Serve lightweight non-framework utility libraries (jszip, mp4-muxer)
    if (VENDOR_FILES[pathname]) {
      if (sendFile(res, VENDOR_FILES[pathname], 'public, max-age=86400')) return;
    }

    // Serve static files from public/ safely
    const safeRel = path.normalize(pathname === '/' ? '/index.html' : pathname).replace(/^(\.\.[/\\])+/, '');
    const targetPath = path.join(PUBLIC_DIR, safeRel);
    if (targetPath.startsWith(PUBLIC_DIR) && sendFile(res, targetPath)) {
      return;
    }

    // SPA fallback to public/index.html
    if (sendFile(res, path.join(PUBLIC_DIR, 'index.html'))) {
      return;
    }

    sendText(res, 404, 'Not Found');
  } catch (err) {
    if (res.headersSent) {
      res.end();
      return;
    }
    if (err instanceof HttpError) {
      sendJson(res, err.status, { error: err.message });
      return;
    }
    console.error(err);
    sendJson(res, 500, { error: 'Terjadi kesalahan internal server.' });
  }
});

server.listen(PORT, () => {
  console.log(`Studio Konten Desa Tobadak (Native) running on http://localhost:${PORT}`);
});
