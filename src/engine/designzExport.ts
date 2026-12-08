import type { DesignNode } from "../store/designz";
import { CANVAS } from "../store/designz";

function parseHex(hex: string): { r: number; g: number; b: number; a: number } {
  const h = hex.replace("#", "").trim();
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.padEnd(6, "0").slice(0, 8);
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  const a = full.length >= 8 ? (parseInt(full.slice(6, 8), 16) || 0) / 255 : 1;
  return { r, g, b, a };
}

const num = (n: number) => String(Math.round(n * 100) / 100);
const luaStr = (s: string) => JSON.stringify(s);

/** A complete LocalScript that rebuilds the artboard as a ScreenGui. */
export function designzLua(nodes: DesignNode[]): string {
  const visible = nodes.filter((n) => n.visible);
  const out: string[] = [
    "-- Creatorz · Designz export",
    `-- Artboard ${CANVAS.w}×${CANVAS.h} · ${visible.length} layers`,
    "-- Drop this LocalScript into StarterPlayerScripts (or a LocalScript under StarterGui).",
    'local Players = game:GetService("Players")',
    "local player = Players.LocalPlayer",
    "",
    'local gui = Instance.new("ScreenGui")',
    'gui.Name = "CreatorzDesign"',
    "gui.ResetOnSpawn = false",
    "gui.IgnoreGuiInset = true",
    "gui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling",
    'gui.Parent = player:WaitForChild("PlayerGui")',
    "",
    "local function corner(inst, radius)",
    '  local c = Instance.new("UICorner")',
    "  c.CornerRadius = UDim.new(0, radius)",
    "  c.Parent = inst",
    "  return c",
    "end",
    "",
    "local function stroke(inst, color, thickness)",
    '  local s = Instance.new("UIStroke")',
    "  s.Color = color",
    "  s.Thickness = thickness",
    "  s.ApplyStrokeMode = Enum.ApplyStrokeMode.Border",
    "  s.Parent = inst",
    "  return s",
    "end",
    "",
  ];

  for (const n of visible) {
    const fill = parseHex(n.fill);
    const textColor = parseHex(n.color ?? "#ffffff");
    const strokeColor = parseHex(n.stroke ?? "#ffffff");
    const cls = n.type === "button" ? "TextButton" : n.type === "text" ? "TextLabel" : "Frame";
    const varName = `n_${n.id.replace(/[^a-zA-Z0-9_]/g, "_")}`;
    out.push(`-- ${n.name} (${n.type})`);
    out.push(`local ${varName} = Instance.new("${cls}")`);
    out.push(`${varName}.Name = ${luaStr(n.name)}`);
    out.push(`${varName}.Position = UDim2.fromOffset(${num(n.x)}, ${num(n.y)})`);
    out.push(`${varName}.Size = UDim2.fromOffset(${num(n.w)}, ${num(n.h)})`);
    out.push(`${varName}.BackgroundColor3 = Color3.fromRGB(${fill.r}, ${fill.g}, ${fill.b})`);
    out.push(`${varName}.BackgroundTransparency = ${fill.a === 0 ? "1" : num(1 - fill.a * n.opacity)}`);
    out.push(`${varName}.BorderSizePixel = 0`);
    out.push(`${varName}.ClipsDescendants = true`);
    if (n.type === "text" || n.type === "button") {
      out.push(`${varName}.Text = ${luaStr(n.text ?? "")}`);
      out.push(`${varName}.TextColor3 = Color3.fromRGB(${textColor.r}, ${textColor.g}, ${textColor.b})`);
      out.push(`${varName}.TextTransparency = ${num(1 - n.opacity)}`);
      out.push(`${varName}.Font = Enum.Font.${n.fontWeight === "bold" ? "GothamBold" : n.fontWeight === "medium" ? "GothamMedium" : "Gotham"}`);
      out.push(`${varName}.TextSize = ${num(n.fontSize ?? 20)}`);
      out.push(`${varName}.TextXAlignment = Enum.TextXAlignment.${n.align === "left" ? "Left" : n.align === "right" ? "Right" : "Center"}`);
      out.push(`${varName}.TextYAlignment = Enum.TextYAlignment.Center`);
      if (n.type === "button") {
        out.push(`${varName}.AutoButtonColor = true`);
        out.push(`${varName}.TextWrapped = true`);
      }
    }
    out.push(`${varName}.Parent = gui`);
    const radius = n.type === "circle" ? 1 : n.radius;
    if (n.type === "circle") out.push(`local ${varName}_c = Instance.new("UICorner")`, `${varName}_c.CornerRadius = UDim.new(1, 0)`, `${varName}_c.Parent = ${varName}`);
    else if (radius > 0) out.push(`corner(${varName}, ${num(radius)})`);
    if (n.stroke && n.strokeWidth && strokeColor.a > 0) out.push(`stroke(${varName}, Color3.fromRGB(${strokeColor.r}, ${strokeColor.g}, ${strokeColor.b}), ${num(n.strokeWidth)})`);
    out.push("");
  }
  out.push("return gui");
  return out.join("\n");
}

export function designzJson(nodes: DesignNode[]): string {
  return JSON.stringify({ app: "Creatorz", tool: "Designz", artboard: CANVAS, exportedAt: new Date().toISOString(), nodes }, null, 2);
}

export function designzSvg(nodes: DesignNode[]): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const el = nodes
    .filter((n) => n.visible)
    .map((n) => {
      const common = `opacity="${n.opacity}"`;
      if (n.type === "text" || n.type === "button") {
        const anchor = n.align === "left" ? "start" : n.align === "right" ? "end" : "middle";
        const tx = n.align === "left" ? n.x : n.align === "right" ? n.x + n.w : n.x + n.w / 2;
        const fill = n.type === "button" ? n.fill : "none";
        return `<g ${common}><rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${n.radius}" fill="${fill}"/><text x="${tx}" y="${n.y + n.h / 2}" fill="${n.color ?? "#fff"}" font-family="Segoe UI, sans-serif" font-size="${n.fontSize ?? 20}" font-weight="${n.fontWeight === "bold" ? 700 : 500}" text-anchor="${anchor}" dominant-baseline="middle">${esc(n.text ?? "")}</text></g>`;
      }
      return `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${n.type === "circle" ? Math.min(n.w, n.h) / 2 : n.radius}" fill="${n.fill}" ${common} ${n.stroke ? `stroke="${n.stroke}" stroke-width="${n.strokeWidth ?? 1}"` : ""}/>`;
    })
    .join("\n  ");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CANVAS.w}" height="${CANVAS.h}" viewBox="0 0 ${CANVAS.w} ${CANVAS.h}">\n  <rect width="100%" height="100%" fill="#0b0b10"/>\n  ${el}\n</svg>`;
}
