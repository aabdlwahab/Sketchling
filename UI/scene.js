// Sketchling's lesson player: the scene player, diagrams, illustrations and
// voice narrator from Yonder's شعبنهالي phone page
// (crates/yonder_hub/src/dispatch_web/dispatch.js). Keep the copied parts in
// step with Yonder until both share one file.
(() => {
'use strict';

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function icon(parts) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  for (const [tag, attributes] of parts) {
    const part = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attributes)) part.setAttribute(name, value);
    svg.append(part);
  }
  return svg;
}

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
// Reading mode: how long a step stays up per word, and the pause after it.
const READ_WORD_MS = 320;
const READ_PAUSE_MS = 1500;
// After the start clip plays into the call, what the mic hears for this long
// is still that clip.
const NARRATION_START_MS = 2500;
const explainState = { id: null, voice: null };
// A run of English words. Sentence punctuation after it stays outside, so
// it lands at the Arabic end of the run.
const LATIN_WORD = '[A-Za-z](?:[\\w.\\-/:+#@]*[\\w/#@+])?';
const LATIN_RUN = new RegExp(`(${LATIN_WORD}(?:[ ]+${LATIN_WORD})*)`);
const scenePlayers = new WeakMap();

// Latin words inside Arabic text keep their own direction, so their
// punctuation stays put. Code and links are left alone.
function isolateLatin(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => (node.parentElement?.closest('code, pre, a, .lt') || !/[A-Za-z]/.test(node.data)
      ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const parts = node.data.split(LATIN_RUN);
    if (parts.length < 2) continue;
    const fragment = document.createDocumentFragment();
    parts.forEach((part, index) => {
      if (!part) return;
      if (index % 2) {
        const span = element('span', 'lt', part);
        span.dir = 'ltr';
        fragment.append(span);
      } else fragment.append(part);
    });
    node.replaceWith(fragment);
  }
  return root;
}


// Words for the player's own controls, in the lesson's language.
const TEXT = {
  en: {
    lesson: 'Lesson', full: 'Full screen', back: 'Back', smaller: 'Zoom out', larger: 'Zoom in',
    all: 'All chapters', hide: 'Hide chapters', chapter: (n, of) => `Chapter ${n} of ${of}`,
    chapters: 'Chapters', scenes: 'Scenes', previous: 'Previous', play: 'Play', pause: 'Pause',
    next: 'Next', listen: 'Listen', stopped: 'The lesson stopped before every chapter was ready',
    ask: 'Ask out loud', sketching: 'Inky is sketching…', page: (n) => `Page ${n}`, before: 'Before', after: 'After',
    actions: ['Explain more', 'Give me an example', 'Make it simpler', 'Why?'],
  },
  eg: {
    lesson: 'الشرح', full: 'ملء الشاشة', back: 'رجوع', smaller: 'تصغير', larger: 'تكبير',
    all: 'كل الفصول', hide: 'اخفي الفصول', chapter: (n, of) => `الفصل ${n} من ${of}`,
    chapters: 'فصول الشرح', scenes: 'مشاهد الشرح', previous: 'اللي فات', play: 'شغّل', pause: 'وقّف',
    next: 'اللي بعده', listen: 'اسمع', stopped: 'الشرح وقف قبل ما كل الفصول تجهز',
    ask: 'اسأل بصوتك', sketching: 'إنكي بيرسم…', page: (n) => `صفحة ${n}`, before: 'قبل', after: 'بعد',
    actions: ['اشرح أكتر', 'اديني مثال', 'بسطهالي', 'ليه؟'],
  },
  ar: {
    lesson: 'الدرس', full: 'ملء الشاشة', back: 'رجوع', smaller: 'تصغير', larger: 'تكبير',
    all: 'كل الفصول', hide: 'إخفاء الفصول', chapter: (n, of) => `الفصل ${n} من ${of}`,
    chapters: 'فصول الدرس', scenes: 'مشاهد الدرس', previous: 'السابق', play: 'تشغيل', pause: 'إيقاف',
    next: 'التالي', listen: 'استمع', stopped: 'توقف الدرس قبل اكتمال كل الفصول',
    ask: 'اسأل بصوتك', sketching: 'إنكي يرسم…', page: (n) => `صفحة ${n}`, before: 'قبل', after: 'بعد',
    actions: ['اشرح أكثر', 'أعطني مثالاً', 'بسّطها', 'لماذا؟'],
  },
};
let words = TEXT.en;

function normalizeWord(word) {
  return word
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}]/gu, '');
}

function sameWord(a, b) {
  if (a === b) return true;
  return a.length > 3 && b.length > 3 && (a.startsWith(b) || b.startsWith(a));
}

// Follows the voice through the steps: each spoken word is matched to the
// next few words of the script, so a skipped or extra word doesn't lose it.
function createNarrator(steps, onWord) {
  const script = [];
  steps.forEach((step, beat) => {
    step.say.split(/\s+/).forEach((raw, word) => {
      const token = normalizeWord(raw);
      if (token) script.push({ token, beat, word });
    });
  });
  let position = 0;
  let pending = '';
  const match = (raw) => {
    const token = normalizeWord(raw);
    if (!token) return;
    for (let index = position; index < Math.min(script.length, position + 8); index += 1) {
      if (sameWord(script[index].token, token)) {
        position = index + 1;
        onWord(script[index].beat, script[index].word, position >= script.length);
        return;
      }
    }
  };
  return {
    feed(text) {
      pending += text;
      const words = pending.split(/\s+/);
      pending = words.pop();
      words.forEach(match);
    },
    flush() {
      if (pending) match(pending);
      pending = '';
    },
    reset() {
      position = 0;
      pending = '';
    },
  };
}

// The diagram under an explanation. Parts are HTML boxes placed by hand;
// lanes, lifelines, arrows and messages are drawn in SVG behind them, so
// every piece can animate in time with the voice.
const SVG_NS = 'http://www.w3.org/2000/svg';
const DIAGRAM = { pad: 12, gap: 10, noteRoom: 10, figure: 42, actorColumn: 84 };
const SETTLE_MS = 3400;
// Colors for ideas, so a part and the words about it share one color.
const IDEA_COLORS = {
  blue: '#58C4DD', teal: '#5CD0B3', green: '#83C167', yellow: '#E8C547',
  orange: '#F0883E', red: '#FC6255', pink: '#D147BD', purple: '#9A72AC',
};
const MOST_ZOOM = 1.8;

function formatNumber(value, decimals) {
  return value.toLocaleString('en-US', { minimumFractionDigits: decimals ? 1 : 0, maximumFractionDigits: decimals ? 1 : 0 });
}

function svgNode(tag, attrs = {}, className) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (className) node.setAttribute('class', className);
  return node;
}

// Links are {from, to, label, style}, or [from, to] in older explanations.
const linkFrom = (link) => (Array.isArray(link) ? link[0] : link.from);
const linkTo = (link) => (Array.isArray(link) ? link[1] : link.to);
const linkLabel = (link) => (Array.isArray(link) ? null : link.label || null);
const linkStyle = (link) => (Array.isArray(link) ? 'solid' : link.style || 'solid');

// The parts a step talks about.
function mentions(step) {
  const ids = [...(step.focus || []), ...Object.keys(step.mark || {}), ...(step.move || [])];
  if (step.note) ids.push(step.note.part);
  for (const message of step.messages || []) ids.push(message.from, message.to);
  ids.push(...(step.zoom || []));
  if (step.morph) ids.push(step.morph.from, step.morph.to);
  if (step.count) ids.push(step.count.part);
  ids.push(...Object.keys(step.values || {}));
  return ids;
}

function settleMs(step) {
  return Math.max(SETTLE_MS, 400 + 900 * (step?.messages?.length || 0) + 900);
}

// Each part's row: below every part that links to it. Parts in a loop keep
// their place in the list.
function ranks(scene) {
  const index = new Map(scene.parts.map((part, at) => [part.id, at]));
  const rank = scene.parts.map(() => 0);
  for (let pass = 0; pass < scene.parts.length; pass += 1) {
    let changed = false;
    for (const link of scene.links || []) {
      const from = index.get(linkFrom(link));
      const to = index.get(linkTo(link));
      if (from === undefined || to === undefined) continue;
      if (rank[from] + 1 > rank[to] && rank[from] + 1 < scene.parts.length) {
        rank[to] = rank[from] + 1;
        changed = true;
      }
    }
    if (!changed) break;
  }
  return rank;
}

const pt = (x, y) => ({ x, y });
const centerOf = (rect) => pt(rect.x + rect.w / 2, rect.y + rect.h / 2);

function cubicPoints(a, c1, c2, b) {
  const points = [];
  for (let step = 0; step <= 24; step += 1) {
    const t = step / 24;
    const u = 1 - t;
    points.push(pt(
      u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x,
      u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y,
    ));
  }
  return points;
}

// A curved arrow: down into a box below, sideways to one on the same row,
// and around the outside back up to an earlier one.
function route(a, b, spread, width) {
  const bottom = (rect) => rect.y + rect.h;
  const right = (rect) => rect.x + rect.w;
  if (b.y >= bottom(a) - 2) {
    const start = pt(a.x + a.w / 2 + spread, bottom(a));
    const end = pt(b.x + b.w / 2 + spread * 0.3, b.y - 2);
    const reach = (end.y - start.y) / 2;
    return cubicPoints(start, pt(start.x, start.y + reach), pt(end.x, end.y - reach), end);
  }
  if (a.y >= bottom(b) - 2) {
    const roomRight = width - Math.max(right(a), right(b));
    const roomLeft = Math.min(a.x, b.x);
    if (roomRight >= roomLeft) {
      const side = Math.max(right(a), right(b)) + Math.min(Math.max(roomRight - 4, 8), 34);
      const start = pt(right(a), a.y + a.h / 2);
      const end = pt(right(b) + 2, b.y + b.h / 2);
      return cubicPoints(start, pt(side, start.y), pt(side, end.y), end);
    }
    const side = Math.min(a.x, b.x) - Math.min(Math.max(roomLeft - 4, 8), 34);
    const start = pt(a.x, a.y + a.h / 2);
    const end = pt(b.x - 2, b.y + b.h / 2);
    return cubicPoints(start, pt(side, start.y), pt(side, end.y), end);
  }
  if (b.x >= right(a)) {
    const start = pt(right(a), a.y + a.h / 2);
    const end = pt(b.x - 2, b.y + b.h / 2);
    const reach = (end.x - start.x) / 2;
    return cubicPoints(start, pt(start.x + reach, start.y), pt(end.x - reach, end.y), end);
  }
  const start = pt(a.x, a.y + a.h / 2);
  const end = pt(right(b) + 2, b.y + b.h / 2);
  const reach = (start.x - end.x) / 2;
  return cubicPoints(start, pt(start.x - reach, start.y), pt(end.x + reach, end.y), end);
}

const pathData = (points) => points.map((point, at) => `${at ? 'L' : 'M'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join('');

function polyLength(points) {
  let total = 0;
  for (let at = 1; at < points.length; at += 1) total += Math.hypot(points[at].x - points[at - 1].x, points[at].y - points[at - 1].y);
  return total;
}

function pointAlong(points, fraction) {
  const target = polyLength(points) * Math.min(Math.max(fraction, 0), 1);
  let walked = 0;
  for (let at = 1; at < points.length; at += 1) {
    const a = points[at - 1];
    const b = points[at];
    const segment = Math.hypot(b.x - a.x, b.y - a.y);
    if (walked + segment >= target) {
      const t = segment ? (target - walked) / segment : 0;
      return pt(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
    }
    walked += segment;
  }
  return points[points.length - 1];
}

function arrowheadPath(tip, from, size, open) {
  const angle = Math.atan2(tip.y - from.y, tip.x - from.x);
  const wing = (turn) => pt(tip.x - size * Math.cos(angle + turn), tip.y - size * Math.sin(angle + turn));
  const [a, b] = [wing(0.45), wing(-0.45)];
  return open
    ? `M${a.x} ${a.y}L${tip.x} ${tip.y}L${b.x} ${b.y}`
    : `M${tip.x} ${tip.y}L${a.x} ${a.y}L${b.x} ${b.y}Z`;
}

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

// Runs `frame(t)` from 0 to 1 over `duration`, after `delay`.
function tween(duration, delay, frame) {
  let stopped = false;
  const start = performance.now() + delay;
  const tick = (now) => {
    if (stopped) return;
    const t = Math.min(Math.max((now - start) / duration, 0), 1);
    frame(t);
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return () => { stopped = true; };
}

// A canvas object's outline in canvas units around `center`, and whether it
// is closed. Text has none.
function canvasOutline(part, center) {
  const [cx, cy] = center;
  const [width, height] = part.size || [0, 0];
  const ring = (rx, ry, count) => Array.from({ length: count }, (_, at) => {
    const angle = (at / count) * Math.PI * 2;
    return [cx + rx * Math.cos(angle), cy + ry * Math.sin(angle)];
  });
  const [ax, ay] = part.at || [0, 0];
  const moved = (points) => points.map(([x, y]) => [x - ax + cx, y - ay + cy]);
  switch (part.draw) {
    case 'circle': { const r = width > 0 ? width / 2 : 0.6; return { points: ring(r, r, 64), closed: true }; }
    case 'dot': return { points: ring(0.09, 0.09, 24), closed: true };
    case 'box': {
      const w = width > 0 ? width : 2;
      const h = height > 0 ? height : 1;
      const corners = [[cx - w / 2, cy + h / 2], [cx + w / 2, cy + h / 2], [cx + w / 2, cy - h / 2], [cx - w / 2, cy - h / 2]];
      const points = [];
      for (let side = 0; side < 4; side += 1) {
        const [a, b] = [corners[side], corners[(side + 1) % 4]];
        for (let step = 0; step < 16; step += 1) points.push([a[0] + ((b[0] - a[0]) * step) / 16, a[1] + ((b[1] - a[1]) * step) / 16]);
      }
      return { points, closed: true };
    }
    case 'line':
    case 'arrow': {
      const start = part.at || [0, 0];
      const end = part.to || [start[0] + 2, start[1]];
      return { points: moved([start, end]), closed: false };
    }
    case 'curve': return (part.points || []).length >= 2 ? { points: moved(part.points), closed: false } : null;
    default: return null;
  }
}

// The same path as evenly spaced points, so two outlines can blend.
function resamplePath(points, count, closed) {
  const path = closed && points.length ? [...points, points[0]] : points;
  if (path.length < 2) return Array.from({ length: count }, () => path[0] || pt(0, 0));
  return Array.from({ length: count }, (_, at) => pointAlong(path, at / Math.max(count - 1, 1)));
}

function trimPath(points, fraction) {
  if (fraction >= 1) return points;
  const target = polyLength(points) * Math.max(fraction, 0);
  const out = [points[0]];
  let walked = 0;
  for (let at = 1; at < points.length; at += 1) {
    const [a, b] = [points[at - 1], points[at]];
    const segment = Math.hypot(b.x - a.x, b.y - a.y);
    if (walked + segment >= target) {
      const t = segment ? (target - walked) / segment : 0;
      out.push(pt(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t));
      return out;
    }
    walked += segment;
    out.push(b);
  }
  return out;
}

// The round step (1, 2, 2.5 or 5 times a power of ten) at or above `raw`.
function niceStep(raw) {
  if (!(raw > 0) || !Number.isFinite(raw)) return 1;
  const power = 10 ** Math.floor(Math.log10(raw));
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((factor) => factor * power).find((step) => step >= raw - 1e-9) ?? 10 * power;
}

// A curve resampled to evenly spaced points along its own x range, so two
// curves can blend point by point.
function resample(points, count) {
  if (!points?.length) return [];
  const [first, last] = [points[0], points[points.length - 1]];
  return Array.from({ length: count }, (_, at) => {
    const x = first[0] + ((last[0] - first[0]) * at) / Math.max(count - 1, 1);
    let after = points.findIndex((point) => point[0] >= x);
    if (after < 0) after = points.length - 1;
    const [a, b] = [points[Math.max(after - 1, 0)], points[after]];
    const t = b[0] > a[0] ? (x - a[0]) / (b[0] - a[0]) : 0;
    return [x, a[1] + (b[1] - a[1]) * t];
  });
}

function partShape(scene, part) {
  switch (scene.kind) {
    case 'usecase': return part.shape === 'actor' ? 'actor' : 'ellipse';
    case 'sequence': return part.shape === 'actor' ? 'actor' : 'box';
    case 'state': return 'pill';
    case 'class': return 'class';
    case 'layers': return 'layer';
    case 'steps': return 'step';
    case 'chart': return 'bar';
    case 'code': return 'code';
    case 'git': return 'commit';
    case 'journey': return 'layer';
    case 'timeline': return 'span';
    case 'tree': return 'layer';
    case 'checklist': return 'check';
    case 'data': return 'field';
    case 'stack': return 'frame';
    case 'plot': return 'legend';
    case 'canvas': return 'object';
    case 'files': return 'file';
    default: return 'box';
  }
}

function actorFigure() {
  const figure = svgNode('svg', { viewBox: '0 0 30 42', width: 30, height: 42, 'aria-hidden': 'true' }, 'actor-figure');
  figure.append(
    svgNode('circle', { cx: 15, cy: 8, r: 7 }),
    svgNode('path', { d: 'M15 15V30M4 21L15 19L26 21M6 40L15 30L24 40' }, 'actor-body'),
  );
  return figure;
}

function createPart(part, shape) {
  const node = element('div', `part part--${shape}`);
  node.dataset.part = part.id;
  if (IDEA_COLORS[part.color]) {
    node.style.setProperty('--idea', IDEA_COLORS[part.color]);
    node.dataset.idea = part.color;
  }
  if (shape === 'field' || shape === 'legend') {
    if (shape === 'legend') node.append(element('span', 'legend-swatch'));
    const key = element('span', 'part-label', part.label);
    key.dir = shape === 'field' ? 'ltr' : 'auto';
    if (shape === 'legend') isolateLatin(key);
    node.append(key);
    if (shape === 'field') {
      const value = element('span', 'field-value', part.term || '');
      value.dir = 'ltr';
      node.append(value);
    }
    const note = element('span', 'part-note');
    note.hidden = true;
    node.append(note);
    return node;
  }
  if (shape === 'frame') {
    const name = element('span', 'part-label', part.label);
    name.dir = 'ltr';
    node.append(name);
    if (part.term) {
      const where = element('span', 'part-term', part.term);
      where.dir = 'ltr';
      node.append(where);
    }
    const note = element('span', 'part-note');
    note.hidden = true;
    node.append(note);
    return node;
  }
  if (shape === 'code') {
    const number = element('span', 'code-number', part.line ? String(part.line) : '');
    const code = element('span', 'part-label', part.label);
    code.dir = 'ltr';
    node.append(number, code);
    const note = element('span', 'part-note');
    note.hidden = true;
    node.append(note);
    return node;
  }
  if (shape === 'check') {
    const box = svgNode('svg', { viewBox: '0 0 18 18', width: 18, height: 18, 'aria-hidden': 'true' }, 'check-box');
    box.append(svgNode('rect', { x: 1, y: 1, width: 16, height: 16, rx: 4 }), svgNode('path', { d: 'M4.5 9.5L7.5 12.5L13.5 5.5' }, 'check-tick'), svgNode('path', { d: 'M5 5L13 13M13 5L5 13' }, 'check-cross'));
    node.append(box);
  }
  if (shape === 'commit') node.append(element('span', 'commit-dot'));
  if (shape === 'bar' || shape === 'span') {
    const name = element('div', 'bar-name');
    const label = isolateLatin(element('span', 'part-label', part.label));
    label.dir = 'auto';
    name.append(label);
    if (part.term) {
      const term = element('span', 'part-term', part.term);
      term.dir = 'auto';
      name.append(term);
    }
    const track = element('div', shape === 'span' ? 'span-track' : 'bar-track');
    if (shape === 'span') track.append(element('div', 'span-bar'), element('span', 'span-number'));
    else track.append(element('div', 'bar-fill'), element('span', 'bar-number'));
    node.append(name, track);
    return node;
  }
  if (shape === 'actor') node.append(actorFigure());
  if (shape === 'class' && part.term) {
    const name = element('span', 'part-name', part.term);
    name.dir = 'ltr';
    node.append(name, isolateLatin(element('span', 'part-sub', part.label)));
  } else {
    const label = element('span', 'part-label', part.label);
    label.dir = shape === 'file' ? 'ltr' : 'auto';
    if (shape !== 'file') isolateLatin(label);
    node.append(label);
    if (part.term && shape !== 'file') {
      const term = element('span', 'part-term', part.term);
      term.dir = 'ltr';
      node.append(term);
    }
  }
  if (shape === 'class' && part.fields?.length) {
    const fields = element('div', 'part-fields');
    fields.dir = 'ltr';
    for (const field of part.fields) fields.append(element('span', null, field));
    node.append(fields);
  }
  if (shape === 'file' && part.term) {
    const badge = element('span', 'part-badge', part.term);
    badge.dir = 'ltr';
    const change = part.term.toLowerCase();
    badge.dataset.change = /add|new|creat/.test(change) ? 'added' : /delet|remov/.test(change) ? 'deleted' : 'changed';
    node.append(badge);
  }
  if (shape === 'check') {
    const text = element('div', 'check-text');
    text.append(...node.querySelectorAll(':scope > .part-label, :scope > .part-term'));
    node.append(text);
  }
  const note = element('span', 'part-note');
  note.dir = 'auto';
  note.hidden = true;
  node.append(note);
  return node;
}

function createDiagram(scene) {
  // Yonder lays diagrams out right to left for Arabic; left-to-right lessons
  // put the first column, lane or participant on the left.
  const ltr = scene.dir === 'ltr';
  const stage = element('div', 'scene-stage');
  stage.dataset.kind = scene.kind;
  const back = svgNode('svg', { 'aria-hidden': 'true' }, 'scene-back');
  const labels = element('div', 'scene-labels');
  const fx = svgNode('svg', { 'aria-hidden': 'true' }, 'scene-fx');
  // Everything moves together under the camera.
  const world = element('div', 'scene-world');
  const index = new Map(scene.parts.map((part, at) => [part.id, at]));
  const shapes = scene.parts.map((part) => partShape(scene, part));
  const nodes = scene.parts.map((part, at) => createPart(part, shapes[at]));
  world.append(back, labels, ...nodes, fx);
  stage.append(world);

  // Morphs: the part another turns into waits unseen until then; the old
  // part is gone after.
  const morphInto = scene.parts.map(() => null);
  const goneAt = scene.parts.map(() => null);
  scene.steps.forEach((step, at) => {
    if (!step.morph) return;
    const from = index.get(step.morph.from);
    const to = index.get(step.morph.to);
    if (from === undefined || to === undefined || from === to) return;
    morphInto[to] = { step: at, from };
    if (goneAt[from] === null) goneAt[from] = at;
  });
  scene.steps.forEach((step, at) => {
    for (const id of step.fade || []) {
      const part = index.get(id);
      if (part !== undefined && goneAt[part] === null) goneAt[part] = at;
    }
  });
  const fadesAt = (part) => scene.steps.findIndex((step) => (step.fade || []).includes(scene.parts[part].id));
  const gone = (part, step) => goneAt[part] !== null && goneAt[part] <= step;
  const unborn = (part, step) => morphInto[part] !== null && step < morphInto[part].step;
  const valueAt = (part, step) => {
    for (let at = Math.min(step, scene.steps.length - 1); at >= 0; at -= 1) {
      const value = scene.steps[at].values?.[scene.parts[part].id];
      if (value !== undefined) return value;
    }
    return scene.parts[part].value || 0;
  };
  const allValues = [...scene.parts.map((part) => part.value || 0), ...scene.steps.flatMap((step) => Object.values(step.values || {}))];
  const most = Math.max(...allValues, Number.EPSILON);
  const decimals = allValues.some((value) => value % 1 !== 0);

  // When each part first shows up, and its place among the parts that show
  // up with it, so they pop in one after another.
  // In these kinds the whole picture matters from the start; only a part a
  // morph brings in waits for its step.
  const whole = ['code', 'checklist', 'tree', 'journey', 'timeline', 'data', 'stack'].includes(scene.kind);
  const morphTargets = scene.steps.map((step) => step.morph?.to).filter(Boolean);
  const first = scene.parts.map((part) => {
    if (whole && !morphTargets.includes(part.id)) return null;
    const at = scene.steps.findIndex((step) => mentions(step).includes(part.id));
    return at < 0 ? null : at;
  });
  const counts = new Map();
  // A stack builds up from the bottom: the entry point first.
  const stagger = first.map((step, at) => {
    if (scene.kind === 'stack') return (first.length - 1 - at) * 2;
    const count = counts.get(step) || 0;
    counts.set(step, count + 1);
    return count;
  });
  const visibleAt = (part, step) => first[part] === null || first[part] <= step;
  const appearsAt = (part, step) => (first[part] === null ? step === 0 : first[part] === step);

  let layout = null;
  let laidOutWidth = 0;
  let current = 0;
  let stops = [];
  const stopAll = () => {
    stops.forEach((stop) => stop());
    stops = [];
    fx.replaceChildren();
    labels.querySelectorAll('.carry-tag').forEach((tag) => tag.remove());
  };

  const measure = (node, width) => {
    node.style.width = `${width}px`;
    return { w: width, h: node.offsetHeight };
  };
  const place = (at, x, y, size) => ({ part: at, x, y, w: size.w, h: size.h });

  function rowsLayout(width, widest) {
    const rank = ranks(scene);
    const rows = [];
    rank.forEach((row, at) => (rows[row] ||= []).push(at));
    const labelled = (scene.links || []).some((link) => linkLabel(link));
    const rowGap = labelled ? 54 : 40;
    const boxes = [];
    const start = scene.kind === 'state';
    let y = DIAGRAM.pad + DIAGRAM.noteRoom + (start ? 26 : 0);
    for (const row of rows.filter(Boolean)) {
      const count = row.length;
      const boxWidth = Math.min(widest, (width - DIAGRAM.pad * 2 - (count - 1) * DIAGRAM.gap) / count);
      const sizes = row.map((at) => measure(nodes[at], boxWidth));
      const height = Math.max(...sizes.map((size) => size.h));
      const total = count * boxWidth + (count - 1) * DIAGRAM.gap;
      const right = width / 2 + total / 2;
      row.forEach((at, column) => {
        const x = ltr ? right - total + column * (boxWidth + DIAGRAM.gap) : right - (column + 1) * boxWidth - column * DIAGRAM.gap;
        boxes[at] = place(at, x, y + (height - sizes[column].h) / 2, sizes[column]);
      });
      y += height + rowGap;
    }
    const firstRow = rows.find(Boolean);
    const startDot = start && firstRow ? pt(boxes[firstRow[0]].x + boxes[firstRow[0]].w / 2, DIAGRAM.pad + 6) : null;
    return { boxes, height: y - rowGap + DIAGRAM.pad, start: startDot };
  }

  function swimlaneLayout(width) {
    const groups = scene.groups || [];
    const laneCount = Math.max(groups.length, 1);
    const laneWidth = (width - DIAGRAM.pad * 2) / laneCount;
    const laneOf = scene.parts.map((part) => Math.max(0, groups.findIndex((group) => group.id === part.group)));
    const rank = ranks(scene);
    const order = scene.parts.map((_, at) => at).sort((a, b) => rank[a] - rank[b] || a - b);
    const row = [];
    const taken = new Set();
    for (const at of order) {
      let placed = 0;
      for (const link of scene.links || []) {
        if (index.get(linkTo(link)) !== at) continue;
        const from = index.get(linkFrom(link));
        if (row[from] !== undefined) placed = Math.max(placed, row[from] + 1);
      }
      while (taken.has(`${laneOf[at]}:${placed}`)) placed += 1;
      taken.add(`${laneOf[at]}:${placed}`);
      row[at] = placed;
    }
    const sizes = nodes.map((node) => measure(node, laneWidth - 14));
    const heights = [];
    row.forEach((r, at) => { heights[r] = Math.max(heights[r] || 0, sizes[at].h); });
    const header = 30;
    const tops = [];
    let y = DIAGRAM.pad + header + DIAGRAM.noteRoom + 6;
    for (let r = 0; r < heights.length; r += 1) {
      tops[r] = y;
      y += (heights[r] || 0) + 30;
    }
    const bottom = y - 30 + DIAGRAM.pad;
    const laneX = (lane) => (ltr ? DIAGRAM.pad + lane * laneWidth : width - DIAGRAM.pad - (lane + 1) * laneWidth);
    const boxes = scene.parts.map((_, at) => place(at, laneX(laneOf[at]) + 7, tops[row[at]] + (heights[row[at]] - sizes[at].h) / 2, sizes[at]));
    const lanes = groups.map((group, lane) => ({ x: laneX(lane), y: DIAGRAM.pad, w: laneWidth, h: bottom - DIAGRAM.pad, label: group.label, header }));
    return { boxes, lanes, height: bottom + DIAGRAM.pad };
  }

  function sequenceLayout(width) {
    const count = Math.max(scene.parts.length, 1);
    const column = (width - DIAGRAM.pad * 2) / count;
    const center = (at) => (ltr ? DIAGRAM.pad + column * (at + 0.5) : width - DIAGRAM.pad - column * (at + 0.5));
    const headerWidth = Math.min(column - 8, 170);
    const top = DIAGRAM.pad + DIAGRAM.noteRoom;
    const sizes = nodes.map((node) => measure(node, headerWidth));
    const header = Math.max(...sizes.map((size) => size.h));
    const boxes = sizes.map((size, at) => place(at, center(at) - headerWidth / 2, shapes[at] === 'actor' ? top : top + header - size.h, size));
    let y = top + header + 18;
    const messages = [];
    scene.steps.forEach((step, stepIndex) => {
      (step.messages || []).forEach((message, order) => {
        const from = index.get(message.from);
        const to = index.get(message.to);
        if (from === undefined || to === undefined) return;
        const x1 = center(from);
        const x2 = center(to);
        const self = from === to;
        const outward = x1 - 40 >= DIAGRAM.pad ? -1 : 1;
        const labelWidth = self ? Math.min(Math.max(column, 90), 160) : Math.min(Math.max(Math.abs(x1 - x2) - 10, 90), width - DIAGRAM.pad * 2);
        const label = element('div', 'message-label', message.text);
        label.dir = 'auto';
        if (!/[֐-ࣿ]/.test(message.text)) label.classList.add('code');
        label.style.width = `${labelWidth}px`;
        labels.append(label);
        const labelHeight = label.offsetHeight;
        const middle = self ? x1 + outward * (labelWidth / 2 + 30) : (x1 + x2) / 2;
        const left = Math.min(Math.max(middle - labelWidth / 2, DIAGRAM.pad), width - DIAGRAM.pad - labelWidth);
        const arrowY = y + labelHeight + 5;
        const side = x1 + outward * 26;
        const points = self
          ? [pt(x1, arrowY - 8), pt(side, arrowY - 8), pt(side, arrowY + 8), pt(x1, arrowY + 8)]
          : [pt(x1, arrowY), pt(x2, arrowY)];
        messages.push({ step: stepIndex, order, points, label, labelRect: { x: left, y, w: labelWidth }, reply: !!message.reply, self });
        y += labelHeight + (self ? 30 : 20);
      });
    });
    const bottom = y + 6;
    const lifelines = scene.parts.map((_, at) => ({ part: at, x: center(at), top: top + header + 2, bottom }));
    return { boxes, messages, lifelines, height: bottom + DIAGRAM.pad };
  }

  function usecaseLayout(width) {
    const actors = scene.parts.map((_, at) => at).filter((at) => shapes[at] === 'actor');
    const cases = scene.parts.map((_, at) => at).filter((at) => shapes[at] !== 'actor');
    const right = actors.filter((_, order) => order % 2 === 0);
    const left = actors.filter((_, order) => order % 2 === 1);
    const leftEdge = DIAGRAM.pad + (left.length ? DIAGRAM.actorColumn : 0);
    const rightEdge = width - DIAGRAM.pad - DIAGRAM.actorColumn;
    const system = scene.groups?.[0]?.label || null;
    let y = DIAGRAM.pad + DIAGRAM.noteRoom + (system ? 22 : 0);
    const ellipseWidth = Math.min(Math.max(rightEdge - leftEdge - 24, 100), 260);
    const middle = (leftEdge + rightEdge) / 2;
    const isCase = (id) => cases.some((at) => scene.parts[at].id === id);
    const caseGap = (scene.links || []).some((link) => isCase(linkFrom(link)) && isCase(linkTo(link))) ? 30 : 12;
    const boxes = [];
    for (const at of cases) {
      const size = measure(nodes[at], ellipseWidth);
      boxes[at] = place(at, middle - ellipseWidth / 2, y, size);
      y += size.h + caseGap;
    }
    const boundaryBottom = y - caseGap + 10;
    let bottom = boundaryBottom;
    for (const [column, x] of [[right, width - DIAGRAM.pad - DIAGRAM.actorColumn + 4], [left, DIAGRAM.pad + 4]]) {
      const wanted = column.map((at, order) => {
        const linked = (scene.links || []).flatMap((link) => {
          const other = index.get(linkFrom(link)) === at ? linkTo(link) : index.get(linkTo(link)) === at ? linkFrom(link) : null;
          const box = other === null ? null : boxes[index.get(other)];
          return box ? [box.y + box.h / 2] : [];
        });
        const size = measure(nodes[at], DIAGRAM.actorColumn - 8);
        const top = linked.length ? linked.reduce((a, b) => a + b, 0) / linked.length - DIAGRAM.figure * 0.55 : DIAGRAM.pad + order * 80;
        return { at, size, top };
      }).sort((a, b) => a.top - b.top);
      let free = DIAGRAM.pad;
      for (const { at, size, top } of wanted) {
        const placedTop = Math.max(top, free);
        free = placedTop + size.h + 12;
        bottom = Math.max(bottom, placedTop + size.h);
        boxes[at] = place(at, x, placedTop, size);
      }
    }
    return {
      boxes,
      boundary: { x: leftEdge, y: DIAGRAM.pad, w: rightEdge - leftEdge, h: boundaryBottom - DIAGRAM.pad, label: system },
      height: bottom + DIAGRAM.pad,
    };
  }


  const BRANCH_COLORS = [IDEA_COLORS.blue, IDEA_COLORS.green, IDEA_COLORS.orange, IDEA_COLORS.purple];
  const branchOf = scene.parts.map((part) => Math.max(0, (scene.groups || []).findIndex((group) => group.id === part.group)));

  function codeLayout(width) {
    const top = DIAGRAM.pad + DIAGRAM.noteRoom + 6;
    const boxes = [];
    let row = 0;
    scene.parts.forEach((part, at) => {
      const morph = morphInto[at];
      const y = morph && morph.from < at && boxes[morph.from] ? boxes[morph.from].y : top + (row++) * 22;
      boxes[at] = place(at, DIAGRAM.pad, y, measure(nodes[at], width - DIAGRAM.pad * 2));
    });
    const bottom = top + row * 22;
    return { boxes, panel: { x: DIAGRAM.pad, y: top - 6, w: width - DIAGRAM.pad * 2, h: bottom - top + 12, gutter: scene.kind === 'code' }, height: bottom + 6 + DIAGRAM.pad };
  }

  function curveColor(at) {
    const order = ['blue', 'orange', 'green', 'purple', 'pink', 'teal'];
    return IDEA_COLORS[scene.parts[at].color] || IDEA_COLORS[order[at % order.length]];
  }

  function plotLayout(width) {
    const all = scene.parts.flatMap((part) => part.points || []);
    let [xLow, xHigh] = [Math.min(...all.map((point) => point[0])), Math.max(...all.map((point) => point[0]))];
    let [yLow, yHigh] = [Math.min(...all.map((point) => point[1])), Math.max(...all.map((point) => point[1]))];
    if (!Number.isFinite(xLow) || xHigh <= xLow) [xLow, xHigh] = [0, 1];
    if (!Number.isFinite(yLow) || yHigh <= yLow) [yLow, yHigh] = [0, 1];
    if (yLow > 0) yLow = 0;
    const yStep = niceStep(((yHigh - yLow) * 1.05) / 4);
    const yTicks = Math.max(Math.ceil((yHigh * 1.02 - yLow) / yStep), 1);
    yHigh = yLow + yStep * yTicks;
    const rect = { x: DIAGRAM.pad + 40, y: DIAGRAM.pad + DIAGRAM.noteRoom + 16, w: width - DIAGRAM.pad * 2 - 48, h: Math.min(Math.max(width * 0.45, 140), 220) };
    let y = rect.y + rect.h + 46;
    let right = width - DIAGRAM.pad;
    const boxes = [];
    nodes.forEach((node, at) => {
      node.style.width = 'auto';
      const size = { w: node.offsetWidth + 2, h: node.offsetHeight };
      if (right - size.w < DIAGRAM.pad) { right = width - DIAGRAM.pad; y += 26; }
      boxes[at] = place(at, right - size.w, y, size);
      right -= size.w + 10;
    });
    return { boxes, plot: { rect, x: [xLow, xHigh], y: [yLow, yHigh], yTicks }, height: y + 22 + DIAGRAM.pad };
  }

  function gitLayout(width) {
    const branches = Math.max((scene.groups || []).length, 1);
    const column = (branch) => width - DIAGRAM.pad - 10 - branch * 24;
    const rank = ranks(scene);
    const order = scene.parts.map((_, at) => at).sort((a, b) => rank[a] - rank[b] || a - b);
    const tags = [];
    let tagRight = width - DIAGRAM.pad;
    (scene.groups || []).forEach((group, branch) => {
      const tag = element('div', 'branch-tag', group.label);
      tag.style.setProperty('--branch', BRANCH_COLORS[branch % 4]);
      labels.append(tag);
      tag.style.left = `${tagRight - tag.offsetWidth}px`;
      tag.style.top = `${DIAGRAM.pad}px`;
      tagRight -= tag.offsetWidth + 6;
      tags.push(tag);
    });
    let y = DIAGRAM.pad + 18 + DIAGRAM.noteRoom + 8;
    const textWidth = column(branches - 1) - 16 - DIAGRAM.pad;
    const boxes = [];
    for (const at of order) {
      nodes[at].style.paddingRight = `${width - DIAGRAM.pad * 2 - textWidth}px`;
      nodes[at].style.setProperty('--branch', BRANCH_COLORS[branchOf[at] % 4]);
      const size = measure(nodes[at], width - DIAGRAM.pad * 2);
      nodes[at].style.setProperty('--dot-x', `${column(branchOf[at]) - DIAGRAM.pad}px`);
      boxes[at] = place(at, DIAGRAM.pad, y, size);
      y += size.h + 6;
    }
    const center = (box) => pt(column(branchOf[box.part]), box.y + box.h / 2);
    const branchLines = (scene.groups || []).map((_, branch) => {
      const rows = boxes.filter((box) => box && branchOf[box.part] === branch).map((box) => box.y + box.h / 2);
      return rows.length ? { x: column(branch), top: Math.min(...rows), bottom: Math.max(...rows), color: BRANCH_COLORS[branch % 4] } : null;
    }).filter(Boolean);
    const edges = (scene.links || []).flatMap((link) => {
      const a = boxes[index.get(linkFrom(link))];
      const b = boxes[index.get(linkTo(link))];
      if (!a || !b) return [];
      const [p, q] = [center(a), center(b)];
      const reach = (q.y - p.y) / 2;
      const points = Math.abs(p.x - q.x) < 1 ? [p, q] : cubicPoints(p, pt(p.x, p.y + reach), pt(q.x, q.y - reach), q);
      return [{ from: a.part, to: b.part, points, label: null, style: 'solid', arrow: false, color: BRANCH_COLORS[branchOf[a.part] % 4] }];
    });
    return { boxes, edges, branchLines, height: y - 6 + DIAGRAM.pad };
  }

  function journeyLayout(width) {
    const track = width - DIAGRAM.pad - 12;
    let y = DIAGRAM.pad + DIAGRAM.noteRoom;
    const boxes = nodes.map((node, at) => {
      const box = place(at, DIAGRAM.pad, y, measure(node, track - 26 - DIAGRAM.pad));
      y += box.h + 22;
      return box;
    });
    return { boxes, track, height: y - 22 + DIAGRAM.pad };
  }

  function timelineBounds() {
    const starts = scene.parts.map((part) => part.start).filter((value) => value !== undefined);
    const ends = [...scene.parts.map((part) => part.end).filter((value) => value !== undefined), ...scene.steps.flatMap((step) => Object.values(step.values || {}))];
    const firstTime = Math.min(...starts);
    const lastTime = Math.max(...ends);
    return Number.isFinite(firstTime) && Number.isFinite(lastTime) && lastTime > firstTime ? [firstTime, lastTime] : [0, 1];
  }

  function timelineLayout(width) {
    const result = stackLayout(width, 6);
    const axisY = result.height - DIAGRAM.pad + 8;
    const [firstTime, lastTime] = timelineBounds();
    const left = DIAGRAM.pad;
    const right = DIAGRAM.pad + (width - DIAGRAM.pad * 2) * 0.64 - 8;
    const fraction = firstTime % 1 !== 0 || lastTime % 1 !== 0;
    const ticks = [0, 1, 2, 3, 4].map((tick) => {
      const time = firstTime + ((lastTime - firstTime) * tick) / 4;
      return { x: right - ((right - left) * tick) / 4, text: formatNumber(time, fraction) };
    });
    return { ...result, axis: { left, right, y: axisY, ticks }, height: axisY + 22 + DIAGRAM.pad };
  }

  function treeLayout(width) {
    const parent = scene.parts.map(() => null);
    for (const link of scene.links || []) {
      const from = index.get(linkFrom(link));
      const to = index.get(linkTo(link));
      if (from !== undefined && to !== undefined && from !== to && parent[to] === null) parent[to] = from;
    }
    const order = [];
    const depth = scene.parts.map(() => 0);
    const visit = (part, level) => {
      if (order.includes(part) || level > 8) return;
      order.push(part);
      depth[part] = level;
      parent.forEach((of, child) => { if (of === part) visit(child, level + 1); });
    };
    parent.forEach((of, part) => { if (of === null) visit(part, 0); });
    scene.parts.forEach((_, part) => visit(part, 0));
    const indent = 22;
    let y = DIAGRAM.pad + DIAGRAM.noteRoom;
    const boxes = [];
    for (const part of order) {
      const inset = Math.min(depth[part], 5) * indent;
      boxes[part] = place(part, DIAGRAM.pad, y, measure(nodes[part], width - DIAGRAM.pad * 2 - inset));
      y += boxes[part].h + 6;
    }
    const edges = parent.flatMap((from, child) => {
      if (from === null) return [];
      const a = boxes[from];
      const b = boxes[child];
      const x = a.x + a.w - indent / 2;
      return [{ from, to: child, points: [pt(x, a.y + a.h), pt(x, b.y + b.h / 2), pt(b.x + b.w, b.y + b.h / 2)], label: null, style: 'solid', arrow: false }];
    });
    return { boxes, edges, height: y - 6 + DIAGRAM.pad };
  }

  function stackLayout(width, gap) {
    let y = DIAGRAM.pad + DIAGRAM.noteRoom;
    const boxes = nodes.map((node, at) => {
      const box = place(at, DIAGRAM.pad, y, measure(node, width - DIAGRAM.pad * 2));
      y += box.h + gap;
      return box;
    });
    return { boxes, height: y - gap + DIAGRAM.pad };
  }

  function stepsLayout(width) {
    const rail = width - DIAGRAM.pad - 9;
    let y = DIAGRAM.pad + DIAGRAM.noteRoom;
    const boxes = nodes.map((node, at) => {
      const box = place(at, DIAGRAM.pad, y, measure(node, rail - 18 - DIAGRAM.pad));
      y += box.h + DIAGRAM.gap;
      return box;
    });
    return { boxes, rail, height: y - DIAGRAM.gap + DIAGRAM.pad };
  }

  function compareLayout(width) {
    const column = (width - DIAGRAM.pad * 2 - 30) / 2;
    const top = DIAGRAM.pad + 22 + DIAGRAM.noteRoom;
    const boxes = [];
    let bottom = top;
    let firstHeight = 0;
    // Before goes where reading starts: right in Arabic, left in English.
    const ltr = scene.dir === 'ltr';
    const [first, second] = ltr ? [DIAGRAM.pad, width - DIAGRAM.pad - column] : [width - DIAGRAM.pad - column, DIAGRAM.pad];
    for (const [side, x] of [['before', first], ['after', second]]) {
      let y = top;
      scene.parts.forEach((part, at) => {
        if (part.side !== side) return;
        const size = measure(nodes[at], column);
        if (y === top) firstHeight = Math.max(firstHeight, size.h);
        boxes[at] = place(at, x, y, size);
        y += size.h + DIAGRAM.gap;
      });
      bottom = Math.max(bottom, y - DIAGRAM.gap);
    }
    return {
      boxes,
      headings: [
        { x: first, y: DIAGRAM.pad, w: column, text: words.before },
        { x: second, y: DIAGRAM.pad, w: column, text: words.after },
      ],
      compareArrow: { ...pt(width / 2, top + firstHeight / 2), ltr },
      height: bottom + DIAGRAM.pad,
    };
  }

  // Where a line toward `toward` leaves a part.
  function anchor(box, toward) {
    const center = centerOf(box);
    if (shapes[box.part] === 'actor') {
      const body = pt(center.x, box.y + DIAGRAM.figure * 0.55);
      return pt(body.x + (toward.x >= body.x ? 13 : -13), body.y);
    }
    if (shapes[box.part] === 'ellipse') {
      const rx = box.w / 2;
      const ry = box.h / 2;
      const dx = toward.x - center.x;
      const dy = toward.y - center.y;
      const scale = Math.min(1 / Math.max(Math.sqrt((dx / rx) ** 2 + (dy / ry) ** 2), 1e-6), 1);
      return pt(center.x + dx * scale, center.y + dy * scale);
    }
    return center;
  }

  function linkEdges(boxes, width) {
    const downward = new Map();
    const below = (a, b) => b.y >= a.y + a.h - 2;
    for (const link of scene.links || []) {
      const a = boxes[index.get(linkFrom(link))];
      const b = boxes[index.get(linkTo(link))];
      if (a && b && below(a, b)) downward.set(a.part, { taken: 0, count: (downward.get(a.part)?.count || 0) + 1 });
    }
    return (scene.links || []).flatMap((link) => {
      const a = boxes[index.get(linkFrom(link))];
      const b = boxes[index.get(linkTo(link))];
      if (!a || !b) return [];
      const usecase = scene.kind === 'usecase';
      let points;
      if (usecase || a === b) {
        points = [anchor(a, centerOf(b)), anchor(b, centerOf(a))];
      } else {
        let spread = 0;
        const out = downward.get(a.part);
        if (out && below(a, b)) {
          spread = Math.min(Math.max((out.taken - (out.count - 1) / 2) * 16, -a.w / 3), a.w / 3);
          out.taken += 1;
        }
        points = route(a, b, spread, width);
      }
      const actor = shapes[a.part] === 'actor' || shapes[b.part] === 'actor';
      return [{ from: a.part, to: b.part, points, label: linkLabel(link), style: linkStyle(link), arrow: !(usecase && actor) }];
    });
  }

  // Lays everything out at the stage's width and draws what sits behind the
  // parts. States are applied by `show`.
  function relayout() {
    const width = stage.clientWidth;
    if (!width) return false;
    laidOutWidth = width;
    stopAll();
    labels.replaceChildren();
    back.replaceChildren();
    let result;
    switch (scene.kind) {
      case 'flow': result = rowsLayout(width, 240); break;
      case 'class': result = rowsLayout(width, 250); break;
      case 'state': result = rowsLayout(width, 210); break;
      case 'swimlane': result = swimlaneLayout(width); break;
      case 'sequence': result = sequenceLayout(width); break;
      case 'usecase': result = usecaseLayout(width); break;
      case 'layers': result = stackLayout(width, 8); break;
      case 'files': result = stackLayout(width, 6); break;
      case 'chart': result = stackLayout(width, 4); break;
      case 'code': result = codeLayout(width); break;
      case 'data': result = codeLayout(width); break;
      case 'stack': result = stackLayout(width, 5); break;
      case 'plot': result = plotLayout(width); break;
      case 'canvas': {
        const rect = { x: DIAGRAM.pad, y: DIAGRAM.pad, w: width - DIAGRAM.pad * 2, h: ((width - DIAGRAM.pad * 2) * 9) / 16 };
        result = { boxes: [], stage: fitStage(rect), height: rect.y + rect.h + DIAGRAM.pad };
        break;
      }
      case 'git': result = gitLayout(width); break;
      case 'journey': result = journeyLayout(width); break;
      case 'timeline': result = timelineLayout(width); break;
      case 'tree': result = treeLayout(width); break;
      case 'checklist': result = stackLayout(width, 6); break;
      case 'steps': result = stepsLayout(width); break;
      case 'compare': result = compareLayout(width); break;
      default: result = { boxes: [], height: 0 };
    }
    stage.style.height = `${result.height}px`;
    world.style.height = `${result.height}px`;
    back.setAttribute('viewBox', `0 0 ${width} ${result.height}`);
    fx.setAttribute('viewBox', `0 0 ${width} ${result.height}`);
    result.boxes.forEach((box, at) => {
      if (!box) return;
      nodes[at].style.left = `${box.x}px`;
      nodes[at].style.top = `${box.y}px`;
      nodes[at].style.width = `${box.w}px`;
      if (shapes[at] === 'legend') nodes[at].style.setProperty('--curve', curveColor(at));
    });
    (result.lanes || []).forEach((lane, at) => {
      back.append(svgNode('rect', { x: lane.x, y: lane.y, width: lane.w, height: lane.h }, at % 2 ? 'lane' : 'lane lane-shade'));
      back.append(svgNode('rect', { x: lane.x + 1, y: lane.y, width: lane.w - 2, height: lane.header, rx: 6 }, 'lane-head'));
      if (at > 0) back.append(svgNode('line', { x1: lane.x + lane.w, y1: lane.y, x2: lane.x + lane.w, y2: lane.y + lane.h }, 'lane-line'));
      const heading = element('div', 'lane-label', lane.label);
      heading.dir = 'auto';
      Object.assign(heading.style, { left: `${lane.x}px`, top: `${lane.y}px`, width: `${lane.w}px`, lineHeight: `${lane.header}px` });
      isolateLatin(heading);
      labels.append(heading);
    });
    if (result.panel) {
      const { x, y, w, h, gutter } = result.panel;
      back.append(svgNode('rect', { x, y, width: w, height: h, rx: 8 }, 'code-panel'));
      if (gutter) back.append(svgNode('rect', { x, y, width: 34, height: h, rx: 8 }, 'code-gutter'));
    }
    let curves = null;
    if (result.plot) {
      const { rect, x: [xLow, xHigh], y: [yLow, yHigh], yTicks } = result.plot;
      const at = ([x, y]) => pt(rect.x + ((x - xLow) / (xHigh - xLow)) * rect.w, rect.y + rect.h - ((y - yLow) / (yHigh - yLow)) * rect.h);
      back.append(svgNode('path', { d: `M${rect.x} ${rect.y}L${rect.x} ${rect.y + rect.h}L${rect.x + rect.w} ${rect.y + rect.h}` }, 'plot-axis'));
      const fraction = (low, high) => low % 1 !== 0 || high % 1 !== 0 || high - low < 4;
      for (let tick = 0; tick <= 4; tick += 1) {
        const share = tick / 4;
        const gx = rect.x + rect.w * share;
        const xLabel = element('div', 'axis-label', formatNumber(xLow + (xHigh - xLow) * share, fraction(xLow, xHigh)));
        Object.assign(xLabel.style, { left: `${gx - 24}px`, top: `${rect.y + rect.h + 4}px` });
        labels.append(xLabel);
      }
      for (let tick = 0; tick <= yTicks; tick += 1) {
        const share = tick / yTicks;
        const gy = rect.y + rect.h - rect.h * share;
        if (tick) back.append(svgNode('line', { x1: rect.x, y1: gy, x2: rect.x + rect.w, y2: gy }, 'plot-grid'));
        const yLabel = element('div', 'axis-label plot-y', formatNumber(yLow + (yHigh - yLow) * share, fraction(yLow, yHigh)));
        Object.assign(yLabel.style, { left: `${rect.x - 44}px`, top: `${gy - 8}px`, width: '38px', textAlign: 'right' });
        labels.append(yLabel);
      }
      if (scene.axes?.x) {
        const name = element('div', 'axis-name', scene.axes.x);
        name.dir = 'auto';
        Object.assign(name.style, { left: `${rect.x}px`, top: `${rect.y + rect.h + 20}px`, width: `${rect.w}px`, textAlign: 'right' });
        labels.append(name);
      }
      if (scene.axes?.y) {
        const name = element('div', 'axis-name', scene.axes.y);
        name.dir = 'auto';
        Object.assign(name.style, { left: `${rect.x - 36}px`, top: `${rect.y - 18}px` });
        labels.append(name);
      }
      curves = scene.parts.map((part, index) => {
        if ((part.points || []).length < 2) return null;
        const path = svgNode('path', {}, 'plot-curve');
        path.style.stroke = curveColor(index);
        back.append(path);
        return { path, points: resample(part.points, 48), at };
      });
    }
    if (result.track !== undefined) {
      const centers = result.boxes.map((box) => box.y + box.h / 2);
      back.append(svgNode('line', { x1: result.track, y1: centers[0], x2: result.track, y2: centers[centers.length - 1] }, 'track'));
      result.boxes.forEach((box) => {
        const y = box.y + box.h / 2;
        back.append(svgNode('line', { x1: box.x + box.w, y1: y, x2: result.track - 6, y2: y }, 'track-tick'));
      });
    }
    for (const line of result.branchLines || []) {
      back.append(svgNode('line', { x1: line.x, y1: line.top, x2: line.x, y2: line.bottom, stroke: line.color }, 'branch-line'));
    }
    if (result.axis) {
      const { left, right, y, ticks } = result.axis;
      back.append(svgNode('line', { x1: left, y1: y, x2: right, y2: y }, 'axis'));
      for (const tick of ticks) {
        back.append(svgNode('line', { x1: tick.x, y1: y - 3, x2: tick.x, y2: y + 3 }, 'axis'));
        const label = element('div', 'axis-label', tick.text);
        Object.assign(label.style, { left: `${tick.x - 24}px`, top: `${y + 4}px` });
        labels.append(label);
      }
    }
    if (result.boundary) {
      const box = result.boundary;
      back.append(svgNode('rect', { x: box.x, y: box.y, width: box.w, height: box.h, rx: 12 }, 'boundary'));
      if (box.label) {
        const heading = element('div', 'boundary-label', box.label);
        heading.dir = 'auto';
        Object.assign(heading.style, { left: `${box.x + 8}px`, top: `${box.y + 4}px`, width: `${box.w - 16}px` });
        labels.append(heading);
      }
    }
    const lifelines = (result.lifelines || []).map((line) => {
      const node = svgNode('line', { x1: line.x, y1: line.top, x2: line.x, y2: line.bottom }, 'lifeline');
      back.append(node);
      return { ...line, node };
    });
    for (const heading of result.headings || []) {
      const node = element('div', 'compare-heading', heading.text);
      Object.assign(node.style, { left: `${heading.x}px`, top: `${heading.y}px`, width: `${heading.w}px` });
      labels.append(node);
    }
    let compareArrow = null;
    if (result.compareArrow) {
      const { x, y, ltr } = result.compareArrow;
      const way = ltr ? -1 : 1;
      compareArrow = svgNode('g', {}, 'compare-arrow');
      compareArrow.append(svgNode('path', { d: `M${x + 9 * way} ${y}L${x - 9 * way} ${y}` }), svgNode('path', { d: arrowheadPath(pt(x - 10 * way, y), pt(x + 9 * way, y), 7) }, 'head'));
      back.append(compareArrow);
    }
    let start = null;
    if (result.start) {
      const target = result.boxes.filter(Boolean).reduce((a, b) => (b.y < a.y ? b : a));
      start = svgNode('g', {}, 'start-dot');
      start.append(
        svgNode('circle', { cx: result.start.x, cy: result.start.y, r: 6 }),
        svgNode('path', { d: `M${result.start.x} ${result.start.y + 6}L${result.start.x} ${target.y - 2}` }, 'edge-line'),
        svgNode('path', { d: arrowheadPath(pt(result.start.x, target.y - 2), result.start, 7) }, 'edge-head'),
      );
      back.append(start);
    }
    const edges = (result.edges || linkEdges(result.boxes, width)).map((edge) => {
      const group = svgNode('g', {}, `edge edge--${edge.style}${edge.color ? ' edge--branch' : ''}`);
      const line = svgNode('path', { d: pathData(edge.points) }, 'edge-line');
      if (edge.color) line.style.stroke = edge.color;
      group.append(line);
      let head = null;
      const tip = edge.points[edge.points.length - 1];
      const before = edge.points[Math.max(edge.points.length - 3, 0)];
      if (edge.style === 'has') {
        const startPoint = edge.points[0];
        const next = edge.points[Math.min(3, edge.points.length - 1)];
        const angle = Math.atan2(next.y - startPoint.y, next.x - startPoint.x);
        const along = (distance, turn, reach) => pt(
          startPoint.x + distance * Math.cos(angle) + reach * Math.cos(angle + turn),
          startPoint.y + distance * Math.sin(angle) + reach * Math.sin(angle + turn),
        );
        const diamond = [startPoint, along(6, 1.5708, 4.5), along(12, 0, 0), along(6, -1.5708, 4.5)];
        group.append(svgNode('path', { d: `${pathData(diamond)}Z` }, 'edge-diamond'));
        head = svgNode('path', { d: arrowheadPath(tip, before, 7, true) }, 'edge-head open');
      } else if (edge.arrow) {
        const extends_ = edge.style === 'extends';
        head = svgNode('path', { d: arrowheadPath(tip, before, extends_ ? 11 : 7, edge.style === 'dashed') }, `edge-head${extends_ ? ' hollow' : ''}${edge.style === 'dashed' ? ' open' : ''}`);
      }
      if (head) group.append(head);
      back.append(group);
      let label = null;
      if (edge.label) {
        const middle = pointAlong(edge.points, 0.5);
        label = element('div', 'edge-label', edge.label);
        label.dir = 'auto';
        labels.append(label);
        label.style.left = `${middle.x - label.offsetWidth / 2}px`;
        label.style.top = `${middle.y - label.offsetHeight / 2}px`;
      }
      return { ...edge, group, line, head, label, length: polyLength(edge.points) };
    });
    const messages = (result.messages || []).map((message) => {
      const group = svgNode('g', {}, `message${message.reply ? ' reply' : ''}`);
      const line = svgNode('path', { d: pathData(message.points) }, 'message-line');
      const tip = message.points[message.points.length - 1];
      const before = message.points[message.points.length - 2];
      const head = svgNode('path', { d: arrowheadPath(tip, before, 7, message.reply) }, `message-head${message.reply ? ' open' : ''}`);
      group.append(line, head);
      back.append(group);
      Object.assign(message.label.style, { left: `${message.labelRect.x}px`, top: `${message.labelRect.y}px` });
      return { ...message, group, line, head };
    });
    let rail = null;
    if (result.rail !== undefined) {
      const centers = result.boxes.map((box) => box.y + box.h / 2);
      const top = centers[0];
      const bottom = centers[centers.length - 1];
      const base = svgNode('line', { x1: result.rail, y1: top, x2: result.rail, y2: bottom }, 'rail');
      const fill = svgNode('line', { x1: result.rail, y1: top, x2: result.rail, y2: top }, 'rail-fill');
      const dots = centers.map((y) => svgNode('circle', { cx: result.rail, cy: y, r: 5 }, 'rail-dot'));
      back.append(base, fill, ...dots);
      rail = { x: result.rail, centers, fill, dots, filled: top };
    }
    let trackDots = null;
    if (result.track !== undefined) {
      trackDots = result.boxes.map((box) => {
        const dot = svgNode('circle', { cx: result.track, cy: box.y + box.h / 2, r: 5 }, 'track-dot');
        back.append(dot);
        return dot;
      });
    }
    let objects = null;
    if (result.stage) {
      objects = scene.parts.map(() => {
        const group = svgNode('g', {}, 'canvas-object');
        const outline = svgNode('path', {}, 'canvas-outline');
        const head = svgNode('path', {}, 'canvas-head');
        const words = svgNode('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central' }, 'canvas-words');
        group.append(outline, head, words);
        back.append(group);
        return { group, outline, head, words };
      });
    }
    layout = { ...result, edges, messages, lifelines, compareArrow, start, rail, trackDots, curves, objects };
    return true;
  }

  const stageAt = ([x, y]) => pt(
    layout.stage.rect.x + layout.stage.rect.w / 2 + (x - layout.stage.center[0]) * layout.stage.unit,
    layout.stage.rect.y + layout.stage.rect.h / 2 - (y - layout.stage.center[1]) * layout.stage.unit,
  );

  // A stage that zooms to what the scene draws, at any step, so a few
  // objects fill the view instead of sitting small in a corner.
  function fitStage(rect) {
    const low = [Infinity, Infinity];
    const high = [-Infinity, -Infinity];
    const include = ([x, y]) => {
      low[0] = Math.min(low[0], x); low[1] = Math.min(low[1], y);
      high[0] = Math.max(high[0], x); high[1] = Math.max(high[1], y);
    };
    scene.parts.forEach((part, at) => {
      for (let step = -1; step < scene.steps.length; step += 1) {
        const center = canvasCenter(at, step);
        const shape = canvasOutline(part, center);
        if (shape) shape.points.forEach(include);
        else {
          const height = part.size?.[1] || 0.45;
          const half = Math.max((part.label || '').length * height * 0.28, 0.6);
          include([center[0] - half, center[1] - height]);
          include([center[0] + half, center[1] + height]);
        }
      }
    });
    const whole = rect.w / 16;
    if (low[0] > high[0]) return { rect, unit: whole, center: [0, 0] };
    const width = high[0] - low[0] + 1.6;
    const height = high[1] - low[1] + 1.4;
    const unit = Math.min(Math.max(Math.min(rect.w / width, rect.h / height), whole), whole * 2.2);
    return { rect, unit, center: [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2] };
  }
  const canvasCenter = (part, step) => {
    const id = scene.parts[part].id;
    for (let at = Math.min(step, scene.steps.length - 1); at >= 0; at -= 1) {
      const place = scene.steps[at].shift?.[id];
      if (place) return place;
    }
    return scene.parts[part].at || [0, 0];
  };
  const canvasBox = (part, step) => {
    const center = canvasCenter(part, step);
    const shape = canvasOutline(scene.parts[part], center);
    const points = shape ? shape.points.map(stageAt) : (() => {
      const middle = stageAt(center);
      const half = layout.stage.unit * 0.9;
      return [pt(middle.x - half * 2, middle.y - half / 2), pt(middle.x + half * 2, middle.y + half / 2)];
    })();
    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);
    return { part, x: Math.min(...xs), y: Math.min(...ys), w: Math.max(Math.max(...xs) - Math.min(...xs), 1), h: Math.max(Math.max(...ys) - Math.min(...ys), 1) };
  };

  // The canvas at `elapsed` ms into step `index`: objects draw themselves
  // in, glide where shifted, morph outline into outline and swell when named.
  function drawCanvas(index, elapsed) {
    const step = scene.steps[index];
    const named = mentions(step);
    const marks = {};
    scene.steps.slice(0, index + 1).forEach((past) => Object.assign(marks, past.mark || {}));
    const ramp = (delay, duration) => Math.min(Math.max((elapsed - delay) / duration, 0), 1);
    const glide = easeInOut(ramp(200, 900));
    const colorOf = (part) => {
      const mark = marks[scene.parts[part].id];
      if (mark === 'problem') return 'var(--danger-text)';
      if (mark === 'good') return 'var(--ok)';
      if (mark === 'new') return '#6f86d6';
      return IDEA_COLORS[scene.parts[part].color] || 'var(--text)';
    };
    const centerNow = (part) => {
      const before = index > 0 ? canvasCenter(part, index - 1) : canvasCenter(part, -1);
      const after = canvasCenter(part, index);
      return [before[0] + (after[0] - before[0]) * glide, before[1] + (after[1] - before[1]) * glide];
    };
    scene.parts.forEach((part, at) => {
      const object = layout.objects[at];
      let alpha = 1;
      const hide = () => { object.group.style.display = 'none'; };
      if (unborn(at, index)) return hide();
      if (gone(at, index)) {
        if (fadesAt(at) === index) alpha = 1 - (1 - (1 - ramp(200, 700)) ** 3);
        else return hide();
      }
      const morph = morphInto[at] && morphInto[at].step === index ? morphInto[at].from : null;
      if (morph === null && !visibleAt(at, index)) return hide();
      object.group.style.display = '';
      const fresh = morph === null && appearsAt(at, index);
      const drawn = fresh ? easeInOut(ramp(120 + stagger[at] * 90, 900)) : 1;
      const focus = named.includes(part.id) && morph === null;
      const swell = focus ? 1 + 0.12 * Math.sin(Math.PI * ramp(300, 600)) : 1;
      const morphT = easeInOut(ramp(250, 1000));
      const center = centerNow(at);
      const middle = stageAt(center);
      const about = (point) => pt(middle.x + (point.x - middle.x) * swell, middle.y + (point.y - middle.y) * swell);
      const color = colorOf(at);
      object.group.style.color = morph !== null && morphT < 0.5 ? colorOf(morph) : color;
      object.group.style.opacity = alpha;
      const shape = canvasOutline(part, center);
      let pathPoints = null;
      if (shape) {
        let points = resamplePath(shape.points.map(stageAt).map(about), 96, shape.closed);
        if (morph !== null) {
          const old = canvasOutline(scene.parts[morph], canvasCenter(morph, index - 1));
          if (old) {
            const from = resamplePath(old.points.map(stageAt), 96, old.closed);
            points = from.map((a, i) => pt(a.x + (points[i].x - a.x) * morphT, a.y + (points[i].y - a.y) * morphT));
          }
        }
        pathPoints = points;
        const visible = trimPath(points, drawn);
        object.outline.setAttribute('d', pathData(visible) + (shape.closed && drawn >= 1 ? 'Z' : ''));
        const fill = shape.closed ? Math.min(Math.max((drawn - 0.6) / 0.4, 0), 1) : 0;
        object.outline.style.fillOpacity = part.draw === 'dot' ? fill : fill * 0.18;
        object.outline.style.fill = shape.closed ? 'currentColor' : 'none';
        object.outline.style.strokeWidth = focus ? 3.2 : 2.4;
        if (part.draw === 'arrow' && visible.length > 1 && drawn > 0.2) {
          const tip = visible[visible.length - 1];
          const before = visible[Math.max(visible.length - 4, 0)];
          object.head.setAttribute('d', arrowheadPath(tip, before, 11));
        } else {
          object.head.removeAttribute('d');
        }
      } else {
        object.outline.removeAttribute('d');
        object.head.removeAttribute('d');
      }
      let words = part.label || '';
      for (let back = index; back >= 0; back -= 1) {
        const count = scene.steps[back].count;
        if (count && count.part === part.id) {
          const rolled = back === index ? 1 - (1 - ramp(400, 1300)) ** 3 : 1;
          const fraction = count.from % 1 !== 0 || count.to % 1 !== 0;
          words = formatNumber(count.from + (count.to - count.from) * rolled, fraction) + (count.unit ? ` ${count.unit}` : '');
          break;
        }
      }
      const isText = !part.draw || part.draw === 'text';
      let size = Math.min(Math.max((isText ? (part.size?.[1] || 0.45) : 0.34) * layout.stage.unit * swell, 10), 40);
      let labelAt = middle;
      if (['line', 'arrow', 'curve'].includes(part.draw) && pathPoints) {
        const halfway = pointAlong(pathPoints, 0.5);
        labelAt = pt(halfway.x, halfway.y - size * 1.2);
      } else if (part.draw === 'dot') {
        labelAt = pt(middle.x, middle.y - size * 1.3);
      }
      object.words.textContent = words;
      object.words.setAttribute('x', labelAt.x);
      object.words.setAttribute('y', labelAt.y);
      object.words.style.fontSize = `${size}px`;
      const room = (part.draw === 'box' ? (part.size?.[0] || 2) * 0.88 : part.draw === 'circle' ? (part.size?.[0] || 1.2) * 0.8 : 15) * layout.stage.unit * swell;
      if (words && object.words.getComputedTextLength && object.words.getComputedTextLength() > room) {
        size = Math.max((size * room) / object.words.getComputedTextLength(), 7);
        object.words.style.fontSize = `${size}px`;
      }
      object.words.style.fill = isText ? 'currentColor' : 'var(--text)';
      const textAlpha = morph !== null ? Math.min(Math.max((morphT - 0.5) * 2, 0), 1) : isText ? drawn : Math.min(Math.max((drawn - 0.5) / 0.5, 0), 1);
      object.words.style.opacity = textAlpha;
    });
  }

  // Where the camera looks at a step: the zoom's parts filling the view,
  // or the whole diagram.
  function camera(step) {
    const stepIndex = scene.steps.indexOf(step);
    const boxes = (step?.zoom || [])
      .map((id) => (layout.stage && index.get(id) !== undefined ? canvasBox(index.get(id), stepIndex) : layout.boxes[index.get(id)]))
      .filter(Boolean);
    if (!boxes.length) return 'none';
    const left = Math.min(...boxes.map((box) => box.x));
    const top = Math.min(...boxes.map((box) => box.y));
    const right = Math.max(...boxes.map((box) => box.x + box.w));
    const bottom = Math.max(...boxes.map((box) => box.y + box.h));
    const width = laidOutWidth;
    const height = layout.height;
    const scale = Math.min(Math.max(Math.min(width / (right - left + 44), height / (bottom - top + 44)), 1), MOST_ZOOM);
    const x = Math.min(Math.max(width / 2 - ((left + right) / 2) * scale, width - width * scale), 0);
    const y = Math.min(Math.max(height / 2 - ((top + bottom) / 2) * scale, height - height * scale), 0);
    return `translate(${x}px, ${y}px) scale(${scale})`;
  }

  // The caption's words that name a part with an idea color, for the
  // caption to color them the same.
  function wordColors(step, words) {
    const named = mentions(scene.steps[step] || {});
    const parts = scene.parts
      .map((part, at) => ({ part, at }))
      .filter(({ part, at }) => IDEA_COLORS[part.color] && !gone(at, step))
      .sort((a, b) => Number(!named.includes(a.part.id)) - Number(!named.includes(b.part.id)));
    const names = [];
    for (const { part } of parts) {
      for (const word of `${part.label} ${part.term || ''}`.split(/\s+/)) {
        const name = normalizeWord(word);
        if ([...name].length > 2) names.push([name, IDEA_COLORS[part.color]]);
      }
    }
    return words.map((word) => {
      const token = normalizeWord(word);
      const match = names.find(([name]) => name === token || (token.startsWith('ال') && token.slice(2) === name));
      return match ? match[1] : null;
    });
  }

  // The dot that carries something along a link, twice, then rests.
  function runDot(points, carry) {
    const trail = [6, 5, 4, 3, 2, 1].map((at) => svgNode('circle', { r: 5 - at * 0.6, opacity: 0.45 - at * 0.06 }, 'dot-trail'));
    const glow = svgNode('circle', { r: 10 }, 'dot-glow');
    const dot = svgNode('circle', { r: 5.5 }, 'dot');
    fx.append(...trail, glow, dot);
    let tag = null;
    if (carry) {
      tag = element('div', 'carry-tag', carry);
      tag.dir = 'auto';
      labels.append(tag);
    }
    const set = (node, point) => { node.setAttribute('cx', point.x); node.setAttribute('cy', point.y); };
    const lap = 1300;
    stops.push(tween(lap * 2, 900, (t) => {
      const laps = t * 2;
      const along = laps >= 2 ? 1 : easeInOut(laps % 1);
      trail.forEach((node, at) => set(node, pointAlong(points, Math.max(along - (6 - at) * 0.03, 0))));
      set(glow, pointAlong(points, along));
      set(dot, pointAlong(points, along));
      if (tag) {
        const at = pointAlong(points, along);
        tag.style.left = `${at.x - tag.offsetWidth - 12}px`;
        tag.style.top = `${at.y - 10}px`;
      }
      if (t >= 1) {
        trail.forEach((node) => node.remove());
        glow.remove();
        dot.animate([{ opacity: 1, r: '5.5px' }, { opacity: 0, r: '12px' }], { duration: 400, fill: 'forwards' });
        tag?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, delay: 400, fill: 'forwards' });
      }
    }));
  }

  function show(index, animate) {
    current = index;
    if (!layout && !relayout()) return;
    stopAll();
    const motion = animate && !reducedMotion.matches;
    const step = scene.steps[index];
    const marks = {};
    const notes = {};
    const noteStep = {};
    const counts = {};
    scene.steps.slice(0, index + 1).forEach((past, at) => {
      Object.assign(marks, past.mark || {});
      if (past.note) { notes[past.note.part] = past.note.text; noteStep[past.note.part] = at; delete counts[past.note.part]; }
      if (past.count) {
        const { part, from, to, unit } = past.count;
        const fraction = from % 1 !== 0 || to % 1 !== 0;
        const text = (value) => `${formatNumber(value, fraction)}${unit ? ` ${unit}` : ''}`;
        counts[part] = { step: at, from, to, text };
        notes[part] = text(to);
        noteStep[part] = at;
      }
    });
    const focus = new Set(mentions(step));
    // Cancel everything first: a morph animates two parts at once.
    nodes.forEach((node) => node.getAnimations({ subtree: true }).forEach((animation) => animation.cancel()));
    scene.parts.forEach((part, at) => {
      const node = nodes[at];
      node.dataset.mark = marks[part.id] || 'plain';
      const morphingAway = motion && goneAt[at] === index;
      node.classList.toggle('hidden', unborn(at, index) || (gone(at, index) && !morphingAway));
      node.classList.toggle('waiting', !visibleAt(at, index));
      node.classList.toggle('focus', focus.has(part.id));
      node.classList.remove('pulse');
      if (motion && focus.has(part.id)) {
        void node.offsetWidth;
        node.classList.add('pulse');
      }
      const morph = morphInto[at];
      if (motion && morph && morph.step === index && layout.boxes[morph.from] && layout.boxes[at]) {
        // Slide and resize from the old part to this one while the names
        // cross-fade.
        const from = layout.boxes[morph.from];
        const to = layout.boxes[at];
        const there = `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${from.w / to.w}, ${from.h / to.h})`;
        const back = `translate(${to.x - from.x}px, ${to.y - from.y}px) scale(${to.w / from.w}, ${to.h / from.h})`;
        const timing = { duration: 950, delay: 250, easing: 'cubic-bezier(.65, 0, .35, 1)', fill: 'both' };
        node.style.transformOrigin = '0 0';
        nodes[morph.from].style.transformOrigin = '0 0';
        node.animate([{ transform: there, opacity: 0 }, { opacity: 1, offset: 0.35 }, { transform: 'none', opacity: 1 }], timing);
        nodes[morph.from].animate([{ transform: 'none', opacity: 1 }, { opacity: 1, offset: 0.4 }, { transform: back, opacity: 0 }], timing);
      } else if (motion && appearsAt(at, index)) {
        // The name writes itself in, in its reading direction.
        node.querySelectorAll('.part-label, .part-name, .part-sub, .part-term').forEach((label) => {
          const ltr = label.dir === 'ltr' || !/[\u0590-\u08ff]/.test(label.textContent);
          label.animate([{ clipPath: ltr ? 'inset(0 100% 0 0)' : 'inset(0 0 0 100%)' }, { clipPath: 'inset(0 0 0 0)' }], {
            duration: 700, delay: (first[at] === null ? 160 : 220) + stagger[at] * 90, easing: 'ease-out', fill: 'backwards',
          });
        });
        node.animate([
          { opacity: 0.22, transform: 'translateY(8px) scale(.9)' },
          { opacity: 1, transform: 'none' },
        ], { duration: 420, delay: (first[at] === null ? 60 : 120) + stagger[at] * 90, easing: 'cubic-bezier(.34, 1.56, .64, 1)', fill: 'backwards' });
      }
      const note = node.querySelector('.part-note');
      if (note) {
        note.hidden = !notes[part.id];
        note.textContent = notes[part.id] || '';
        const count = counts[part.id];
        if (count && counts[part.id].step === index && motion) {
          // The number rolls from where it was to where it ends up.
          stops.push(tween(1300, 450, (t) => {
            const eased = 1 - (1 - t) ** 3;
            note.textContent = count.text(count.from + (count.to - count.from) * eased);
          }));
        }
        if (motion && notes[part.id] && noteStep[part.id] === index) {
          note.animate([{ transform: 'scale(0)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 420, delay: 450, easing: 'cubic-bezier(.34, 1.56, .64, 1)', fill: 'backwards' });
        }
      }
      if (shapes[at] === 'span') {
        const [firstTime, lastTime] = timelineBounds();
        const span = lastTime - firstTime || 1;
        const endAt = (stepAt) => {
          for (let earlier = Math.min(stepAt, scene.steps.length - 1); earlier >= 0; earlier -= 1) {
            const value = scene.steps[earlier].values?.[part.id];
            if (value !== undefined) return value;
          }
          return part.end ?? part.start ?? firstTime;
        };
        const start = part.start ?? firstTime;
        const bar = node.querySelector('.span-bar');
        const number = node.querySelector('.span-number');
        const now = endAt(index);
        const before = motion ? (index > 0 && first[at] !== index ? endAt(index - 1) : start) : now;
        const fraction = start % 1 !== 0 || now % 1 !== 0;
        stops.push(tween(motion ? 1000 : 1, motion ? 250 : 0, (t) => {
          const end = before + (now - before) * easeInOut(t);
          bar.style.insetInlineStart = `${((start - firstTime) / span) * 100}%`;
          bar.style.width = `${Math.max(((end - start) / span) * 100, 0.8)}%`;
          number.style.insetInlineStart = `calc(${((end - firstTime) / span) * 100}% + 4px)`;
          number.textContent = formatNumber(end - start, fraction);
        }));
      }
      if (shapes[at] === 'check') {
        const box = node.querySelector('.check-box');
        box.dataset.state = marks[part.id] || 'plain';
        if (motion && step.mark?.[part.id]) {
          box.querySelectorAll('.check-tick, .check-cross').forEach((path) => {
            path.animate([{ strokeDashoffset: 24 }, { strokeDashoffset: 0 }], { duration: 450, delay: 300, easing: 'ease-out', fill: 'backwards' });
          });
        }
      }
      if (layout.trackDots) {
        const dot = layout.trackDots[at];
        dot.dataset.mark = marks[part.id] || (visibleAt(at, index) ? 'seen' : 'plain');
      }
      if (shapes[at] === 'bar') {
        const fill = node.querySelector('.bar-fill');
        const number = node.querySelector('.bar-number');
        const now = valueAt(at, index);
        const before = motion ? (visibleAt(at, index - 1) && index > 0 ? valueAt(at, index - 1) : 0) : now;
        stops.push(tween(motion ? 1000 : 1, motion ? 250 : 0, (t) => {
          const value = before + (now - before) * easeInOut(t);
          fill.style.width = `calc(${value / most} * (100% - 52px))`;
          number.textContent = formatNumber(value, decimals);
        }));
      }
    });
    const moveFrom = step.move ? scene.parts.findIndex((part) => part.id === step.move[0]) : -1;
    const moveTo = step.move ? scene.parts.findIndex((part) => part.id === step.move[1]) : -1;
    world.style.transition = motion ? 'transform .8s cubic-bezier(.65, 0, .35, 1)' : 'none';
    world.style.transform = camera(step);
    for (const edge of layout.edges) {
      const visible = [edge.from, edge.to].every((part) => visibleAt(part, index) && !gone(part, index) && !unborn(part, index));
      const fresh = appearsAt(edge.from, index) || appearsAt(edge.to, index);
      edge.group.style.display = visible ? '' : 'none';
      if (edge.label) edge.label.style.display = visible ? '' : 'none';
      edge.group.classList.toggle('moving', (edge.from === moveFrom && edge.to === moveTo) || (edge.from === moveTo && edge.to === moveFrom));
      edge.group.getAnimations({ subtree: true }).forEach((animation) => animation.cancel());
      if (!visible || !motion || !fresh) continue;
      if (edge.style === 'dashed') {
        edge.line.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 520, delay: 420, fill: 'backwards' });
      } else {
        edge.line.animate([{ strokeDasharray: `${edge.length}`, strokeDashoffset: `${edge.length}` }, { strokeDasharray: `${edge.length}`, strokeDashoffset: '0' }], { duration: 520, delay: 420, easing: 'cubic-bezier(.45, 0, .55, 1)', fill: 'backwards' });
      }
      edge.group.querySelectorAll('.edge-head, .edge-diamond').forEach((head) => head.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, delay: 900, fill: 'backwards' }));
      edge.label?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 820, fill: 'backwards' });
    }
    for (const line of layout.lifelines) {
      line.node.classList.toggle('waiting', !visibleAt(line.part, index));
    }
    for (const message of layout.messages) {
      const visible = message.step <= index;
      const now = message.step === index;
      message.group.style.display = visible ? '' : 'none';
      message.label.style.display = visible ? '' : 'none';
      message.group.classList.toggle('now', now);
      message.label.classList.toggle('now', now);
      [message.line, message.head, message.label].forEach((node) => node.getAnimations().forEach((animation) => animation.cancel()));
      if (!visible || !now || !motion) continue;
      const delay = 250 + message.order * 900;
      if (message.self) {
        message.line.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 560, delay, fill: 'backwards' });
      } else {
        const [a, b] = message.points;
        message.line.animate([{ transform: `translateX(${a.x}px) scaleX(0) translateX(${-a.x}px)` }, { transform: `translateX(${a.x}px) scaleX(1) translateX(${-a.x}px)` }], { duration: 560, delay, easing: 'cubic-bezier(.45, 0, .55, 1)', fill: 'backwards' });
        message.head.animate([{ transform: `translateX(${a.x - b.x}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 560, delay, easing: 'cubic-bezier(.45, 0, .55, 1)', fill: 'backwards' });
      }
      message.label.animate([{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: delay + 300, fill: 'backwards' });
    }
    if (layout.compareArrow) {
      const after = scene.parts.some((part, at) => part.side === 'after' && visibleAt(at, index));
      layout.compareArrow.classList.toggle('waiting', !after);
    }
    if (layout.rail) {
      const rail = layout.rail;
      const reached = (at) => Math.max(rail.centers[0], ...rail.centers.filter((_, part) => first[part] !== null && first[part] <= at));
      const target = reached(index);
      const from = motion ? (index ? reached(index - 1) : rail.centers[0]) : target;
      stops.push(tween(motion ? 700 : 1, motion ? 200 : 0, (t) => rail.fill.setAttribute('y2', from + (target - from) * easeInOut(t))));
      rail.dots.forEach((dot, at) => {
        dot.dataset.mark = marks[scene.parts[at].id] || (visibleAt(at, index) && first[at] !== null ? 'seen' : 'plain');
      });
    }
    if (layout.objects) {
      const begin = performance.now();
      const until = motion ? settleMs(step) : 0;
      let stopped = false;
      const frame = () => {
        if (stopped) return;
        const elapsed = motion ? performance.now() - begin : 1e9;
        drawCanvas(index, elapsed);
        if (elapsed < until) requestAnimationFrame(frame);
      };
      frame();
      stops.push(() => { stopped = true; });
    }
    if (layout.curves) {
      const named = mentions(step);
      layout.curves.forEach((curve, at) => {
        if (!curve) return;
        const hidden = gone(at, index) || unborn(at, index) || !visibleAt(at, index);
        curve.path.style.display = hidden ? 'none' : '';
        curve.path.getAnimations().forEach((animation) => animation.cancel());
        if (hidden) return;
        curve.path.classList.toggle('focus', named.includes(scene.parts[at].id));
        const mark = marks[scene.parts[at].id];
        curve.path.style.stroke = mark === 'problem' ? 'var(--danger-text)' : mark === 'good' ? 'var(--ok)' : curveColor(at);
        const morph = morphInto[at];
        const toPoints = curve.points.map(curve.at);
        if (motion && morph && morph.step === index && layout.curves[morph.from]) {
          const fromPoints = layout.curves[morph.from].points;
          stops.push(tween(1000, 250, (t) => {
            const eased = easeInOut(t);
            curve.path.setAttribute('d', pathData(curve.points.map((point, i) => curve.at([
              fromPoints[i][0] + (point[0] - fromPoints[i][0]) * eased,
              fromPoints[i][1] + (point[1] - fromPoints[i][1]) * eased,
            ]))));
          }));
          return;
        }
        curve.path.setAttribute('d', pathData(toPoints));
        if (motion && appearsAt(at, index)) {
          const length = polyLength(toPoints);
          curve.path.animate([{ strokeDasharray: `${length}`, strokeDashoffset: `${length}` }, { strokeDasharray: `${length}`, strokeDashoffset: '0' }], { duration: 1100, delay: 200, easing: 'cubic-bezier(.45, 0, .55, 1)', fill: 'backwards' });
        }
      });
    }
    // A part marked a problem in this step shakes as it turns red.
    if (motion) {
      for (const [id, mark] of Object.entries(step.mark || {})) {
        const node = nodes[scene.parts.findIndex((part) => part.id === id)];
        if (mark !== 'problem' || !node) continue;
        node.animate(
          [0, -4, 4, -3, 3, -2, 2, 0].map((x) => ({ transform: `translateX(${x}px)` })),
          { duration: 650, delay: 250, easing: 'ease-out', composite: 'add' },
        );
      }
    }
    if (motion && moveFrom >= 0 && moveTo >= 0) {
      const edge = layout.edges.find((candidate) => (candidate.from === moveFrom && candidate.to === moveTo) || (candidate.from === moveTo && candidate.to === moveFrom));
      const onCanvas = layout.stage ? (() => {
        const target = canvasOutline(scene.parts[moveTo], canvasCenter(moveTo, index));
        if (target && !target.closed) return target.points.map(stageAt);
        return [stageAt(canvasCenter(moveFrom, index)), stageAt(canvasCenter(moveTo, index))];
      })() : null;
      const onTrack = onCanvas || layout.track !== undefined
        ? onCanvas || [pt(layout.track, centerOf(layout.boxes[moveFrom]).y), pt(layout.track, centerOf(layout.boxes[moveTo]).y)]
        : null;
      const points = onTrack || (edge
        ? (edge.from === moveFrom ? edge.points : [...edge.points].reverse())
        : [centerOf(layout.boxes[moveFrom]), centerOf(layout.boxes[moveTo])]);
      runDot(points, step.carry);
    }
  }

  if ('ResizeObserver' in window) {
    new ResizeObserver(() => {
      if (stage.clientWidth && Math.abs(stage.clientWidth - laidOutWidth) > 1 && relayout()) show(current, false);
    }).observe(stage);
  }
  return { stage, show, wordColors, stop: stopAll };
}

const playerIcons = {
  previous: [['path', { d: 'M7 6v12M18 6l-8 6 8 6z' }]],
  next: [['path', { d: 'M17 6v12M6 6l8 6-8 6z' }]],
  play: [['path', { d: 'M8 5.5v13l10.5-6.5z' }]],
  pause: [['path', { d: 'M8 5.5v13M16 5.5v13' }]],
};

function createIllustration(art) {
  const stage = element('div', 'scene-stage');
  stage.dataset.kind = 'illustration';
  const svg = svgNode('svg', { viewBox: '0 0 320 180', role: 'img', 'aria-label': art.alt });
  stage.append(svg);
  const paint = (color) => /^#[0-9a-f]{6}$/i.test(color) ? color : 'none';
  const layers = art.layers.map((layer) => {
    const group = svgNode('g');
    for (const path of layer.paths) {
      const d = path.points.map((p, i) => {
        const command = i === 0 ? 'M' : p.length === 2 ? 'L' : p.length === 4 ? 'Q' : 'C';
        return command + p.join(' ');
      }).join(' ') + (path.fill ? ' Z' : '');
      group.append(svgNode('path', {
        d, fill: paint(path.fill), stroke: paint(path.stroke), 'stroke-width': path.width ?? 1,
      }));
    }
    svg.append(group);
    return group;
  });
  let cancel;
  function show(index, animate) {
    cancel?.();
    const draw = (t) => {
      const mix = (a, b) => a + (b - a) * easeInOut(t);
      art.layers.forEach(({ origin = [0, 0], frames = [] }, at) => {
        const pose = (step) => frames[Math.min(Math.max(0, step), frames.length - 1)] || {};
        const from = pose(index - 1);
        const to = pose(index);
        const x = origin[0] + mix(from.offset?.[0] ?? 0, to.offset?.[0] ?? 0);
        const y = origin[1] + mix(from.offset?.[1] ?? 0, to.offset?.[1] ?? 0);
        const rotation = mix(from.rotation ?? 0, to.rotation ?? 0);
        const scale = mix(from.scale ?? 1, to.scale ?? 1);
        const group = layers[at];
        group.setAttribute('transform', `translate(${x} ${y}) rotate(${rotation}) scale(${scale}) translate(${-origin[0]} ${-origin[1]})`);
        group.setAttribute('opacity', mix(from.opacity ?? 1, to.opacity ?? 1));
      });
    };
    const motion = index > 0 && animate && !reducedMotion.matches;
    draw(motion ? 0 : 1);
    if (motion) cancel = tween(800, 0, draw);
  }
  return { stage, show, stop: () => cancel?.(), wordColors: () => [] };
}

// An illustration, or the SVG sketch that replaces it: `drawing` is the
// finished SVG text, {partial} while it is being drawn, or {waiting}.
function createPicture(scene) {
  const plain = createIllustration(scene.illustration);
  const { stage } = plain;
  const simple = stage.firstElementChild;
  const host = element('div', 'sketch still');
  const wait = element('p', 'sketch-wait', words.sketching);
  let drawing = null;
  let svg = null;
  let current = 0;
  host.setAttribute('role', 'img');
  host.setAttribute('aria-label', scene.illustration.alt);
  function show(index, animate) {
    current = index;
    if (!drawing) { plain.show(index, animate); return; }
    host.classList.toggle('still', !animate || Boolean(drawing.partial) || reducedMotion.matches);
    svg?.setAttribute('data-step', index + 1);
  }
  function draw(next) {
    drawing = next || null;
    svg = null;
    const text = typeof next === 'string' ? next : next?.partial;
    if (text) svg = Sketch.mount(host, text);
    if (drawing && !svg && !next.waiting && !next.partial) drawing = null;
    if (drawing) stage.replaceChildren(svg ? host : wait);
    else stage.replaceChildren(simple);
    stage.toggleAttribute('data-sketching', Boolean(drawing) && typeof drawing !== 'string');
    show(current, false);
  }
  if (scene.drawing) draw(scene.drawing);
  return { stage, show, draw, stop: plain.stop, wordColors: plain.wordColors };
}

function createVisual(scene) {
  if (scene.kind === 'none') return null;
  if (scene.kind === 'illustration') return createPicture(scene);
  return createDiagram(scene);
}

function sceneThumbnail(scene, jump) {
  const button = element('button', 'scene-choice');
  button.type = 'button';
  button.setAttribute('aria-label', scene.summary);
  const preview = element('div', 'scene-preview');
  preview.setAttribute('aria-hidden', 'true');
  const visual = createVisual(scene);
  if (visual) {
    preview.append(visual.stage);
    const fit = () => {
      if (!preview.clientWidth) return;
      visual.show(scene.steps.length - 1, false);
      const scale = Math.min(preview.clientWidth / 320, 44 / Math.max(1, visual.stage.offsetHeight));
      visual.stage.style.transform = `translate(-50%, -50%) scale(${scale})`;
    };
    if ('ResizeObserver' in window) new ResizeObserver(fit).observe(preview);
    else requestAnimationFrame(fit);
  }
  button.append(preview, isolateLatin(element('span', 'scene-title', scene.summary)));
  button.addEventListener('click', jump);
  return button;
}

function createScene(saved, options = {}) {
  words = TEXT[options.words] || TEXT.en;
  const scenes = (saved.scenes?.length ? [...saved.scenes] : [saved]).map((item) => ({ ...item, dir: options.dir }));
  const timeline = scenes.flatMap((item, scene) => item.steps.map((_, local) => ({ scene, local })));
  const scene = { summary: saved.summary, steps: scenes.flatMap((item) => item.steps) };
  const block = element('section', 'scene');
  block.setAttribute('aria-label', words.lesson);
  if (options.dir) block.dir = options.dir;
  block.dataset.ask = words.ask;
  const summary = element('div', 'scene-summary');
  summary.append(element('span', 'scene-k', words.lesson), isolateLatin(element('p', null, scene.summary)));
  block.append(summary);

  const visuals = scenes.map(createVisual);
  const positionKey = saved.lessonId && `yonder:lesson:${explainState.id}:${saved.lessonId}`;
  let restored = 0;
  try { if (positionKey) restored = Number(localStorage.getItem(positionKey)) || 0; } catch {}
  let chapters = saved.chapters?.length ? saved.chapters : [{ title: saved.summary, start: 0 }];
  let pending = Boolean(saved.pending);
  const list = element('nav', 'lesson-chapters');
  list.setAttribute('aria-label', words.chapters);
  const strip = element('nav', 'scene-choices');
  strip.setAttribute('aria-label', words.scenes);
  const tools = element('div', 'lesson-tools');
  const action = (label, container, callback) => {
    const node = element('button', 'lesson-action', label);
    node.type = 'button';
    node.addEventListener('click', callback);
    container.append(node);
    return node;
  };
  const expand = action(words.full, tools, () => {
    const expanded = block.toggleAttribute('data-expanded');
    expand.textContent = expanded ? words.back : words.full;
    expand.setAttribute('aria-pressed', String(expanded));
    if (!expanded) block.scrollIntoView?.({ block: 'start' });
  });
  block.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && block.hasAttribute('data-expanded')) {
      event.stopPropagation();
      expand.click();
    }
  });
  let zoom = 1;
  function scale(value) {
    zoom = Math.max(1, Math.min(value, 3));
    viewport.style.setProperty('--lesson-zoom', zoom);
    reset.textContent = Math.round(zoom * 100) + '%';
    smaller.disabled = zoom === 1;
    larger.disabled = zoom === 3;
  }
  const smaller = action('−', tools, () => scale(zoom - 0.25));
  const reset = action('100%', tools, () => scale(1));
  const larger = action('+', tools, () => scale(zoom + 0.25));
  smaller.setAttribute('aria-label', words.smaller);
  larger.setAttribute('aria-label', words.larger);
  // The passage of the document the current scene teaches from.
  const source = action('', tools, () => {
    const from = scenes[active]?.source;
    if (from) options.onSource?.(from);
  });
  source.classList.add('lesson-source');
  source.hidden = true;
  const chapterAt = (visual) => chapters.findLastIndex(c => c.start != null && c.start <= visual);
  const stepAt = (visual) => timeline.findIndex(t => t.scene === visual);
  const contents = action(words.all, tools, () => {
    list.hidden = !list.hidden;
    contents.setAttribute('aria-expanded', String(!list.hidden));
    contents.textContent = list.hidden ? words.all : words.hide;
  });
  contents.hidden = chapters.length <= 3;
  let selected = -1;
  function updateNavigation(current) {
    const chapter = chapterAt(current);
    if (chapter !== selected) {
      selected = chapter;
      if (chapters.length > 1) {
        summary.querySelector('.scene-k').textContent = words.chapter(chapter + 1, chapters.length);
        const question = summary.querySelector('p');
        question.textContent = chapters[chapter].question || chapters[chapter].title;
        isolateLatin(question);
      }
      list.hidden = chapters.length < 2 || (chapters.length > 3 && contents.getAttribute('aria-expanded') !== 'true');
      list.replaceChildren();
      chapters.forEach(({ title, start }, index) => {
        const row = action(`${index + 1} · ${title}`, list, () => {
          if (chapters.length > 3) contents.click();
          player.jump(stepAt(start));
        });
        row.disabled = start == null;
        if (row.disabled) row.append(document.createTextNode(pending ? ' …' : ' —'));
        row.setAttribute('aria-current', String(index === chapter));
        isolateLatin(row);
      });
      const start = chapters[chapter].start;
      const end = chapters[chapter + 1]?.start ?? scenes.length;
      strip.hidden = end - start < 2;
      strip.replaceChildren(...scenes.slice(start, end).map((visual, i) =>
        sceneThumbnail(visual, () => player.jump(stepAt(start + i)))));
      const first = stepAt(start);
      const last = end === scenes.length ? timeline.length : stepAt(end);
      dots.replaceChildren(...timeline.slice(first, last).map(() => element('i')));
      dots.dataset.first = first;
      [...dots.children].forEach((dot, at) => {
        dot.className = first + at === player.index ? 'on' : first + at < player.index ? 'done' : '';
      });
    }
    [...strip.children].forEach((choice, i) => {
      choice.setAttribute('aria-pressed', String(chapters[chapter].start + i === current));
    });
  }
  if (chapters.length > 1) block.append(list);
  if (scenes.length > 1) block.append(strip);
  block.append(tools);
  if (chapters.length > 3) tools.after(list);
  let active = -1;
  const viewport = element('div', 'scene-viewport');
  block.append(viewport);
  scale(1);
  const caption = element('p', 'scene-caption');
  caption.setAttribute('aria-live', 'polite');
  const narration = element('div', 'scene-narration');
  const inky = element('span', 'lesson-inky');
  showInky(inky, 'listen');
  narration.append(inky, caption);
  block.append(narration);

  const controls = element('div', 'scene-player');
  controls.dir = 'ltr';
  const button = (label, parts, className) => {
    const node = element('button', className);
    node.type = 'button';
    node.setAttribute('aria-label', label);
    node.append(icon(parts));
    return node;
  };
  const previous = button(words.previous, playerIcons.previous, 'player-button');
  const toggle = button(words.play, playerIcons.play, 'player-button player-main');
  const next = button(words.next, playerIcons.next, 'player-button');
  const dots = element('div', 'player-dots');
  dots.setAttribute('aria-hidden', 'true');

  const listen = element('button', 'listen-button');
  listen.type = 'button';
  listen.setAttribute('aria-pressed', 'false');
  listen.append(element('span', 'listen-bars'), element('span', 'listen-label', words.listen));
  const mix = element('div');
  mix.id = 'mix';
  const fx = SketchlingPlayer.effectsControls(mix, SketchlingExamples.bank, options.soundOptions);
  controls.append(previous, toggle, next, dots, mix, listen);
  block.append(controls);

  // Only playback introduces a scene. Repainting, jumping and opening a
  // saved lesson must not play a cue, even when they show its first step.
  let heardScene = -1;
  function narrating(index) {
    showInky(inky, 'draw');
    const {scene: at, local} = timeline[index];
    if (local === 0 && heardScene !== at) {
      const kind = scenes[at].kind;
      const sound = kind === 'illustration' ? 'pop' : kind === 'flow' || kind === 'sequence' ? 'sweep'
        : kind === 'chart' || kind === 'plot' ? 'dial' : kind === 'compare' ? 'stamp' : 'tap';
      fx.accent(sound, .55);
    }
    heardScene = at;
  }
  function resting(done = false) {
    fx.silence();
    showInky(inky, done ? 'aha' : 'listen');
  }
  const questions = element('div', 'lesson-questions');
  for (const label of words.actions) {
    action(label, questions, () => {
      player.setPlaying(false);
      if (player.mode === 'voice') stopLessonVoice();
      if (block.hasAttribute('data-expanded')) expand.click();
      const current = timeline[player.index].scene;
      options.onAsk?.(`${label} — ${chapters[chapterAt(current)].title} (${scenes[current].summary})`);
    });
  }
  const notice = element('p', 'lesson-notice', words.stopped);
  block.append(questions, notice);
  function availability(data) {
    pending = Boolean(data.pending);
    for (const button of questions.children) button.disabled = pending;
    notice.hidden = !data.interrupted;
  }
  availability(saved);
  const player = {
    onEnded: options.onEnded,
    scene,
    restored: restored > 0,
    index: Math.min(Math.max(0, Math.floor(restored)), timeline.length - 1),
    extend(data) {
      if (!pending || data.scenes.length < scenes.length ||
          (data.scenes.length === scenes.length && data.pending)) return;
      for (const visual of data.scenes.slice(scenes.length).map((item) => ({ ...item, dir: options.dir }))) {
        const index = scenes.length;
        timeline.push(...visual.steps.map((_, local) => ({ scene: index, local })));
        scenes.push(visual);
        scene.steps.push(...visual.steps);
        visuals.push(createVisual(visual));
      }
      chapters = data.chapters;
      availability(data);
      selected = -1;
      updateNavigation(timeline[this.index].scene);
      next.disabled = this.index === scene.steps.length - 1;
      const voice = explainState.voice;
      if (voice?.player === this && voice.awaiting && scene.steps.length > voice.end) continueLessonVoice(voice);
      if (this.waiting && this.playing) {
        this.waiting = false;
        if (!next.disabled) this.show(this.index + 1);
        else if (!pending) this.setPlaying(false);
      }
    },
    pending: () => pending,
    sceneIndex() { return timeline[this.index].scene; },
    setDrawing(at, drawing) {
      if (!visuals[at]?.draw) return;
      visuals[at].draw(drawing);
      // The thumbnails show finished pictures only.
      const finished = typeof drawing === 'string' ? drawing : null;
      if ((scenes[at].drawing || null) === finished) return;
      scenes[at].drawing = finished;
      selected = -1;
      updateNavigation(timeline[this.index].scene);
    },
    // Recorded narration: {src, from, to, events: [[ms, step, word]]}.
    recordings: [],
    addRecording(clip) {
      if (!clip.events?.length) return;
      this.recordings = this.recordings.filter((r) => r.to < clip.from || r.from > clip.to);
      this.recordings.push(clip);
      this.recordings.sort((a, b) => a.from - b.from);
      block.setAttribute('data-recorded', '');
      toggle.setAttribute('aria-label', this.playing ? words.pause : words.play);
    },
    // The first and last step of the scene this step belongs to.
    span(index) {
      const { scene: at, local } = timeline[index];
      return { from: index - local, to: index - local + scenes[at].steps.length - 1 };
    },
    // Narration being made while it plays: expecting(step) says a recording is on its way.
    expecting: null,
    waitingFor: null,
    recordingAt(index) {
      return this.recordings.find((r) => r.from <= index && index <= r.to);
    },
    // Play the recorded voice and move the drawing with its words.
    replay() {
      const clip = this.recordingAt(this.index);
      if (!clip) return false;
      this.endReplay(false);
      this.mode = 'replay';
      this.playing = true;
      toggle.replaceChildren(icon(playerIcons.pause));
      toggle.setAttribute('aria-label', words.pause);
      block.setAttribute('data-playing', '');
      const audio = new Audio(clip.src);
      this.audio = audio;
      let cursor = Math.max(0, clip.events.findIndex((e) => e[1] >= this.index));
      const from = clip.events[cursor] ? Math.max(0, clip.events[cursor][0] - 300) : 0;
      this.show(this.index);
      const tick = () => {
        if (this.audio !== audio) return;
        const now = audio.currentTime * 1000;
        const before = cursor;
        while (cursor < clip.events.length && clip.events[cursor][0] <= now) {
          const [, step, word] = clip.events[cursor++];
          if (step !== this.index) this.show(step);
          this.words.forEach((span, index) => {
            span.classList.toggle('said', index < word);
            span.classList.toggle('now', index === word);
          });
        }
        if (cursor > before) narrating(this.index);
      };
      audio.addEventListener('ended', () => {
        if (this.audio !== audio) return;
        tick();
        const next = clip.to + 1;
        if (next < scene.steps.length && this.recordingAt(next)) {
          this.show(next);
          this.replay();
        } else if (this.expecting?.(next)) this.waitingFor = next;
        else {
          this.setPlaying(false);
          if (next >= scene.steps.length && !pending) { resting(true); this.onEnded?.(); }
        }
      });
      const start = () => {
        if (this.audio !== audio) return;
        if (from) { try { audio.currentTime = from / 1000; } catch {} }
        audio.play().catch(() => this.setPlaying(false));
        this.ticker = setInterval(tick, 40);
      };
      if (audio.readyState >= 1) start();
      else audio.addEventListener('loadedmetadata', start, { once: true });
      return true;
    },
    endReplay(finish = true) {
      clearInterval(this.ticker);
      if (this.audio) { this.audio.pause(); this.audio = null; }
      if (this.mode !== 'replay') return;
      this.mode = 'read';
      if (finish) this.words.forEach((span) => { span.classList.remove('now'); span.classList.add('said'); });
    },
    playing: false,
    mode: 'read',
    timer: null,
    words: [],
    holding: false,
    show(index, { animate = true } = {}) {
      this.index = Math.max(0, Math.min(index, scene.steps.length - 1));
      const step = scene.steps[this.index];
      const { scene: current, local } = timeline[this.index];
      const diagram = visuals[current];
      if (current !== active) {
        visuals[active]?.stop();
        active = current;
        viewport.hidden = !diagram;
        viewport.replaceChildren(...(diagram ? [diagram.stage] : []));
        updateNavigation(current);
        viewport.scrollTop = viewport.scrollLeft = 0;
        const from = scenes[current].source;
        source.hidden = !from || !options.onSource;
        if (from) source.textContent = words.page(from.page);
      }
      try { if (positionKey) localStorage.setItem(positionKey, String(this.index)); } catch {}
      diagram?.show(local, animate);
      if (this.mode === 'read' && this.playing) narrating(this.index);
      caption.replaceChildren();
      const said = step.say.split(/\s+/);
      const colors = diagram ? diagram.wordColors(local, said) : [];
      this.words = said.map((word, index, all) => {
        const span = element('span', 'word', word);
        if (colors[index]) {
          span.classList.add('idea');
          span.style.setProperty('--idea', colors[index]);
        }
        if (/[A-Za-z]/.test(word)) isolateLatin(span);
        if (this.mode === 'read') span.classList.add('said');
        caption.append(span);
        if (index < all.length - 1) caption.append(' ');
        return span;
      });
      [...dots.children].forEach((dot, at) => {
        const index = at + Number(dots.dataset.first);
        dot.className = index === this.index ? 'on' : index < this.index ? 'done' : '';
      });
      previous.disabled = this.index === 0;
      next.disabled = this.index === scene.steps.length - 1;
      this.schedule();
    },
    jump(index) {
      if (this.mode === 'voice') stopLessonVoice();
      this.setPlaying(false);
      this.show(index);
    },
    // Reading mode moves on by itself; with the voice on, the voice does.
    schedule() {
      clearTimeout(this.timer);
      if (!this.playing || this.mode !== 'read') return;
      const wait = Math.max(3000, this.words.length * READ_WORD_MS + READ_PAUSE_MS, settleMs(scene.steps[this.index]));
      this.timer = setTimeout(() => {
        if (this.index < scene.steps.length - 1) this.show(this.index + 1);
        else if (pending) this.waiting = true;
        else { this.setPlaying(false); resting(true); this.onEnded?.(); }
      }, wait);
    },
    setPlaying(on) {
      if (!on) { this.endReplay(); resting(); }
      this.waiting = false;
      this.waitingFor = null;
      this.playing = on;
      toggle.replaceChildren(icon(on ? playerIcons.pause : playerIcons.play));
      toggle.setAttribute('aria-label', on ? words.pause : words.play);
      block.toggleAttribute('data-playing', on);
      this.schedule();
    },
    play() {
      if (!pending && this.index === scene.steps.length - 1 && !this.playing) {
        heardScene = -1;
        this.show(0, { animate: false });
      }
      if (this.mode === 'read' && this.replay()) return;
      this.setPlaying(true);
      if (this.expecting?.(this.index)) { clearTimeout(this.timer); this.waitingFor = this.index; return; }
      if (this.mode === 'read') this.show(this.index);
    },
    stop() {
      this.endReplay();
      fx.dispose();
      clearTimeout(this.timer);
      this.playing = false;
      visuals[active]?.stop();
      if (this.mode === 'voice') stopLessonVoice();
    },
    // The voice reached this word: show its step and light up the words.
    spoken(beat, word, finished) {
      if (this.mode !== 'voice') return;
      this.holding = false;
      block.removeAttribute('data-hold');
      // The first word replays the step's animations, which ran silently
      // while the voice connected.
      if (beat !== this.index || !this.heard) {
        this.heard = true;
        this.show(beat);
      }
      narrating(beat);
      this.words.forEach((span, index) => {
        span.classList.toggle('said', index < word);
        span.classList.toggle('now', index === word);
      });
      if (finished) {
        setTimeout(() => {
          if (this.mode !== 'voice' || this.holding) return;
          resting(true);
          this.words.forEach((span) => { span.classList.remove('now'); span.classList.add('said'); });
          block.setAttribute('data-done', '');
        }, 700);
      }
    },
    hold() {
      resting();
      this.holding = true;
      block.setAttribute('data-hold', '');
    },
    enterVoice() {
      this.mode = 'voice';
      heardScene = -1;
      this.setPlaying(false);
      block.setAttribute('data-voice', 'connecting');
      block.removeAttribute('data-done');
      listen.setAttribute('aria-pressed', 'true');
      this.heard = false;
      this.show(this.index, { animate: false });
      this.words.forEach((span) => span.classList.remove('said'));
    },
    voiceLive() {
      block.setAttribute('data-voice', 'live');
    },
    leaveVoice() {
      resting(block.hasAttribute('data-done'));
      this.mode = 'read';
      block.removeAttribute('data-voice');
      block.removeAttribute('data-hold');
      listen.setAttribute('aria-pressed', 'false');
      this.words.forEach((span) => { span.classList.remove('now'); span.classList.add('said'); });
    },
  };

  toggle.addEventListener('click', () => {
    if (player.mode === 'voice') return;
    if (player.playing) player.setPlaying(false);
    else player.play();
  });
  previous.addEventListener('click', () => player.jump(player.index - 1));
  next.addEventListener('click', () => player.jump(player.index + 1));
  viewport.addEventListener('click', (event) => {
    const part = options.pointing?.() && event.target.closest('.part');
    if (part) {
      const label = part.querySelector('.part-label, .part-name')?.textContent || part.textContent;
      options.onPoint?.(label.trim().slice(0, 120), scenes[active]?.summary || '');
      return;
    }
    if (player.mode === 'read' || player.mode === 'replay') {
      if (player.playing) player.setPlaying(false);
      else player.play();
    }
  });
  listen.addEventListener('click', () => {
    if (player.mode === 'voice') stopLessonVoice();
    else options.onListen?.(player);
  });
  scenePlayers.set(block, player);
  requestAnimationFrame(() => player.show(player.index));
  return block;
}

// Match explain_ui::narration_events. Each append permits 500 tokens,
// so bound the entire input text by UTF-8 bytes, including the instructions.

// Match explain_ui::narration_events. Each append permits 500 tokens,
// so bound the entire input text by UTF-8 bytes, including the instructions.
function sendNarration(channel, steps, language) {
  const encoder = new TextEncoder();
  const buffer = new Uint8Array(480);
  const header = `THE EXPLANATION. When asked to explain, read the text below and all its continuations in order, word for word, as one flowing passage in ${language}. Never announce parts or add words. Stop right after the last word: no summary, no closing sentence.\n`;
  let remaining = header + steps.map((step) => step.say).join(' ');
  while (remaining.length) {
    const { read } = encoder.encodeInto(remaining, buffer);
    let end = read;
    if (read < remaining.length) {
      const prefix = remaining.slice(0, read);
      end = Math.max(prefix.lastIndexOf(' '), prefix.lastIndexOf('\n')) + 1 || read;
    }
    channel.send(JSON.stringify({
      type: 'session.context.append',
      content: [{ type: 'input_text', text: remaining.slice(0, end) }],
    }));
    remaining = remaining.slice(end);
  }
}


function waitForCandidates(peer) {
  if (peer.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      peer.removeEventListener('icegatheringstatechange', changed);
      resolve();
    };
    const changed = () => {
      if (peer.iceGatheringState === 'complete') done();
    };
    const timer = setTimeout(done, 2000);
    peer.addEventListener('icegatheringstatechange', changed);
  });
}


function explainVoiceEvent(voice, raw) {
  let data;
  try { data = JSON.parse(raw); } catch { return; }
  if (voice.stopped) return;
  switch (data.type) {
    case 'output_transcript.added':
      voice.narrator.feed(data.item?.text || '');
      break;
    case 'turn.done':
      if (data.turn?.role === 'assistant') {
        voice.narrator.flush();
        if (voice.player.index >= voice.end - 1) narrationDone(voice);
      }
      break;
    case 'input_transcript.added':
      // The start clip is heard as the user; after it, the user is talking.
      if (voice.startedAt && performance.now() - voice.startedAt > NARRATION_START_MS) { voice.player.hold(); clearTimeout(voice.idle); }
      break;
    case 'error':
      console.debug('Sketchling voice', data.error);
      break;
    default:
      break;
  }
}

function stopLessonVoice(message) {
  const voice = explainState.voice;
  if (!voice) return;
  explainState.voice = null;
  voice.stopped = true;
  clearTimeout(voice.timer);
  clearTimeout(voice.idle);
  finishRecording(voice);
  try { voice.peer?.close(); } catch {}
  voice.mic?.getTracks().forEach((track) => track.stop());
  voice.audio?.close().catch(() => {});
  voice.native('stop', { job: 'voice' }).catch(() => {});
  const speaker = document.getElementById('speaker');
  if (speaker) speaker.srcObject = null;
  voice.player.leaveVoice();
  if (message) voice.notice?.(message);
}

// Listen: a voice call on this lesson. The page gives the voice the steps,
// plays the start clip into the call, and follows the words it speaks.
async function startLessonVoice(player, { language, native, notice, useMic = false, onRecording }) {
  stopLessonVoice();
  const voice = { player, native, notice, language, useMic, onRecording, stopped: false, startedAt: 0, token: crypto.randomUUID(), events: [] };
  explainState.voice = voice;
  player.enterVoice();
  try {
    voice.audio = new AudioContext();
    voice.audio.resume().catch(() => {});
    const clip = native('clip');
    // The voice hears the mic mixed with the start clip; the mic stays
    // silent until the clip has played.
    const outgoing = voice.audio.createMediaStreamDestination();
    voice.micGain = voice.audio.createGain();
    voice.micGain.gain.value = 0;
    voice.micGain.connect(outgoing);
    // The mic turns on macOS voice processing, which dulls the voice, so it
    // is only opened when asked for.
    if (useMic && !window.sketchlingNoMic) {
      try {
        voice.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        voice.audio.createMediaStreamSource(voice.mic).connect(voice.micGain);
      } catch {
        notice?.('The microphone is off, so you can listen but not ask out loud.');
      }
    }
    if (voice.stopped) return;
    const peer = new RTCPeerConnection();
    voice.peer = peer;
    for (const track of outgoing.stream.getAudioTracks()) peer.addTrack(track, outgoing.stream);
    const channel = peer.createDataChannel('oai-events');
    const start = player.index;
    const steps = player.scene.steps.slice(start);
    voice.end = player.scene.steps.length;
    voice.narrator = createNarrator(steps, (beat, word, finished) => {
      if (voice.recordedAt) voice.events.push([Math.round(performance.now() - voice.recordedAt), start + beat, word]);
      player.spoken(start + beat, word, finished && voice.end === player.scene.steps.length && !player.pending());
      if (finished) narrationDone(voice);
    });
    channel.addEventListener('message', (event) => explainVoiceEvent(voice, event.data));
    channel.addEventListener('open', async () => {
      if (voice.stopped) return;
      clearTimeout(voice.timer);
      try {
        sendNarration(channel, steps, language);
      } catch (error) {
        stopLessonVoice(error.message);
        return;
      }
      try {
        const wav = await clip;
        if (voice.stopped) return;
        const bytes = Uint8Array.from(atob(wav), (c) => c.charCodeAt(0));
        const source = voice.audio.createBufferSource();
        source.buffer = await voice.audio.decodeAudioData(bytes.buffer);
        source.connect(outgoing);
        voice.startedAt = performance.now();
        source.start(voice.audio.currentTime + 0.3);
        setTimeout(() => {
          if (!voice.stopped) voice.micGain.gain.value = 1;
        }, 300 + source.buffer.duration * 1000 + 400);
      } catch (error) {
        console.debug('Sketchling start clip', error);
        voice.micGain.gain.value = 1;
      }
    });
    peer.addEventListener('track', (event) => {
      const speaker = document.getElementById('speaker');
      speaker.srcObject = event.streams[0] || new MediaStream([event.track]);
      speaker.play().catch(() => {});
      recordVoice(voice, speaker.srcObject);
    });
    peer.addEventListener('connectionstatechange', () => {
      if (['failed', 'closed'].includes(peer.connectionState) && !voice.stopped) stopLessonVoice('The voice disconnected.');
    });
    await peer.setLocalDescription(await peer.createOffer());
    await waitForCandidates(peer);
    if (voice.stopped) return;
    voice.timer = setTimeout(() => stopLessonVoice('The voice did not connect. Try again.'), 23000);
    native('voice', { token: voice.token, sdp: peer.localDescription.sdp, language }).then(
      () => { if (explainState.voice === voice) stopLessonVoice(); },
      (error) => { if (explainState.voice === voice) stopLessonVoice(error?.message || String(error)); },
    );
  } catch (error) {
    stopLessonVoice(error.name === 'NotAllowedError' ? 'Allow the microphone to ask out loud.' : error.message);
  }
}

// Each call is recorded with the moment every word was spoken, so the
// lesson can be replayed with sound and no new call.
function recordVoice(voice, stream) {
  if (voice.recorder || !window.MediaRecorder) return;
  const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported(t));
  try {
    const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    voice.recorder = recorder;
    voice.chunks = [];
    recorder.addEventListener('dataavailable', (event) => { if (event.data.size) voice.chunks.push(event.data); });
    recorder.start(1000);
    voice.recordedAt = performance.now();
  } catch (error) {
    console.debug('Sketchling recording', error);
  }
}

function finishRecording(voice) {
  const recorder = voice.recorder;
  if (!recorder || recorder.state === 'inactive') return;
  recorder.addEventListener('stop', () => {
    if (!voice.events.length || !voice.chunks.length) return;
    const blob = new Blob(voice.chunks, { type: recorder.mimeType || 'audio/mp4' });
    const clip = { from: voice.events[0][1], to: voice.events.at(-1)[1], events: voice.events };
    voice.player.addRecording({ ...clip, src: URL.createObjectURL(blob) });
    voice.onRecording?.({ ...clip, blob, mime: blob.type });
  }, { once: true });
  try { recorder.stop(); } catch {}
}

// The voice reads only what it had when it started, so chapters that arrive
// while it speaks are read by a fresh call that starts at the first new step.
function narrationDone(voice) {
  if (voice.stopped || voice.continuing) return;
  if (voice.player.scene.steps.length > voice.end) { continueLessonVoice(voice); return; }
  if (voice.player.pending()) { voice.awaiting = true; return; }
  if (voice.player.onEnded) {
    setTimeout(() => { if (!voice.stopped) voice.player.onEnded(); }, 800);
  }
  // Stay on the line for spoken questions, then hang up when it's quiet.
  clearTimeout(voice.idle);
  voice.idle = setTimeout(() => { if (explainState.voice === voice) stopLessonVoice(); }, 60000);
}

function continueLessonVoice(voice) {
  if (voice.stopped || voice.continuing) return;
  voice.continuing = true;
  const { player, end } = voice;
  stopLessonVoice();
  player.show(end, { animate: false });
  startLessonVoice(player, { language: voice.language, native: voice.native, notice: voice.notice, useMic: voice.useMic, onRecording: voice.onRecording });
}

// Swift answers the call's offer through window.nativeEvent.
function receiveLessonVoice(event) {
  const voice = explainState.voice;
  if (!voice || voice.token !== event.token) return false;
  voice.peer.setRemoteDescription({ type: 'answer', sdp: event.voice.sdp })
    .then(() => voice.player.voiceLive(), (error) => stopLessonVoice(error.message));
  return true;
}

window.SketchlingLesson = {
  createScene,
  isolateLatin,
  startLessonVoice,
  stopLessonVoice,
  receiveLessonVoice,
  voiceActive: () => Boolean(explainState.voice),
  setLessonOwner: (id) => { explainState.id = id; },
  playerFor: (block) => scenePlayers.get(block),
  debugVoice: () => explainState.voice,
};
})();
