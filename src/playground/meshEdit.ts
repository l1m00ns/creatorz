import { toast } from "sonner";
import type { MeshShape, ShapeKind, Vec3 } from "../core/types";
import { modeOf, partBounds, uid } from "../core/project";
import { normalizeShape } from "../core/mesh";
import { useEditor } from "../store/editor";
import type { ProjectDoc } from "../store/doc";

/** Manual editing of mesh shapes (Low Poly / Normal modes). */

const DEFAULTS: Record<string, Partial<MeshShape>> = {
  box: { size: [2, 2, 2] },
  sphere: { radius: 1 },
  cylinder: { radiusTop: 1, radiusBottom: 1, height: 2 },
  cone: { radius: 1, height: 2 },
  capsule: { radius: 0.6, length: 1.2 },
  torus: { radius: 1.2, tube: 0.35 },
  wedge: { size: [2, 2, 2] },
  pyramid: { size: [2, 2, 2] },
};

export const PRIMITIVES: { kind: ShapeKind; label: string }[] = [
  { kind: "box", label: "Box" },
  { kind: "sphere", label: "Sphere" },
  { kind: "cylinder", label: "Cylinder" },
  { kind: "cone", label: "Cone" },
  { kind: "capsule", label: "Capsule" },
  { kind: "torus", label: "Torus" },
  { kind: "wedge", label: "Wedge" },
  { kind: "pyramid", label: "Pyramid" },
];

export function selectedShape(doc: ProjectDoc) {
  const sel = useEditor.getState().selectedShape;
  if (!sel) return null;
  const part = doc.project.parts.find((p) => p.id === sel.partId);
  const shape = part?.shapes?.find((s) => s.id === sel.shapeId);
  return part && shape ? { part, shape } : null;
}

export function addPrimitive(doc: ProjectDoc, kind: ShapeKind) {
  const part = doc.activePart ?? doc.addPart("Main");
  if (part.locked) return void toast.warning(`"${part.name}" is locked`);
  const sel = selectedShape(doc);
  const b = partBounds(part);
  const position: Vec3 = sel ? [sel.shape.position[0] + 1.5, sel.shape.position[1], sel.shape.position[2]] : b ? [0, b.max[1] + 2, 0] : [0, 1, 0];
  const shape = normalizeShape({ kind, ...DEFAULTS[kind], position, mat: { color: useEditor.getState().color } }, modeOf(doc.project));
  doc.transact(`Add ${kind}`, () => {
    doc.markStruct();
    part.shapes = [...(part.shapes ?? []), shape];
    part.rev++;
  });
  useEditor.getState().set({ selectedShape: { partId: part.id, shapeId: shape.id }, tool: "move" });
}

export function duplicateSelected(doc: ProjectDoc) {
  const sel = selectedShape(doc);
  if (!sel) return void toast("Select a shape first");
  const copy: MeshShape = { ...structuredClone(sel.shape), id: uid("s_"), position: [sel.shape.position[0] + 1, sel.shape.position[1], sel.shape.position[2]] };
  doc.transact("Duplicate shape", () => {
    doc.markStruct();
    sel.part.shapes = [...(sel.part.shapes ?? []), copy];
    sel.part.rev++;
  });
  useEditor.getState().set({ selectedShape: { partId: sel.part.id, shapeId: copy.id } });
}

export function deleteSelected(doc: ProjectDoc) {
  const sel = selectedShape(doc);
  if (!sel) return;
  if (sel.part.locked) return void toast.warning(`"${sel.part.name}" is locked`);
  doc.transact("Delete shape", () => {
    doc.markStruct();
    sel.part.shapes = (sel.part.shapes ?? []).filter((s) => s !== sel.shape);
    sel.part.rev++;
  });
  useEditor.getState().set({ selectedShape: null });
}
