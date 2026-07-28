/**
 * ui.js — DOM construction helpers. Every function takes an explicit
 * `document`, so they can be exercised under jsdom without a browser.
 */
import { escapeHtml, avatarInitial } from './core.js';

/** Decide the cloud colour role from sender + whether it carries an image. */
export function cloudRole(mine, hasImage) {
  if (hasImage) return mine ? 'me-img' : 'other-img';
  return mine ? 'me-text' : 'other-text';
}

/**
 * Build a fluffy cloud element for the given message.
 * Shape = one rounded body + several same-colour lobes; the soft shadow
 * comes from a single `filter: drop-shadow` on the container so the union
 * of lobes reads as one cloud silhouette.
 */
export function createCloudElement(doc, data) {
  const { text, img, mine, name, caption } = data;
  const role = cloudRole(mine, !!img);

  const el = doc.createElement('div');
  el.className = 'cloud role-' + role + (mine ? ' mine' : ' other');
  if (name) el.dataset.name = name;

  // decorative lobes (top bumps + side puffs)
  const lobes =
    '<span class="lobe l1"></span><span class="lobe l2"></span>' +
    '<span class="lobe l3"></span><span class="lobe l4"></span>' +
    '<span class="lobe l5"></span>';

  let inner = '';
  if (img) {
    inner =
      '<div class="img-wrap">' +
        '<img src="' + encodeURI(img) + '" alt="image">' +
        '<span class="clip">📎</span>' +
      '</div>' +
      (caption ? '<div class="cap">' + escapeHtml(caption) + '</div>' : '');
  } else if (text) {
    inner = '<div class="txt">' + escapeHtml(text) + '</div>';
  }

  el.innerHTML =
    lobes +
    '<div class="body">' + inner + '</div>' +
    '<span class="pause-badge" aria-hidden="true"><span></span><span></span></span>';
  return el;
}

/** Append one log row to the console body and keep it scrolled to the bottom. */
export function appendLog(doc, container, kind, text, time) {
  const row = doc.createElement('div');
  row.className = 'row';
  row.innerHTML =
    '<span class="t">' + escapeHtml(time) + '</span>' +
    '<span class="m ' + escapeHtml(kind) + '">' + escapeHtml(text) + '</span>';
  container.appendChild(row);
  container.scrollTop = container.scrollHeight;
  return row;
}

/** hh:mm:ss timestamp for log rows. */
export function timeStamp(date = new Date()) {
  return date.toTimeString().slice(0, 8);
}

// ---------- avatars ----------
const AV_BG = ['#a9b6a5', '#c8a9a0', '#9db7c9', '#c8b596', '#b6a7c2', '#ce9ba2'];
const AV_HAIR = ['#6f6257', '#4a4f47', '#7a5a4e', '#5b5b66', '#8a6d5b'];

function hashOf(str) {
  let h = 0;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

/**
 * Deterministic, illustrated SVG avatar seeded by name — a soft dusty
 * background disc with a simple minimal-line face. Returns an SVG string.
 */
export function avatarMarkup(name, size = 40) {
  const h = hashOf(name);
  const bg = AV_BG[h % AV_BG.length];
  const hair = AV_HAIR[(h >> 3) % AV_HAIR.length];
  const variant = (h >> 6) % 3;
  const skin = '#f3e4d8';
  const label = escapeHtml(avatarInitial(name));

  const hairShapes = [
    '<path d="M14 26c0-9 6-14 12-14s12 5 12 14c0-6-4-8-6-8-1 3-4 4-6 4s-5-1-6-4c-2 0-6 2-6 8z" fill="' + hair + '"/>',
    '<path d="M13 27c0-10 7-15 13-15s13 5 13 15c-2-3-4-4-6-4l-1-3c-3 2-9 2-12 0l-1 3c-2 0-4 1-6 4z" fill="' + hair + '"/>',
    '<path d="M14 24c0-8 5-12 12-12s12 4 12 12c0-4-2-6-4-6-3 3-13 3-16 0-2 0-4 2-4 6z" fill="' + hair + '"/>',
  ];

  return (
    '<svg viewBox="0 0 52 52" width="' + size + '" height="' + size + '" role="img" aria-label="' + label + '">' +
      '<circle cx="26" cy="26" r="26" fill="' + bg + '"/>' +
      '<circle cx="26" cy="30" r="12" fill="' + skin + '"/>' +
      hairShapes[variant] +
      '<circle cx="21.5" cy="30" r="1.5" fill="#4a4038"/>' +
      '<circle cx="30.5" cy="30" r="1.5" fill="#4a4038"/>' +
      '<path d="M22.5 34.5c2 1.6 5 1.6 7 0" stroke="#4a4038" stroke-width="1.3" fill="none" stroke-linecap="round"/>' +
    '</svg>'
  );
}
