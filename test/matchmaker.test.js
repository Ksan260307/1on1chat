import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Matchmaker } from '../server/matchmaker.js';

test('first client to find goes into the waiting queue', () => {
  const mm = new Matchmaker();
  const r = mm.find('a');
  assert.equal(r.status, 'waiting');
  assert.ok(mm.isWaiting('a'));
  assert.equal(mm.isMatched('a'), false);
});

test('second client is matched with the waiting one', () => {
  const mm = new Matchmaker();
  mm.find('a');
  const r = mm.find('b');
  assert.equal(r.status, 'matched');
  assert.equal(r.a, 'a');
  assert.equal(r.b, 'b');
  assert.ok(r.roomId);
  assert.ok(mm.isMatched('a'));
  assert.ok(mm.isMatched('b'));
  assert.equal(mm.isWaiting('a'), false);
});

test('peerOf resolves the partner in both directions', () => {
  const mm = new Matchmaker();
  mm.find('a');
  mm.find('b');
  assert.equal(mm.peerOf('a'), 'b');
  assert.equal(mm.peerOf('b'), 'a');
  assert.equal(mm.peerOf('nobody'), undefined);
});

test('the same id calling find twice never self-matches', () => {
  const mm = new Matchmaker();
  assert.equal(mm.find('a').status, 'waiting');
  assert.equal(mm.find('a').status, 'waiting'); // still just waiting, not matched
  assert.equal(mm.queue.length, 1); // no duplicate queue entries
  assert.equal(mm.isMatched('a'), false);
});

test('find while already matched reports already-matched and does not change state', () => {
  const mm = new Matchmaker();
  mm.find('a');
  const { roomId } = mm.find('b');
  const r = mm.find('a');
  assert.equal(r.status, 'already-matched');
  assert.equal(r.roomId, roomId);
  assert.equal(mm.peerOf('a'), 'b');
});

test('cancel removes a waiting client so it is not matched later', () => {
  const mm = new Matchmaker();
  mm.find('a');
  mm.cancel('a');
  assert.equal(mm.isWaiting('a'), false);
  const r = mm.find('b'); // b should now wait, not match the cancelled a
  assert.equal(r.status, 'waiting');
});

test('leave from a room returns the peer and clears both mappings', () => {
  const mm = new Matchmaker();
  mm.find('a');
  mm.find('b');
  const r = mm.leave('a');
  assert.equal(r.peer, 'b');
  assert.ok(r.roomId);
  assert.equal(mm.isMatched('a'), false);
  assert.equal(mm.isMatched('b'), false);
  assert.equal(mm.peerOf('b'), undefined);
});

test('leave while only waiting just dequeues and returns nothing', () => {
  const mm = new Matchmaker();
  mm.find('a');
  const r = mm.leave('a');
  assert.deepEqual(r, {});
  assert.equal(mm.isWaiting('a'), false);
});

test('three clients: two pair up, the third keeps waiting', () => {
  const mm = new Matchmaker();
  assert.equal(mm.find('a').status, 'waiting');
  assert.equal(mm.find('b').status, 'matched');
  assert.equal(mm.find('c').status, 'waiting');
  assert.equal(mm.peerOf('a'), 'b');
  assert.ok(mm.isWaiting('c'));
});

test('after a pair leaves, a new client matches the leftover waiter', () => {
  const mm = new Matchmaker();
  mm.find('a'); // waiting
  mm.find('b'); // matched with a
  mm.find('c'); // waiting
  mm.leave('a'); // a & b room torn down
  const r = mm.find('d'); // d should match the still-waiting c
  assert.equal(r.status, 'matched');
  assert.deepEqual([r.a, r.b].sort(), ['c', 'd']);
});

test('rooms get unique ids', () => {
  const mm = new Matchmaker();
  mm.find('a'); const r1 = mm.find('b');
  mm.find('c'); const r2 = mm.find('d');
  assert.notEqual(r1.roomId, r2.roomId);
});
