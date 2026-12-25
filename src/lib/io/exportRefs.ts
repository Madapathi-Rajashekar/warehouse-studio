import type Konva from 'konva';
import type { WebGLRenderer } from 'three';
import type { RootState } from '@react-three/fiber';

/** Handles to live renderers so export actions can capture them. */
export const exportRefs: {
  stage: Konva.Stage | null;
  view2d?: { scale: number; ox: number; oy: number };
  gl: WebGLRenderer | null;
  fit2d?: () => void;
  reset3d?: () => void;
  /** Ground-plane point under a screen position in the 3D view (plan metres). */
  pick3d?: (clientX: number, clientY: number) => { x: number; y: number } | null;
  /** Live 3D canvas state, for stepping frames by hand while recording a video. */
  r3f?: () => RootState;
} = { stage: null, gl: null };
