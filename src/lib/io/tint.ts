/**
 * Single-colour tint for logo PNGs. Keeps the PNG's alpha channel: every visible pixel takes the tint
 * colour at its original opacity ("source-in" compositing), transparent pixels stay transparent.
 */
const cache = new Map<string, string>();
const images = new Map<string, Promise<HTMLImageElement>>();

export function loadImage(src: string): Promise<HTMLImageElement> {
  let p = images.get(src);
  if (!p) {
    p = new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => rej(new Error('Could not read the image.'));
      im.src = src;
    });
    images.set(src, p);
  }
  return p;
}

export async function tintedDataUrl(src: string, color: string): Promise<string> {
  const key = `${color}|${src.length}|${src.slice(-64)}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const im = await loadImage(src);
  const c = document.createElement('canvas');
  c.width = im.naturalWidth;
  c.height = im.naturalHeight;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(im, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, c.width, c.height);
  const out = c.toDataURL('image/png');
  cache.set(key, out);
  return out;
}

/** Read a PNG file into a data URL with its pixel size. Only PNG is accepted, so transparency is preserved. */
export async function readPng(file: File): Promise<{ dataUrl: string; width: number; height: number }> {
  if (file.type !== 'image/png') throw new Error('Please choose a PNG file (it keeps the logo’s transparent background).');
  if (file.size > 4 * 1024 * 1024) throw new Error('That PNG is larger than 4 MB. Export a smaller version of the logo.');
  const dataUrl = await new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(new Error('Could not read the file.'));
    r.readAsDataURL(file);
  });
  const im = await loadImage(dataUrl);
  return { dataUrl, width: im.naturalWidth, height: im.naturalHeight };
}
