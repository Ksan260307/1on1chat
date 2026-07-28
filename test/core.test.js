import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeHtml,
  avatarInitial,
  computeResize,
  validateProfile,
  loadProfile,
  saveProfile,
  stepCloud,
  isCloudAlive,
  createChatClient,
} from '../docs/core.js';

// ---------- small pure helpers ----------
test('escapeHtml neutralises HTML-significant characters', () => {
  assert.equal(escapeHtml('<b>&"\'</b>'), '&lt;b&gt;&amp;&quot;&#39;&lt;/b&gt;');
  assert.equal(escapeHtml('plain'), 'plain');
});

test('avatarInitial returns the uppercased first char or a placeholder', () => {
  assert.equal(avatarInitial('alice'), 'A');
  assert.equal(avatarInitial('  bob'), 'B');
  assert.equal(avatarInitial(''), '?');
  assert.equal(avatarInitial(null), '?');
  assert.equal(avatarInitial('さくら'), 'さ');
});

test('computeResize keeps small images and scales large ones by the long edge', () => {
  assert.deepEqual(computeResize(300, 200, 480), { w: 300, h: 200 });
  assert.deepEqual(computeResize(960, 480, 480), { w: 480, h: 240 });
  assert.deepEqual(computeResize(480, 960, 480), { w: 240, h: 480 });
  assert.deepEqual(computeResize(480, 480, 480), { w: 480, h: 480 });
});

test('validateProfile trims, caps lengths and defaults the name', () => {
  assert.deepEqual(validateProfile({ name: '  Al  ', comment: ' hi ' }), { name: 'Al', comment: 'hi' });
  assert.deepEqual(validateProfile({ name: '', comment: '' }), { name: 'ゲスト', comment: '' });
  const long = validateProfile({ name: 'x'.repeat(50), comment: 'y'.repeat(80) });
  assert.equal(long.name.length, 20);
  assert.equal(long.comment.length, 50);
  assert.deepEqual(validateProfile(), { name: 'ゲスト', comment: '' });
});

// ---------- storage-backed profile ----------
function mockStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    _data: data,
  };
}

test('loadProfile falls back to a guest profile when storage is empty or broken', () => {
  assert.deepEqual(loadProfile(mockStorage()), { name: 'ゲスト', comment: '' });
  assert.deepEqual(loadProfile(mockStorage({ 'cloudchat.profile': 'not json' })), { name: 'ゲスト', comment: '' });
});

test('saveProfile then loadProfile round-trips a normalised profile', () => {
  const s = mockStorage();
  const saved = saveProfile(s, { name: ' Mika ', comment: ' hello ' });
  assert.deepEqual(saved, { name: 'Mika', comment: 'hello' });
  assert.deepEqual(loadProfile(s), { name: 'Mika', comment: 'hello' });
});

// ---------- cloud physics ----------
test('stepCloud floats a cloud upward via buoyancy', () => {
  const c = { x: 100, y: 500, vx: 0, vy: 0, lift: 1, phase: 0, swayAmp: 0, dragging: false, h: 80 };
  stepCloud(c);
  assert.ok(c.vy < 0, 'gains upward (negative) velocity');
  assert.ok(c.y < 500, 'moves up');
  assert.ok(c.phase > 0, 'wind phase advances');
});

test('stepCloud keeps accelerating toward the target lift over time', () => {
  const c = { x: 0, y: 500, vx: 0, vy: 0, lift: 1, phase: 0, swayAmp: 0, dragging: false, h: 80 };
  stepCloud(c);
  const v1 = c.vy;
  stepCloud(c);
  assert.ok(c.vy < v1, 'upward velocity grows on the next step');
});

test('stepCloud applies air drag so a thrown cloud coasts and slows', () => {
  const c = { x: 0, y: 500, vx: 10, vy: 0, lift: 0, phase: 0, swayAmp: 0, dragging: false, h: 80 };
  stepCloud(c);
  assert.ok(c.x > 0, 'moves in the throw direction');
  assert.ok(c.vx < 10 && c.vx > 0, 'horizontal velocity decays but persists');
});

test('stepCloud does not move a cloud while it is being dragged', () => {
  const c = { x: 100, y: 500, vx: 5, vy: 5, lift: 1, phase: 0, swayAmp: 0.1, dragging: true, h: 80 };
  stepCloud(c);
  assert.equal(c.y, 500);
  assert.equal(c.x, 100);
});

test('isCloudAlive is true on screen and false once above the top edge', () => {
  assert.equal(isCloudAlive({ y: 10, h: 80 }), true);
  assert.equal(isCloudAlive({ y: -200, h: 80 }), false);
});

// ---------- chat client state machine ----------
function makeClient(overrides = {}) {
  const sent = [];
  const events = [];
  const handlers = {
    onState: (s, info) => events.push(['state', s, info]),
    onCloud: (d) => events.push(['cloud', d]),
    onLog: (k, t) => events.push(['log', k, t]),
    onToast: (t) => events.push(['toast', t]),
    onPeerProfile: (p) => events.push(['peer', p]),
  };
  const client = createChatClient({
    send: (obj) => sent.push(obj),
    getProfile: () => ({ name: 'Me', comment: 'hi' }),
    handlers,
    ...overrides,
  });
  return { client, sent, events };
}

test('find transitions to searching and sends a find message', () => {
  const { client, sent, events } = makeClient();
  client.find();
  assert.equal(client.state, 'searching');
  assert.deepEqual(sent, [{ type: 'find' }]);
  assert.ok(events.some((e) => e[0] === 'state' && e[1] === 'searching'));
});

test('find is a no-op while already searching or matched', () => {
  const { client, sent } = makeClient();
  client.find();
  client.find();
  assert.equal(sent.filter((m) => m.type === 'find').length, 1);
});

test('cancel from searching returns to idle and sends cancel', () => {
  const { client, sent } = makeClient();
  client.find();
  client.cancel();
  assert.equal(client.state, 'idle');
  assert.ok(sent.some((m) => m.type === 'cancel'));
});

test('sendText only works when matched and emits a mine cloud + log', () => {
  const { client, sent, events } = makeClient();
  assert.equal(client.sendText('hi'), false); // not matched yet
  client.handleServerMessage({ type: 'matched', roomId: 'r1' });
  assert.equal(client.state, 'matched');
  assert.equal(client.sendText('  こんにちは  '), true);
  const chat = sent.find((m) => m.type === 'chat' && m.text);
  assert.equal(chat.text, 'こんにちは');
  const cloud = events.find((e) => e[0] === 'cloud');
  assert.equal(cloud[1].mine, true);
  assert.equal(cloud[1].text, 'こんにちは');
});

test('sendText ignores empty/whitespace input', () => {
  const { client } = makeClient();
  client.handleServerMessage({ type: 'matched', roomId: 'r1' });
  assert.equal(client.sendText('   '), false);
  assert.equal(client.sendText(''), false);
});

test('sendImage relays a data url and spawns a mine cloud', () => {
  const { client, sent, events } = makeClient();
  client.handleServerMessage({ type: 'matched', roomId: 'r1' });
  assert.equal(client.sendImage('data:image/jpeg;base64,AAAA'), true);
  const chat = sent.find((m) => m.type === 'chat' && m.img);
  assert.ok(chat.img.startsWith('data:image'));
  const cloud = events.find((e) => e[0] === 'cloud' && e[1].img);
  assert.equal(cloud[1].mine, true);
});

test('on matched the client shares its own profile via hello', () => {
  const { client, sent } = makeClient();
  client.handleServerMessage({ type: 'matched', roomId: 'r1' });
  const hello = sent.find((m) => m.type === 'hello');
  assert.equal(hello.name, 'Me');
  assert.equal(hello.comment, 'hi');
});

test('receiving hello records the peer profile and logs their comment', () => {
  const { client, events } = makeClient();
  client.handleServerMessage({ type: 'matched', roomId: 'r1' });
  client.handleServerMessage({ type: 'hello', name: 'Alice', comment: 'よろしく' });
  assert.equal(client.peer.name, 'Alice');
  assert.ok(events.some((e) => e[0] === 'log' && e[1] === 'you' && e[2].includes('よろしく')));
});

test('receiving a chat spawns a non-mine cloud and logs it', () => {
  const { client, events } = makeClient();
  client.handleServerMessage({ type: 'matched', roomId: 'r1' });
  client.handleServerMessage({ type: 'hello', name: 'Alice', comment: '' });
  client.handleServerMessage({ type: 'chat', text: 'やあ', x: 30 });
  const cloud = events.find((e) => e[0] === 'cloud' && e[1].mine === false);
  assert.equal(cloud[1].text, 'やあ');
  assert.equal(cloud[1].name, 'Alice');
});

test('peer-left returns the client to idle with a toast', () => {
  const { client, events } = makeClient();
  client.handleServerMessage({ type: 'matched', roomId: 'r1' });
  client.handleServerMessage({ type: 'hello', name: 'Alice', comment: '' });
  client.handleServerMessage({ type: 'peer-left' });
  assert.equal(client.state, 'idle');
  assert.ok(events.some((e) => e[0] === 'toast' && e[1].includes('退出')));
});

test('leave sends a leave message and goes idle', () => {
  const { client, sent } = makeClient();
  client.handleServerMessage({ type: 'matched', roomId: 'r1' });
  client.leave();
  assert.ok(sent.some((m) => m.type === 'leave'));
  assert.equal(client.state, 'idle');
});

test('unknown / malformed server messages are ignored safely', () => {
  const { client } = makeClient();
  assert.doesNotThrow(() => {
    client.handleServerMessage(undefined);
    client.handleServerMessage({});
    client.handleServerMessage({ type: 'bogus' });
  });
  assert.equal(client.state, 'idle');
});
