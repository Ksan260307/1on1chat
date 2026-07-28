import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';
import { Matchmaker } from './matchmaker.js';
import { createDispatcher, sanitizeRelay } from './relay.js';

export { sanitizeRelay };

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function serveStatic(req, res, staticDir) {
  if (!staticDir) {
    res.writeHead(404);
    return res.end('Not found');
  }
  let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  if (urlPath === '/') urlPath = '/index.html';
  const filePath = path.join(staticDir, path.normalize(urlPath).replace(/^(\.\.[/\\])+/, ''));
  if (!filePath.startsWith(path.resolve(staticDir))) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not found');
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    res.end(data);
  });
}

/**
 * Create the chat server (Node). Returns handles for listening/closing and the
 * internal matchmaker so integration tests can inspect state.
 *
 * @param {{staticDir?:string}} [opts]
 */
export function createServer(opts = {}) {
  const { staticDir } = opts;
  const mm = new Matchmaker();
  /** @type {Map<string, import('ws').WebSocket>} */
  const clients = new Map();

  const sendTo = (id, obj) => {
    const ws = clients.get(id);
    if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(obj));
  };
  const dispatcher = createDispatcher(mm, sendTo);

  const httpServer = http.createServer((req, res) => serveStatic(req, res, staticDir));
  const wss = new WebSocketServer({ server: httpServer });

  wss.on('connection', (ws) => {
    const id = crypto.randomUUID();
    ws._id = id;
    clients.set(id, ws);
    sendTo(id, { type: 'welcome', id });

    ws.on('message', (raw) => {
      let msg;
      try { msg = JSON.parse(raw.toString()); } catch { return; }
      dispatcher.handle(id, msg);
    });

    ws.on('close', () => {
      clients.delete(id);
      dispatcher.close(id);
    });
  });

  return {
    httpServer,
    wss,
    matchmaker: mm,
    clients,
    listen(port = 0) {
      return new Promise((resolve) => {
        httpServer.listen(port, () => resolve(httpServer.address().port));
      });
    },
    close() {
      return new Promise((resolve) => {
        for (const w of clients.values()) {
          try { w.terminate(); } catch { /* ignore */ }
        }
        wss.close(() => httpServer.close(() => resolve()));
      });
    },
  };
}
