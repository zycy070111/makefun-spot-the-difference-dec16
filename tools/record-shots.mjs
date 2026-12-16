// Records the game's own canvas drawing calls so screenshots can be
// rasterised without a browser (tools/rasterize-shots.py). The real game
// script from game/index.html is executed against a stub DOM; every 2D
// context call is captured as a sampled polygon / stroke / text op.
// Usage: node tools/record-shots.mjs > shots.json
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, '..', 'game', 'index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];

function makeCtx(ops) {
  let path = [], clip = null, stack = [], dash = [];
  const grad = (kind, coords) => ({ __grad: kind, coords, stops: [],
    addColorStop(off, col) { this.stops.push([off, col]); } });
  const col = (c) => (c && c.__grad) ? { grad: c.__grad, coords: c.coords, stops: c.stops } : c;
  const push = (op) => { op.clip = clip; ops.push(op); };
  const sampleArc = (x, y, rx, ry, a0, a1) => {
    let sweep = a1 - a0; while (sweep < 0) sweep += Math.PI * 2;
    const n = Math.max(8, Math.ceil(sweep / 0.12));
    for (let i = 0; i <= n; i++) { const a = a0 + sweep * i / n;
      path.push([x + Math.cos(a) * rx, y + Math.sin(a) * ry]); }
  };
  return {
    fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, lineCap: 'butt',
    font: '10px serif', textAlign: 'left', textBaseline: 'alphabetic',
    createLinearGradient: (x0, y0, x1, y1) => grad('linear', [x0, y0, x1, y1]),
    createRadialGradient: (x0, y0, r0, x1, y1, r1) => grad('radial', [x0, y0, r0, x1, y1, r1]),
    beginPath() { path = []; },
    closePath() { if (path.length) path.push(path[0].slice()); },
    moveTo(x, y) { path.push([x, y]); },
    lineTo(x, y) { path.push([x, y]); },
    arc(x, y, r, a0, a1) { sampleArc(x, y, r, r, a0, a1); },
    ellipse(x, y, rx, ry, _rot, a0, a1) { sampleArc(x, y, rx, ry, a0, a1); },
    quadraticCurveTo(cx, cy, x, y) {
      const [x0, y0] = path[path.length - 1] || [cx, cy];
      for (let i = 1; i <= 16; i++) { const t = i / 16, u = 1 - t;
        path.push([u*u*x0 + 2*u*t*cx + t*t*x, u*u*y0 + 2*u*t*cy + t*t*y]); } },
    bezierCurveTo(c1x, c1y, c2x, c2y, x, y) {
      const [x0, y0] = path[path.length - 1] || [c1x, c1y];
      for (let i = 1; i <= 20; i++) { const t = i / 20, u = 1 - t;
        path.push([u**3*x0 + 3*u*u*t*c1x + 3*u*t*t*c2x + t**3*x,
                   u**3*y0 + 3*u*u*t*c1y + 3*u*t*t*c2y + t**3*y]); } },
    arcTo(x1, y1, x2, y2, r) {
      const [x0, y0] = path[path.length - 1] || [x1, y1];
      const d1 = Math.hypot(x1 - x0, y1 - y0) || 1, d2 = Math.hypot(x2 - x1, y2 - y1) || 1;
      const t = Math.min(r, d1, d2);
      const ax = x1 - (x1 - x0) / d1 * t, ay = y1 - (y1 - y0) / d1 * t;
      const bx = x1 + (x2 - x1) / d2 * t, by = y1 + (y2 - y1) / d2 * t;
      path.push([ax, ay]);
      for (let i = 1; i <= 8; i++) { const u = i / 8, w = 1 - u;
        path.push([w*w*ax + 2*w*u*x1 + u*u*bx, w*w*ay + 2*w*u*y1 + u*u*by]); } },
    fill() { if (path.length > 2) push({ t: 'fill', pts: path, c: col(this.fillStyle) }); },
    stroke() { if (path.length > 1) push({ t: 'stroke', pts: path, c: col(this.strokeStyle),
      w: this.lineWidth, dash }); },
    fillRect(x, y, w, h) { push({ t: 'fill', pts: [[x,y],[x+w,y],[x+w,y+h],[x,y+h]], c: col(this.fillStyle) }); },
    strokeRect(x, y, w, h) { push({ t: 'stroke', pts: [[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]],
      c: col(this.strokeStyle), w: this.lineWidth, dash }); },
    clearRect() { ops.length = 0; },
    fillText(s, x, y) { const m = this.font.match(/(bold\s+)?([\d.]+)px/);
      push({ t: 'text', s: String(s), x, y, size: m ? +m[2] : 12,
        bold: !!(m && m[1]), align: this.textAlign, c: col(this.fillStyle) }); },
    save() { stack.push(clip); },
    restore() { clip = stack.pop() ?? null; },
    clip() { clip = path.slice(); },
    setLineDash(d) { dash = d.slice(); },
  };
}

function stubEl(id, canvases) {
  const el = { id, style: {}, textContent: '', disabled: false, children: [],
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener() {}, appendChild(ch) { el.children.push(ch); return ch; },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 480 }),
    getContext: () => canvases[id], click() {}, offsetWidth: 100 };
  return el;
}

function runShot(demo) {
  const opsA = [], opsB = [];
  const canvases = { cvA: makeCtx(opsA), cvB: makeCtx(opsB) };
  const els = {};
  const document = {
    getElementById: (id) => els[id] ??= stubEl(id, canvases),
    createElement: () => stubEl('', canvases),
    querySelectorAll: () => [],
    addEventListener() {},
  };
  const window = {};
  const location = { search: demo ? '?demo=' + demo : '' };
  const fn = new Function('document', 'window', 'location', 'setInterval', 'clearInterval', script);
  fn(document, window, location, () => 0, () => {});
  const hud = {};
  for (const id of ['remain', 'found', 'time', 'score', 'misses', 'msg', 'hint',
                    'winTitle', 'winStars', 'winLine', 'winScore'])
    hud[id] = String(els[id]?.textContent ?? '');
  hud.winShown = els.win?.style.display === 'flex';
  return { demo, hud, a: opsA, b: opsB };
}

const shots = [
  { file: '1-sleeper-cabin.jpg', demo: '0,3', scene: '1 · Sleeper Cabin' },
  { file: '2-alpine-halt.jpg', demo: '1,3', scene: '2 · Alpine Halt' },
  { file: '3-dining-car.jpg', demo: '2,4', scene: '3 · Dining Car' },
  { file: '4-end-of-the-line.jpg', demo: 'win', scene: '3 · Dining Car' },
];
console.log(JSON.stringify(shots.map(s => ({ ...s, ...runShot(s.demo) }))));
