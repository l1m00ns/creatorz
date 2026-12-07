type Schema = Record<string, unknown>;

/** Validate the JSON Schema subset used by Creatorz before any scene mutation. */
export function validateArguments(schema: Schema, value: unknown): void {
  let remaining = 100_000;
  const visit = (rule: Schema, input: unknown, path: string, depth: number): void => {
    if (--remaining < 0 || depth > 48) throw new Error("Tool arguments exceed the validation limit");
    if (Array.isArray(rule.anyOf)) {
      for (const option of rule.anyOf) {
        try { visit(option as Schema, input, path, depth + 1); return; } catch { /* try next declared variant */ }
      }
      throw new Error(`${path} does not match any allowed type`);
    }
    if (Array.isArray(rule.enum) && !rule.enum.includes(input)) throw new Error(`${path} must be one of: ${rule.enum.join(", ")}`);
    const fail = (expected: string): never => { throw new Error(`${path} must be ${expected}`); };
    switch (rule.type) {
      case "null": if (input !== null) fail("null"); break;
      case "boolean": if (typeof input !== "boolean") fail("a boolean"); break;
      case "string": {
        if (typeof input !== "string") fail("a string");
        const text = input as string;
        if (text.length > 100_000 || (typeof rule.maxLength === "number" && text.length > rule.maxLength)) fail(`at most ${rule.maxLength ?? 100_000} characters`);
        break;
      }
      case "integer":
      case "number": {
        if (typeof input !== "number" || !Number.isFinite(input) || (rule.type === "integer" && !Number.isInteger(input))) fail(`a finite ${rule.type}`);
        const number = input as number;
        if (typeof rule.minimum === "number" && number < rule.minimum) fail(`at least ${rule.minimum}`);
        if (typeof rule.maximum === "number" && number > rule.maximum) fail(`at most ${rule.maximum}`);
        break;
      }
      case "array": {
        if (!Array.isArray(input)) fail("an array");
        const items = input as unknown[];
        if (typeof rule.minItems === "number" && items.length < rule.minItems) fail(`an array with at least ${rule.minItems} items`);
        if (items.length > 100_000 || (typeof rule.maxItems === "number" && items.length > rule.maxItems)) fail(`an array with at most ${rule.maxItems ?? 100_000} items`);
        if (rule.items) for (let i = 0; i < items.length; i++) visit(rule.items as Schema, items[i], `${path}[${i}]`, depth + 1);
        break;
      }
      case "object": {
        if (input === null || typeof input !== "object" || Array.isArray(input)) fail("an object");
        const fields = input as Record<string, unknown>;
        const properties = (rule.properties ?? {}) as Record<string, Schema>;
        for (const key of (rule.required ?? []) as string[]) if (!Object.hasOwn(fields, key)) throw new Error(`${path}.${key} is required`);
        for (const [key, child] of Object.entries(fields)) {
          if (["__proto__", "prototype", "constructor"].includes(key)) throw new Error(`${path}.${key} is not allowed`);
          if (Object.hasOwn(properties, key)) visit(properties[key], child, `${path}.${key}`, depth + 1);
          else if (rule.additionalProperties === false) throw new Error(`${path}.${key} is not a recognized argument`);
          else if (rule.additionalProperties && typeof rule.additionalProperties === "object") visit(rule.additionalProperties as Schema, child, `${path}.${key}`, depth + 1);
        }
        break;
      }
    }
  };
  visit(schema, value, "arguments", 0);
}
