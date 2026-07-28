import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, sanitizeRelay } from '../server/server.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const staticDir = path.join(__dirname, '..', 'docs');

let app;
let baseUrl;
let wsUrl;

before(async () => {
  app = createServer({ staticDir });
  const port = await app.listen(0);
  baseUrl = `http://127.0.0.1:${port}`;
  wsUrl = `ws://127.0.0.1:${port}`;
});

after(async () => {
  await app.close();
});

/** Connect a WebSocket and collect messages; resolves when `open`. */
function connect() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const messages = [];
    ws.addEventListener('message', (ev) => messages.push(JSON.parse(ev.data)));
    ws.addEventListener('open', () => resolve({ ws, messages }));
    ws.addEventListener('error', reject);
  });
}

function sendJSON(ws, obj) {
  ws.send(JSON.stringify(obj));
}

/** Wait until `predicate(messages)` is true, or fail after a timeout. */
function waitFor(messages, predicate, timeout = 2000) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const iv = setInterval(() => {
      if (predicate(messages)) {
        clearInterval(iv);
        resolve();
      } else if (Date.now() - started > timeout) {
        clearInterval(iv);
        reject(new Error('timeout waiting for: ' + JSON.stringify(messages)));
      }
    }, 10);
  });
}

const lastType = (msgs, type) => [...msgs].reverse().find((m) => m.type === type);

test('a new connection receives a welcome with an id', async () => {
  const { ws, messages } = await connect();
  await waitFor(messages, (m) => m.some((x) => x.type === 'welcome'));
  const welcome = messages.find((m) => m.type === 'welcome');
  assert.ok(welcome.id);
  ws.close();
});

test('two clients that both send find get matched', async () => {
  const a = await connect();
  const b = await connect();
  sendJSON(a.ws, { type: 'find' });
  await waitFor(a.messages, (m) => m.some((x) => x.type === 'waiting'));
  sendJSON(b.ws, { type: 'find' });
  await waitFor(a.messages, (m) => m.some((x) => x.type === 'matched'));
  await waitFor(b.messages, (m) => m.some((x) => x.type === 'matched'));
  const ra = a.messages.find((m) => m.type === 'matched');
  const rb = b.messages.find((m) => m.type === 'matched');
  assert.equal(ra.roomId, rb.roomId);
  a.ws.close();
  b.ws.close();
});

test('chat is relayed to the peer only (never echoed to sender)', async () => {
  const a = await connect();
  const b = await connect();
  sendJSON(a.ws, { type: 'find' });
  await waitFor(a.messages, (m) => m.some((x) => x.type === 'waiting'));
  sendJSON(b.ws, { type: 'find' });
  await waitFor(b.messages, (m) => m.some((x) => x.type === 'matched'));

  const aCountBefore = a.messages.filter((m) => m.type === 'chat').length;
  sendJSON(a.ws, { type: 'chat', text: 'こんにちは', x: 40, name: 'Alice' });
  await waitFor(b.messages, (m) => m.some((x) => x.type === 'chat'));

  const chat = b.messages.find((m) => m.type === 'chat');
  assert.equal(chat.text, 'こんにちは');
  assert.equal(chat.name, 'Alice');
  assert.equal(chat.x, 40);
  // sender did not receive its own message back
  assert.equal(a.messages.filter((m) => m.type === 'chat').length, aCountBefore);
  a.ws.close();
  b.ws.close();
});

test('hello (profile) is relayed to the peer', async () => {
  const a = await connect();
  const b = await connect();
  sendJSON(a.ws, { type: 'find' });
  await waitFor(a.messages, (m) => m.some((x) => x.type === 'waiting'));
  sendJSON(b.ws, { type: 'find' });
  await waitFor(b.messages, (m) => m.some((x) => x.type === 'matched'));

  sendJSON(a.ws, { type: 'hello', name: 'Alice', comment: 'よろしく' });
  await waitFor(b.messages, (m) => m.some((x) => x.type === 'hello'));
  const hello = b.messages.find((m) => m.type === 'hello');
  assert.equal(hello.name, 'Alice');
  assert.equal(hello.comment, 'よろしく');
  a.ws.close();
  b.ws.close();
});

test('leaving notifies the peer with peer-left', async () => {
  const a = await connect();
  const b = await connect();
  sendJSON(a.ws, { type: 'find' });
  await waitFor(a.messages, (m) => m.some((x) => x.type === 'waiting'));
  sendJSON(b.ws, { type: 'find' });
  await waitFor(b.messages, (m) => m.some((x) => x.type === 'matched'));

  sendJSON(a.ws, { type: 'leave' });
  await waitFor(b.messages, (m) => m.some((x) => x.type === 'peer-left'));
  assert.ok(lastType(b.messages, 'peer-left'));
  a.ws.close();
  b.ws.close();
});

test('a disconnect notifies the still-connected peer', async () => {
  const a = await connect();
  const b = await connect();
  sendJSON(a.ws, { type: 'find' });
  await waitFor(a.messages, (m) => m.some((x) => x.type === 'waiting'));
  sendJSON(b.ws, { type: 'find' });
  await waitFor(b.messages, (m) => m.some((x) => x.type === 'matched'));

  a.ws.close(); // hard drop
  await waitFor(b.messages, (m) => m.some((x) => x.type === 'peer-left'));
  assert.ok(lastType(b.messages, 'peer-left'));
  b.ws.close();
});

test('cancel takes a client out of the queue so it will not match', async () => {
  const a = await connect();
  const b = await connect();
  sendJSON(a.ws, { type: 'find' });
  await waitFor(a.messages, (m) => m.some((x) => x.type === 'waiting'));
  sendJSON(a.ws, { type: 'cancel' });
  // give the server a tick to process the cancel
  await new Promise((r) => setTimeout(r, 50));
  sendJSON(b.ws, { type: 'find' });
  await waitFor(b.messages, (m) => m.some((x) => x.type === 'waiting'));
  // neither should be matched
  assert.equal(a.messages.some((m) => m.type === 'matched'), false);
  assert.equal(b.messages.some((m) => m.type === 'matched'), false);
  a.ws.close();
  b.ws.close();
});

test('two independent pairs do not cross-talk', async () => {
  const a = await connect();
  const b = await connect();
  const c = await connect();
  const d = await connect();
  // pair a-b
  sendJSON(a.ws, { type: 'find' });
  await waitFor(a.messages, (m) => m.some((x) => x.type === 'waiting'));
  sendJSON(b.ws, { type: 'find' });
  await waitFor(b.messages, (m) => m.some((x) => x.type === 'matched'));
  // pair c-d
  sendJSON(c.ws, { type: 'find' });
  await waitFor(c.messages, (m) => m.some((x) => x.type === 'waiting'));
  sendJSON(d.ws, { type: 'find' });
  await waitFor(d.messages, (m) => m.some((x) => x.type === 'matched'));

  sendJSON(a.ws, { type: 'chat', text: 'for-b', x: 50 });
  await waitFor(b.messages, (m) => m.some((x) => x.type === 'chat'));
  // c and d must not receive a's message
  assert.equal(c.messages.some((m) => m.type === 'chat'), false);
  assert.equal(d.messages.some((m) => m.type === 'chat'), false);
  [a, b, c, d].forEach((p) => p.ws.close());
});

test('static file server returns index.html at /', async () => {
  const res = await fetch(baseUrl + '/');
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /1 on 1 Cloud Chat/);
  assert.match(res.headers.get('content-type'), /text\/html/);
});

test('static file server serves module assets', async () => {
  const res = await fetch(baseUrl + '/core.js');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /javascript/);
});

test('static file server rejects path traversal', async () => {
  const res = await fetch(baseUrl + '/../server/server.js');
  assert.ok(res.status === 403 || res.status === 404);
});

test('unknown message types are ignored (no crash)', async () => {
  const a = await connect();
  sendJSON(a.ws, { type: 'not-a-real-type', foo: 1 });
  sendJSON(a.ws, 'this is not json at all');
  // still responsive afterwards
  sendJSON(a.ws, { type: 'find' });
  await waitFor(a.messages, (m) => m.some((x) => x.type === 'waiting'));
  a.ws.close();
});

test('sanitizeRelay clamps oversized text and drops oversized images', () => {
  const bigText = 'x'.repeat(1000);
  const out = sanitizeRelay({ type: 'chat', text: bigText, x: 10 });
  assert.equal(out.text.length, 200);

  const bigImg = 'data:image/jpeg;base64,' + 'A'.repeat(800_000);
  const out2 = sanitizeRelay({ type: 'chat', img: bigImg, x: 10 });
  assert.equal(out2.img, undefined); // too large -> dropped

  const smallImg = 'data:image/jpeg;base64,AAAA';
  const out3 = sanitizeRelay({ type: 'chat', img: smallImg, x: 10 });
  assert.equal(out3.img, smallImg);

  const withCaption = sanitizeRelay({ type: 'chat', img: 'data:image/jpeg;base64,AAAA', caption: 'c'.repeat(80), x: 1 });
  assert.equal(withCaption.caption.length, 50);

  const hello = sanitizeRelay({ type: 'hello', name: 'y'.repeat(40), comment: 'z'.repeat(80) });
  assert.equal(hello.name.length, 20);
  assert.equal(hello.comment.length, 50);
});
