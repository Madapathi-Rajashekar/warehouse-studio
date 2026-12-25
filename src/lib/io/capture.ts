'use client';
import { useStore, type ViewMode } from '@/store/project';
import { exportRefs } from './exportRefs';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const live = (view: ViewMode) => (view === '2d' ? !!exportRefs.stage?.container()?.isConnected : !!exportRefs.gl?.domElement.isConnected);

/** Show the drawing in a given view and wait until it has been painted. */
export async function toDesign(view: ViewMode) {
  const s = useStore.getState();
  if (s.screen === 'design' && s.view === view && live(view)) return;
  s.setScreen('design');
  s.setView(view);
  for (let k = 0; k < 60 && !live(view); k++) await wait(100);
  if (!live(view)) throw new Error('The drawing did not open. Open the Design screen and try again.');
  await wait(view === '2d' ? 400 : 1800);
}

/** The 3D canvas is see-through; put it on the same sky as on screen. */
export function flatten(src: HTMLCanvasElement, type = 'image/png') {
  const c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  const g = c.getContext('2d')!, sky = g.createLinearGradient(0, 0, 0, c.height);
  sky.addColorStop(0, '#dfe9f4'); sky.addColorStop(0.62, '#f3f6f9');
  g.fillStyle = sky; g.fillRect(0, 0, c.width, c.height); g.drawImage(src, 0, 0);
  return c.toDataURL(type, 0.92);
}

/** A picture of the 3D view for the report; returns to the screen the user was on. */
export async function capture3D(): Promise<string> {
  const { screen, view } = useStore.getState();
  await toDesign(screen === 'design' && view !== '2d' ? view : 'persp');
  const url = flatten(exportRefs.gl!.domElement, 'image/jpeg');
  useStore.getState().setView(view);
  useStore.getState().setScreen(screen);
  return url;
}
