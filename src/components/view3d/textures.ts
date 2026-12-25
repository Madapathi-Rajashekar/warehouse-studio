import * as THREE from 'three';
import { rng } from '@/lib/calc/simulate';

/**
 * Surfaces painted on canvases at run time: no image files, no downloads, works offline.
 * Every texture is made once and shared.
 */
const cache = new Map<string, THREE.Texture>();
function paint(key: string, size: [number, number], draw: (g: CanvasRenderingContext2D, w: number, h: number, r: () => number) => void, opts: { repeat?: [number, number]; data?: boolean } = {}) {
  let t = cache.get(key);
  if (t) return t;
  const cv = document.createElement('canvas');
  [cv.width, cv.height] = size;
  draw(cv.getContext('2d')!, size[0], size[1], rng(key.length * 97 + key.charCodeAt(0)));
  t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (!opts.data) t.colorSpace = THREE.SRGBColorSpace;
  if (opts.repeat) t.repeat.set(...opts.repeat);
  cache.set(key, t);
  return t;
}

const speckle = (g: CanvasRenderingContext2D, w: number, h: number, r: () => number, n: number, tone: (v: number) => string, size = 1.6) => {
  for (let k = 0; k < n; k++) { g.fillStyle = tone(r()); const s = 0.5 + r() * size; g.fillRect(r() * w, r() * h, s, s); }
};
/** Soft blotches, drawn wrapped so the tile has no visible seam. */
const blotch = (g: CanvasRenderingContext2D, w: number, h: number, r: () => number, n: number, rgb: (v: number) => string, max: number) => {
  for (let k = 0; k < n; k++) {
    const x = r() * w, y = r() * h, R = max * (0.3 + r() * 0.7), c = rgb(r());
    for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
      if (x + dx < -R || x + dx > w + R || y + dy < -R || y + dy > h + R) continue;
      const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, R);
      gr.addColorStop(0, c); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x + dx - R, y + dy - R, 2 * R, 2 * R);
    }
  }
};

/** Power-floated slab, one tile = 12 × 12 m, with saw-cut joints every 6 m. Tinted by the floor colour. */
export const concrete = () => paint('concrete', [1024, 1024], (g, w, h, r) => {
  g.fillStyle = '#eceded'; g.fillRect(0, 0, w, h);
  blotch(g, w, h, r, 90, (v) => (v > 0.5 ? 'rgba(255,255,255,.16)' : 'rgba(70,78,86,.085)'), 210);
  speckle(g, w, h, r, 16000, (v) => (v > 0.5 ? 'rgba(255,255,255,.18)' : 'rgba(40,46,52,.12)'));
  // Faint tyre marks
  g.strokeStyle = 'rgba(30,34,38,.05)'; g.lineWidth = 9;
  for (let k = 0; k < 7; k++) { g.beginPath(); const y = r() * h; g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + r() * 60 - 30, w * 0.6, y + r() * 60 - 30, w, y); g.stroke(); }
  g.strokeStyle = 'rgba(40,46,52,.42)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(1, 0); g.lineTo(1, h); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.moveTo(0, 1); g.lineTo(w, 1); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
}, { repeat: [1 / 12, 1 / 12] });

export const concreteRough = () => paint('concreteRough', [512, 512], (g, w, h, r) => {
  g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, w, h);
  blotch(g, w, h, r, 60, (v) => (v > 0.5 ? 'rgba(255,255,255,.22)' : 'rgba(0,0,0,.24)'), 120);
}, { data: true, repeat: [1 / 12, 1 / 12] });

export const asphalt = () => paint('asphalt', [1024, 1024], (g, w, h, r) => {
  g.fillStyle = '#85888c'; g.fillRect(0, 0, w, h);
  blotch(g, w, h, r, 26, (v) => (v > 0.5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.045)'), 340);
  speckle(g, w, h, r, 26000, (v) => (v > 0.55 ? 'rgba(225,227,230,.14)' : 'rgba(20,22,24,.16)'), 1.2);
}, { repeat: [1 / 24, 1 / 24] });

export const grass = () => paint('grass', [512, 512], (g, w, h, r) => {
  g.fillStyle = '#7f9466'; g.fillRect(0, 0, w, h);
  speckle(g, w, h, r, 20000, (v) => (v > 0.5 ? 'rgba(180,196,130,.3)' : 'rgba(46,66,36,.32)'), 1.8);
}, { repeat: [1 / 22, 1 / 22] });

/** Vertical trapezoid cladding: a height map, one tile = 1 m wide. */
export const ribs = () => paint('ribs', [128, 8], (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, w, 0);
  for (let k = 0; k < 4; k++) { const o = k / 4; gr.addColorStop(o, '#fff'); gr.addColorStop(o + 0.13, '#fff'); gr.addColorStop(o + 0.16, '#333'); gr.addColorStop(o + 0.22, '#333'); gr.addColorStop(o + 0.249, '#fff'); }
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
}, { data: true });

/** One face of a stacked pallet load: rows of taped cartons with a label. */
export const cartons = (v: 0 | 1 | 2) => paint(`cartons${v}`, [512, 512], (g, w, h, r) => {
  const [cols, rows] = ([[3, 4], [2, 3], [4, 5]] as const)[v];
  const cw = w / cols, ch = h / rows;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const l = 60 + r() * 9, X = x * cw, Y = y * ch;
    g.fillStyle = `hsl(${29 + r() * 5} ${36 + r() * 8}% ${l}%)`; g.fillRect(X, Y, cw, ch);
    const sh = g.createLinearGradient(0, Y, 0, Y + ch);
    sh.addColorStop(0, 'rgba(255,255,255,.12)'); sh.addColorStop(0.8, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(50,28,8,.3)');
    g.fillStyle = sh; g.fillRect(X, Y, cw, ch);
    g.fillStyle = 'rgba(232,212,178,.62)'; g.fillRect(X, Y + ch * 0.44, cw, ch * 0.09); // tape
    if (r() > 0.35) {
      const lx = X + cw * (0.56 + r() * 0.1), ly = Y + ch * 0.6;
      g.fillStyle = '#f7f6f2'; g.fillRect(lx, ly, cw * 0.27, ch * 0.24);
      g.fillStyle = '#2b2b2b'; for (let b = 0; b < 9; b++) g.fillRect(lx + cw * 0.03 + b * cw * 0.024, ly + ch * 0.05, cw * (0.006 + r() * 0.01), ch * 0.1);
    }
    g.strokeStyle = 'rgba(48,28,10,.62)'; g.lineWidth = 3.5; g.strokeRect(X, Y, cw, ch);
  }
});

/** Dock door face: horizontal sections with a vision panel. */
export const sectional = () => paint('sectional', [256, 256], (g, w, h) => {
  g.fillStyle = '#eef1f4'; g.fillRect(0, 0, w, h);
  for (let k = 0; k < 5; k++) { const y = (k * h) / 5; const gr = g.createLinearGradient(0, y, 0, y + h / 5); gr.addColorStop(0, 'rgba(255,255,255,.7)'); gr.addColorStop(0.9, 'rgba(90,104,120,.16)'); gr.addColorStop(1, 'rgba(50,60,72,.62)'); g.fillStyle = gr; g.fillRect(0, y, w, h / 5); }
  g.fillStyle = '#48627c'; for (const x of [0.2, 0.62]) g.fillRect(w * x, h * 0.25, w * 0.18, h * 0.1);
});

/** Yellow and black warning stripes. */
export const hazard = () => paint('hazard', [128, 32], (g, w, h) => {
  g.fillStyle = '#f2b705'; g.fillRect(0, 0, w, h); g.fillStyle = '#23262b';
  for (let k = -1; k < 5; k++) { g.beginPath(); g.moveTo(k * 32, h); g.lineTo(k * 32 + 16, h); g.lineTo(k * 32 + 48, 0); g.lineTo(k * 32 + 32, 0); g.fill(); }
});

/** Text on a sign plate. */
export const sign = (text: string, bg = '#1553b6', fg = '#ffffff') => paint(`sign|${text}|${bg}|${fg}`, [256, 256], (g, w, h) => {
  g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  const n = Math.max(1, text.length);
  g.font = `700 ${Math.min(190, 330 / n)}px "Figtree Variable", Helvetica, Arial, sans-serif`;
  g.fillText(text, w / 2, h / 2 + 8);
});
