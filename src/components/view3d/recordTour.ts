'use client';
import { exportRefs } from '@/lib/io/exportRefs';
import { useTour } from './Live';

/**
 * Records the guided tour as a shareable video clip. Each frame copies the 3D canvas into a 1280 × 720
 * frame and draws the step caption and progress on top, so the captions are part of the clip.
 *
 * Where the browser has WebCodecs, the tour is rendered frame by frame at a fixed 25 fps and encoded to
 * MP4 directly: smooth on any machine, and it still works while the window is hidden or busy. Otherwise
 * the screen is recorded in real time with MediaRecorder (MP4 where supported, else WebM).
 */
const W = 1280, H = 720, FPS = 25;

export function videoFormat(): { mime: string; ext: 'mp4' | 'webm' } | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const options = ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  const mime = options.find((m) => MediaRecorder.isTypeSupported(m));
  return mime ? { mime, ext: mime.startsWith('video/mp4') ? 'mp4' : 'webm' } : undefined;
}

export function canRecord() {
  return typeof VideoEncoder !== 'undefined' || (!!videoFormat() && typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype);
}

type Result = 'saved' | 'cancelled' | 'unsupported';

/** Start the tour and record it; resolves when the file has been offered for download (or the tour was stopped). */
export async function recordTour(projectName: string, start: () => void): Promise<Result> {
  const cfg = await encoderConfig();
  if (cfg && exportRefs.r3f) return recordFrames(projectName, start, cfg);
  return recordRealtime(projectName, start);
}

async function encoderConfig(): Promise<VideoEncoderConfig | undefined> {
  if (typeof VideoEncoder === 'undefined') return undefined;
  for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42001f']) {
    const cfg: VideoEncoderConfig = { codec, width: W, height: H, bitrate: 2_500_000, framerate: FPS, avc: { format: 'avc' } };
    try {
      if ((await VideoEncoder.isConfigSupported(cfg)).supported) return cfg;
    } catch {
      // Try the next profile.
    }
  }
  return undefined;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Yield to the browser without a timer (timers are throttled in hidden windows). */
const yieldNow = () => new Promise<void>((r) => {
  const c = new MessageChannel();
  c.port1.onmessage = () => r();
  c.port2.postMessage(0);
});

async function recordFrames(projectName: string, start: () => void, cfg: VideoEncoderConfig): Promise<Result> {
  const { Muxer, ArrayBufferTarget } = await import('mp4-muxer');
  const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width: W, height: H, frameRate: FPS }, fastStart: 'in-memory' });
  let failure: unknown;
  const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => (failure = e) });
  enc.configure(cfg);
  const frame = document.createElement('canvas');
  frame.width = W;
  frame.height = H;
  const ctx = frame.getContext('2d')!;

  useTour.setState({ recording: true, cancelled: false });
  start();
  for (let i = 0; i < 100 && useTour.getState().status !== 'playing'; i++) await sleep(50);
  // Let the tour mount its camera route before stepping frames.
  await sleep(300);
  const get = exportRefs.r3f!;
  get().setFrameloop('never');
  let t = get().clock.elapsedTime;
  let n = 0;
  try {
    for (;;) {
      const tour = useTour.getState();
      if (tour.status === 'off') break;
      if (tour.status === 'paused') {
        await sleep(100);
        continue;
      }
      t += 1 / FPS;
      get().advance(t);
      compose(ctx, get().gl.domElement, projectName);
      const vf = new VideoFrame(frame, { timestamp: Math.round((n * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      enc.encode(vf, { keyFrame: n % (FPS * 2) === 0 });
      vf.close();
      n++;
      while (enc.encodeQueueSize > 6) await yieldNow();
      if (n % 4 === 0) await yieldNow();
      if (failure) throw failure;
    }
  } finally {
    get().setFrameloop('always');
    useTour.setState({ recording: false });
  }
  if (useTour.getState().cancelled || !n) {
    enc.close();
    return 'cancelled';
  }
  await enc.flush();
  enc.close();
  muxer.finalize();
  download(new Blob([muxer.target.buffer], { type: 'video/mp4' }), `${slug(projectName)}-tour.mp4`);
  return 'saved';
}

/** Draw one video frame: the 3D view cover-fitted, with the title and caption on top. */
function compose(ctx: CanvasRenderingContext2D, src: HTMLCanvasElement, projectName: string) {
  const t = useTour.getState();
  ctx.fillStyle = '#f5f5f7';
  ctx.fillRect(0, 0, W, H);
  const s = Math.max(W / src.width, H / src.height);
  const dw = src.width * s, dh = src.height * s;
  ctx.drawImage(src, (W - dw) / 2, (H - dh) / 2, dw, dh);
  drawChrome(ctx, projectName, t.caption, t.sub, t.progress);
}

function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
}

function recordRealtime(projectName: string, start: () => void): Promise<Result> {
  const fmt = videoFormat();
  const src = exportRefs.gl?.domElement;
  if (!fmt || !src) return Promise.resolve('unsupported');
  const frame = document.createElement('canvas');
  frame.width = W;
  frame.height = H;
  const ctx = frame.getContext('2d')!;
  const stream = frame.captureStream(25);
  const rec = new MediaRecorder(stream, { mimeType: fmt.mime, videoBitsPerSecond: 2_500_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);

  let raf = 0;
  let completed = false;
  const draw = () => {
    compose(ctx, src, projectName);
    raf = requestAnimationFrame(draw);
  };

  return new Promise((resolve) => {
    rec.onstop = () => {
      cancelAnimationFrame(raf);
      stream.getTracks().forEach((tr) => tr.stop());
      useTour.setState({ recording: false });
      if (!completed || !chunks.length) return resolve('cancelled');
      download(new Blob(chunks, { type: fmt.mime.split(';')[0] }), `${slug(projectName)}-tour.${fmt.ext}`);
      resolve('saved');
    };
    let seenPlaying = false;
    const unsub = useTour.subscribe((t, prev) => {
      if (t.status === 'playing') seenPlaying = true;
      if (t.status === 'paused' && prev.status === 'playing' && rec.state === 'recording') rec.pause();
      if (t.status === 'playing' && prev.status === 'paused' && rec.state === 'paused') rec.resume();
      if (t.status === 'off' && seenPlaying) {
        unsub();
        // Stop pressed: discard. Reached the last stop: save.
        completed = !t.cancelled;
        if (rec.state !== 'inactive') rec.stop();
      }
    });
    useTour.setState({ recording: true, cancelled: false });
    draw();
    rec.start(500);
    start();
  });
}

function drawChrome(ctx: CanvasRenderingContext2D, project: string, caption: string, sub: string, progress: number) {
  const font = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", Arial, sans-serif';
  // Title chip, top left.
  ctx.font = `600 18px ${font}`;
  const title = `${project}`;
  const tw = ctx.measureText(title).width;
  roundRect(ctx, 28, 26, tw + 32, 40, 20, 'rgba(255,255,255,0.88)');
  ctx.fillStyle = '#1d1d1f';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 44, 47);
  if (!caption) return;
  // Caption card, bottom left, with the tour's progress along its foot.
  ctx.font = `600 30px ${font}`;
  const cw = Math.max(ctx.measureText(caption).width, (ctx.font = `400 19px ${font}`, ctx.measureText(sub).width)) + 56;
  const w = Math.min(W - 56, Math.max(360, cw)), h = sub ? 112 : 84, x = 28, y = H - h - 28;
  roundRect(ctx, x, y, w, h, 18, 'rgba(255,255,255,0.92)');
  ctx.fillStyle = '#1d1d1f';
  ctx.font = `600 30px ${font}`;
  ctx.fillText(clip(ctx, caption, w - 56), x + 28, y + 40);
  if (sub) {
    ctx.fillStyle = '#6e6e73';
    ctx.font = `400 19px ${font}`;
    ctx.fillText(clip(ctx, sub, w - 56), x + 28, y + 76);
  }
  roundRect(ctx, x + 28, y + h - 14, w - 56, 4, 2, 'rgba(0,0,0,0.1)');
  roundRect(ctx, x + 28, y + h - 14, Math.max(4, (w - 56) * Math.min(1, progress)), 4, 2, '#1553b6');
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

function clip(ctx: CanvasRenderingContext2D, s: string, max: number) {
  if (ctx.measureText(s).width <= max) return s;
  let t = s;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'warehouse';
