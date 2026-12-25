'use client';
import { useLibrary } from '@/store/library';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls, OrthographicCamera, PerspectiveCamera } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useStore, snap, moveEntities, expandGroups } from '@/store/project';
import type { Item, Project, Pt, Zone } from '@/lib/model/types';
import { bounds, centroid, pointInPolygon } from '@/lib/geometry/polygon';
import { snapToWall } from '@/lib/geometry/walls';
import { catalogEntry } from '@/lib/model/catalog';
import { ItemModel, mat, unitBox } from './models';
import { EffectComposer, N8AO, SMAA, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import Storage3D from './Storage3D';
import { Ceiling, DoorSteps, ExteriorWalls, Floor, planShape, Repeat, Roof, SEL_TINT, yardDrop } from './Building3D';
import { Site } from './Site3D';
import { usePlan } from '@/store/derived';
import { exportRefs } from '@/lib/io/exportRefs';
import Label3D from './Label3D';
import Annotations3D from './Annotations3D';
import { yardMargin } from '@/lib/model/drive';
import { DRIVING, Driving, ParkedCars, People, SHUTTLING, TourCamera, useTour } from './Live';

const deg = (d: number) => (d * Math.PI) / 180;
export default function Scene3D() {
  const view = useStore((s) => s.view);
  const project = useStore((s) => s.project);
  const b = bounds(project.building.outline);
  const ortho = view !== 'persp' && view !== 'inside';

  return (
    <div className="absolute inset-0" style={{ background: 'linear-gradient(#dfe9f4, #f3f6f9 62%)' }} onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
      <Canvas shadows="soft" flat dpr={[1, 1.75]} gl={{ preserveDrawingBuffer: true, antialias: false, powerPreference: 'high-performance' }} onCreated={({ gl, scene, get }) => {
        exportRefs.gl = gl;
        exportRefs.r3f = get;
        // Development aid: inspect the 3D scene from the browser console.
        if (process.env.NODE_ENV === 'development') (window as unknown as { __planScene?: THREE.Scene }).__planScene = scene;
      }} onPointerMissed={() => useStore.getState().select([])}>
        {ortho ? <OrthographicCamera makeDefault position={[b.maxX + 60, 60, b.maxY + 60]} zoom={6} near={-2000} far={4000} /> : <PerspectiveCamera makeDefault position={[b.maxX + 40, 50, b.maxY + 40]} fov={view === 'inside' ? 58 : 32} near={0.5} far={4000} />}
        <CameraRig />
        <TourCamera project={project} />
        <GroundPicker />
        <Lights project={project} />
        <SceneContent project={project} />
        <Finish />
      </Canvas>
      <TourOverlay />
    </div>
  );
}

/** Drop from the library straight into the 3D view: the item lands where the pointer meets the floor. */
function onDrop(e: React.DragEvent) {
  e.preventDefault();
  const type = e.dataTransfer.getData('application/x-plan-item');
  const assetId = e.dataTransfer.getData('application/x-plan-asset');
  const at = exportRefs.pick3d?.(e.clientX, e.clientY);
  if ((!type && !assetId) || !at) return;
  const s = useStore.getState();
  const g = s.project.settings.gridSize;
  const asset = assetId ? useLibrary.getState().assets.find((a) => a.id === assetId) : undefined;
  if (asset) return s.placeAsset(asset, { x: snap(at.x, g, s.project.settings.snap), y: snap(at.y, g, s.project.settings.snap) });
  if (!type) return;
  useLibrary.getState().used(`cat:${type}`);
  const id = s.addItem(type, { x: snap(at.x, g, s.project.settings.snap), y: snap(at.y, g, s.project.settings.snap) });
  s.live((p) => {
    const it = p.items.find((i) => i.id === id)!;
    const sw = snapToWall(it, p.building.outline, 6);
    if (sw) Object.assign(it, sw);
  });
  s.endLive();
}

function GroundPicker() {
  const { camera, gl } = useThree();
  useEffect(() => {
    const ray = new THREE.Raycaster();
    const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    exportRefs.pick3d = (cx, cy) => {
      const r = gl.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), camera);
      const hit = ray.ray.intersectPlane(ground, new THREE.Vector3());
      return hit ? { x: hit.x, y: hit.z } : null;
    };
    return () => void (exportRefs.pick3d = undefined);
  }, [camera, gl]);
  return null;
}

/** Contact shading, tone mapping and edge smoothing. */
function Finish() {
  return (
    <EffectComposer multisampling={0}>
      <N8AO aoRadius={1.6} distanceFalloff={0.6} intensity={2.6} quality="medium" halfRes color="#1a2433" />
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      <SMAA />
    </EffectComposer>
  );
}

function Lights({ project }: { project: Project }) {
  const b = bounds(project.building.outline);
  const inside = useStore((s) => s.view === 'inside');
  const cx = (b.minX + b.maxX) / 2, cz = (b.minY + b.maxY) / 2;
  const span = Math.max(b.width, b.height);
  const ref = useRef<THREE.DirectionalLight>(null);
  const { gl, scene } = useThree();
  // Reflections come from a room built in code, so no image is downloaded.
  useEffect(() => {
    const pm = new THREE.PMREMGenerator(gl), room = new RoomEnvironment();
    const t = pm.fromScene(room, 0.04);
    scene.environment = t.texture;
    return () => { scene.environment = null; t.dispose(); pm.dispose(); };
  }, [gl, scene]);
  useEffect(() => { scene.environmentIntensity = inside ? 0.62 : 0.42; }, [scene, inside]);
  useLayoutEffect(() => {
    const l = ref.current;
    if (!l) return;
    l.target.position.set(cx, 0, cz);
    l.target.updateMatrixWorld();
    const cam = l.shadow.camera as THREE.OrthographicCamera;
    const s = span * 0.72 + 12;
    cam.left = -s; cam.right = s; cam.top = s; cam.bottom = -s; cam.near = 1; cam.far = span * 4 + 200;
    cam.updateProjectionMatrix();
  }, [cx, cz, span]);
  return (
    <>
      <hemisphereLight args={['#eaf2fb', '#a8a49b', inside ? 1.1 : 0.75]} />
      {/* Late-morning sun; indoors it stands in for the lamps, so it comes from nearly overhead. */}
      <directionalLight ref={ref} color={inside ? '#fbfcff' : '#fff3e0'} position={inside ? [cx - span * 0.12, span * 2, cz + span * 0.18] : [cx - span * 0.75, span * 1.15 + 20, cz + span * 0.55]} intensity={inside ? 1.7 : 2.9} castShadow shadow-mapSize={[4096, 4096]} shadow-bias={-0.0003} shadow-normalBias={0.06} shadow-intensity={inside ? 0.7 : 0.9} />
    </>
  );
}

/** Animated camera presets: isometric, perspective and top-down. */
function CameraRig() {
  const view = useStore((s) => s.view);
  const outline = useStore((s) => s.project.building.outline);
  const controls = useRef<OrbitControlsImpl>(null);
  const { camera, size } = useThree();
  // Last view + building the camera was fitted for (a camera coming back after another view is refitted too).
  const placed = useRef('');
  const anim = useRef<{ from: THREE.Vector3; to: THREE.Vector3; tFrom: THREE.Vector3; tTo: THREE.Vector3; zFrom: number; zTo: number; t: number } | null>(null);

  const preset = () => {
    const b = bounds(outline);
    const c = new THREE.Vector3((b.minX + b.maxX) / 2, 0, (b.minY + b.maxY) / 2);
    const span = Math.max(b.width, b.height, 10);
    const D = span * 1.6 + 30;
    let dir = new THREE.Vector3(1, 0.82, 1).normalize(); // true isometric elevation ≈ 35.26°
    if (view === 'top') dir = new THREE.Vector3(0, 1, 0.0001).normalize();
    if (view === 'persp') dir = new THREE.Vector3(0.62, 0.6, 1).normalize();
    if (view === 'inside') {
      // Interior: standing inside one corner at eye height, looking across the floor.
      const inset = Math.min(4, Math.min(b.width, b.height) * 0.12);
      const pos = new THREE.Vector3(b.maxX - inset, 2.6, b.minY + b.height * 0.66);
      return { pos, target: new THREE.Vector3(b.minX + b.width * 0.42, 2.4, b.minY + b.height * 0.42), zoom: 1 };
    }
    const pos = c.clone().add(dir.multiplyScalar(view === 'persp' ? (span * 1.32 + 12) * Math.max(1, 1.45 / Math.max(0.5, size.width / Math.max(1, size.height))) : D));
    // Fit: projected extent of the building in an isometric view ≈ diagonal.
    const diag = Math.hypot(b.width, b.height);
    const zoom = view === 'top' ? Math.min(size.width / (b.width + 10), size.height / (b.height + 10)) : Math.min(size.width / (diag + 10), size.height / (diag * 0.75 + 10));
    return { pos, target: c, zoom };
  };

  const go = () => {
    const p = preset();
    const cam = camera as THREE.OrthographicCamera;
    anim.current = { from: camera.position.clone(), to: p.pos, tFrom: controls.current?.target.clone() ?? p.target.clone(), tTo: p.target, zFrom: cam.zoom ?? 1, zTo: (camera as THREE.OrthographicCamera).isOrthographicCamera ? p.zoom : 1, t: 0 };
  };

  useEffect(() => {
    exportRefs.reset3d = go;
  });

  useFrame((_, dt) => {
    // First placement for a camera/view is immediate (done here so the controls are guaranteed to exist).
    // Re-fit whenever the view or the building changes (e.g. a new 40 × 25 m building).
    const fitKey = `${view}|${outline.map((q) => `${q.x},${q.y}`).join(';')}`;
    if (controls.current && (placed.current !== fitKey || camera.userData.placed !== fitKey) && size.width > 0) {
      const p = preset();
      camera.position.copy(p.pos);
      controls.current.target.copy(p.target);
      if ((camera as THREE.OrthographicCamera).isOrthographicCamera) (camera as THREE.OrthographicCamera).zoom = p.zoom;
      camera.updateProjectionMatrix();
      controls.current.update();
      camera.userData.placed = fitKey;
      placed.current = fitKey;
    }
    const a = anim.current;
    if (!a || !controls.current) return;
    a.t = Math.min(1, a.t + dt / 0.6);
    const k = 1 - Math.pow(1 - a.t, 3);
    camera.position.lerpVectors(a.from, a.to, k);
    controls.current.target.lerpVectors(a.tFrom, a.tTo, k);
    if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
      (camera as THREE.OrthographicCamera).zoom = a.zFrom + (a.zTo - a.zFrom) * k;
      camera.updateProjectionMatrix();
    }
    controls.current.update();
    if (a.t >= 1) anim.current = null;
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.12}
      maxPolarAngle={view === 'top' ? 0.0001 : Math.PI / 2.05}
      minPolarAngle={0}
      enableRotate={view !== 'top'}
      screenSpacePanning
      zoomSpeed={2.2}
      zoomToCursor
      mouseButtons={{ LEFT: view === 'top' ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }}
    />
  );
}

function SceneContent({ project }: { project: Project }) {
  const st = project.settings;
  const selection = useStore((s) => s.selection);
  const selIds = useMemo(() => new Set(expandGroups(project, selection).map((s) => s.id)), [selection, project]);
  const inside = useStore((s) => s.view === 'inside');
  const b = project.building;
  const bb = bounds(b.outline);
  const drop = st.showSite !== false ? yardDrop(project.items) : 0;
  const { storage } = usePlan();
  const fill = Math.min(0.98, Math.max(0, storage.use));

  return (
    <group>
      {st.showSite !== false ? (
        <Site outline={b.outline} items={project.items} drop={drop} />
      ) : (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[(bb.minX + bb.maxX) / 2, -0.25, (bb.minY + bb.maxY) / 2]} receiveShadow>
          <planeGeometry args={[bb.width + 80, bb.height + 80]} />
          <meshStandardMaterial color="#e6e6e3" roughness={1} />
        </mesh>
      )}
      <Floor outline={b.outline} color={b.floorColor} selected={selIds.has('building')} drop={drop} />
      <DoorSteps items={project.items} drop={drop} />
      {st.showGrid && <FloorGrid outline={b.outline} step={Math.max(1, st.gridSize)} />}
      {st.showWalls && <ExteriorWalls project={project} cutaway={!inside && !st.showRoof} />}
      {st.showWalls && project.walls.map((w) => {
        const dx = w.b.x - w.a.x, dy = w.b.y - w.a.y;
        const L = Math.hypot(dx, dy);
        return (
          <mesh
            key={w.id}
            geometry={unitBox}
            material={mat(selIds.has(w.id) ? SEL_TINT : w.color)}
            position={[(w.a.x + w.b.x) / 2, w.height / 2, (w.a.y + w.b.y) / 2]}
            rotation={[0, -Math.atan2(dy, dx), 0]}
            scale={[L, w.height, w.thickness]}
            castShadow
            receiveShadow
            onClick={(e) => {
              e.stopPropagation();
              useStore.getState().select([{ kind: 'wall', id: w.id }]);
            }}
          />
        );
      })}
      {st.showZones && project.zones.filter((z) => z.visible).map((z) => <ZoneMesh key={z.id} z={z} selected={selIds.has(z.id)} showLabel={st.showLabels} />)}
      {st.showItems && project.items.map((it) => <ItemNode key={it.id} item={it} selected={selIds.has(it.id)} lift={drop && !pointInPolygon(it, b.outline) && !catalogEntry(it.type)?.onWall ? -drop : 0} />)}
      {st.showItems && <Storage3D items={project.items} fill={fill} />}
      {st.showItems && st.showClearances && project.items.filter((i) => i.clearance).map((i) => (
        <mesh key={`c${i.id}`} position={[i.x, 0.03, i.y]} rotation={[-Math.PI / 2, 0, -deg(i.rotation)]}>
          <planeGeometry args={[i.length + 2 * i.clearance!, i.width + 2 * i.clearance!]} />
          <meshBasicMaterial color="#ffa94d" transparent opacity={0.18} depthWrite={false} />
        </mesh>
      ))}
      {st.showLife !== false && <People project={project} />}
      {st.showLife !== false && st.showSite !== false && !inside && <group position={[0, -drop, 0]}><ParkedCars outline={b.outline} yard={yardMargin(Math.max(bb.width, bb.height, 10))} /></group>}
      <Annotations3D list={project.annotations} assets={project.assets} outline={b.outline} wallThickness={b.wallThickness} />
      {inside && <Ceiling outline={b.outline} height={b.clearHeight} />}
      {st.showRoof && !inside && <Roof outline={b.outline} height={b.clearHeight} color={b.roofColor} />}
      {st.showLabels && project.notes.map((n) => {
        const t = n.targetId ? [...project.items, ...project.zones].find((e) => e.id === n.targetId) : undefined;
        const at = n.at ?? (t ? ('polygon' in t ? centroid(t.polygon) : { x: t.x, y: t.y }) : null);
        if (!at) return null;
        return (
          <Label3D key={n.id} position={[at.x, 2.5, at.y]} text={`Note: ${n.title}`} onClick={() => {
            const s = useStore.getState();
            s.select([{ kind: 'note', id: n.id }]);
            s.setRightTab('notes');
            s.setPanels({ rightOpen: true });
          }} />
        );
      })}
    </group>
  );
}

function FloorGrid({ outline, step }: { outline: Pt[]; step: number }) {
  const geo = useMemo(() => {
    const b = bounds(outline);
    const s = step < 1 ? 1 : step * (Math.max(b.width, b.height) / step > 200 ? 5 : 1);
    const pts: number[] = [];
    for (let x = Math.ceil(b.minX / s) * s; x <= b.maxX; x += s) pts.push(x, 0.012, b.minY, x, 0.012, b.maxY);
    for (let y = Math.ceil(b.minY / s) * s; y <= b.maxY; y += s) pts.push(b.minX, 0.012, y, b.maxX, 0.012, y);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, [outline, step]);
  return (
    <lineSegments geometry={geo}>
      <lineBasicMaterial color="#000000" transparent opacity={0.07} />
    </lineSegments>
  );
}

/** A zone as it looks on a real floor: a painted outline and a light tint. */
function ZoneMesh({ z, selected, showLabel }: { z: Zone; selected: boolean; showLabel: boolean }) {
  const [hover, setHover] = useState(false);
  const geo = useMemo(() => new THREE.ShapeGeometry(planShape(z.polygon)).rotateX(-Math.PI / 2), [z.polygon]);
  const paint = useMemo(() => z.polygon.map((a, i) => {
    const b = z.polygon[(i + 1) % z.polygon.length], dx = b.x - a.x, dy = b.y - a.y;
    return new THREE.Matrix4().compose(new THREE.Vector3((a.x + b.x) / 2, 0.018, (a.y + b.y) / 2), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.atan2(dy, dx), 0)), new THREE.Vector3(Math.hypot(dx, dy) + 0.1, 0.006, 0.1));
  }), [z.polygon]);
  const c = centroid(z.polygon);
  return (
    <group>
      <mesh
        geometry={geo}
        position={[0, 0.012, 0]}
        receiveShadow
        onPointerOver={() => setHover(true)}
        onPointerOut={() => setHover(false)}
        onClick={(e) => {
          e.stopPropagation();
          useStore.getState().select([{ kind: 'zone', id: z.id }], e.shiftKey);
        }}
      >
        <meshStandardMaterial color={selected ? '#1553b6' : z.color} roughness={0.85} transparent opacity={selected ? 0.35 : hover ? 0.6 : 0.4} depthWrite={false} polygonOffset polygonOffsetFactor={-1} />
      </mesh>
      <Repeat list={paint} material={mat(selected ? '#1553b6' : '#eab308', { rough: 0.7 })} />
      {showLabel && (
        <Label3D position={[c.x, 0.4, c.y]} text={z.name} span={Math.max(bounds(z.polygon).width, bounds(z.polygon).height)} on={selected} />
      )}
    </group>
  );
}

const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function ItemNode({ item, selected, lift }: { item: Item; selected: boolean; lift: number }) {
  const drag = useRef<{ start: THREE.Vector3; base: Project; refs: ReturnType<typeof expandGroups> } | null>(null);
  const controls = useThree((s) => s.controls) as unknown as OrbitControlsImpl | null;
  const onWall = catalogEntry(item.type)?.onWall;
  const life = useStore((s) => s.project.settings.showLife !== false);

  const down = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const s = useStore.getState();
    if (e.shiftKey) return s.select([{ kind: 'item', id: item.id }], true);
    if (!selected) {
      s.select([{ kind: 'item', id: item.id }]);
      s.setRightTab('properties');
      return;
    }
    if (item.locked || s.tool !== 'select') return;
    const hit = e.ray.intersectPlane(groundPlane, new THREE.Vector3());
    if (!hit) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    s.beginLive();
    drag.current = { start: hit, base: s.project, refs: expandGroups(s.project, s.selection) };
    if (controls) controls.enabled = false;
  };
  const move = (e: ThreeEvent<PointerEvent>) => {
    const d = drag.current;
    if (!d) return;
    const hit = e.ray.intersectPlane(groundPlane, new THREE.Vector3());
    if (!hit) return;
    const s = useStore.getState();
    const g = s.project.settings.gridSize;
    const on = s.project.settings.snap;
    const baseItem = d.base.items.find((i) => i.id === item.id)!;
    const dx = snap(baseItem.x + hit.x - d.start.x, g, on) - baseItem.x;
    const dy = snap(baseItem.y + hit.z - d.start.z, g, on) - baseItem.y;
    s.live((p) => {
      // Restore everything moveEntities touches, or group anchors would add up the offset on every move.
      p.items = structuredClone(d.base.items);
      p.zones = structuredClone(d.base.zones);
      p.walls = structuredClone(d.base.walls);
      p.notes = structuredClone(d.base.notes);
      p.annotations = structuredClone(d.base.annotations);
      p.groups = structuredClone(d.base.groups);
      moveEntities(p, d.refs, dx, dy);
    });
  };
  const up = (e: ThreeEvent<PointerEvent>) => {
    if (!drag.current) return;
    (e.target as Element).releasePointerCapture?.(e.pointerId);
    const s = useStore.getState();
    s.live((p) => {
      for (const r of drag.current!.refs) {
        const it = p.items.find((i) => i.id === r.id);
        const sw = it && snapToWall(it, p.building.outline);
        if (it && sw) Object.assign(it, sw);
      }
    });
    s.endLive();
    drag.current = null;
    if (controls) controls.enabled = true;
  };

  return (
    <group position={[item.x, (item.elevation && !onWall ? item.elevation : 0) + lift, item.y]} rotation={[0, -deg(item.rotation), 0]} onPointerDown={down} onPointerMove={move} onPointerUp={up}>
      {life && (DRIVING.has(item.type) || SHUTTLING.has(item.type)) ? <Driving item={item}><ItemModel item={item} /></Driving> : <ItemModel item={item} />}
      {/* Invisible hit volume so thin models are easy to click */}
      <mesh geometry={unitBox} position={[0, item.height / 2, 0]} scale={[item.length, item.height, Math.max(item.width, 0.3)]} visible={false} />
      {selected && (
        <lineSegments position={[0, item.height / 2 + (onWall ? item.elevation : 0), 0]} scale={[item.length + 0.08, item.height + 0.08, item.width + 0.08]}>
          <edgesGeometry args={[unitBox]} />
          <lineBasicMaterial color="#1553b6" />
        </lineSegments>
      )}
      {/* Racks and docks carry their number on a sign instead. */}
      {item.label && !item.rack && !onWall && (
        <Label3D position={[0, item.height + 0.6, 0]} text={item.label} />
      )}
      {item.quantity > 1 && (
        <Label3D position={[0, item.height + 0.4, 0]} text={`× ${item.quantity}`} />
      )}
    </group>
  );
}

/** Caption, progress and controls while the guided tour plays. */
function TourOverlay() {
  const t = useTour();
  if (t.status === 'off') return null;
  return (
    <div className="absolute left-1/2 -translate-x-1/2 bottom-16 z-20 float px-4 py-3 w-[min(420px,calc(100%-24px))] no-print" role="status" aria-live="polite">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="cond text-[17px] font-semibold leading-tight truncate">{t.caption}</div>
          {t.sub && <div className="text-[12px] text-[var(--ink-2)] truncate">{t.sub}</div>}
        </div>
        <div className="flex gap-1 shrink-0">
          <button className="btn btn-sm" onClick={t.pause}>{t.status === 'playing' ? 'Pause' : 'Resume'}</button>
          <button className="btn btn-sm" onClick={t.stop}>Stop</button>
        </div>
      </div>
      <div className="h-1 rounded-full bg-black/10 mt-2.5 overflow-hidden"><div className="h-full bg-[var(--accent)]" style={{ width: `${t.progress * 100}%` }} /></div>
    </div>
  );
}
