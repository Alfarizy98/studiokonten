import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';

// Alamat yang tidak boleh dihubungi server (jaringan lokal/internal, loopback, metadata cloud, dll).
// Daftar IPv4 dan IPv6 dipisah: BlockList Node mencocokkan IPv4 ke aturan IPv6 ::ffff:0:0/96 juga.
const blockListV4 = new net.BlockList();
const blockListV6 = new net.BlockList();
for (const [addr, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
]) {
  blockListV4.addSubnet(addr, prefix, 'ipv4');
}
for (const [addr, prefix] of [
  ['fc00::', 7], // unique local
  ['fe80::', 10], // link-local
  ['ff00::', 8], // multicast
]) {
  blockListV6.addSubnet(addr, prefix, 'ipv6');
}

export const BLOCKED_MESSAGE = 'URL jaringan internal/lokal tidak diizinkan.';

function ipv6Groups(ip) {
  let addr = ip.split('%')[0];
  const dotted = addr.match(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (dotted) {
    const [a, b, c, d] = dotted.slice(1).map(Number);
    addr = `${addr.slice(0, -dotted[0].length)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const [h, t] = addr.split('::');
  const head = h ? h.split(':') : [];
  if (t === undefined) return head.map((g) => parseInt(g, 16));
  const tail = t ? t.split(':') : [];
  const zeros = Array(8 - head.length - tail.length).fill('0');
  return [...head, ...zeros, ...tail].map((g) => parseInt(g, 16));
}

// IPv6 yang membungkus IPv4 (::a.b.c.d, ::ffff:a.b.c.d, NAT64 64:ff9b::a.b.c.d) -> IPv4 di dalamnya.
function embeddedIpv4(groups) {
  const prefixZero = groups.slice(0, 5).every((g) => g === 0);
  const isCompat = prefixZero && (groups[5] === 0 || groups[5] === 0xffff);
  const isNat64 = groups[0] === 0x64 && groups[1] === 0xff9b && groups.slice(2, 6).every((g) => g === 0);
  if (!isCompat && !isNat64) return null;
  return [groups[6] >> 8, groups[6] & 0xff, groups[7] >> 8, groups[7] & 0xff].join('.');
}

export function isBlockedIp(ip) {
  const family = net.isIP(ip);
  if (family === 4) return blockListV4.check(ip, 'ipv4');
  if (family === 6) {
    const groups = ipv6Groups(ip);
    if (groups.length !== 8 || groups.some((g) => Number.isNaN(g))) return true;
    const v4 = embeddedIpv4(groups);
    if (v4) return blockListV4.check(v4, 'ipv4');
    return blockListV6.check(ip, 'ipv6');
  }
  return true;
}

function blockedError() {
  const err = new Error(BLOCKED_MESSAGE);
  err.code = 'EBLOCKED';
  return err;
}

function stripBrackets(hostname) {
  return hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname;
}

// Dipakai oleh socket saat membuka koneksi, sehingga IP yang benar-benar dihubungi
// selalu tervalidasi (tahan terhadap DNS rebinding).
function safeLookup(hostname, options, callback) {
  dns.lookup(hostname, { all: true, family: options?.family || 0 }, (err, addresses) => {
    if (err) return callback(err);
    if (!addresses.length || addresses.some((a) => isBlockedIp(a.address))) {
      return callback(blockedError());
    }
    if (options?.all) return callback(null, addresses);
    return callback(null, addresses[0].address, addresses[0].family);
  });
}

/** Validasi URL publik http/https, termasuk resolusi DNS. Melempar error bila diblokir. */
export async function assertPublicUrl(rawUrl) {
  const parsed = rawUrl instanceof URL ? rawUrl : new URL(rawUrl);
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Protokol URL harus http atau https.');
  }
  const host = stripBrackets(parsed.hostname);
  if (net.isIP(host)) {
    if (isBlockedIp(host)) throw blockedError();
    return parsed;
  }
  const addresses = await dns.promises.lookup(host, { all: true }).catch(() => {
    throw new Error(`Domain "${host}" tidak dapat ditemukan.`);
  });
  if (!addresses.length || addresses.some((a) => isBlockedIp(a.address))) {
    throw blockedError();
  }
  return parsed;
}

const REDIRECT_CODES = new Set([301, 302, 303, 307, 308]);

/**
 * fetch sederhana yang aman dari SSRF: hanya ke IP publik, redirect divalidasi ulang,
 * batas waktu mencakup seluruh unduhan, dan ukuran respons dibatasi.
 */
export async function safeFetch(
  rawUrl,
  { timeoutMs = 10000, headers = {}, maxBytes = 5 * 1024 * 1024, maxRedirects = 5 } = {}
) {
  let current = new URL(rawUrl);
  for (let hop = 0; hop <= maxRedirects; hop++) {
    await assertPublicUrl(current);
    const res = await requestOnce(current, { timeoutMs, headers, maxBytes });
    const location = res.headers.location;
    if (REDIRECT_CODES.has(res.status) && location) {
      current = new URL(location, current);
      continue;
    }
    return res;
  }
  throw new Error('Terlalu banyak redirect.');
}

function requestOnce(url, { timeoutMs, headers, maxBytes }) {
  return new Promise((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http;
    const host = stripBrackets(url.hostname);
    const req = client.request(
      url,
      { method: 'GET', headers, lookup: net.isIP(host) ? undefined : safeLookup },
      (res) => {
        const status = res.statusCode || 0;
        if (REDIRECT_CODES.has(status) && res.headers.location) {
          res.resume();
          clearTimeout(timer);
          return resolve({ status, ok: false, headers: res.headers });
        }
        const chunks = [];
        let total = 0;
        res.on('data', (chunk) => {
          total += chunk.length;
          if (total > maxBytes) {
            req.destroy(new Error('Ukuran respons melebihi batas.'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          clearTimeout(timer);
          const body = Buffer.concat(chunks);
          resolve({
            status,
            ok: status >= 200 && status < 300,
            headers: res.headers,
            body,
            text: () => body.toString('utf-8'),
            json: () => JSON.parse(body.toString('utf-8')),
          });
        });
        res.on('error', reject);
      }
    );
    const timer = setTimeout(() => req.destroy(new Error('Permintaan melebihi batas waktu.')), timeoutMs);
    req.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    req.end();
  });
}
