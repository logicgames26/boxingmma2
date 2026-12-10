#!/usr/bin/env node
/**
 * BoxingMMA — static dev server
 * Serves the game and assets on 0.0.0.0:3000 (single port, same origin).
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, normalize, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// fileURLToPath decodes spaces (%20) and handles Windows drive letters.
const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)));
const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ktx2': 'image/ktx2',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wasm': 'application/wasm',
  '.bin': 'application/octet-stream',
};

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    let pathname = decodeURIComponent(url.pathname);
    if (pathname.endsWith('/')) pathname += 'index.html';

    // Resolve inside ROOT only (path traversal guard); try ROOT then ROOT/public
    const safePath = normalize(pathname).replace(/^([.][.][/\\])+/, '');
    const candidates = [resolve(join(ROOT, safePath)), resolve(join(ROOT, 'public', safePath))];
    const allowedRoots = [ROOT, resolve(join(ROOT, 'public'))];
    let filePath = null, s = null;
    for (const cand of candidates) {
      if (!allowedRoots.some(r => cand === r || cand.startsWith(r + sep))) continue;
      try {
        const st = await stat(cand);
        if (st.isDirectory()) {
          const idxPath = join(cand, 'index.html');
          const idx = await readFile(idxPath);
          res.writeHead(200, { 'Content-Type': MIME['.html'] });
          res.end(idx); return;
        }
        filePath = cand; s = st; break;
      } catch { /* try next candidate */ }
    }
    if (!filePath) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found'); return;
    }

    const data = await readFile(filePath);
    res.writeHead(200, {
      'Content-Type': MIME[extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Content-Length': s.size,
      'Cache-Control': 'no-cache',
      'Access-Control-Allow-Origin': '*',
    });
    res.end(data);
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('Server error');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`BoxingMMA server running at http://${HOST}:${PORT}`);
});
