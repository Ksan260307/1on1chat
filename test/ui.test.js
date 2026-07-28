import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import {
  createCloudElement,
  appendLog,
  timeStamp,
  cloudRole,
  avatarMarkup,
} from '../docs/ui.js';

let document;

before(() => {
  const dom = new JSDOM('<!DOCTYPE html><body></body>');
  document = dom.window.document;
});

// ---------- role colours ----------
test('cloudRole maps sender + image flag to the four colour roles', () => {
  assert.equal(cloudRole(true, false), 'me-text');
  assert.equal(cloudRole(false, false), 'other-text');
  assert.equal(cloudRole(true, true), 'me-img');
  assert.equal(cloudRole(false, true), 'other-img');
});

// ---------- cloud element ----------
test('createCloudElement builds a fluffy text cloud with lobes and body', () => {
  const el = createCloudElement(document, { text: 'hello', name: 'Alice', mine: false });
  assert.ok(el.classList.contains('cloud'));
  assert.ok(el.classList.contains('role-other-text'));
  assert.ok(el.classList.contains('other'));
  assert.ok(el.querySelector('.body'));
  assert.equal(el.querySelectorAll('.lobe').length, 5);
  assert.equal(el.querySelector('.txt').textContent, 'hello');
  assert.ok(el.querySelector('.pause-badge'), 'has a pause badge for drag state');
  assert.equal(el.dataset.name, 'Alice');
});

test('createCloudElement applies my dusty-blue text role', () => {
  const el = createCloudElement(document, { text: 'hi', name: 'Me', mine: true });
  assert.ok(el.classList.contains('role-me-text'));
  assert.ok(el.classList.contains('mine'));
});

test('createCloudElement renders an image cloud with paperclip and caption', () => {
  const el = createCloudElement(document, {
    img: 'data:image/jpeg;base64,AAAA', name: 'Me', mine: true, caption: 'これ美味しい！',
  });
  assert.ok(el.classList.contains('role-me-img'));
  const img = el.querySelector('.img-wrap img');
  assert.ok(img);
  assert.match(img.getAttribute('src'), /^data:image\/jpeg/);
  assert.ok(el.querySelector('.clip'), 'has the paperclip decoration');
  assert.equal(el.querySelector('.cap').textContent, 'これ美味しい！');
  assert.equal(el.querySelector('.txt'), null);
});

test('other image cloud uses the beige role', () => {
  const el = createCloudElement(document, { img: 'data:image/jpeg;base64,AAAA', name: 'Alice', mine: false });
  assert.ok(el.classList.contains('role-other-img'));
});

test('createCloudElement escapes XSS in text (no injected element)', () => {
  const el = createCloudElement(document, { text: '<img src=x onerror=alert(1)>', name: 'x', mine: false });
  assert.equal(el.querySelector('.txt').textContent, '<img src=x onerror=alert(1)>');
  assert.equal(el.querySelectorAll('img').length, 0);
});

test('createCloudElement escapes XSS in caption', () => {
  const el = createCloudElement(document, {
    img: 'data:image/jpeg;base64,AAAA', name: 'x', mine: false, caption: '<b>bad</b>',
  });
  assert.equal(el.querySelector('.cap').textContent, '<b>bad</b>');
  assert.equal(el.querySelector('.cap b'), null);
});

// ---------- console log ----------
test('appendLog adds a coloured row with timestamp and text', () => {
  const container = document.createElement('div');
  const row = appendLog(document, container, 'me', 'ping', '12:34:56');
  assert.equal(container.children.length, 1);
  assert.ok(row.querySelector('.m.me'));
  assert.equal(row.querySelector('.t').textContent, '12:34:56');
  assert.equal(row.querySelector('.m').textContent, 'ping');
});

test('appendLog escapes text content', () => {
  const container = document.createElement('div');
  appendLog(document, container, 'you', '<b>hi</b>', '00:00:00');
  assert.equal(container.querySelectorAll('b').length, 0);
  assert.equal(container.querySelector('.m').textContent, '<b>hi</b>');
});

test('appendLog accumulates rows in order (console history)', () => {
  const container = document.createElement('div');
  appendLog(document, container, 'sys', 'one', '00:00:01');
  appendLog(document, container, 'sys', 'two', '00:00:02');
  assert.equal(container.children.length, 2);
  assert.equal(container.children[0].querySelector('.m').textContent, 'one');
  assert.equal(container.children[1].querySelector('.m').textContent, 'two');
});

test('timeStamp formats hh:mm:ss', () => {
  assert.equal(timeStamp(new Date('2024-01-01T09:08:07')), '09:08:07');
});

// ---------- avatars ----------
test('avatarMarkup returns a deterministic SVG seeded by name', () => {
  const a1 = avatarMarkup('Alice', 40);
  const a2 = avatarMarkup('Alice', 40);
  assert.match(a1, /^<svg[\s\S]*<\/svg>$/);
  assert.equal(a1, a2, 'same name -> same avatar');
  assert.match(a1, /width="40"/);
});

test('avatarMarkup differs for different names and escapes the label', () => {
  assert.notEqual(avatarMarkup('Alice'), avatarMarkup('Bob'));
  const evil = avatarMarkup('"><script>alert(1)</script>');
  assert.equal(evil.includes('<script>'), false);
});
