/**
 * relay.js — transport-agnostic message handling shared by the Node server
 * (`server.js`) and the Deno Deploy server (`deno_server.ts`). Contains the
 * payload sanitiser and the dispatcher that drives the Matchmaker.
 */

export const MAX_TEXT = 200;
export const MAX_NAME = 20;
export const MAX_COMMENT = 50;
export const MAX_IMG_CHARS = 700_000; // ~ a compressed 480px JPEG data URL

/** Whitelist + clamp fields before relaying a peer message. */
export function sanitizeRelay(msg) {
  if (msg.type === 'chat') {
    const out = { type: 'chat', x: typeof msg.x === 'number' ? msg.x : 50 };
    if (typeof msg.text === 'string' && msg.text.length) out.text = msg.text.slice(0, MAX_TEXT);
    if (typeof msg.name === 'string') out.name = msg.name.slice(0, MAX_NAME);
    if (typeof msg.caption === 'string' && msg.caption.length) out.caption = msg.caption.slice(0, MAX_COMMENT);
    if (typeof msg.img === 'string' && msg.img.length <= MAX_IMG_CHARS) out.img = msg.img;
    return out;
  }
  if (msg.type === 'hello') {
    return {
      type: 'hello',
      name: String(msg.name || 'あいて').slice(0, MAX_NAME),
      comment: String(msg.comment || '').slice(0, MAX_COMMENT),
    };
  }
  return { type: msg.type };
}

/**
 * Build the message dispatcher.
 * @param {import('./matchmaker.js').Matchmaker} mm
 * @param {(id:string, obj:object)=>void} sendTo - deliver an object to a client id
 */
export function createDispatcher(mm, sendTo) {
  function handle(id, msg) {
    if (!msg || typeof msg.type !== 'string') return;
    switch (msg.type) {
      case 'find': {
        const r = mm.find(id);
        if (r.status === 'matched') {
          sendTo(r.a, { type: 'matched', roomId: r.roomId });
          sendTo(r.b, { type: 'matched', roomId: r.roomId });
        } else if (r.status === 'waiting') {
          sendTo(id, { type: 'waiting' });
        }
        break;
      }
      case 'cancel':
        mm.cancel(id);
        break;
      case 'chat':
      case 'hello': {
        const peer = mm.peerOf(id);
        if (peer != null) sendTo(peer, sanitizeRelay(msg));
        break;
      }
      case 'leave': {
        const { peer } = mm.leave(id);
        if (peer != null) sendTo(peer, { type: 'peer-left' });
        break;
      }
      default:
        break;
    }
  }

  function close(id) {
    const { peer } = mm.leave(id);
    if (peer != null) sendTo(peer, { type: 'peer-left' });
  }

  return { handle, close };
}
