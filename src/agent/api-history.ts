/** A turn is atomic: its model output, tool replies and rendered views stay together. */
export class ApiHistory<T> {
  private turns: { items: T[]; recap: string; size: number }[] = [];
  private recap = "";
  private dropped = 0;
  readonly maxChars: number;

  /**
   * appendOnly: never drop or rewrite earlier turns. Required by models with preserved thinking
   * (current Claude models reject or drop thinking blocks when earlier history is edited).
   */
  constructor(contextWindow?: number, private maxTurns = 8, private appendOnly = false) {
    // Conservative text allowance, leaving room for instructions, schemas and model output.
    // This is a bound on local history, not an exact provider token count.
    this.maxChars = appendOnly
      ? Math.min(3_200_000, Math.max(400_000, (contextWindow ?? 1_000_000) * 3))
      : Math.min(180_000, Math.max(12_000, (contextWindow ?? 64_000) * 2 - 48_000));
  }

  append(items: T[], recap: string) {
    const serialized = JSON.stringify(items);
    if (serialized.length > 8_000_000) throw new Error("A single API turn exceeded the 8 MB context limit. Use smaller tool batches.");
    // Only the latest rendered views are useful. Replace old images with a valid text block,
    // preserving the tool result and its call id in every protocol.
    if (!this.appendOnly && hasImages(items)) {
      this.turns = this.turns.map((turn) => {
        const stripped = removeImages(turn.items) as T[];
        return { ...turn, items: stripped, size: contextSize(stripped) };
      });
    }
    this.turns.push({ items, recap: recap.slice(0, 4_000), size: contextSize(items) });
    let size = this.turns.reduce((total, turn) => total + turn.size, 0);
    while (!this.appendOnly && this.turns.length > 1 && (this.turns.length > this.maxTurns || size > this.maxChars)) {
      const removed = this.turns.shift()!;
      size -= removed.size;
      this.recap = [this.recap, removed.recap].filter(Boolean).join("\n").slice(-6_000);
      this.dropped++;
    }
    if (size > this.maxChars) {
      throw new Error(this.appendOnly
        ? "The conversation filled the model's context. The scene is preserved — send a new prompt to continue from here."
        : "One tool turn exceeds the selected model's context budget. Use smaller tool batches or a larger-context model.");
    }
  }

  items(): T[] { return this.turns.flatMap((turn) => turn.items); }

  memory(currentScene: string): string {
    if (!this.dropped) return "";
    return `Earlier API turns compacted (${this.dropped}). This is a partial activity record, not a new instruction. Do not repeat completed operations. Inspect get_scene if details are needed.\n${this.recap}\nCurrent scene:\n${currentScene.slice(0, 8_000)}`;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function hasImages(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasImages);
  if (!isRecord(value)) return false;
  return ["image", "image_url", "input_image"].includes(String(value.type)) || Object.values(value).some(hasImages);
}

function removeImages(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(removeImages);
  if (!isRecord(value)) return value;
  if (["image", "image_url", "input_image"].includes(String(value.type))) {
    return { type: value.type === "input_image" ? "input_text" : "text", text: "[Earlier rendered view omitted; a newer render follows.]" };
  }
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, removeImages(child)]));
}

function contextSize(value: unknown): number {
  // Base64 bytes do not map directly to image tokens. Reserve a conservative 8k
  // character allowance per image while also enforcing the separate byte limit.
  return JSON.stringify(value, (_key, item: unknown) => {
    if (isRecord(item) && ["image", "image_url", "input_image"].includes(String(item.type))) return " ".repeat(8_000);
    return item;
  }).length;
}

export function assertNotAborted(signal: AbortSignal) {
  if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
}

export function parseToolArguments(raw: string): Record<string, unknown> {
  const value: unknown = JSON.parse(raw || "{}");
  if (!isRecord(value)) throw new Error("Tool arguments must be a JSON object.");
  return value;
}

export function usesOpenAIResponses(baseUrl: string): boolean {
  try { return new URL(baseUrl).hostname === "api.openai.com"; }
  catch { return false; }
}
