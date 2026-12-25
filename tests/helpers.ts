import { newItem } from '@/lib/model/factory';
import type { Pt } from '@/lib/model/types';
/** A 3 × 4 m or 2 × 4 m block with known sides, so expected areas can be worked out by hand. */
export const block34 = (at: Pt) => ({ ...newItem('qc-station', at), length: 3, width: 4 });
export const block24 = (at: Pt) => ({ ...newItem('receiving-desk', at), length: 2, width: 4 });
