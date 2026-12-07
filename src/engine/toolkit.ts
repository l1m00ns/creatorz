import type { Schema } from "./tools";
import type { ProjectDoc } from "../store/doc";
import type { Part, Vec3 } from "../core/types";

/** Schema helpers shared by the studio tool modules. */
export const num = (description: string, extra: Schema = {}): Schema => ({ type: "number", description, ...extra });
export const int = (description: string, extra: Schema = {}): Schema => ({ type: "integer", description, ...extra });
export const str = (description: string, extra: Schema = {}): Schema => ({ type: "string", description, ...extra });
export const bool = (description: string): Schema => ({ type: "boolean", description });
export const en = (values: readonly string[], description: string): Schema => ({ type: "string", enum: [...values], description });
export const vec3 = (description: string): Schema => ({ type: "array", items: { type: "number" }, minItems: 3, maxItems: 3, description });
export const arr = (items: Schema, description: string, extra: Schema = {}): Schema => ({ type: "array", items, description, ...extra });
export const obj = (properties: Record<string, Schema>, required: string[] = [], description?: string): Schema => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
  ...(description ? { description } : {}),
});
/** Free-form object (a curve is a number or a list of [t, value] pairs). */
export const anyValue = (description: string): Schema => ({ description });

export function needPart(doc: ProjectDoc, ref: unknown): Part {
  const p = doc.part(String(ref));
  if (!p) throw new Error(`Part "${ref}" not found. Existing: ${doc.project.parts.map((x) => x.name).join(", ") || "none"}`);
  return p;
}

export function vec(v: unknown, what = "value"): Vec3 {
  if (!Array.isArray(v) || v.length !== 3 || v.some((n) => typeof n !== "number" || !Number.isFinite(n))) throw new Error(`${what} must be [x, y, z]`);
  return [v[0], v[1], v[2]];
}
