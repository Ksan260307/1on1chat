import {
  computeResize,
  loadProfile,
  saveProfile,
  validateProfile,
  stepCloud,
  isCloudAlive,
  createChatClient,
} from './core.js';
import { createCloudElement, appendLog, timeStamp, avatarMarkup } from './ui.js';

const $ = (s) => document.querySelector(s);

// ---------- elements ----------
const sky = $('#sky');
const hint = $('#hint');
const matchBtn = $('#matchBtn');
const msgInput = $('#msgInput');
const sendBtn = $('#sendBtn');
const imgBtn = $('#imgBtn');
const fileInput = $('#fileInput');
const logBody = $('#logBody');
const consolePane = $('#console');
const toastEl = $('#toast');
const logsToggle = $('#logsToggle');

const youAv = $('#youAv');
const youName = $('#youName');
const youStatus = $('#youStatus');
const otherPill = $('#otherPill');
const otherAv = $('#otherAv');
const otherName = $('#otherName');
const connector = $('#connector');

// ---------- profile ----------
let profile = validateProfile(loadProfile(window.localStorage));

function paintSelf() {
  youAv.innerHTML = avatarMarkup(profile.name, 30);
  youName.textContent = profile.name;
}

// ---------- logging / toast ----------
function log(kind, text) {
  if (!logsToggle.checked) return; // "Logs" off -> stop recording
  appendLog(document, logBody, kind, text, timeStamp());
}
let toastTimer;
function toast(text) {
  toastEl.textContent = text;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
}

// ---------- header state ----------
function showPeer(name) {
  otherName.textContent = name || 'あいて';
  otherAv.innerHTML = avatarMarkup(name || 'あいて', 30);
  otherPill.hidden = false;
  connector.hidden = false;
}
function hidePeer() {
  otherPill.hidden = true;
  connector.hidden = true;
}

// ---------- clouds ----------
const clouds = [];
const MAX_CLOUDS = 40;

function spawnCloud(data) {
  while (clouds.length >= MAX_CLOUDS) {
    const old = clouds.shift();
    old.el.remove();
  }
  const el = createCloudElement(document, data);
  sky.appendChild(el);

  const W = window.innerWidth;
  const H = window.innerHeight;
  const cw = el.offsetWidth || 200;
  const ch = el.offsetHeight || 80;
  const baseX = data.x != null ? (data.x / 100) * W : Math.random() * W;
  const cloud = {
    el,
    x: Math.max(10, Math.min(W - cw - 10, baseX - cw / 2)),
    y: H + 30,
    vx: (Math.random() - 0.5) * 0.3,
    vy: 0,
    lift: 0.3 + Math.random() * 0.35,     // target upward speed (buoyancy)
    swayAmp: 0.015 + Math.random() * 0.025, // wind strength
    phase: Math.random() * Math.PI * 2,
    dragging: false,
    w: cw,
    h: ch,
  };
  place(cloud);
  clouds.push(cloud);
  attachDrag(cloud);
}

function place(c) {
  c.el.style.transform = `translate(${c.x}px, ${c.y}px)`;
}

function frame() {
  for (let i = clouds.length - 1; i >= 0; i--) {
    const c = clouds[i];
    stepCloud(c);
    if (!c.dragging) place(c);
    if (!isCloudAlive(c) || c.x < -(c.w + 160) || c.x > window.innerWidth + 160) {
      c.el.remove();
      clouds.splice(i, 1);
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function attachDrag(c) {
  let sx, sy, ox, oy, lastX, lastY, lastT, vX, vY;
  const el = c.el;
  el.addEventListener('pointerdown', (e) => {
    c.dragging = true;
    el.classList.add('dragging');
    el.setPointerCapture(e.pointerId);
    sx = e.clientX; sy = e.clientY; ox = c.x; oy = c.y;
    lastX = e.clientX; lastY = e.clientY; lastT = performance.now();
    vX = 0; vY = 0;
    e.preventDefault();
  });
  el.addEventListener('pointermove', (e) => {
    if (!c.dragging) return;
    c.x = ox + (e.clientX - sx);
    c.y = oy + (e.clientY - sy);
    place(c);
    // track pointer velocity to throw the cloud on release
    const t = performance.now();
    const dtm = Math.max(8, t - lastT);
    vX = ((e.clientX - lastX) / dtm) * 16;
    vY = ((e.clientY - lastY) / dtm) * 16;
    lastX = e.clientX; lastY = e.clientY; lastT = t;
  });
  const release = (e) => {
    if (!c.dragging) return;
    c.dragging = false;
    el.classList.remove('dragging');
    // impart a little throw momentum (clamped); physics then takes over
    c.vx = Math.max(-22, Math.min(22, vX || 0));
    c.vy = Math.max(-22, Math.min(22, vY || 0));
    try { el.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
  };
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);
}

// ---------- image compression ----------
function compressImage(file, cb) {
  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      const { w, h } = computeResize(img.width, img.height, 480);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      cb(canvas.toDataURL('image/jpeg', 0.6));
    };
    img.onerror = () => toast('画像を読み込めませんでした');
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

// ---------- chat client ----------
let socket = null;
let reconnectTimer = null;

const client = createChatClient({
  send: (obj) => {
    if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(obj));
  },
  getProfile: () => profile,
  handlers: {
    onState: (state, info) => {
      if (state === 'searching') {
        youStatus.textContent = 'マッチング中…';
        matchBtn.textContent = '✕ 探すのをやめる';
        matchBtn.classList.add('stop');
      } else if (state === 'matched') {
        youStatus.textContent = 'マッチング';
        if (info.peerName) showPeer(info.peerName);
        matchBtn.textContent = '🔌 切断する';
        matchBtn.classList.remove('stop');
        enableChat(true);
        hint.classList.add('hidden');
      } else {
        youStatus.textContent = '未接続';
        hidePeer();
        matchBtn.textContent = '🔍 マッチング';
        matchBtn.classList.remove('stop');
        enableChat(false);
      }
    },
    onCloud: (data) => spawnCloud(data),
    onLog: (kind, text) => log(kind, text),
    onToast: (text) => toast(text),
    onPeerProfile: (peer) => showPeer(peer.name),
  },
});

function enableChat(on) {
  msgInput.disabled = !on;
  sendBtn.disabled = !on;
  imgBtn.disabled = !on;
  msgInput.placeholder = on ? 'メッセージを入力…' : '接続すると話せます…';
}

// ---------- websocket ----------
function serverUrl() {
  const override = window.CLOUDCHAT_SERVER || new URLSearchParams(location.search).get('server');
  if (override) return override;
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = location.host || 'localhost:3000';
  return `${proto}//${host}`;
}

function connect() {
  try {
    socket = new WebSocket(serverUrl());
  } catch {
    scheduleReconnect();
    return;
  }
  socket.addEventListener('open', () => {
    if (client.state === 'idle') youStatus.textContent = '未接続';
  });
  socket.addEventListener('message', (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    client.handleServerMessage(msg);
  });
  socket.addEventListener('close', () => {
    if (client.state !== 'idle') log('err', 'サーバーとの接続が切れました。再接続します…');
    scheduleReconnect();
  });
  socket.addEventListener('error', () => { try { socket.close(); } catch { /* ignore */ } });
}
function scheduleReconnect() {
  clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(connect, 1500);
}

// ---------- UI wiring ----------
matchBtn.addEventListener('click', () => {
  if (client.state === 'idle') client.find();
  else if (client.state === 'searching') client.cancel();
  else if (client.state === 'matched') client.leave();
});

function doSend() {
  if (client.sendText(msgInput.value)) msgInput.value = '';
}
sendBtn.addEventListener('click', doSend);
msgInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); doSend(); }
});
imgBtn.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (file) compressImage(file, (url) => client.sendImage(url));
  fileInput.value = '';
});

// console
$('#consoleBtn').addEventListener('click', () => {
  consolePane.classList.toggle('show');
  $('#consoleBtn').classList.toggle('active', consolePane.classList.contains('show'));
});
$('#closeConsole').addEventListener('click', () => {
  consolePane.classList.remove('show');
  $('#consoleBtn').classList.remove('active');
});
$('#clearLog').addEventListener('click', () => { logBody.innerHTML = ''; });

// profile modal
const profileModal = $('#profileModal');
const nameInput = $('#nameInput');
const commentInput = $('#commentInput');
const commentCount = $('#commentCount');
const avPreview = $('#avPreview');

function openProfile() {
  nameInput.value = profile.name === 'ゲスト' ? '' : profile.name;
  commentInput.value = profile.comment || '';
  commentCount.textContent = commentInput.value.length;
  avPreview.innerHTML = avatarMarkup(nameInput.value || '?', 52);
  profileModal.classList.add('show');
}
$('#profileBtn').addEventListener('click', openProfile);
$('#cancelProfile').addEventListener('click', () => profileModal.classList.remove('show'));
nameInput.addEventListener('input', () => { avPreview.innerHTML = avatarMarkup(nameInput.value || '?', 52); });
commentInput.addEventListener('input', () => { commentCount.textContent = commentInput.value.length; });
$('#saveProfile').addEventListener('click', () => {
  profile = saveProfile(window.localStorage, { name: nameInput.value, comment: commentInput.value });
  paintSelf();
  profileModal.classList.remove('show');
  toast('プロフィールを保存しました');
  log('sys', `プロフィール更新：${profile.name}`);
  client.shareProfile();
});
profileModal.addEventListener('click', (e) => {
  if (e.target === profileModal) profileModal.classList.remove('show');
});

window.addEventListener('beforeunload', () => {
  if (client.state === 'matched') client.leave();
});

// ---------- boot ----------
paintSelf();
log('sys', '1 on 1 Cloud Chat を起動しました。');
if (profile.name === 'ゲスト') log('sys', '右上の ☺ からプロフィールを設定できます。');
youStatus.textContent = '接続中…';
enableChat(false);
connect();
