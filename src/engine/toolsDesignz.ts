import type { ToolDef } from "./tools";
import { useDesignz, CANVAS, type DesignNode } from "../store/designz";
import { designzLua } from "./designzExport";
import { BLOCKS, DESIGN_FONTS, ICON_NAMES } from "../data/designz";
import { bool, en, num, obj, str } from "./toolkit";

const fx = (n: DesignNode) =>
  [
    n.fill2 ? `gradient ${n.fill}→${n.fill2} @${n.angle ?? 160}°` : "",
    n.shadow ? `shadow ${n.shadow.x},${n.shadow.y} blur ${n.shadow.blur}` : "",
    n.glow ? `glow ${n.glow.color} ${n.glow.blur}` : "",
    (n.blur ?? 0) > 0 ? `blur ${n.blur}` : "",
    n.rotate ? `rotate ${n.rotate}°` : "",
  ]
    .filter(Boolean)
    .join(" · ");

const describe = () =>
  useDesignz
    .getState()
    .nodes.map((n) => {
      const bits = [`${n.id} · ${n.kind} "${n.name}" at ${n.x},${n.y} ${n.w}×${n.h}`];
      if (n.kind === "text" || n.kind === "button") bits.push(`text=${JSON.stringify(n.text ?? "")} ${n.fontSize ?? 20}px ${n.fontFamily ?? "Inter"} ${n.fontWeight ?? "medium"}`);
      if (n.kind === "icon") bits.push(`icon=${n.icon}`);
      bits.push(`fill=${n.fill}${n.fill2 ? `/${n.fill2}` : ""} r=${n.radius} α=${n.opacity}`);
      const extra = fx(n);
      if (extra) bits.push(extra);
      if (!n.visible) bits.push("(hidden)");
      if (n.locked) bits.push("(locked)");
      return bits.join(" ");
    })
    .join("\n");

const SHADOW = {
  type: "object",
  description: "Drop shadow",
  properties: {
    x: num("Offset X"),
    y: num("Offset Y"),
    blur: num("Blur radius"),
    spread: num("Spread"),
    color: str("Hex colour with alpha, #rrggbbaa"),
  },
  additionalProperties: false,
};

const GLOW = {
  type: "object",
  description: "Outer glow",
  properties: { color: str("Hex colour"), blur: num("Glow radius") },
  additionalProperties: false,
};

const PROP_NAMES = [
  "name", "x", "y", "w", "h", "fill", "fill2", "angle", "radius", "opacity", "text", "fontSize", "fontFamily",
  "fontWeight", "italic", "letterSpacing", "lineHeight", "color", "align", "stroke", "strokeWidth", "icon", "rotate", "blur",
] as const;

function patchOf(a: Record<string, unknown>) {
  const patch: Record<string, unknown> = {};
  for (const k of PROP_NAMES) if (a[k] !== undefined) patch[k] = a[k];
  if (a.visible !== undefined) patch.visible = a.visible;
  if (a.locked !== undefined) patch.locked = a.locked;
  if (a.shadow !== undefined) patch.shadow = a.shadow;
  if (a.glow !== undefined) patch.glow = a.glow;
  return patch;
}

export const DESIGNZ_TOOLS: ToolDef[] = [
  {
    name: "designz_list",
    title: "Read the design",
    category: "design",
    mutates: false,
    description:
      "List every layer of the Designz artboard (id, kind, position, size, text, gradient, effects, visibility). Call it before changing a design and after a batch of edits. The artboard is 1280×720 at 1× (16:9, Roblox screen safe).",
    schema: obj({}),
    run: () => `Designz artboard ${CANVAS.w}×${CANVAS.h}\nLayers: ${useDesignz.getState().nodes.length}\nSelection: ${useDesignz.getState().selected.join(", ") || "(none)"}\n${describe() || "(empty)"}`,
  },
  {
    name: "designz_add",
    title: "Add design layer",
    category: "design",
    mutates: true,
    description:
      "Add one layer to the Designz artboard: panel, rect, circle, text, button, icon (Lucide by name) or line. Coordinates are pixels from the top-left of a 1280×720 artboard. Shapes take a hex fill (#rrggbb, #00000000 for none), an optional second stop with fill2 + angle for a gradient, a radius, a stroke, a shadow, a glow or a blur. Text takes text, fontSize, fontFamily (see designz_fonts), fontWeight, letterSpacing, lineHeight, align and color. Returns the new layer id.",
    schema: obj(
      {
        kind: en(["panel", "rect", "circle", "text", "button", "icon", "line"], "Layer kind"),
        name: str("Layer name, shown in the layers panel"),
        x: num("Left, px (default 80)"),
        y: num("Top, px (default 80)"),
        w: num("Width, px"),
        h: num("Height, px"),
        fill: str("Hex fill, #rrggbb or #rrggbbaa"),
        fill2: str("Second gradient stop, hex"),
        angle: num("Gradient angle in degrees (default 160)"),
        radius: num("Corner radius in px"),
        opacity: num("0..1"),
        text: str("Text for a text or button layer"),
        fontSize: num("Font size in px"),
        fontFamily: str("Font name from designz_fonts, e.g. Inter, Bebas Neue"),
        fontWeight: en(["regular", "medium", "bold"], "Weight"),
        italic: bool("Italic"),
        letterSpacing: num("Tracking in px"),
        lineHeight: num("Line height multiplier"),
        color: str("Text colour, hex"),
        align: en(["left", "center", "right"], "Text alignment"),
        stroke: str("Border colour, hex"),
        strokeWidth: num("Border width in px"),
        icon: str("Lucide icon name, for kind icon (e.g. Coins, Sword, Sparkles)"),
        rotate: num("Rotation in degrees"),
        blur: num("Blur radius in px"),
        shadow: SHADOW,
        glow: GLOW,
      },
      ["kind"],
    ),
    run: (a) => {
      const store = useDesignz.getState();
      const before = new Set(store.nodes.map((n) => n.id));
      store.add(a.kind);
      const node = useDesignz.getState().nodes.find((n) => !before.has(n.id));
      if (!node) return "Could not add the layer";
      useDesignz.getState().update(node.id, patchOf(a));
      return `Added ${node.id} (${a.kind}).\n${describe()}`;
    },
    summarize: (a) => `${a.kind} ${a.name ?? ""}`.trim(),
  },
  {
    name: "designz_update",
    title: "Edit design layers",
    category: "design",
    mutates: true,
    description:
      "Change one or more layers of the Designz artboard by id: position, size, fill (or gradient with fill2 + angle), radius, opacity, visibility, lock, rotation, blur, shadow, glow, text, font, alignment, stroke. Pass ids to style several layers in one call.",
    schema: obj(
      {
        id: str("Layer id from designz_list (one layer)"),
        ids: { type: "array", items: { type: "string" }, description: "Several layer ids, to apply the same change" },
        name: str("New name"),
        x: num("Left, px"),
        y: num("Top, px"),
        w: num("Width, px"),
        h: num("Height, px"),
        fill: str("Hex fill"),
        fill2: str("Second gradient stop"),
        angle: num("Gradient angle"),
        radius: num("Corner radius"),
        opacity: num("0..1"),
        visible: bool("Visibility"),
        locked: bool("Lock"),
        rotate: num("Rotation in degrees"),
        blur: num("Blur radius"),
        shadow: SHADOW,
        glow: GLOW,
        text: str("Text"),
        fontSize: num("Font size"),
        fontFamily: str("Font name from designz_fonts"),
        fontWeight: en(["regular", "medium", "bold"], "Weight"),
        italic: bool("Italic"),
        letterSpacing: num("Tracking in px"),
        lineHeight: num("Line height"),
        color: str("Text colour"),
        align: en(["left", "center", "right"], "Alignment"),
        stroke: str("Border colour"),
        strokeWidth: num("Border width"),
      },
      [],
    ),
    run: (a) => {
      const store = useDesignz.getState();
      const ids: string[] = a.ids?.length ? a.ids : a.id ? [a.id] : store.selected;
      if (!ids.length) return "No layer: pass an id, ids, or select a layer first. Call designz_list for the ids.";
      const missing = ids.filter((id) => !store.nodes.some((n) => n.id === id));
      if (missing.length) return `No layer ${missing.join(", ")}. Call designz_list for the ids.`;
      useDesignz.getState().updateMany(ids, patchOf(a));
      return `Updated ${ids.join(", ")}.\n${describe()}`;
    },
    summarize: (a) => a.id ?? `${a.ids?.length ?? 0} layers`,
  },
  {
    name: "designz_block",
    title: "Insert interface block",
    category: "design",
    mutates: true,
    description:
      "Insert a ready-made interface block, centred: HUD, menus, shop, social, system and form blocks (stat card, health bar, boss bar, quest card, hotbar, minimap, main menu, pause menu, settings, dialogue, shop item, shop window, currency bar, leaderboard, chat, player card, toast, loading, death screen, inventory, battle pass, tab bar, toggle, text field, notification, key hint, damage number, team card, crate, stream overlay). Call it without id to list the blocks. Every layer of the block is editable afterwards.",
    schema: obj({ id: str("Block id (omit to list every block)"), x: num("Left, px (default: centred)"), y: num("Top, px (default: centred)") }),
    run: (a) => {
      if (!a.id) return BLOCKS.map((b) => `${b.id} · ${b.name} (${b.category}, ${b.w}×${b.h})`).join("\n");
      const block = BLOCKS.find((b) => b.id === a.id || b.name.toLowerCase() === String(a.id).toLowerCase());
      if (!block) return `No block "${a.id}". Blocks:\n${BLOCKS.map((b) => b.id).join(", ")}`;
      useDesignz.getState().addBlock(block.id, a.x !== undefined && a.y !== undefined ? { x: a.x, y: a.y } : undefined);
      return `Inserted ${block.name} (${block.w}×${block.h}).\n${describe()}`;
    },
    summarize: (a) => a.id ?? "list blocks",
  },
  {
    name: "designz_fonts",
    title: "Search design fonts",
    category: "design",
    mutates: false,
    description:
      "Search the bundled font library (UI, display, mono, serif, script and pixel faces) by name or category. Each result gives the name to pass as fontFamily and the Roblox Font it exports to.",
    schema: obj({ q: str("Part of the name, or a category: UI, Display, Mono, Serif, Script, Pixel") }),
    run: (a) => {
      const s = String(a.q ?? "").trim().toLowerCase();
      const list = DESIGN_FONTS.filter(
        (f) => !s || f.name.toLowerCase().includes(s) || f.category.toLowerCase() === s || f.category.toLowerCase() === s.replace(/s$/, ""),
      );
      return list.map((f) => `${f.name} · ${f.category} · Roblox ${f.roblox}`).join("\n") || "No font matches.";
    },
    summarize: (a) => a.q ?? "all",
  },
  {
    name: "designz_icons",
    title: "Find Lucide icons",
    category: "design",
    mutates: false,
    description:
      "Search the bundled Lucide icon library by name (1,600+ icons). Use the exact name in a designz_add or designz_update call with kind icon and icon: <Name>. Pass add: true to place the first match on the artboard.",
    schema: obj({ q: str("Part of the icon name, e.g. sword, coin, arrow"), add: bool("Place the first match on the artboard") }, ["q"]),
    run: (a) => {
      const s = String(a.q ?? "").toLowerCase();
      const hits = ICON_NAMES.filter((n) => n.toLowerCase().includes(s));
      if (!hits.length) return `No icon matches "${a.q}".`;
      if (a.add) {
        useDesignz.getState().add("icon", { icon: hits[0], name: hits[0], stroke: "#ffffff" });
        return `Added icon ${hits[0]}.`;
      }
      return `${hits.length} matches: ${hits.slice(0, 80).join(", ")}${hits.length > 80 ? ` … (${hits.length - 80} more)` : ""}`;
    },
    summarize: (a) => a.q,
  },
  {
    name: "designz_align",
    title: "Align and distribute",
    category: "design",
    mutates: true,
    description:
      "Align the selected layers (at least two) to their shared bounds, or distribute three or more evenly. modes: left, hcenter, right, top, vcenter, bottom; distribute: h or v.",
    schema: obj({ mode: en(["left", "hcenter", "right", "top", "vcenter", "bottom"], "Alignment"), distribute: en(["h", "v"], "Even spacing along an axis") }),
    run: (a) => {
      const store = useDesignz.getState();
      if (store.selected.length < 2) return "Select at least two layers first (designz_list, then designz_select).";
      if (a.distribute) store.distribute(a.distribute);
      else if (a.mode) store.align(a.mode);
      else return "Pass mode or distribute.";
      return `Arranged ${useDesignz.getState().selected.length} layers.\n${describe()}`;
    },
    summarize: (a) => a.mode ?? `distribute ${a.distribute}`,
  },
  {
    name: "designz_select",
    title: "Select design layers",
    category: "design",
    mutates: false,
    description: "Select layers by id (or every layer with all: true) so a later designz_update or designz_align acts on them.",
    schema: obj({ ids: { type: "array", items: { type: "string" }, description: "Layer ids" }, all: bool("Select every layer") }),
    run: (a) => {
      const store = useDesignz.getState();
      if (a.all) store.selectAll();
      else store.select(a.ids ?? []);
      return `Selected: ${useDesignz.getState().selected.join(", ") || "(none)"}`;
    },
    summarize: (a) => (a.all ? "all" : `${a.ids?.length ?? 0} layers`),
  },
  {
    name: "designz_export",
    title: "Export design as Luau",
    category: "design",
    mutates: false,
    description:
      "Return the current Designz artboard as a complete Roblox LocalScript that builds a ScreenGui: frames, UIGradients, UICorners, UIStrokes, text with the closest Roblox Font, shadows and glows as frames, and icon placeholders named after their Lucide icon. Use it to move a design into Studio, then refine with CreatorzUI.",
    schema: obj({}),
    run: () => designzLua(useDesignz.getState().nodes),
  },
];
