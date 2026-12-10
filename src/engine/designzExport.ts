import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { DesignNode } from "../store/designz";
import { CANVAS } from "../store/designz";
import { IconGlyph, fontById } from "../data/designz";

function parseHex(hex: string): { r: number; g: number; b: number; a: number } {
  const h = (hex || "#000000").replace("#", "").trim();
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.padEnd(6, "0").slice(0, 8);
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  const a = full.length >= 8 ? (parseInt(full.slice(6, 8), 16) || 0) / 255 : 1;
  return { r, g, b, a };
}

const num = (n: number) => String(Math.round(n * 100) / 100);
const luaStr = (s: string) => JSON.stringify(s);
const hasGradient = (n: DesignNode) => !!n.fill2 && n.fill2 !== n.fill;
const radiusOf = (n: DesignNode) => (n.kind === "circle" ? Math.min(n.w, n.h) / 2 : n.radius);

/** A complete LocalScript that rebuilds the artboard as a ScreenGui. */
export function designzLua(nodes: DesignNode[]): string {
  const visible = nodes.filter((n) => n.visible);
  const out: string[] = [
    "-- Creatorz · Designz export",
    `-- Artboard ${CANVAS.w}×${CANVAS.h} · ${visible.length} layers · generated ${new Date().toISOString().slice(0, 10)}`,
    "-- Drop this LocalScript into StarterPlayerScripts (or under StarterGui).",
    "-- Offsets are authored at one scale: wrap the ScreenGui in a UIScale to fit every screen,",
    "-- or edit SCALE below (1 = artboard pixels).",
    'local Players = game:GetService("Players")',
    "local player = Players.LocalPlayer",
    "local SCALE = 1",
    "",
    'local gui = Instance.new("ScreenGui")',
    'gui.Name = "CreatorzDesign"',
    "gui.ResetOnSpawn = false",
    "gui.IgnoreGuiInset = true",
    "gui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling",
    'gui.Parent = player:WaitForChild("PlayerGui")',
    "",
    'local scale = Instance.new("UIScale")',
    "scale.Scale = SCALE",
    "scale.Parent = gui",
    "",
    "local function corner(inst, radius)",
    '  local c = Instance.new("UICorner")',
    "  c.CornerRadius = UDim.new(0, math.max(0, radius))",
    "  c.Parent = inst",
    "  return c",
    "end",
    "",
    "local function stroke(inst, color, thickness, transparency)",
    '  local s = Instance.new("UIStroke")',
    "  s.Color = color",
    "  s.Thickness = thickness",
    "  s.Transparency = transparency or 0",
    "  s.ApplyStrokeMode = Enum.ApplyStrokeMode.Border",
    "  s.Parent = inst",
    "  return s",
    "end",
    "",
    "local function gradient(inst, from, to, angle)",
    '  local g = Instance.new("UIGradient")',
    "  g.Color = ColorSequence.new(from, to)",
    "  g.Rotation = angle",
    "  g.Parent = inst",
    "  return g",
    "end",
    "",
    "-- Shadows and glows are approximated with a coloured frame behind the layer (Roblox has no blur).",
    "local function halo(parent, color, x, y, w, h, radius, transparency)",
    '  local f = Instance.new("Frame")',
    '  f.Name = "Halo"',
    "  f.BackgroundColor3 = color",
    "  f.BackgroundTransparency = transparency",
    "  f.BorderSizePixel = 0",
    "  f.Position = UDim2.fromOffset(x, y)",
    "  f.Size = UDim2.fromOffset(w, h)",
    "  f.ZIndex = parent.ZIndex - 1",
    "  f.Parent = parent.Parent",
    "  corner(f, radius)",
    "  return f",
    "end",
    "",
  ];

  let index = 0;
  for (const n of visible) {
    index++;
    const fill = parseHex(n.fill);
    const textColor = parseHex(n.color ?? "#ffffff");
    const strokeColor = parseHex(n.stroke ?? "#ffffff");
    const cls = n.kind === "button" ? "TextButton" : n.kind === "text" ? "TextLabel" : "Frame";
    const varName = `n${index}`;
    out.push(`-- ${n.name} (${n.kind})${n.icon ? ` · icon ${n.icon}` : ""}`);
    out.push(`local ${varName} = Instance.new("${cls}")`);
    out.push(`${varName}.Name = ${luaStr(n.name)}`);
    out.push(`${varName}.Position = UDim2.fromOffset(${num(n.x)}, ${num(n.y)})`);
    out.push(`${varName}.Size = UDim2.fromOffset(${num(n.w)}, ${num(n.h)})`);
    out.push(`${varName}.BackgroundColor3 = Color3.fromRGB(${fill.r}, ${fill.g}, ${fill.b})`);
    out.push(`${varName}.BackgroundTransparency = ${fill.a === 0 || n.kind === "icon" ? "1" : num(1 - fill.a * n.opacity)}`);
    out.push(`${varName}.BorderSizePixel = 0`);
    out.push(`${varName}.ClipsDescendants = false`);
    if (n.rotate) out.push(`${varName}.Rotation = ${num(n.rotate)}`);
    out.push(`${varName}.Parent = gui`);
    if (n.shadow) {
      const s = parseHex(n.shadow.color);
      out.push(
        `halo(${varName}, Color3.fromRGB(${s.r}, ${s.g}, ${s.b}), ${num(n.x + n.shadow.x - n.shadow.spread)}, ${num(n.y + n.shadow.y - n.shadow.spread)}, ${num(n.w + n.shadow.spread * 2)}, ${num(n.h + n.shadow.spread * 2)}, ${num(radiusOf(n) + n.shadow.spread)}, ${num(1 - Math.min(1, s.a * 0.55))})`,
      );
    }
    if (n.glow) {
      const gl = parseHex(n.glow.color);
      const grow = Math.max(2, n.glow.blur / 3);
      out.push(`halo(${varName}, Color3.fromRGB(${gl.r}, ${gl.g}, ${gl.b}), ${num(n.x - grow)}, ${num(n.y - grow)}, ${num(n.w + grow * 2)}, ${num(n.h + grow * 2)}, ${num(radiusOf(n) + grow)}, 0.55)`);
    }
    if (hasGradient(n)) {
      const to = parseHex(n.fill2!);
      out.push(`gradient(${varName}, Color3.fromRGB(${fill.r}, ${fill.g}, ${fill.b}), Color3.fromRGB(${to.r}, ${to.g}, ${to.b}), ${num((n.angle ?? 160) - 90)})`);
    }
    if (n.kind !== "circle" && n.radius > 0) out.push(`corner(${varName}, ${num(n.radius)})`);
    else if (n.kind === "circle") out.push(`corner(${varName}, math.min(${num(n.w)}, ${num(n.h)}) / 2)`);
    if (n.stroke && n.strokeWidth && strokeColor.a > 0) out.push(`stroke(${varName}, Color3.fromRGB(${strokeColor.r}, ${strokeColor.g}, ${strokeColor.b}), ${num(n.strokeWidth)}, ${num(1 - strokeColor.a)})`);
    if (n.kind === "text" || n.kind === "button") {
      out.push(`${varName}.Text = ${luaStr(n.text ?? "")}`);
      out.push(`${varName}.TextColor3 = Color3.fromRGB(${textColor.r}, ${textColor.g}, ${textColor.b})`);
      out.push(`${varName}.TextTransparency = ${num(1 - textColor.a * n.opacity)}`);
      out.push(`${varName}.Font = Enum.Font.${fontById(n.fontFamily).roblox}`);
      out.push(`${varName}.TextSize = ${num(n.fontSize ?? 20)}`);
      out.push(`${varName}.TextXAlignment = Enum.TextXAlignment.${n.align === "left" ? "Left" : n.align === "right" ? "Right" : "Center"}`);
      out.push(`${varName}.TextYAlignment = Enum.TextYAlignment.Center`);
      out.push(`${varName}.TextWrapped = true`);
      out.push(`${varName}.RichText = false`);
      if (n.kind === "button") out.push(`${varName}.AutoButtonColor = true`);
    }
    if (n.kind === "icon") {
      out.push(`-- Icon "${n.icon ?? ""}" is a Lucide vector: install CreatorzUI (studio_ui_kit) and use its Icon component, or set an ImageLabel image here.`);
      out.push(`${varName}.BackgroundTransparency = 1`);
    }
    out.push("");
  }
  out.push("return gui");
  return out.join("\n");
}

export function designzJson(nodes: DesignNode[]): string {
  return JSON.stringify({ app: "Creatorz", tool: "Designz", version: 2, artboard: CANVAS, exportedAt: new Date().toISOString(), nodes }, null, 2);
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const iconMarkup = (n: DesignNode) => {
  try {
    const color = n.stroke ?? n.color ?? "#ffffff";
    const html = renderToStaticMarkup(createElement(IconGlyph, { name: n.icon ?? "Sparkles", size: 24, color, strokeWidth: n.strokeWidth ?? 2 }));
    // Lucide renders a 24x24 svg; keep its paths and place them with a transform, so the icon keeps
    // its stroke width at any size.
    const inner = html.replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "");
    return `<g transform="translate(${n.x} ${n.y}) scale(${n.w / 24} ${n.h / 24})" color="${color}">${inner}</g>`;
  } catch {
    return "";
  }
};

export function designzSvg(nodes: DesignNode[]): string {
  const visible = nodes.filter((n) => n.visible);
  const defs: string[] = [];
  const body: string[] = [];

  visible.forEach((n, i) => {
    const rotate = n.rotate ? ` transform="rotate(${n.rotate} ${n.x + n.w / 2} ${n.y + n.h / 2})"` : "";
    let filter = "";
    if (n.shadow || n.glow) {
      const steps = [
        n.shadow ? `<feDropShadow dx="${n.shadow.x}" dy="${n.shadow.y}" stdDeviation="${n.shadow.blur / 2}" flood-color="${n.shadow.color}"/>` : "",
        n.glow ? `<feDropShadow dx="0" dy="0" stdDeviation="${n.glow.blur / 2}" flood-color="${n.glow.color}" flood-opacity="0.9"/>` : "",
      ].join("");
      defs.push(`<filter id="fx${i}" x="-80%" y="-80%" width="260%" height="260%">${steps}</filter>`);
      filter = `url(#fx${i})`;
    }
    let fill = n.fill;
    if (hasGradient(n)) {
      defs.push(
        `<linearGradient id="gr${i}" x1="0" y1="0" x2="1" y2="1" gradientTransform="rotate(${(n.angle ?? 160) - 45} 0.5 0.5)"><stop offset="0" stop-color="${n.fill}"/><stop offset="1" stop-color="${n.fill2}"/></linearGradient>`,
      );
      fill = `url(#gr${i})`;
    }
    const common = `opacity="${n.opacity}"${rotate}${filter ? ` filter="${filter}"` : ""}`;
    if (n.kind === "icon") {
      body.push(`<g ${common}>${iconMarkup(n)}</g>`);
      return;
    }
    if (n.kind === "text" || n.kind === "button") {
      const anchor = n.align === "left" ? "start" : n.align === "right" ? "end" : "middle";
      const tx = n.align === "left" ? n.x + 6 : n.align === "right" ? n.x + n.w - 6 : n.x + n.w / 2;
      const font = fontById(n.fontFamily);
      const lines = (n.text ?? "").split("\n");
      const lineHeight = (n.fontSize ?? 20) * (n.lineHeight ?? 1.3);
      const blockHeight = lineHeight * lines.length;
      const startY = n.y + n.h / 2 - blockHeight / 2 + lineHeight * 0.75;
      const tspans = lines.map((line, li) => `<tspan x="${tx}" y="${startY + li * lineHeight}">${esc(line)}</tspan>`).join("");
      const rect = n.kind === "button" ? `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${n.radius}" fill="${fill}" ${n.stroke ? `stroke="${n.stroke}" stroke-width="${n.strokeWidth ?? 1}"` : ""}/>` : "";
      body.push(
        `<g ${common}>${rect}<text fill="${n.color ?? "#fff"}" font-family="${esc(font.stack)}" font-size="${n.fontSize ?? 20}" font-weight="${n.fontWeight === "bold" ? 700 : n.fontWeight === "regular" ? 400 : 500}" font-style="${n.italic ? "italic" : "normal"}" letter-spacing="${n.letterSpacing ?? 0}" text-anchor="${anchor}">${tspans}</text></g>`,
      );
      return;
    }
    if (n.kind === "line") {
      body.push(`<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${Math.max(1, n.h)}" rx="${n.radius}" fill="${n.stroke ?? n.fill}" opacity="${n.opacity}"/>`);
      return;
    }
    body.push(
      `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${n.kind === "circle" ? Math.min(n.w, n.h) / 2 : n.radius}" fill="${fill}" ${n.stroke ? `stroke="${n.stroke}" stroke-width="${n.strokeWidth ?? 1}"` : ""} ${common}/>`,
    );
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CANVAS.w}" height="${CANVAS.h}" viewBox="0 0 ${CANVAS.w} ${CANVAS.h}">\n  <defs>${defs.join("")}</defs>\n  <rect width="100%" height="100%" fill="#0b0b10"/>\n  ${body.join("\n  ")}\n</svg>`;
}
