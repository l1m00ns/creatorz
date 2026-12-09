import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Canvas, invalidate, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Environment, GizmoHelper, GizmoViewport, Grid, Lightformer, OrbitControls, PerformanceMonitor, TransformControls } from "@react-three/drei";
import { Bloom, EffectComposer, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import * as THREE from "three";
import { toast } from "sonner";
import { MATERIALS, type Part, type Vec3 } from "../core/types";
import { meshGrid } from "../core/mesher";
import { packVoxel, unpackKey, voxColor, voxMat } from "../core/grid";
import { modeOf, partBounds, projectBounds, studioOf } from "../core/project";
import { playSound } from "../engine/audio";
import { EffectInstance, effectEnd } from "../engine/vfx";
import { sortKeys, makeKey } from "../core/anim";
import type { AnimationClip } from "../core/types";
import { uid } from "../core/project";
import { onShapeTextureReady, partShapeMeshes } from "../engine/shapes";
import { attachModel } from "../engine/modelMesh";
import { clipTime, posesAt } from "../core/anim";
import { applyPose, groupToGeometry, voxelMaterial } from "../engine/geometry";
import { useDocs, type ProjectDoc } from "../store/doc";
import { useApp } from "../store/app";
import { useEditor } from "../store/editor";

// ------------------------------------------------------------------ part meshes
function PartMesh({ part, rev, ao }: { part: Part; rev: number; ao: boolean }) {
  const geos = useMemo(() => {
    void rev;
    return meshGrid(part.grid, { ao }).groups.map((g) => ({ geo: groupToGeometry(g), mat: g.material }));
  }, [part, rev, ao]);
  useEffect(() => () => geos.forEach((g) => g.geo.dispose()), [geos]);
  return (
    <>
      {geos.map((g, i) => (
        <mesh key={i} geometry={g.geo} material={voxelMaterial(g.mat, "view")} castShadow receiveShadow userData={{ partId: part.id }} />
      ))}
    </>
  );
}

const R2D = 180 / Math.PI;
const round = (n: number, step: number) => Math.round(n / step) * step;

/** Mesh shapes of a part, with click selection and a move / rotate / scale gizmo on the selected one. */
function ShapeMeshes({ doc, part, rev }: { doc: ProjectDoc; part: Part; rev: number }) {
  const mode = modeOf(doc.project);
  const meshes = useMemo(() => {
    void rev;
    return partShapeMeshes(part, mode);
  }, [part, rev, mode]);
  useEffect(() => () => meshes.forEach((m) => m.geometry.dispose()), [meshes]);
  const sel = useEditor((s) => s.selectedShape);
  const tool = useEditor((s) => s.tool);
  const snap = useEditor((s) => s.snap);
  const selected = sel?.partId === part.id ? meshes.find((m) => m.userData.shapeId === sel.shapeId) : undefined;
  const edges = useMemo(() => (selected ? new THREE.EdgesGeometry(selected.geometry, 25) : null), [selected]);
  useEffect(() => () => edges?.dispose(), [edges]);
  const gizmo = selected && (tool === "move" || tool === "rotate" || tool === "scale") && !part.locked && studioOf(doc.project) === "model";

  const commit = () => {
    if (!selected) return;
    const shape = part.shapes?.find((x) => x.id === selected.userData.shapeId);
    if (!shape) return;
    doc.transact(tool === "rotate" ? "Rotate shape" : tool === "scale" ? "Scale shape" : "Move shape", () => {
      doc.markStruct();
      shape.position = [round(selected.position.x, 0.01), round(selected.position.y, 0.01), round(selected.position.z, 0.01)];
      shape.rotation = [round(selected.rotation.x * R2D, 0.1), round(selected.rotation.y * R2D, 0.1), round(selected.rotation.z * R2D, 0.1)];
      shape.scale = [round(selected.scale.x, 0.001), round(selected.scale.y, 0.001), round(selected.scale.z, 0.001)];
      part.rev++;
    });
  };

  return (
    <>
      {meshes.map((m) => (
        <primitive key={m.userData.shapeId} object={m} />
      ))}
      {selected && edges && (
        <lineSegments geometry={edges} position={selected.position} rotation={selected.rotation} scale={selected.scale} renderOrder={12}>
          <lineBasicMaterial color="#ffb224" transparent opacity={0.9} depthTest={false} />
        </lineSegments>
      )}
      {gizmo && (
        <TransformControls
          object={selected}
          mode={tool === "move" ? "translate" : tool}
          size={0.85}
          translationSnap={snap ? 0.5 : null}
          rotationSnap={snap ? Math.PI / 12 : null}
          scaleSnap={snap ? 0.1 : null}
          onMouseUp={commit}
        />
      )}
    </>
  );
}

function SelectionBox({ part, rev }: { part: Part; rev: number }) {
  const b = useMemo(() => {
    void rev;
    return partBounds(part);
  }, [part, rev]);
  const geo = useMemo(() => {
    if (!b) return null;
    const sx = b.max[0] - b.min[0] + 1,
      sy = b.max[1] - b.min[1] + 1,
      sz = b.max[2] - b.min[2] + 1;
    return new THREE.EdgesGeometry(new THREE.BoxGeometry(sx + 0.08, sy + 0.08, sz + 0.08));
  }, [b]);
  useEffect(() => () => geo?.dispose(), [geo]);
  if (!b || !geo) return null;
  return (
    <lineSegments geometry={geo} position={[(b.min[0] + b.max[0] + 1) / 2, (b.min[1] + b.max[1] + 1) / 2, (b.min[2] + b.max[2] + 1) / 2]} renderOrder={10}>
      <lineBasicMaterial color="#ff7a45" transparent opacity={0.55} depthTest={false} />
    </lineSegments>
  );
}

function PartNode({ doc, part, parentPivot, nodes, showSel }: { doc: ProjectDoc; part: Part; parentPivot: Vec3; nodes: Map<string, THREE.Object3D>; showSel: boolean }) {
  const ao = useApp((s) => s.settings.viewport.ao);
  const children = doc.project.parts.filter((p) => p.parentId === part.id);
  const active = doc.activePartId === part.id;
  return (
    <group
      ref={(o) => {
        if (o) nodes.set(part.id, o);
        else nodes.delete(part.id);
      }}
      visible={part.visible}
      position={[part.pivot[0] - parentPivot[0], part.pivot[1] - parentPivot[1], part.pivot[2] - parentPivot[2]]}
    >
      <group userData={{ inner: true }} position={[-part.pivot[0], -part.pivot[1], -part.pivot[2]]}>
        <PartMesh part={part} rev={part.rev} ao={ao} />
        {part.shapes?.length ? <ShapeMeshes doc={doc} part={part} rev={part.rev} /> : null}
        {showSel && active && <SelectionBox part={part} rev={part.rev} />}
      </group>
      {showSel && active && (
        <mesh renderOrder={11}>
          <sphereGeometry args={[0.32, 16, 12]} />
          <meshBasicMaterial color="#ffb224" depthTest={false} transparent opacity={0.95} />
        </mesh>
      )}
      {children.map((c) => (
        <PartNode key={c.id} doc={doc} part={c} parentPivot={part.pivot} nodes={nodes} showSel={showSel} />
      ))}
    </group>
  );
}

/** Keeps sound triggers apart from rendering: fires events the playhead crossed since the last frame. */
function fireSounds(doc: ProjectDoc, clip: AnimationClip, from: number, to: number) {
  if (!clip.events?.length) return;
  for (const e of clip.events) {
    if (e.kind !== "sound") continue;
    const crossed = to >= from ? e.time > from && e.time <= to : e.time > from || e.time <= to;
    if (!crossed) continue;
    const def = doc.project.sounds?.find((s) => s.id === e.ref);
    if (def) void playSound(def, { volume: e.volume, pitch: e.pitch });
  }
}

function ProjectNodes({ doc, children }: { doc: ProjectDoc; children?: ReactNode }) {
  const nodes = useRef(new Map<string, THREE.Object3D>()).current;
  const tool = useEditor((s) => s.tool);
  const studio = studioOf(doc.project);
  const dragging = useRef<string | null>(null);
  const lastTime = useRef(-1);
  const afterPose = useRef(new Set<(camera: THREE.Camera) => void>()).current;
  const parts = doc.project.parts;
  const ids = new Set(parts.map((p) => p.id));
  const roots = parts.filter((p) => !p.parentId || !ids.has(p.parentId));
  const byId = useMemo(() => new Map(parts.map((p) => [p.id, p] as const)), [parts]);
  useFrame((state, dt) => {
    const pb = doc.playback;
    const clip = pb.clipId ? doc.project.animations.find((c) => c.id === pb.clipId) : undefined;
    const editing = tool !== "orbit" && studio === "model";
    if (clip && pb.playing && !editing) {
      const before = lastTime.current < 0 ? clipTime(clip, pb.time) - 1e-4 : lastTime.current;
      pb.time += Math.min(dt, 0.1);
      if (!clip.loop && pb.time > clip.duration) {
        pb.time = clip.duration;
        pb.playing = false;
        doc.touch(false);
      }
      const now = clipTime(clip, pb.time);
      fireSounds(doc, clip, before, now);
      lastTime.current = now;
      invalidate();
    } else lastTime.current = -1;
    const poses = clip && !editing ? posesAt(clip, clipTime(clip, pb.time)) : null;
    for (const part of parts) {
      if (dragging.current === part.id) continue;
      const node = nodes.get(part.id);
      if (!node) continue;
      const parent = part.parentId ? byId.get(part.parentId) : undefined;
      applyPose(node, part, parent ? parent.pivot : [0, 0, 0], poses?.get(part.id));
    }
    for (const fn of afterPose) fn(state.camera);
  });
  const root = useRef<THREE.Group>(null);
  // imported model: rebuilt when its geometry, its skin or a joint changes
  const modelKey = doc.project.model ? `${doc.project.model.rev}:${parts.map((p) => `${p.id}@${p.pivot.join(",")}`).join("|")}` : "";
  useEffect(() => {
    if (!root.current || !doc.project.model) return;
    const detach = attachModel(doc.project, nodes, root.current);
    invalidate();
    return () => detach?.();
  }, [modelKey, doc, nodes]);
  return (
    <group ref={root}>
      {roots.map((p) => (
        <PartNode key={p.id} doc={doc} part={p} parentPivot={[0, 0, 0]} nodes={nodes} showSel={studio === "model" && !doc.project.model && (parts.length > 1 || tool !== "orbit")} />
      ))}
      {children}
      {studio === "animatorz" && <SkeletonOverlay doc={doc} nodes={nodes} afterPose={afterPose} />}
      {studio === "animatorz" && <BoneGizmo doc={doc} nodes={nodes} dragging={dragging} />}
      <ClipEffects doc={doc} nodes={nodes} afterPose={afterPose} />
    </group>
  );
}

// ------------------------------------------------------------------ skeleton display
const JOINT_COLOR = new THREE.Color("#e8e8ea");
const JOINT_ACTIVE = new THREE.Color("#ffb224");

function SkeletonOverlay({ doc, nodes, afterPose }: { doc: ProjectDoc; nodes: Map<string, THREE.Object3D>; afterPose: Set<(c: THREE.Camera) => void> }) {
  const show = useEditor((s) => s.showSkeleton);
  const parts = doc.project.parts;
  const lines = useRef<THREE.LineSegments>(null);
  const joints = useRef<THREE.InstancedMesh>(null);
  const positions = useMemo(() => new Float32Array(parts.length * 6), [parts.length]);
  const box = projectBounds(doc.project);
  const size = box ? Math.max(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]) : 20;
  const radius = Math.max(0.1, size * 0.011);
  useEffect(() => {
    if (!show) return;
    const tmp = new THREE.Object3D();
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const update = () => {
      const line = lines.current;
      const inst = joints.current;
      if (!line || !inst) return;
      let n = 0;
      parts.forEach((part, i) => {
        const node = nodes.get(part.id);
        if (!node) return;
        node.updateWorldMatrix(true, false);
        a.setFromMatrixPosition(node.matrixWorld);
        tmp.position.copy(a);
        tmp.scale.setScalar(radius);
        tmp.updateMatrix();
        inst.setMatrixAt(i, tmp.matrix);
        inst.setColorAt(i, part.id === doc.activePartId ? JOINT_ACTIVE : JOINT_COLOR);
        const parent = part.parentId ? nodes.get(part.parentId) : undefined;
        if (parent) {
          parent.updateWorldMatrix(true, false);
          b.setFromMatrixPosition(parent.matrixWorld);
          positions.set([b.x, b.y, b.z, a.x, a.y, a.z], n);
          n += 6;
        } else if (part.tail) {
          b.set(part.tail[0] - part.pivot[0], part.tail[1] - part.pivot[1], part.tail[2] - part.pivot[2]).applyMatrix4(node.matrixWorld);
          positions.set([a.x, a.y, a.z, b.x, b.y, b.z], n);
          n += 6;
        }
      });
      const geo = line.geometry as THREE.BufferGeometry;
      (geo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
      geo.setDrawRange(0, n / 3);
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
    };
    afterPose.add(update);
    invalidate();
    return () => void afterPose.delete(update);
  }, [show, parts, nodes, afterPose, positions, radius, doc]);
  if (!show || parts.length < 2) return null;
  return (
    <>
      <lineSegments ref={lines} frustumCulled={false} renderOrder={40}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        </bufferGeometry>
        <lineBasicMaterial color="#d7d7db" transparent opacity={0.85} depthTest={false} toneMapped={false} />
      </lineSegments>
      <instancedMesh
        key={parts.length}
        ref={joints}
        args={[undefined, undefined, parts.length]}
        frustumCulled={false}
        renderOrder={41}
        onClick={(e) => {
          e.stopPropagation();
          if (e.instanceId === undefined) return;
          doc.activePartId = parts[e.instanceId]?.id ?? doc.activePartId;
          doc.touch(false);
        }}
      >
        <sphereGeometry args={[1, 12, 8]} />
        <meshBasicMaterial depthTest={false} transparent toneMapped={false} />
      </instancedMesh>
    </>
  );
}

/** Pose the active bone with a gizmo; releasing keys it at the playhead. */
function BoneGizmo({ doc, nodes, dragging }: { doc: ProjectDoc; nodes: Map<string, THREE.Object3D>; dragging: React.RefObject<string | null> }) {
  const tool = useEditor((s) => s.tool);
  const part = doc.activePart;
  const [node, setNode] = useState<THREE.Object3D | null>(null);
  useEffect(() => setNode(part ? nodes.get(part.id) ?? null : null), [part, nodes]);
  if (!part || !node || (tool !== "rotate" && tool !== "move")) return null;
  const commit = () => {
    dragging.current = null;
    const pb = doc.playback;
    doc.transact("Pose bone", () => {
      doc.markStruct();
      let clip = doc.project.animations.find((c) => c.id === pb.clipId);
      if (!clip) {
        clip = { id: uid("a_"), name: "Pose", duration: 1, loop: true, priority: "action", tracks: {} };
        doc.project.animations.push(clip);
        pb.clipId = clip.id;
      }
      const keys = (clip.tracks[part.id] ??= []);
      const time = +clipTime(clip, pb.time).toFixed(3);
      const parent = part.parentId ? doc.project.parts.find((p) => p.id === part.parentId) : undefined;
      const rest = parent ? parent.pivot : [0, 0, 0];
      const pose = {
        rotation: [round(node.rotation.x * R2D, 0.01), round(node.rotation.y * R2D, 0.01), round(node.rotation.z * R2D, 0.01)] as Vec3,
        position: [round(node.position.x - (part.pivot[0] - rest[0]), 0.001), round(node.position.y - (part.pivot[1] - rest[1]), 0.001), round(node.position.z - (part.pivot[2] - rest[2]), 0.001)] as Vec3,
        scale: [node.scale.x, node.scale.y, node.scale.z] as Vec3,
      };
      const i = keys.findIndex((k) => Math.abs(k.time - time) < 1e-3);
      const key = makeKey(time, pose, i >= 0 ? keys[i].easing : "sineInOut");
      if (i >= 0) keys[i] = key;
      else keys.push(key);
      sortKeys(keys);
      doc.selectedKey = { clipId: clip.id, partId: part.id, time };
    });
  };
  return (
    <TransformControls
      object={node}
      mode={tool === "rotate" ? "rotate" : "translate"}
      space="local"
      size={0.7}
      onMouseDown={() => {
        doc.playback.playing = false;
        dragging.current = part.id;
      }}
      onMouseUp={commit}
    />
  );
}

// ------------------------------------------------------------------ effects
/** Effects attached to the current clip. A pure function of the playhead, so scrubbing shows them too. */
function ClipEffects({ doc, nodes, afterPose }: { doc: ProjectDoc; nodes: Map<string, THREE.Object3D>; afterPose: Set<(c: THREE.Camera) => void> }) {
  const group = useRef<THREE.Group>(null);
  useEffect(() => {
    const live = new Map<string, { inst: EffectInstance; key: string }>();
    const pos = new THREE.Vector3();
    const update = (camera: THREE.Camera) => {
      const root = group.current;
      if (!root) return;
      const pb = doc.playback;
      const clip = pb.clipId ? doc.project.animations.find((c) => c.id === pb.clipId) : undefined;
      const events = clip?.events?.filter((e) => e.kind === "effect") ?? [];
      const seen = new Set<string>();
      const time = clip ? clipTime(clip, pb.time) : 0;
      for (const e of events) {
        const def = doc.project.effects?.find((x) => x.id === e.ref);
        if (!def) continue;
        const local = time - e.time;
        const end = def.loop ? Infinity : effectEnd(def);
        if (local < 0 || local > end) continue;
        const key = `${JSON.stringify(def)}:${e.scale ?? 1}`;
        let slot = live.get(e.id);
        if (!slot || slot.key !== key) {
          if (slot) (root.remove(slot.inst.object), slot.inst.dispose());
          slot = { inst: new EffectInstance(def, e.scale ?? 1), key };
          live.set(e.id, slot);
          root.add(slot.inst.object);
        }
        seen.add(e.id);
        const node = e.partId ? nodes.get(e.partId) : undefined;
        if (node) {
          node.updateWorldMatrix(true, false);
          pos.set(...(e.offset ?? [0, 0, 0])).applyMatrix4(node.matrixWorld);
        } else pos.set(...(e.offset ?? [0, 0, 0]));
        slot.inst.object.position.copy(pos);
        slot.inst.object.visible = true;
        slot.inst.update(local, camera);
      }
      for (const [id, slot] of live) if (!seen.has(id)) slot.inst.object.visible = false;
    };
    afterPose.add(update);
    return () => {
      afterPose.delete(update);
      for (const slot of live.values()) {
        group.current?.remove(slot.inst.object);
        slot.inst.dispose();
      }
    };
  }, [doc, nodes, afterPose]);
  return <group ref={group} />;
}

/** The effect selected in Visualz, playing at the origin of the asset. */
function EffectPreview({ doc }: { doc: ProjectDoc }) {
  const def = doc.project.effects?.find((e) => e.id === doc.fx.effectId) ?? doc.project.effects?.[0];
  const key = def ? JSON.stringify(def) : "";
  const inst = useMemo(() => (def ? new EffectInstance(def) : null), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => inst?.dispose(), [inst]);
  useFrame((state, dt) => {
    if (!inst || !def) return;
    const fx = doc.fx;
    if (fx.playing) {
      fx.time += Math.min(dt, 0.05);
      if (!def.loop) {
        // a beat of rest between plays, so the first frames can be read
        if (fx.time > effectEnd(def) + 0.45) fx.time = 0;
      } else if (fx.time > def.duration * 64) fx.time = fx.time % def.duration;
      invalidate();
    }
    inst.update(fx.time, state.camera);
  });
  if (!inst) return null;
  return <primitive object={inst.object} />;
}

// ------------------------------------------------------------------ pop-in effect for new voxels
const FLASH_MAX = 4000;
const FLASH_MS = 650;
function FlashLayer({ doc }: { doc: ProjectDoc }) {
  const addRef = useRef<THREE.InstancedMesh>(null);
  const remRef = useRef<THREE.InstancedMesh>(null);
  const tmp = useMemo(() => new THREE.Object3D(), []);
  useFrame(() => {
    const now = performance.now();
    doc.flashes = doc.flashes.filter((f) => now - f.at < FLASH_MS);
    if (doc.flashes.length) invalidate();
    for (const [mesh, kind] of [
      [addRef.current, "add"],
      [remRef.current, "remove"],
    ] as const) {
      if (!mesh) continue;
      let n = 0;
      let newest = Infinity;
      for (const f of doc.flashes) {
        if (f.kind !== kind) continue;
        const age = (now - f.at) / FLASH_MS;
        newest = Math.min(newest, age);
        const s = kind === "add" ? 0.55 + 0.6 * Math.min(1, age * 2.2) : 1.05 - 0.6 * age;
        for (const k of f.keys) {
          if (n >= FLASH_MAX) break;
          const [x, y, z] = unpackKey(k);
          tmp.position.set(x + 0.5, y + 0.5, z + 0.5);
          tmp.scale.setScalar(s);
          tmp.updateMatrix();
          mesh.setMatrixAt(n++, tmp.matrix);
        }
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      (mesh.material as THREE.MeshBasicMaterial).opacity = n ? Math.max(0, 0.7 * (1 - newest)) : 0;
    }
  });
  return (
    <>
      <instancedMesh ref={addRef} args={[undefined, undefined, FLASH_MAX]} frustumCulled={false} renderOrder={5}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color="#ff8a4c" transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={remRef} args={[undefined, undefined, FLASH_MAX]} frustumCulled={false} renderOrder={5}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </instancedMesh>
    </>
  );
}

// ------------------------------------------------------------------ editing
function mirrorPlane(doc: ProjectDoc) {
  const b = projectBounds(doc.project);
  if (!b) return 0;
  return Math.round(((b.min[0] + b.max[0] + 1) / 2) * 2) / 2;
}

/** Cells covered by the brush around a cell (cube or sphere of the brush size). */
function brushCells(c: Vec3, size: number, shape: "cube" | "sphere"): Vec3[] {
  if (size <= 1) return [c];
  const lo = -Math.floor((size - 1) / 2);
  const hi = lo + size - 1;
  const r = size / 2;
  const mid = (lo + hi) / 2;
  const out: Vec3[] = [];
  for (let x = lo; x <= hi; x++)
    for (let y = lo; y <= hi; y++)
      for (let z = lo; z <= hi; z++) {
        if (shape === "sphere" && (x - mid) ** 2 + (y - mid) ** 2 + (z - mid) ** 2 > r * r + 0.01) continue;
        out.push([c[0] + x, c[1] + y, c[2] + z]);
      }
  return out;
}

const FILL_LIMIT = 40_000;

/** Connected voxels of the same color as the start voxel (6-neighbourhood) inside one part. */
function floodSameColor(part: Part, start: Vec3): Vec3[] {
  const v0 = part.grid.get(start[0], start[1], start[2]);
  if (v0 === undefined) return [];
  const color = voxColor(v0);
  const seen = new Set<string>();
  const out: Vec3[] = [];
  const stack: Vec3[] = [start];
  while (stack.length && out.length < FILL_LIMIT) {
    const c = stack.pop()!;
    const k = c.join(",");
    if (seen.has(k)) continue;
    seen.add(k);
    const v = part.grid.get(c[0], c[1], c[2]);
    if (v === undefined || voxColor(v) !== color) continue;
    out.push(c);
    stack.push([c[0] + 1, c[1], c[2]], [c[0] - 1, c[1], c[2]], [c[0], c[1] + 1, c[2]], [c[0], c[1] - 1, c[2]], [c[0], c[1], c[2] + 1], [c[0], c[1], c[2] - 1]);
  }
  return out;
}

function useEditHandlers(doc: ProjectDoc) {
  const ghost = useRef<THREE.Mesh>(null);
  const painting = useRef(false);
  const last = useRef<string>("");
  const boxStart = useRef<{ cell: Vec3; mode: "add" | "erase" | "paint" } | null>(null);

  const target = (e: ThreeEvent<PointerEvent | MouseEvent>, ground: boolean): { cell: Vec3; part?: Part; hit?: Vec3 } | null => {
    const tool = useEditor.getState().tool;
    // the box tool adds next to the surface, unless it erases (Alt) or paints (Shift) existing voxels
    const outside = tool === "place" || (tool === "box" && !e.altKey && !e.shiftKey && boxStart.current?.mode !== "erase" && boxStart.current?.mode !== "paint");
    if (ground) {
      if (!outside) return null;
      return { cell: [Math.floor(e.point.x), 0, Math.floor(e.point.z)] };
    }
    const n = e.face?.normal;
    if (!n) return null;
    const partId = (e.object.userData as { partId?: string }).partId;
    const part = doc.project.parts.find((p) => p.id === partId);
    const hit: Vec3 = [Math.floor(e.point.x - n.x * 0.5), Math.floor(e.point.y - n.y * 0.5), Math.floor(e.point.z - n.z * 0.5)];
    if (outside) return { cell: [hit[0] + Math.round(n.x), hit[1] + Math.round(n.y), hit[2] + Math.round(n.z)], part, hit };
    return { cell: hit, part, hit };
  };

  /** Also apply on the mirrored side when X mirror is on. */
  const withMirror = (cells: Vec3[]): Vec3[] => {
    if (!useEditor.getState().mirrorX) return cells;
    const P = mirrorPlane(doc);
    const out = [...cells];
    for (const c of cells) {
      const mx = Math.round(2 * P - c[0] - 1);
      if (mx !== c[0]) out.push([mx, c[1], c[2]]);
    }
    return out;
  };

  const unlockedParts = () => doc.project.parts.filter((p) => !p.locked && p.visible);

  const apply = (t: { cell: Vec3; part?: Part }) => {
    const ed = useEditor.getState();
    const voxel = packVoxel(ed.color, ed.material);
    if (ed.tool === "place") {
      const part = doc.activePart;
      if (!part) return;
      if (part.locked) return void toast.warning(`"${part.name}" is locked`);
      for (const c of withMirror(brushCells(t.cell, ed.brushSize, ed.brushShape))) doc.setVoxel(part, c[0], c[1], c[2], voxel);
    } else if (ed.tool === "erase" || ed.tool === "paint") {
      // a bigger brush reaches every unlocked part, a 1-voxel brush only the part under the cursor
      const parts = ed.brushSize > 1 ? unlockedParts() : t.part && !t.part.locked ? [t.part] : [];
      for (const c of withMirror(brushCells(t.cell, ed.brushSize, ed.brushShape)))
        for (const part of parts) {
          if (part.grid.get(c[0], c[1], c[2]) === undefined) continue;
          doc.setVoxel(part, c[0], c[1], c[2], ed.tool === "erase" ? undefined : voxel);
        }
    } else if (ed.tool === "fill") {
      const part = t.part;
      if (!part || part.locked) return;
      const starts = withMirror([t.cell]);
      let n = 0;
      doc.transact("Fill color", () => {
        for (const s0 of starts) for (const c of floodSameColor(part, s0)) n += doc.setVoxel(part, c[0], c[1], c[2], voxel) ? 1 : 0;
      });
      if (n >= FILL_LIMIT) toast.warning(`Fill stopped at ${FILL_LIMIT.toLocaleString()} voxels`);
    } else if (ed.tool === "pick") {
      const part = t.part;
      const v = part?.grid.get(t.cell[0], t.cell[1], t.cell[2]);
      if (v !== undefined) {
        ed.pickColor(voxColor(v), voxMat(v));
        if (part) doc.activePartId = part.id;
        useEditor.getState().set({ tool: "paint" });
        doc.touch(false);
      }
    }
  };

  const applyBox = (a: Vec3, b: Vec3, mode: "add" | "erase" | "paint") => {
    const ed = useEditor.getState();
    const lo = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])];
    const hi = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])];
    const volume = (hi[0] - lo[0] + 1) * (hi[1] - lo[1] + 1) * (hi[2] - lo[2] + 1);
    if (volume > 200_000) return void toast.error("Box too large (over 200,000 voxels)");
    const cells: Vec3[] = [];
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) cells.push([x, y, z]);
    const voxel = packVoxel(ed.color, ed.material);
    doc.transact(mode === "add" ? "Box" : mode === "erase" ? "Erase box" : "Paint box", () => {
      if (mode === "add") {
        const part = doc.activePart;
        if (!part || part.locked) return void toast.warning("The active part is locked");
        for (const c of withMirror(cells)) doc.setVoxel(part, c[0], c[1], c[2], voxel);
      } else {
        const parts = unlockedParts();
        for (const c of withMirror(cells))
          for (const part of parts) if (part.grid.get(c[0], c[1], c[2]) !== undefined) doc.setVoxel(part, c[0], c[1], c[2], mode === "erase" ? undefined : voxel);
      }
    });
  };

  /** Ghost preview: the brush, or the box being dragged. */
  const showGhost = (cell: Vec3) => {
    const g = ghost.current;
    if (!g) return;
    const ed = useEditor.getState();
    g.visible = true;
    if (boxStart.current) {
      const a = boxStart.current.cell;
      g.position.set((a[0] + cell[0]) / 2 + 0.5, (a[1] + cell[1]) / 2 + 0.5, (a[2] + cell[2]) / 2 + 0.5);
      g.scale.set(Math.abs(a[0] - cell[0]) + 1, Math.abs(a[1] - cell[1]) + 1, Math.abs(a[2] - cell[2]) + 1);
      return;
    }
    const size = ed.tool === "place" || ed.tool === "erase" || ed.tool === "paint" ? ed.brushSize : 1;
    const lo = -Math.floor((size - 1) / 2);
    const off = lo + (size - 1) / 2;
    g.position.set(cell[0] + 0.5 + off, cell[1] + 0.5 + off, cell[2] + 0.5 + off);
    g.scale.set(size, size, size);
  };

  const onMove = (ground: boolean) => (e: ThreeEvent<PointerEvent>) => {
    const tool = useEditor.getState().tool;
    if (tool === "orbit") return;
    e.stopPropagation();
    const t = target(e, ground);
    if (!t) {
      if (ghost.current && !boxStart.current) ghost.current.visible = false;
      return;
    }
    showGhost(t.cell);
    invalidate();
    useEditor.getState().set({ hover: t.cell });
    if (painting.current && (tool === "paint" || tool === "erase" || tool === "place")) {
      const k = t.cell.join(",");
      if (k !== last.current) {
        last.current = k;
        apply(t);
      }
    }
  };

  const onDown = (ground: boolean) => (e: ThreeEvent<PointerEvent>) => {
    const tool = useEditor.getState().tool;
    if (tool === "orbit" || e.button !== 0) return;
    e.stopPropagation();
    if (tool === "box") {
      const mode = e.altKey ? "erase" : e.shiftKey ? "paint" : "add";
      boxStart.current = { cell: [0, 0, 0], mode };
      const t = target(e, ground);
      if (!t) {
        boxStart.current = null;
        return;
      }
      boxStart.current.cell = t.cell;
      let end = t.cell;
      showGhost(end);
      const move = () => {
        const h = useEditor.getState().hover;
        if (h) end = h;
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        const start = boxStart.current;
        boxStart.current = null;
        if (ghost.current) ghost.current.scale.set(1, 1, 1);
        if (start) applyBox(start.cell, end, start.mode);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      return;
    }
    const t = target(e, ground);
    if (!t) return;
    if (tool === "pick" || tool === "fill") return apply(t);
    painting.current = true;
    last.current = t.cell.join(",");
    doc.begin(tool === "place" ? "Place voxels" : tool === "erase" ? "Erase voxels" : "Paint voxels");
    apply(t);
    const up = () => {
      painting.current = false;
      doc.commit();
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointerup", up);
  };

  return { ghost, onMove, onDown };
}

/** Low Poly / Normal: click selects a shape (paint and pick act on it); the gizmo does the rest. */
function MeshEditLayer({ doc, children }: { doc: ProjectDoc; children: ReactNode }) {
  const onDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    const ud = e.object.userData as { partId?: string; shapeId?: string };
    if (!ud.shapeId) return;
    e.stopPropagation();
    const part = doc.project.parts.find((p) => p.id === ud.partId);
    const shape = part?.shapes?.find((x) => x.id === ud.shapeId);
    if (!part || !shape) return;
    const ed = useEditor.getState();
    if (ed.tool === "paint") {
      if (part.locked) return void toast.warning(`"${part.name}" is locked`);
      doc.transact("Paint shape", () => {
        doc.markStruct();
        shape.mat = { ...shape.mat, color: ed.color };
        part.rev++;
      });
      return;
    }
    if (ed.tool === "pick") {
      ed.pickColor(shape.mat.color);
      ed.set({ tool: "paint" });
      return;
    }
    ed.set({ selectedShape: { partId: part.id, shapeId: shape.id } });
    doc.activePartId = part.id;
    doc.touch(false);
  };
  return <group onPointerDown={onDown}>{children}</group>;
}

function EditLayer({ doc, children }: { doc: ProjectDoc; children: ReactNode }) {
  if (studioOf(doc.project) !== "model") return <>{children}</>;
  return modeOf(doc.project) === "pixel" ? <VoxelEditLayer doc={doc}>{children}</VoxelEditLayer> : <MeshEditLayer doc={doc}>{children}</MeshEditLayer>;
}

function VoxelEditLayer({ doc, children }: { doc: ProjectDoc; children: ReactNode }) {
  const tool = useEditor((s) => s.tool);
  const color = useEditor((s) => s.color);
  const { ghost, onMove, onDown } = useEditHandlers(doc);
  const editing = tool !== "orbit";
  const ghostColor = tool === "erase" ? "#ff4d6d" : tool === "pick" ? "#5ba8ff" : tool === "fill" ? "#ffd166" : "#" + color.toString(16).padStart(6, "0");
  return (
    <>
      <group onPointerMove={editing ? onMove(false) : undefined} onPointerDown={editing ? onDown(false) : undefined} onPointerOut={() => ghost.current && (ghost.current.visible = false)}>
        {children}
      </group>
      {editing && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.001, 0]} onPointerMove={onMove(true)} onPointerDown={onDown(true)}>
          <planeGeometry args={[600, 600]} />
          <meshBasicMaterial visible={false} />
        </mesh>
      )}
      <mesh ref={ghost} visible={false} renderOrder={20}>
        <boxGeometry args={[1.03, 1.03, 1.03]} />
        <meshBasicMaterial color={ghostColor} transparent opacity={tool === "place" || tool === "box" ? 0.45 : 0.3} depthWrite={false} toneMapped={false} />
      </mesh>
    </>
  );
}

// ------------------------------------------------------------------ camera
const VIEW_VECS: Record<string, Vec3> = {
  front: [0, 0.18, -1],
  back: [0, 0.18, 1],
  left: [-1, 0.18, 0],
  right: [1, 0.18, 0],
  top: [0, 1, -0.001],
  iso: [0.85, 0.7, -1],
};

function CameraRig({ doc }: { doc: ProjectDoc }) {
  const { camera, controls } = useThree() as unknown as { camera: THREE.PerspectiveCamera; controls: { target: THREE.Vector3; update: () => void } | null };
  const anim = useRef<{ from: THREE.Vector3; to: THREE.Vector3; tFrom: THREE.Vector3; tTo: THREE.Vector3; t: number } | null>(null);
  const lastN = useRef(-1);
  const lastRadius = useRef(0);
  const autoFocus = useApp((s) => s.settings.viewport.autoFocus);

  const frame = (center: THREE.Vector3, radius: number, dirIn?: Vec3) => {
    if (!controls) return;
    const dir = dirIn ? new THREE.Vector3(...dirIn).normalize() : camera.position.clone().sub(controls.target).normalize();
    if (dir.lengthSq() < 0.01) dir.set(0.85, 0.7, -1).normalize();
    const fov = (camera.fov * Math.PI) / 180;
    const dist = Math.max(8, (radius * 1.25) / Math.sin(fov / 2));
    anim.current = { from: camera.position.clone(), to: center.clone().addScaledVector(dir, dist), tFrom: controls.target.clone(), tTo: center.clone(), t: 0 };
    lastRadius.current = radius;
  };

  const boundsOf = (partId?: string) => {
    const p = partId ? doc.project.parts.find((x) => x.id === partId) : undefined;
    const b = p ? partBounds(p) : projectBounds(doc.project, true);
    if (!b) return { center: new THREE.Vector3(0, 6, 0), radius: 10 };
    const min = new THREE.Vector3(...b.min),
      max = new THREE.Vector3(b.max[0] + 1, b.max[1] + 1, b.max[2] + 1);
    return { center: min.clone().add(max).multiplyScalar(0.5), radius: Math.max(3, min.distanceTo(max) / 2) };
  };

  useFrame((_, dt) => {
    if (!controls) return;
    const req = doc.camera;
    if (req.n !== lastN.current) {
      const first = lastN.current === -1;
      lastN.current = req.n;
      if (req.target) {
        const r = boundsOf().radius;
        frame(new THREE.Vector3(...req.target), Math.max(4, r * 0.5), req.view ? VIEW_VECS[req.view] : undefined);
      } else {
        const { center, radius } = boundsOf(req.partId);
        frame(center, radius, req.view ? VIEW_VECS[req.view] : first ? VIEW_VECS.iso : undefined);
      }
      if (first && anim.current) anim.current.t = 0.999;
    } else if (autoFocus && doc.gen.status === "running" && !anim.current) {
      const { center, radius } = boundsOf();
      if (radius > lastRadius.current * 1.2 + 1) frame(center, radius);
    }
    const a = anim.current;
    if (a) {
      a.t = Math.min(1, a.t + Math.min(dt, 0.05) / 0.65);
      invalidate();
      const e = 1 - Math.pow(1 - a.t, 3);
      camera.position.lerpVectors(a.from, a.to, e);
      controls.target.lerpVectors(a.tFrom, a.tTo, e);
      controls.update();
      if (a.t >= 1) anim.current = null;
    }
  });
  return null;
}

// ------------------------------------------------------------------ scene
/** Bloom is the costly pass: only run it when something in the asset actually glows. */
function assetGlows(doc: ProjectDoc) {
  for (const part of doc.project.parts) {
    if (part.shapes?.some((s) => s.mat.emissive !== undefined)) return true;
    for (const v of part.grid.map.values()) if (MATERIALS[voxMat(v)]?.emissive) return true;
  }
  return false;
}

function ModeTone({ mode }: { mode: "pixel" | "lowpoly" | "normal" }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    gl.toneMapping = mode === "normal" ? THREE.ACESFilmicToneMapping : THREE.NeutralToneMapping;
    gl.toneMappingExposure = mode === "normal" ? 1.05 : 1;
    invalidate();
  }, [gl, mode]);
  return null;
}

function SceneContent({ doc, onDprChange }: { doc: ProjectDoc; onDprChange: (factor: number) => void }) {
  const tick = useDocs((s) => s.ticks[doc.id]);
  const invalidateFrame = useThree((s) => s.invalidate);
  useEffect(() => onShapeTextureReady(invalidateFrame), [invalidateFrame]);
  // the canvas draws on demand: every document change asks for a frame
  useEffect(() => {
    invalidate();
  }, [tick]);
  const revs = doc.project.parts.reduce((n, p) => n + p.rev, 0);
  const glows = useMemo(() => {
    void revs;
    return assetGlows(doc);
  }, [doc, revs]);
  const vp = useApp((s) => s.settings.viewport);
  const tool = useEditor((s) => s.tool);
  const showGrid = useEditor((s) => s.showGrid);
  const studio = studioOf(doc.project);
  const hasFx = studio === "visualz" || doc.project.animations.some((c) => c.events?.some((e) => e.kind === "effect"));
  const b = projectBounds(doc.project);
  const shadowSize = b ? Math.max(30, Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2], b.max[1] - b.min[1]) * 1.2) : 40;
  return (
    <>
      <ModeTone mode={modeOf(doc.project)} />
      <hemisphereLight args={["#ffffff", "#40404e", 1.0]} />
      <directionalLight
        position={[shadowSize * 0.9, shadowSize * 1.8, -shadowSize * 0.7]}
        intensity={1.8}
        castShadow={vp.shadows}
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-shadowSize}
        shadow-camera-right={shadowSize}
        shadow-camera-top={shadowSize}
        shadow-camera-bottom={-shadowSize}
        shadow-camera-near={1}
        shadow-camera-far={shadowSize * 6}
        shadow-bias={-0.0005}
        shadow-normalBias={0.05}
      />
      <directionalLight position={[-40, 25, 50]} intensity={0.4} color="#c4d4ff" />
      <Environment resolution={128} frames={1}>
        <Lightformer form="rect" intensity={1.6} position={[0, 12, -14]} scale={[30, 8, 1]} />
        <Lightformer form="rect" intensity={0.8} position={[-16, 6, 10]} rotation-y={Math.PI / 2} scale={[20, 6, 1]} color="#ffd9c4" />
        <Lightformer form="rect" intensity={0.6} position={[16, 6, 10]} rotation-y={-Math.PI / 2} scale={[20, 6, 1]} color="#c9dbff" />
        <Lightformer form="circle" intensity={2} position={[0, 30, 0]} rotation-x={Math.PI / 2} scale={10} />
      </Environment>

      <EditLayer doc={doc}>
        <ProjectNodes doc={doc} />
      </EditLayer>
      {vp.popEffect && studio === "model" && <FlashLayer doc={doc} />}
      {studio === "visualz" && <EffectPreview doc={doc} />}

      {vp.shadows && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.002, 0]} receiveShadow>
          <planeGeometry args={[800, 800]} />
          <shadowMaterial transparent opacity={0.4} />
        </mesh>
      )}
      {vp.grid && showGrid && (
        <Grid
          position={[0, -0.004, 0]}
          infiniteGrid
          cellSize={1}
          sectionSize={8}
          cellThickness={0.75}
          sectionThickness={1.25}
          cellColor="#2e2e36"
          sectionColor="#4a4a56"
          fadeDistance={tool === "orbit" ? 160 : 220}
          fadeStrength={1.4}
        />
      )}
      <OrbitControls
        makeDefault
        enableDamping
        dampingFactor={0.12}
        maxDistance={1500}
        minDistance={2}
        mouseButtons={{
          LEFT: tool === "orbit" || studio !== "model" ? THREE.MOUSE.ROTATE : (undefined as unknown as THREE.MOUSE),
          MIDDLE: THREE.MOUSE.DOLLY,
          RIGHT: tool === "orbit" || studio !== "model" ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE,
        }}
      />
      <CameraRig doc={doc} />
      <GizmoHelper alignment="bottom-right" margin={[60, 60]}>
        <GizmoViewport axisColors={["#ff5c6c", "#5ee08a", "#5ba8ff"]} labelColor="#ffffff" axisHeadScale={0.9} />
      </GizmoHelper>
      {vp.bloom && (glows || hasFx) && (
        <EffectComposer multisampling={2}>
          <Bloom intensity={0.85} luminanceThreshold={1.0} luminanceSmoothing={0.2} mipmapBlur />
          <ToneMapping mode={ToneMappingMode.NEUTRAL} />
        </EffectComposer>
      )}
      <PerformanceMonitor onDecline={() => onDprChange(0.8)} onIncline={() => onDprChange(1.15)} />
    </>
  );
}

export function Viewport({ doc }: { doc: ProjectDoc }) {
  const tool = useEditor((s) => s.tool);
  // starts sharp, drops resolution by itself when the machine cannot keep up
  const [dpr, setDpr] = useState(() => Math.min(window.devicePixelRatio || 1, 1.5));
  const changeDpr = (factor: number) => setDpr((d) => Math.max(0.75, Math.min(window.devicePixelRatio || 1, 1.5, d * factor)));
  return (
    <div
      className="absolute inset-0"
      style={{ cursor: tool === "orbit" ? "grab" : tool === "pick" ? "copy" : "crosshair", background: "radial-gradient(110% 85% at 50% 18%, #1d1d22 0%, #121215 52%, #0b0b0d 100%)" }}
    >
      <Canvas
        onPointerMissed={() => useEditor.getState().selectedShape && useEditor.getState().set({ selectedShape: null })}
        shadows
        frameloop="demand"
        dpr={dpr}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance", preserveDrawingBuffer: false }}
        camera={{ position: [30, 24, -36], fov: 38, near: 0.1, far: 5000 }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.NeutralToneMapping;
          gl.toneMappingExposure = 1.0;
        }}
      >
        <SceneContent doc={doc} onDprChange={changeDpr} />
      </Canvas>
    </div>
  );
}
