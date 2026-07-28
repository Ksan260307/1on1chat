/**
 * Matchmaker — pure matchmaking logic (no I/O, fully unit-testable).
 *
 * Maintains a FIFO queue of clients waiting for a partner and a set of
 * active 1:1 rooms. Designed so the same client id can never be matched
 * with itself and every operation keeps the internal maps consistent.
 */
export class Matchmaker {
  constructor() {
    /** @type {string[]} ids waiting for a partner */
    this.queue = [];
    /** @type {Map<string,[string,string]>} roomId -> [idA, idB] */
    this.rooms = new Map();
    /** @type {Map<string,string>} clientId -> roomId */
    this.roomOf = new Map();
    this._seq = 0;
  }

  /**
   * Ask to be matched.
   * @returns {{status:'matched',roomId:string,a:string,b:string}
   *          |{status:'waiting'}
   *          |{status:'already-matched',roomId:string}}
   */
  find(id) {
    const existing = this.roomOf.get(id);
    if (existing) return { status: 'already-matched', roomId: existing };

    // idempotent: never allow the same id to occupy two queue slots / self-match
    this._dequeue(id);

    if (this.queue.length > 0) {
      const partner = this.queue.shift();
      const roomId = 'room-' + (++this._seq);
      this.rooms.set(roomId, [partner, id]);
      this.roomOf.set(partner, roomId);
      this.roomOf.set(id, roomId);
      return { status: 'matched', roomId, a: partner, b: id };
    }

    this.queue.push(id);
    return { status: 'waiting' };
  }

  /** Remove a client from the waiting queue (no-op if not waiting). */
  cancel(id) {
    this._dequeue(id);
  }

  /** @returns {string|undefined} the partner id, if the client is in a room */
  peerOf(id) {
    const roomId = this.roomOf.get(id);
    if (!roomId) return undefined;
    const [a, b] = this.rooms.get(roomId);
    return a === id ? b : a;
  }

  /** @returns {boolean} */
  isMatched(id) {
    return this.roomOf.has(id);
  }

  /** @returns {boolean} */
  isWaiting(id) {
    return this.queue.includes(id);
  }

  /**
   * Fully remove a client: dequeue and tear down its room if any.
   * @returns {{roomId?:string, peer?:string}}
   */
  leave(id) {
    this._dequeue(id);
    const roomId = this.roomOf.get(id);
    if (!roomId) return {};
    const [a, b] = this.rooms.get(roomId);
    const peer = a === id ? b : a;
    this.rooms.delete(roomId);
    this.roomOf.delete(a);
    this.roomOf.delete(b);
    return { roomId, peer };
  }

  _dequeue(id) {
    const i = this.queue.indexOf(id);
    if (i >= 0) this.queue.splice(i, 1);
  }
}
