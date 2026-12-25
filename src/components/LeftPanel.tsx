'use client';
import { useMemo, useState } from 'react';
import { useStore, type Tool } from '@/store/project';
import { CATALOG, SHELVES, ZONE_TEMPLATES, type CatalogEntry, type Shelf } from '@/lib/model/catalog';
import { centroid } from '@/lib/geometry/polygon';
import { snapToWall } from '@/lib/geometry/walls';
import { Field, Num, Modal, Txt } from './ui';
import Icon from './Icon';
import { askConfirm, askText } from './Dialogs';
import { useThumbs } from './library/ThumbBaker';
import LogoTile from './library/LogoTile';
import { fmt } from '@/lib/format';
import { useLibrary } from '@/store/library';
import { describeAsset, makeAsset, type LibraryAsset, type LibraryKey } from '@/lib/model/library';
import AssetThumb from './library/AssetThumb';

type RailId = Shelf | 'zones' | 'draw' | 'mine';
const RAIL: { id: RailId; label: string }[] = [...SHELVES, { id: 'zones', label: 'Zones' }, { id: 'draw', label: 'Shapes and text' }, { id: 'mine', label: 'Saved' }];

/** Library: search, category filters and draggable pictures. */
export default function LeftPanel() {
  const tab = useStore((s) => s.leftTab);
  const setTab = useStore((s) => s.setLeftTab);
  const setPanels = useStore((s) => s.setPanels);
  const [q, setQ] = useState('');
  const [custom, setCustom] = useState(false);
  const zonesOnPlan = useStore((s) => s.project.zones);
  const assets = useLibrary((s) => s.assets);
  const found = useMemo(() => search(q, zonesOnPlan, assets), [q, zonesOnPlan, assets]);

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="px-3 pt-3 pb-2.5 flex flex-col gap-2.5">
        <div className="flex gap-1 items-center">
          <div className="relative flex-1">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-2)] pointer-events-none"><Icon name="search" size={17} /></span>
            <input className="inp !pl-10 !rounded-full !border-transparent !h-10" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the library" aria-label="Search the library" />
            {q && <button className="absolute right-1 top-1/2 -translate-y-1/2 icon-btn !w-8 !h-8" onClick={() => setQ('')} aria-label="Clear search"><Icon name="close" size={15} /></button>}
          </div>
          <button className="icon-btn" onClick={() => setPanels({ leftOpen: false })} aria-label="Close library" title="Close library"><Icon name="close" size={18} /></button>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Categories">
          {RAIL.map((r) => <button key={r.id} className="filter" aria-pressed={!found && tab === r.id} onClick={() => { setQ(''); setTab(r.id); }}>{r.label}</button>)}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto scroll-thin px-2 pb-3">
        {found ? <SearchResults r={found} q={q.trim()} onCustom={() => setCustom(true)} /> : tab === 'mine' ? <MineTiles /> : tab === 'zones' ? <ZoneTiles /> : tab === 'draw' ? <DrawTiles /> : <ShelfTiles shelf={tab as Shelf} />}
        {!found && tab !== 'zones' && tab !== 'draw' && <button className="btn btn-sm mt-3 ml-1" onClick={() => setCustom(true)}><Icon name="plus" size={15} />Custom object</button>}
      </div>
      {custom && <CustomObject onClose={() => setCustom(false)} />}
    </div>
  );
}

/** Drawing tools, with the words people use for them, so search finds tools as well as objects. */
const TOOLS: { t: Tool; icon: string; label: string; words: string }[] = [
  { t: 'wall', icon: 'wall', label: 'Draw a wall', words: 'wall interior partition divider' },
  { t: 'outline', icon: 'outline', label: 'Draw building shape', words: 'building outline shape footprint perimeter' },
  { t: 'measure', icon: 'measure', label: 'Measure', words: 'measure distance ruler dimension' },
  { t: 'shape-rect', icon: 'rect', label: 'Rectangle', words: 'rectangle box square shape' },
  { t: 'shape-ellipse', icon: 'ellipse', label: 'Circle / ellipse', words: 'circle ellipse round shape' },
  { t: 'shape-polygon', icon: 'poly', label: 'Polygon', words: 'polygon shape' },
  { t: 'shape-line', icon: 'line', label: 'Line', words: 'line' },
  { t: 'shape-arrow', icon: 'arrow', label: 'Arrow', words: 'arrow direction flow' },
  { t: 'shape-text', icon: 'text', label: 'Text label', words: 'text label annotation caption title' },
];
/** Extra words for zones whose names don't contain the term people search for. */
const ZONE_WORDS: Partial<Record<string, string>> = {
  inbound: 'receiving goods in dock', outbound: 'dispatch goods out', circulation: 'corridor path aisle', storage: 'stock pallets racks', reserved: 'blocked column',
};

interface Found { saved: LibraryAsset[]; objects: CatalogEntry[]; zones: (typeof ZONE_TEMPLATES)[number][]; placed: { id: string; name: string; color: string }[]; tools: typeof TOOLS; total: number }

function search(q: string, placed: { id: string; name: string; color: string }[], assets: LibraryAsset[]): Found | null {
  const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return null;
  const hit = (...hay: (string | undefined)[]) => {
    const h = hay.filter(Boolean).join(' ').toLowerCase();
    return terms.every((t) => h.includes(t));
  };
  const objects = CATALOG.filter((c) => hit(c.name, c.words, c.group, SHELVES.find((x) => x.id === c.shelf)?.label));
  const zones = ZONE_TEMPLATES.filter((z) => hit(z.name, ZONE_WORDS[z.kind], 'zone area'));
  const onPlan = placed.filter((z) => hit(z.name));
  const tools = TOOLS.filter((x) => hit(x.label, x.words));
  const saved = assets.filter((a) => hit(a.name, ...a.items.map((i) => i.name), 'my library saved assembly'));
  return { saved, objects, zones, placed: onPlan, tools, total: saved.length + objects.length + zones.length + onPlan.length + tools.length };
}

function SearchResults({ r, q, onCustom }: { r: Found; q: string; onCustom: () => void }) {
  const tool = useStore((s) => s.tool);
  const setTool = useStore((s) => s.setTool);
  const setKind = useStore((s) => s.setZoneKindForTool);
  const select = useStore((s) => s.select);
  const to2d = () => useStore.getState().view !== '2d' && useStore.getState().setView('2d');
  if (!r.total) {
    return (
      <div className="px-1.5 pt-2 text-[12.5px] text-[var(--ink-2)] flex flex-col gap-2">
        <p>Nothing in the library matches “{q}”. Try a shorter or more general word, such as rack, bench, door or zone.</p>
        <button className="btn btn-sm self-start" onClick={onCustom}>Make a custom object</button>
      </div>
    );
  }
  const head = (t: string, n: number) => <div className="group-label">{t} <span className="font-normal">({n})</span></div>;
  return (
    <div className="flex flex-col gap-2">
      {!!r.saved.length && <div>{head('My library', r.saved.length)}<AssetTiles list={r.saved} /></div>}
      {!!r.tools.length && <div>{head('Tools', r.tools.length)}<div className="grid grid-cols-2 gap-1">{r.tools.map((x) => <ToolTile key={x.t} icon={x.icon} label={x.label} active={tool === x.t} onClick={() => { setTool(x.t); to2d(); }} />)}</div></div>}
      {!!r.placed.length && (
        <div>{head('Zones on this plan', r.placed.length)}
          {r.placed.map((z) => (
            <button key={z.id} className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-left text-[12.5px] hover:bg-[var(--panel-2)]" onClick={() => select([{ kind: 'zone', id: z.id }])} title="Select this zone">
              <span className="w-3 h-3 rounded-sm shrink-0 border" style={{ background: z.color, borderColor: 'rgba(28,42,49,.3)' }} />
              <span className="flex-1 truncate">{z.name}</span>
            </button>
          ))}
        </div>
      )}
      {!!r.zones.length && <div>{head('Zones to draw', r.zones.length)}<div className="grid grid-cols-2 gap-1">{r.zones.map((z) => <ToolTile key={z.kind} icon="zones" label={z.name} active={(tool === 'rect-zone' || tool === 'poly-zone') && useStore.getState().zoneKindForTool === z.kind} onClick={() => { setKind(z.kind); setTool('rect-zone'); to2d(); window.dispatchEvent(new Event('plan:placed')); }} />)}</div></div>}
      {!!r.objects.length && <div>{head('Objects', r.objects.length)}<Tiles list={r.objects} /></div>}
    </div>
  );
}

function DrawTiles() {
  const tool = useStore((s) => s.tool);
  const setTool = useStore((s) => s.setTool);
  const go = (t: Parameters<typeof setTool>[0]) => {
    setTool(t);
    if (useStore.getState().view !== '2d') useStore.getState().setView('2d');
    window.dispatchEvent(new Event('plan:placed'));
  };
  const tools: { t: Parameters<typeof setTool>[0]; icon: string; label: string }[] = [
    { t: 'shape-rect', icon: 'rect', label: 'Rectangle' },
    { t: 'shape-ellipse', icon: 'ellipse', label: 'Circle / ellipse' },
    { t: 'shape-polygon', icon: 'poly', label: 'Polygon' },
    { t: 'shape-line', icon: 'line', label: 'Line' },
    { t: 'shape-arrow', icon: 'arrow', label: 'Arrow' },
    { t: 'shape-text', icon: 'text', label: 'Text label' },
  ];
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-1">
        {tools.map((x) => <ToolTile key={x.t} icon={x.icon} label={x.label} active={tool === x.t} onClick={() => go(x.t)} />)}
      </div>
      <LogoTile />
    </div>
  );
}

function ShelfTiles({ shelf }: { shelf: Shelf }) {
  const setTool = useStore((s) => s.setTool);
  const tool = useStore((s) => s.tool);
  const list = CATALOG.filter((c) => c.shelf === shelf);
  return (
    <>
      {shelf === 'structure' && (
        <div className="grid grid-cols-2 gap-1.5 mb-2">
          <ToolTile icon="wall" label="Draw a wall" active={tool === 'wall'} onClick={() => setTool('wall')} />
          <ToolTile icon="outline" label="Draw building shape" active={tool === 'outline'} onClick={() => setTool('outline')} />
        </div>
      )}
      <Tiles list={list} />
    </>
  );
}

function ToolTile({ icon, label, active, onClick }: { icon: string; label: string; active: boolean; onClick: () => void }) {
  return (
    <button className="tool-tile" onClick={onClick} aria-pressed={active}>
      <Icon name={icon} size={16} stroke={1.6} />
      <span className="leading-tight">{label}</span>
    </button>
  );
}

function Tiles({ list }: { list: CatalogEntry[] }) {
  const urls = useThumbs((s) => s.urls);
  return (
    <div className="grid grid-cols-2 gap-1">
      {list.map((c) => (
        <div
          key={c.type}
          role="button"
          tabIndex={0}
          className="tile"
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData('application/x-plan-item', c.type);
            e.dataTransfer.effectAllowed = 'copy';
            const img = e.currentTarget.querySelector('img');
            if (img) e.dataTransfer.setDragImage(img, img.width / 2, img.height / 2);
          }}
          onClick={() => addAtCentre(c.type)}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), addAtCentre(c.type))}
          title={`${c.name}\n${c.basis ?? ''}`}
        >
          <div className="tile-pic">{urls[c.type] ? <img src={urls[c.type]} alt="" width={96} height={96} /> : <span className="w-8 h-8 rounded-md" style={{ background: c.color, opacity: 0.5 }} />}</div>
          <FavStar k={`cat:${c.type}`} name={c.name} />
          <span className="tile-name">{c.name}</span>
          <span className="tile-size">{c.storagePositions ? `${c.storagePositions} pallets` : `${fmt(c.length, 1)} × ${fmt(c.width, 1)} m`}</span>
        </div>
      ))}
    </div>
  );
}

/** Star that keeps a library entry under My library → Favourites. Shown on hover, or always once starred. */
function FavStar({ k, name }: { k: LibraryKey; name: string }) {
  const on = useLibrary((s) => s.favourites.includes(k));
  return (
    <button
      className="fav"
      aria-pressed={on}
      aria-label={on ? `Remove ${name} from favourites` : `Add ${name} to favourites`}
      title={on ? 'Remove from favourites' : 'Add to favourites'}
      onClick={(e) => { e.stopPropagation(); useLibrary.getState().toggleFavourite(k); }}
      onKeyDown={(e) => e.stopPropagation()}
      draggable={false}
    >
      <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden><path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /></svg>
    </button>
  );
}

function AssetTiles({ list, manage }: { list: LibraryAsset[]; manage?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-1">
      {list.map((a) => (
        <div
          key={a.id}
          role="button"
          tabIndex={0}
          className="tile"
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData('application/x-plan-asset', a.id);
            e.dataTransfer.effectAllowed = 'copy';
          }}
          onClick={() => placeAtCentre(a)}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), placeAtCentre(a))}
          title={`${a.name}\nSaved ${new Date(a.savedAt).toLocaleDateString()}`}
        >
          <div className="tile-pic"><AssetThumb asset={a} /></div>
          <FavStar k={`asset:${a.id}`} name={a.name} />
          <span className="tile-name">{a.name}</span>
          <span className="tile-size">{describeAsset(a)}</span>
          {manage && (
            <span className="flex gap-2 px-0.5 text-[11px]" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
              <button className="text-[var(--ink-2)] hover:text-[var(--ink)] hover:underline" onClick={async () => {
                const n = await askText('Rename saved object', a.name, 'Rename');
                if (n?.trim()) useLibrary.getState().renameAsset(a.id, n.trim());
              }}>Rename</button>
              <button className="text-[var(--ink-2)] hover:text-[var(--err)] hover:underline" onClick={async () => {
                if (await askConfirm('Remove from the library?', `“${a.name}” will be removed. Copies already placed stay where they are.`, 'Remove', true)) useLibrary.getState().removeAsset(a.id);
              }}>Remove</button>
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

/** My library: favourites, recently used and saved objects or assemblies. */
function MineTiles() {
  const { assets, favourites, recent, stored } = useLibrary();
  const resolve = (keys: LibraryKey[]) => {
    const cat: CatalogEntry[] = [], mine: LibraryAsset[] = [];
    for (const k of keys) {
      if (k.startsWith('cat:')) { const c = CATALOG.find((x) => x.type === k.slice(4)); if (c) cat.push(c); }
      else { const a = assets.find((x) => x.id === k.slice(6)); if (a) mine.push(a); }
    }
    return { cat, mine, n: cat.length + mine.length };
  };
  const fav = resolve(favourites);
  const rec = resolve(recent);
  const head = (t: string, n?: number) => <div className="group-label">{t}{n !== undefined && <span className="font-normal"> ({n})</span>}</div>;
  return (
    <div className="flex flex-col gap-3">
      {!stored && <div className="chip chip-warn" style={{ whiteSpace: 'normal', padding: '4px 8px' }}>This browser is not keeping My library (storage is full or blocked). Saved items will be gone after a reload.</div>}
      <div>
        {head('Favourites', fav.n)}
        {fav.n ? <><AssetTiles list={fav.mine} /><Tiles list={fav.cat} /></> : <p className="px-1 text-[12px] text-[var(--ink-2)]">Star any library item to keep it here.</p>}
      </div>
      {!!rec.n && <div>{head('Recently used')}<AssetTiles list={rec.mine} /><Tiles list={rec.cat} /></div>}
      <div>
        {head('Saved objects and assemblies', assets.length)}
        {assets.length ? <AssetTiles list={assets} manage /> : (
          <p className="px-1 text-[12px] text-[var(--ink-2)]">Select one or more objects, walls or zones on the plan, then choose Save to library. A packing cell or rack block saved once can be placed in any layout.</p>
        )}
      </div>
    </div>
  );
}

/** Where a library click lands: the centre of the selected zone, else the centre of the building, on the grid. */
function dropPoint() {
  const s = useStore.getState();
  const sel = s.selection[0];
  const z = sel?.kind === 'zone' ? s.project.zones.find((x) => x.id === sel.id) : undefined;
  const c = z ? centroid(z.polygon) : centroid(s.project.building.outline);
  const g = s.project.settings.gridSize || 0.5;
  return { x: Math.round(c.x / g) * g, y: Math.round(c.y / g) * g };
}

function placeAtCentre(a: LibraryAsset) {
  useStore.getState().placeAsset(a, dropPoint());
  window.dispatchEvent(new Event('plan:placed'));
}

/** Adds at the centre of the selected zone, else the centre of the building. */
function addAtCentre(type: string) {
  const s = useStore.getState();
  const id = s.addItem(type, dropPoint());
  useLibrary.getState().used(`cat:${type}`);
  s.live((p) => {
    const it = p.items.find((i) => i.id === id)!;
    const sw = snapToWall(it, p.building.outline, 1e9);
    if (sw) Object.assign(it, sw);
  });
  s.endLive();
  window.dispatchEvent(new Event('plan:placed'));
}

function ZoneTiles() {
  const setTool = useStore((s) => s.setTool);
  const setKind = useStore((s) => s.setZoneKindForTool);
  const kind = useStore((s) => s.zoneKindForTool);
  const tool = useStore((s) => s.tool);
  const zones = useStore((s) => s.project.zones);
  const select = useStore((s) => s.select);
  const sel = useStore((s) => s.selection);
  const [poly, setPoly] = useState(false);
  const flow = ZONE_TEMPLATES.filter((t) => t.flowOrder).sort((a, b) => a.flowOrder! - b.flowOrder!);
  const support = ZONE_TEMPLATES.filter((t) => !t.flowOrder);
  const drawing = tool === 'rect-zone' || tool === 'poly-zone';
  const pick = (k: typeof kind) => {
    setKind(k);
    setTool(poly ? 'poly-zone' : 'rect-zone');
    if (useStore.getState().view !== '2d') useStore.getState().setView('2d');
    window.dispatchEvent(new Event('plan:placed'));
  };
  const tile = (t: (typeof ZONE_TEMPLATES)[number]) => (
    <button
      key={t.kind}
      className="tile"
      data-active={drawing && kind === t.kind}
      draggable
      onDragStart={(e) => e.dataTransfer.setData('application/x-plan-zone', t.kind)}
      onClick={() => pick(t.kind)}
      title={`Draw a ${t.name} zone`}
    >
      <svg viewBox="0 0 100 70" className="w-full" aria-hidden>
        <polygon points="50,8 94,32 50,56 6,32" fill={t.color} stroke="#000" strokeOpacity=".35" strokeWidth="1.5" />
        <polygon points="6,32 50,56 50,62 6,38" fill="#000" fillOpacity=".12" />
        <polygon points="50,56 94,32 94,38 50,62" fill="#000" fillOpacity=".2" />
        {t.flowOrder && <text x="50" y="37" textAnchor="middle" fontSize="15" fontWeight="700" fill="#000" fillOpacity=".7">{t.flowOrder}</text>}
      </svg>
      <span className="tile-name cond">{t.name}</span>
    </button>
  );
  return (
    <>
      <div className="seg w-full mb-2" role="group" aria-label="Zone shape">
        <button className="flex-1" aria-pressed={!poly} onClick={() => { setPoly(false); if (drawing) setTool('rect-zone'); }}>Rectangle</button>
        <button className="flex-1" aria-pressed={poly} onClick={() => { setPoly(true); if (drawing) setTool('poly-zone'); }}>Any shape</button>
      </div>
      <div className="group-label">Goods flow, in order</div>
      <div className="grid grid-cols-2 gap-1 mb-3">{flow.map(tile)}</div>
      <div className="group-label">Supporting areas</div>
      <div className="grid grid-cols-2 gap-1 mb-3">{support.map(tile)}</div>
      {!!zones.length && (
        <details className="more rounded-lg border" style={{ borderColor: 'var(--line)' }}>
          <summary>Zones on this plan ({zones.length})</summary>
          <div className="pb-2 px-1">
            {zones.map((z) => (
              <button key={z.id} className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-left hover:bg-[var(--panel-2)] ${sel.some((x) => x.id === z.id) ? 'bg-[var(--panel-2)] font-semibold' : ''}`} onClick={() => select([{ kind: 'zone', id: z.id }])}>
                <span className="w-3 h-3 rounded-sm shrink-0 border" style={{ background: z.color, borderColor: 'rgba(28,42,49,.3)' }} />
                <span className="flex-1 truncate">{z.name}</span>
                {z.locked && <span className="text-[11px] text-[var(--ink-2)]">locked</span>}
              </button>
            ))}
          </div>
        </details>
      )}
    </>
  );
}

function CustomObject({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('Custom object');
  const [L, setL] = useState<number | undefined>(undefined);
  const [W, setW] = useState<number | undefined>(undefined);
  const [H, setH] = useState<number | undefined>(undefined);
  const [color, setColor] = useState('#868e96');
  const [base, setBase] = useState('box');
  const [keep, setKeep] = useState(true);
  return (
    <Modal title="Create custom object" onClose={onClose}>
      <div className="p-4 grid grid-cols-2 gap-3">
        <Field label="Name"><Txt value={name} onChange={setName} /></Field>
        <Field label="3D look based on">
          <select className="inp" value={base} onChange={(e) => setBase(e.target.value)}>
            <option value="box">Plain block</option>
            {CATALOG.map((c) => <option key={c.type} value={c.type}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Length"><Num value={L} onChange={setL} unit="m" min={0.01} /></Field>
        <Field label="Width"><Num value={W} onChange={setW} unit="m" min={0.01} /></Field>
        <Field label="Height"><Num value={H} onChange={setH} unit="m" min={0.01} /></Field>
        <Field label="Colour"><input type="color" className="h-7" value={color} onChange={(e) => setColor(e.target.value)} /></Field>
        <label className="col-span-2 flex items-center gap-2 text-[13px]">
          <input type="checkbox" className="w-4 h-4 accent-[var(--ink)]" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
          Also save to My library, to reuse in other layouts
        </label>
        <button
          className="btn btn-accent col-span-2 justify-center"
          disabled={!L || !W || !H}
          onClick={() => {
            const s = useStore.getState();
            const c = centroid(s.project.building.outline);
            const type = base === 'box' ? 'pallet' : base;
            const id = s.addItem(type, c);
            s.commit('custom object', (p) => {
              const it = p.items.find((i) => i.id === id)!;
              Object.assign(it, { name, length: L, width: W, height: H, color, category: 'custom', dimSource: 'user', notes: '' });
              if (base === 'box') it.type = 'custom-box';
            });
            if (keep) {
              const a = makeAsset(useStore.getState().project, [{ kind: 'item', id }], name);
              if (a) useLibrary.getState().addAsset(a);
            }
            onClose();
          }}
        >
          Add to plan
        </button>
      </div>
    </Modal>
  );
}

