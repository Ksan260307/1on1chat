/**
 * core.js — pure, DOM-free logic shared by the browser app and the tests.
 * Nothing here touches `window`, `document`, or the network directly, so it
 * can be imported and unit-tested under plain Node.
 */

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (m) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]
  ));
}

export function avatarInitial(name) {
  const t = (name || '').trim();
  return t ? t.charAt(0).toUpperCase() : '?';
}

/** Compute resized dimensions that fit within `max` while keeping aspect ratio. */
export function computeResize(w, h, max) {
  if (w <= max && h <= max) return { w, h };
  if (w >= h) return { w: max, h: Math.round((h * max) / w) };
  return { w: Math.round((w * max) / h), h: max };
}

/** Clamp/normalise a profile object. */
export function validateProfile(profile = {}) {
  const name = String(profile.name || '').trim().slice(0, 20);
  const comment = String(profile.comment || '').trim().slice(0, 50);
  return { name: name || 'ゲスト', comment };
}

export function loadProfile(storage) {
  try {
    const p = JSON.parse(storage.getItem('cloudchat.profile'));
    if (p && p.name) return validateProfile(p);
  } catch { /* ignore */ }
  return { name: 'ゲスト', comment: '' };
}

export function saveProfile(storage, profile) {
  const v = validateProfile(profile);
  storage.setItem('cloudchat.profile', JSON.stringify(v));
  return v;
}

/**
 * Advance one cloud by a single animation step. Light physics:
 *  - buoyancy eases the vertical velocity toward its target lift (upward),
 *  - a gentle oscillating wind nudges the horizontal velocity,
 *  - air drag bleeds off horizontal momentum, so a cloud "thrown" on release
 *    coasts and slows before the buoyancy floats it back up.
 * Mutates and returns the cloud. Skipped entirely while being dragged.
 */
export function stepCloud(c, opts = {}) {
  const dt = opts.dt == null ? 1 : opts.dt;
  if (c.dragging) return c;
  c.phase = (c.phase || 0) + 0.02 * dt;
  const wind = Math.sin(c.phase) * (c.swayAmp || 0);
  // ease the vertical velocity toward -lift (buoyancy / terminal rise speed)
  c.vy = (c.vy || 0) + ((-(c.lift || 0)) - (c.vy || 0)) * 0.03 * dt;
  // wind force + horizontal air drag (momentum decays)
  c.vx = (c.vx || 0) * Math.pow(0.94, dt) + wind * dt;
  c.x += c.vx * dt;
  c.y += c.vy * dt;
  return c;
}

/** A cloud is alive until it has floated fully above the top edge. */
export function isCloudAlive(c) {
  return c.y >= -(c.h + 40);
}

/**
 * Create the transport-agnostic chat client / state machine.
 *
 * @param {object} deps
 * @param {(obj:object)=>void} deps.send        - transmit a message to the server
 * @param {()=>{name:string,comment:string}} deps.getProfile
 * @param {object} [deps.handlers]              - onState/onCloud/onLog/onToast/onPeerProfile
 */
export function createChatClient(deps) {
  const send = deps.send;
  const getProfile = deps.getProfile;
  const h = {
    onState() {}, onCloud() {}, onLog() {}, onToast() {}, onPeerProfile() {},
    ...(deps.handlers || {}),
  };

  let state = 'idle'; // idle | searching | matched
  let peer = { name: 'あいて', comment: '' };

  function setState(s, info) {
    state = s;
    h.onState(s, info || {});
  }

  function randomX() {
    return 20 + Math.random() * 60;
  }

  function find() {
    if (state === 'matched' || state === 'searching') return;
    setState('searching');
    send({ type: 'find' });
    h.onLog('sys', 'マッチングを開始しました。');
  }

  function cancel() {
    if (state !== 'searching') return;
    send({ type: 'cancel' });
    setState('idle');
    h.onLog('sys', 'マッチングを中止しました。');
  }

  function shareProfile() {
    if (state !== 'matched') return;
    const p = getProfile();
    send({ type: 'hello', name: p.name, comment: p.comment });
  }

  function sendText(text) {
    const t = String(text || '').trim();
    if (!t || state !== 'matched') return false;
    const x = randomX();
    const name = getProfile().name;
    send({ type: 'chat', text: t, name, x });
    h.onCloud({ text: t, mine: true, name, x });
    h.onLog('me', `${name}(あなた)：${t}`);
    return true;
  }

  function sendImage(dataUrl) {
    if (!dataUrl || state !== 'matched') return false;
    const x = randomX();
    const name = getProfile().name;
    send({ type: 'chat', img: dataUrl, name, x });
    h.onCloud({ img: dataUrl, mine: true, name, x });
    h.onLog('me', `${name}(あなた)：[画像]`);
    return true;
  }

  function endRoom(byPeer) {
    if (state !== 'matched') return;
    h.onLog('sys', byPeer ? `【切断】${peer.name} さんが退出しました。` : '【切断】通話を終了しました。');
    h.onToast(byPeer ? `${peer.name} さんが退出しました` : '切断しました');
    setState('idle');
    peer = { name: 'あいて', comment: '' };
  }

  function leave() {
    if (state !== 'matched') return;
    send({ type: 'leave' });
    endRoom(false);
  }

  function handleServerMessage(msg) {
    if (!msg || !msg.type) return;
    switch (msg.type) {
      case 'welcome':
        h.onLog('sys', 'サーバーに接続しました。');
        break;
      case 'waiting':
        h.onLog('sys', 'あいてを待っています…');
        break;
      case 'matched':
        setState('matched');
        h.onLog('sys', '【接続】マッチングしました。');
        h.onToast('繋がりました ☁');
        shareProfile();
        break;
      case 'hello':
        peer = { name: msg.name || 'あいて', comment: msg.comment || '' };
        h.onPeerProfile(peer);
        h.onState('matched', { peerName: peer.name });
        if (peer.comment) h.onLog('you', `${peer.name}：「${peer.comment}」`);
        break;
      case 'chat':
        h.onCloud({ text: msg.text, img: msg.img, mine: false, name: msg.name || peer.name, x: msg.x });
        if (msg.text) h.onLog('you', `${msg.name || peer.name}：${msg.text}`);
        if (msg.img) h.onLog('you', `${msg.name || peer.name}：[画像]`);
        break;
      case 'peer-left':
        endRoom(true);
        break;
      default:
        break;
    }
  }

  return {
    find,
    cancel,
    leave,
    sendText,
    sendImage,
    shareProfile,
    handleServerMessage,
    get state() { return state; },
    get peer() { return { ...peer }; },
  };
}
