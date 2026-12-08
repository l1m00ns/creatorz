import type { ToolDef } from "./tools";
import { useDesignz, CANVAS } from "../store/designz";
import { designzLua } from "./designzExport";
import { bool, en, num, obj, str } from "./toolkit";

const describe = () =>
  useDesignz
    .getState()
    .nodes.map((n) => `${n.id} · ${n.type} "${n.name}" at ${n.x},${n.y} ${n.w}×${n.h}${n.text ? ` text=${JSON.stringify(n.text)}` : ""}${n.visible ? "" : " (hidden)"}`)
    .join("\n");

export const DESIGNZ_TOOLS: ToolDef[] = [
  {
    name: "designz_list",
    title: "Read the design",
    category: "design",
    mutates: false,
    description:
      "List every layer of the Designz artboard (id, type, name, position, size, text, visibility). Call it before changing a design and after a batch of edits. Artboard is 1280×720.",
    schema: obj({}),
    run: () => `Designz artboard ${CANVAS.w}×${CANVAS.h}\n${describe() || "(empty)"}`,
  },
  {
    name: "designz_add",
    title: "Add design layer",
    category: "design",
    mutates: true,
    description:
      "Add one layer to the Designz artboard: panel, rect, text, button or circle. Coordinates are pixels from the top-left, the artboard is 1280×720. Fill is a hex colour (#rrggbb); use #00000000 for no background. Returns the new layer id.",
    schema: obj(
      {
        type: en(["panel", "rect", "text", "button", "circle"], "Layer type"),
        name: str("Layer name, shown in the layers panel"),
        x: num("Left, px (default 80)"),
        y: num("Top, px (default 80)"),
        w: num("Width, px"),
        h: num("Height, px"),
        fill: str("Hex fill, #rrggbb or #rrggbbaa"),
        radius: num("Corner radius in px"),
        text: str("Text for a text or button layer"),
        fontSize: num("Font size in px"),
        color: str("Text colour, hex"),
        align: en(["left", "center", "right"], "Text alignment"),
        stroke: str("Border colour, hex"),
        strokeWidth: num("Border width in px"),
      },
      ["type"],
    ),
    run: (a) => {
      const store = useDesignz.getState();
      const before = new Set(store.nodes.map((n) => n.id));
      store.add(a.type);
      const node = useDesignz.getState().nodes.find((n) => !before.has(n.id));
      if (!node) return "Could not add the layer";
      const patch: Record<string, unknown> = {};
      for (const k of ["name", "x", "y", "w", "h", "fill", "radius", "text", "fontSize", "color", "align", "stroke", "strokeWidth"] as const) {
        if (a[k] !== undefined) patch[k] = a[k];
      }
      if (a.type === "text" && a.fill === undefined) patch.fill = "#00000000";
      store.update(node.id, patch);
      return `Added ${node.id} (${a.type}).\n${describe()}`;
    },
    summarize: (a) => `${a.type} ${a.name ?? ""}`.trim(),
  },
  {
    name: "designz_update",
    title: "Edit design layer",
    category: "design",
    mutates: true,
    description:
      "Change one layer of the Designz artboard by id: any of name, x, y, w, h, fill, radius, opacity, visible, text, fontSize, fontWeight, color, align, stroke, strokeWidth.",
    schema: obj(
      {
        id: str("Layer id from designz_list"),
        name: str("New name"),
        x: num("Left, px"),
        y: num("Top, px"),
        w: num("Width, px"),
        h: num("Height, px"),
        fill: str("Hex fill"),
        radius: num("Corner radius"),
        opacity: num("0..1"),
        visible: bool("Visibility"),
        text: str("Text"),
        fontSize: num("Font size"),
        fontWeight: en(["regular", "medium", "bold"], "Weight"),
        color: str("Text colour"),
        align: en(["left", "center", "right"], "Alignment"),
        stroke: str("Border colour"),
        strokeWidth: num("Border width"),
      },
      ["id"],
    ),
    run: (a) => {
      const node = useDesignz.getState().nodes.find((n) => n.id === a.id);
      if (!node) return `No layer ${a.id}. Call designz_list for the ids.`;
      const patch: Record<string, unknown> = {};
      for (const k of ["name", "x", "y", "w", "h", "fill", "radius", "opacity", "text", "fontSize", "fontWeight", "color", "align", "stroke", "strokeWidth"] as const) {
        if (a[k] !== undefined) patch[k] = a[k];
      }
      if (a.visible !== undefined) patch.visible = a.visible;
      useDesignz.getState().update(a.id, patch);
      return `Updated ${a.id}.\n${describe()}`;
    },
    summarize: (a) => a.id,
  },
  {
    name: "designz_export",
    title: "Export design as Luau",
    category: "design",
    mutates: false,
    description:
      "Return the current Designz artboard as a complete Roblox LocalScript that builds a ScreenGui (UICorner, UIStroke, fonts, colours, positions). Use it to move a design into Studio, then refine with CreatorzUI.",
    schema: obj({}),
    run: () => designzLua(useDesignz.getState().nodes),
  },
];
