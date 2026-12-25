import type { Item, Project, Zone, ZoneKind } from './types';
import { newItem, newProject, newZone } from './factory';
import { rectFromCorner } from '../geometry/polygon';
import { applyRack } from '../calc/rack';

/**
 * "Northgate", a made-up distribution centre used as the first project. Every size, volume and price in it
 * is invented; it does not describe any real site or company.
 */
export function demoProject(): Project {
  const p = newProject({ name: 'Northgate demo warehouse', length: 96, width: 60, clearHeight: 10.5 });
  p.building.dimSource = 'user';
  const put = (type: string, x: number, y: number, patch: Partial<Item> = {}) => {
    const it: Item = { ...newItem(type, { x, y }), dimSource: 'user', ...patch };
    p.items.push(it);
    return it;
  };
  const zone = (kind: ZoneKind, x: number, y: number, w: number, h: number, name?: string): Zone => {
    const z = newZone(kind, rectFromCorner(x, y, w, h), name);
    p.zones.push(z);
    return z;
  };

  zone('storage', 2, 1, 69, 34);
  zone('picking', 74, 1, 20.5, 20);
  zone('packing', 74, 23, 20.5, 14);
  zone('circulation', 0, 36, 73, 6, 'Main aisle');
  const inb = zone('receiving', 2, 43, 28, 15);
  const outb = zone('dispatch', 34, 43, 34, 15);
  zone('qc', 70, 44, 8, 6);
  zone('returns', 70, 51.5, 8, 7);
  zone('office', 80, 44, 14.5, 14.5);

  // Seven runs along the hall: a single run at each end, five back to back, six aisles of 2.90 m.
  let y = 1.6;
  for (let r = 0; r < 7; r++) {
    const single = r === 0 || r === 6;
    const it = put(single ? 'pallet-rack' : 'pallet-rack-double', 35, y);
    applyRack(it, { bays: 21, levels: 5, palletsPerBay: 3, loadHeight: 1.5, sides: single ? 1 : 2 });
    it.x = 6 + it.length / 2;
    it.y = y + it.width / 2;
    it.name = `Rack row ${String.fromCharCode(65 + r)}`;
    it.label = String.fromCharCode(65 + r);
    y += it.width + 2.9;
    for (const x of [it.x - it.length / 2 - 0.25, it.x + it.length / 2 + 0.25]) put('rack-guard', x, it.y, { length: it.width, rotation: 90 });
  }

  // Pick faces
  for (let c = 0; c < 6; c++) for (let k = 0; k < 7; k++) put('shelving-rack', 76.4 + c * 3.2, 3 + k * 2.05, { rotation: 90 });
  for (let k = 0; k < 4; k++) put('trolley', 76.6 + k * 1.6, 19.2);

  // Packing line with a conveyor to dispatch
  for (let k = 0; k < 6; k++) put('packing-bench', 76.6 + k * 3, 26);
  for (let k = 0; k < 6; k++) put('packing-bench', 76.6 + k * 3, 34, { rotation: 180 });
  for (let k = 0; k < 3; k++) put('conveyor', 78.5 + k * 6, 30);

  for (const x of [5, 9, 13]) put('receiving-desk', x, 45);
  put('qc-station', 73.8, 47);
  put('returns-bench', 73.8, 54);
  put('stretch-wrapper', 65, 45);
  // Staging: loaded pallets in lanes behind the doors
  for (const d of [6, 12, 18, 24]) for (let k = 0; k < 4; k++) if ((d / 6 + k) % 3) put('loaded-pallet', d + (k % 2 ? 0.9 : -0.1), 49.4 + Math.floor(k / 2) * 1.6, { rotation: 90 });
  for (const d of [38, 44, 50, 56, 62]) for (let k = 0; k < 6; k++) if ((d + k * 3) % 5) put('loaded-pallet', d - 1 + (k % 3), 49.4 + Math.floor(k / 3) * 1.6, { rotation: 90 });

  // Docks on the south wall, trucks backed on
  const dock = (x: number, n: number, use: 'inbound' | 'outbound', zoneId: string, truck: boolean) => {
    put('gate-bridge', x, 60, { rotation: 180, label: `Dock ${n}`, gateUse: use, gateZoneId: zoneId });
    put('leveller', x, 58.6, { rotation: 90 });
    if (truck) put('semi', x, 68.6, { rotation: 90, color: ['#f1f3f5', '#dfe7f2', '#f7f3ea'][n % 3] });
  };
  [6, 12, 18, 24].forEach((x, k) => dock(x, k + 1, 'inbound', inb.id, k % 2 === 0));
  [38, 44, 50, 56, 62].forEach((x, k) => dock(x, k + 5, 'outbound', outb.id, k % 2 === 1));
  put('road', 48, 84, { length: 150, width: 7 });

  // Lift trucks
  put('reach-truck', 20, 38.2);
  put('reach-truck', 44, 40.2, { rotation: 180 });
  put('reach-truck', 5, 17, { rotation: 90, x: 3.8 });
  put('reach-truck', 58, 38.2);
  put('forklift', 27, 52.5, { rotation: 90 });
  put('forklift', 66, 53, { rotation: 90 });
  put('pallet-truck', 34.5, 47, { rotation: 90, x: 35 });
  for (let k = 0; k < 3; k++) put('charging-station', 1.2, 38 + k * 1.6, { rotation: 90, x: 0.5 });

  // Offices, safety and exits
  p.walls.push(
    { id: 'wall_off1', a: { x: 80, y: 44 }, b: { x: 96, y: 44 }, thickness: 0.15, height: 3, color: '#e9ebee', locked: false },
    { id: 'wall_off2', a: { x: 80, y: 44 }, b: { x: 80, y: 60 }, thickness: 0.15, height: 3, color: '#e9ebee', locked: false },
  );
  for (let k = 0; k < 4; k++) put('office-desk', 83 + (k % 2) * 4, 47.5 + Math.floor(k / 2) * 4);
  for (let k = 0; k < 4; k++) put('lockers', 91.5, 46 + k * 1.3, { rotation: 90, x: 94.8 });
  put('door', 88, 60, { rotation: 180 });
  for (const x of [82.5, 85, 91, 93.5]) put('window', x, 60, { rotation: 180 });
  put('emergency-exit', 0, 39, { rotation: 270 });
  put('emergency-exit', 96, 40.5, { rotation: 90 });
  put('emergency-exit', 72.5, 0);
  for (const [x, yy] of [[72.4, 36.6], [31.5, 43.4], [69, 43.4]]) put('extinguisher', x, yy);
  put('first-aid', 79.3, 43.4);

  Object.assign(p.inputs, { rent: 72, ordersPerDay: 2000, dwellDays: 19, palletsPerTruck: 20, price: 7.2 });
  p.settings.gridSize = 0.5;
  return p;
}
