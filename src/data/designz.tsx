import * as Lucide from "lucide-react";
import type { DesignNode, NodeKind } from "../store/designz";

// ------------------------------------------------------------------------------- fonts
export interface DesignFont {
  id: string;
  name: string;
  /** CSS stack used on the canvas and in the SVG export */
  stack: string;
  /** Google Fonts family, loaded on demand */
  google?: string;
  category: "UI" | "Display" | "Mono" | "Serif" | "Script" | "Pixel";
  /** Closest Roblox Enum.Font */
  roblox: string;
}

const f = (name: string, stack: string, category: DesignFont["category"], roblox: string, google?: string): DesignFont =>
  ({ id: name, name, stack, category, roblox, google });

export const DESIGN_FONTS: DesignFont[] = [
  // UI / grotesque
  f("Inter", "'Inter', system-ui, sans-serif", "UI", "Gotham", "Inter"),
  f("Manrope", "'Manrope', system-ui, sans-serif", "UI", "Gotham", "Manrope"),
  f("Montserrat", "'Montserrat', system-ui, sans-serif", "UI", "GothamMedium", "Montserrat"),
  f("Poppins", "'Poppins', system-ui, sans-serif", "UI", "GothamMedium", "Poppins"),
  f("Roboto", "'Roboto', system-ui, sans-serif", "UI", "Roboto", "Roboto"),
  f("Open Sans", "'Open Sans', system-ui, sans-serif", "UI", "Gotham", "Open+Sans"),
  f("Lato", "'Lato', system-ui, sans-serif", "UI", "Gotham", "Lato"),
  f("Nunito", "'Nunito', system-ui, sans-serif", "UI", "Nunito", "Nunito"),
  f("DM Sans", "'DM Sans', system-ui, sans-serif", "UI", "Gotham", "DM+Sans"),
  f("Work Sans", "'Work Sans', system-ui, sans-serif", "UI", "Gotham", "Work+Sans"),
  f("Space Grotesk", "'Space Grotesk', system-ui, sans-serif", "UI", "GothamMedium", "Space+Grotesk"),
  f("Sora", "'Sora', system-ui, sans-serif", "UI", "Gotham", "Sora"),
  f("Outfit", "'Outfit', system-ui, sans-serif", "UI", "Gotham", "Outfit"),
  f("Figtree", "'Figtree', system-ui, sans-serif", "UI", "Gotham", "Figtree"),
  f("Lexend", "'Lexend', system-ui, sans-serif", "UI", "Gotham", "Lexend"),
  f("Public Sans", "'Public Sans', system-ui, sans-serif", "UI", "Gotham", "Public+Sans"),
  f("Plus Jakarta Sans", "'Plus Jakarta Sans', system-ui, sans-serif", "UI", "Gotham", "Plus+Jakarta+Sans"),
  f("Urbanist", "'Urbanist', system-ui, sans-serif", "UI", "Gotham", "Urbanist"),
  f("Rubik", "'Rubik', system-ui, sans-serif", "UI", "GothamMedium", "Rubik"),
  f("Karla", "'Karla', system-ui, sans-serif", "UI", "Gotham", "Karla"),
  f("Mulish", "'Mulish', system-ui, sans-serif", "UI", "Gotham", "Mulish"),
  f("Barlow", "'Barlow', system-ui, sans-serif", "UI", "Gotham", "Barlow"),
  f("Cabin", "'Cabin', system-ui, sans-serif", "UI", "Gotham", "Cabin"),
  f("Archivo", "'Archivo', system-ui, sans-serif", "UI", "Gotham", "Archivo"),
  f("Red Hat Display", "'Red Hat Display', system-ui, sans-serif", "UI", "GothamMedium", "Red+Hat+Display"),
  f("Quicksand", "'Quicksand', system-ui, sans-serif", "UI", "Gotham", "Quicksand"),
  f("Comfortaa", "'Comfortaa', system-ui, sans-serif", "UI", "Gotham", "Comfortaa"),
  f("Baloo 2", "'Baloo 2', system-ui, sans-serif", "UI", "FredokaOne", "Baloo+2"),
  f("Fredoka", "'Fredoka', system-ui, sans-serif", "UI", "FredokaOne", "Fredoka"),
  f("Bricolage Grotesque", "'Bricolage Grotesque', system-ui, sans-serif", "UI", "GothamMedium", "Bricolage+Grotesque"),
  f("Unbounded", "'Unbounded', system-ui, sans-serif", "Display", "GothamBold", "Unbounded"),
  f("Syne", "'Syne', system-ui, sans-serif", "Display", "GothamBold", "Syne"),
  // display
  f("Bebas Neue", "'Bebas Neue', 'Arial Narrow', sans-serif", "Display", "Oswald", "Bebas+Neue"),
  f("Anton", "'Anton', Impact, sans-serif", "Display", "Oswald", "Anton"),
  f("Oswald", "'Oswald', Impact, sans-serif", "Display", "Oswald", "Oswald"),
  f("Archivo Black", "'Archivo Black', Impact, sans-serif", "Display", "GothamBold", "Archivo+Black"),
  f("Righteous", "'Righteous', Impact, sans-serif", "Display", "GothamBold", "Righteous"),
  f("Russo One", "'Russo One', Impact, sans-serif", "Display", "SciFi", "Russo+One"),
  f("Orbitron", "'Orbitron', system-ui, sans-serif", "Display", "SciFi", "Orbitron"),
  f("Audiowide", "'Audiowide', system-ui, sans-serif", "Display", "SciFi", "Audiowide"),
  f("Monoton", "'Monoton', fantasy", "Display", "Fantasy", "Monoton"),
  f("Bungee", "'Bungee', Impact, sans-serif", "Display", "GothamBold", "Bungee"),
  f("Titan One", "'Titan One', Impact, sans-serif", "Display", "GothamBold", "Titan+One"),
  f("Luckiest Guy", "'Luckiest Guy', Impact, sans-serif", "Display", "LuckiestGuy", "Luckiest+Guy"),
  f("Chakra Petch", "'Chakra Petch', system-ui, sans-serif", "Display", "SciFi", "Chakra+Petch"),
  f("Rajdhani", "'Rajdhani', system-ui, sans-serif", "Display", "GothamMedium", "Rajdhani"),
  f("Teko", "'Teko', Impact, sans-serif", "Display", "Oswald", "Teko"),
  f("Exo 2", "'Exo 2', system-ui, sans-serif", "Display", "SciFi", "Exo+2"),
  f("Michroma", "'Michroma', system-ui, sans-serif", "Display", "SciFi", "Michroma"),
  f("Syncopate", "'Syncopate', system-ui, sans-serif", "Display", "SciFi", "Syncopate"),
  f("Major Mono Display", "'Major Mono Display', monospace", "Display", "Code", "Major+Mono+Display"),
  // mono
  f("JetBrains Mono", "'JetBrains Mono', monospace", "Mono", "RobotoMono", "JetBrains+Mono"),
  f("Space Mono", "'Space Mono', monospace", "Mono", "RobotoMono", "Space+Mono"),
  f("Fira Code", "'Fira Code', monospace", "Mono", "RobotoMono", "Fira+Code"),
  f("IBM Plex Mono", "'IBM Plex Mono', monospace", "Mono", "RobotoMono", "IBM+Plex+Mono"),
  f("Roboto Mono", "'Roboto Mono', monospace", "Mono", "RobotoMono", "Roboto+Mono"),
  f("Courier Prime", "'Courier Prime', monospace", "Mono", "Code", "Courier+Prime"),
  // serif
  f("Playfair Display", "'Playfair Display', Georgia, serif", "Serif", "Merriweather", "Playfair+Display"),
  f("DM Serif Display", "'DM Serif Display', Georgia, serif", "Serif", "Merriweather", "DM+Serif+Display"),
  f("Cormorant Garamond", "'Cormorant Garamond', Georgia, serif", "Serif", "Merriweather", "Cormorant+Garamond"),
  f("Lora", "'Lora', Georgia, serif", "Serif", "Merriweather", "Lora"),
  f("Merriweather", "'Merriweather', Georgia, serif", "Serif", "Merriweather", "Merriweather"),
  f("Libre Baskerville", "'Libre Baskerville', Georgia, serif", "Serif", "Merriweather", "Libre+Baskerville"),
  f("Crimson Pro", "'Crimson Pro', Georgia, serif", "Serif", "Merriweather", "Crimson+Pro"),
  f("EB Garamond", "'EB Garamond', Georgia, serif", "Serif", "Merriweather", "EB+Garamond"),
  f("Abril Fatface", "'Abril Fatface', Georgia, serif", "Serif", "GothamBold", "Abril+Fatface"),
  f("Fraunces", "'Fraunces', Georgia, serif", "Serif", "Merriweather", "Fraunces"),
  f("Bodoni Moda", "'Bodoni Moda', Georgia, serif", "Serif", "Merriweather", "Bodoni+Moda"),
  f("Instrument Serif", "'Instrument Serif', Georgia, serif", "Serif", "Merriweather", "Instrument+Serif"),
  // script
  f("Caveat", "'Caveat', cursive", "Script", "IndieFlower", "Caveat"),
  f("Dancing Script", "'Dancing Script', cursive", "Script", "IndieFlower", "Dancing+Script"),
  f("Great Vibes", "'Great Vibes', cursive", "Script", "IndieFlower", "Great+Vibes"),
  f("Pacifico", "'Pacifico', cursive", "Script", "IndieFlower", "Pacifico"),
  f("Satisfy", "'Satisfy', cursive", "Script", "IndieFlower", "Satisfy"),
  f("Kalam", "'Kalam', cursive", "Script", "Kalam", "Kalam"),
  f("Patrick Hand", "'Patrick Hand', cursive", "Script", "PatrickHand", "Patrick+Hand"),
  f("Comic Neue", "'Comic Neue', cursive", "Script", "Comic", "Comic+Neue"),
  f("Indie Flower", "'Indie Flower', cursive", "Script", "IndieFlower", "Indie+Flower"),
  // pixel / arcade
  f("Press Start 2P", "'Press Start 2P', monospace", "Pixel", "Code", "Press+Start+2P"),
  f("Silkscreen", "'Silkscreen', monospace", "Pixel", "Code", "Silkscreen"),
  f("Pixelify Sans", "'Pixelify Sans', monospace", "Pixel", "Code", "Pixelify+Sans"),
  f("VT323", "'VT323', monospace", "Pixel", "Code", "VT323"),
  f("Creepster", "'Creepster', fantasy", "Display", "Creepster", "Creepster"),
  f("Nosifer", "'Nosifer', fantasy", "Display", "Creepster", "Nosifer"),
];

export const FONT_CATEGORIES = ["UI", "Display", "Mono", "Serif", "Script", "Pixel"] as const;
export const fontById = (id?: string) => DESIGN_FONTS.find((x) => x.id === id) ?? DESIGN_FONTS[0];

const loaded = new Set<string>();
/** Loads a Google family on demand, so the canvas shows the real face when online. */
export function loadFont(id: string) {
  const font = DESIGN_FONTS.find((x) => x.id === id);
  if (!font?.google || loaded.has(font.google) || typeof document === "undefined") return;
  loaded.add(font.google);
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?family=${font.google}:ital,wght@0,400;0,500;0,700;1,400&display=swap`;
  document.head.appendChild(link);
}

// ------------------------------------------------------------------------------- icons
const ICON_SKIP = new Set(["Icon", "icons", "createLucideIcon", "LucideProvider", "default", "dynamicIconImports"]);
const isComponent = (v: unknown) =>
  typeof v === "function" || (typeof v === "object" && v !== null && "$$typeof" in (v as Record<string, unknown>));

/** Every Lucide icon shipped with the app: 1,600+ names, searchable. */
export const ICON_NAMES: string[] = Object.keys(Lucide)
  .filter((k) => /^[A-Z]/.test(k) && !k.endsWith("Icon") && !ICON_SKIP.has(k) && isComponent((Lucide as Record<string, unknown>)[k]))
  .sort((a, b) => a.localeCompare(b));

export function IconGlyph({ name, size = 20, color = "currentColor", strokeWidth = 2, className }: { name: string; size?: number; color?: string; strokeWidth?: number; className?: string }) {
  const Cmp = (Lucide as unknown as Record<string, React.ComponentType<{ size?: number; color?: string; strokeWidth?: number; className?: string }>>)[name];
  if (!Cmp) return null;
  return <Cmp size={size} color={color} strokeWidth={strokeWidth} className={className} />;
}

export const iconNames = (q: string, limit = 180) => {
  const s = q.trim().toLowerCase();
  const list = s ? ICON_NAMES.filter((n) => n.toLowerCase().includes(s)) : ICON_NAMES;
  return list.slice(0, limit);
};

// ------------------------------------------------------------------------------- palettes
export interface Palette {
  id: string;
  name: string;
  colors: string[];
}

export const PALETTES: Palette[] = [
  { id: "neon", name: "Neon City", colors: ["#0b0b12", "#15151f", "#ef2b3f", "#ff6a3d", "#ffd166", "#34d399", "#3b82f6", "#f472b6"] },
  { id: "vice", name: "Vice", colors: ["#12050f", "#2a0a24", "#ff2d92", "#ff8a3d", "#8b5cf6", "#22d3ee", "#fde047", "#f8fafc"] },
  { id: "ember", name: "Ember Forge", colors: ["#140c08", "#241610", "#ff6a3d", "#ffb547", "#facc15", "#b45309", "#78350f", "#fef3c7"] },
  { id: "mint", name: "Mint Lab", colors: ["#071310", "#0f241d", "#10b981", "#34d399", "#a3e635", "#06b6d4", "#ecfeff", "#064e3b"] },
  { id: "royal", name: "Royal", colors: ["#0b0a1a", "#171436", "#6366f1", "#8b5cf6", "#c4b5fd", "#fbbf24", "#f8fafc", "#312e81"] },
  { id: "rose", name: "Rosewood", colors: ["#160a0f", "#2a1219", "#f43f5e", "#fb7185", "#fda4af", "#fbbf24", "#fff1f2", "#881337"] },
  { id: "ocean", name: "Deep Ocean", colors: ["#04121a", "#0a2431", "#0ea5e9", "#22d3ee", "#67e8f9", "#a5f3fc", "#e0f2fe", "#075985"] },
  { id: "gold", name: "Gilded", colors: ["#121008", "#221d0f", "#eab308", "#facc15", "#fde047", "#a16207", "#fefce8", "#422006"] },
  { id: "forest", name: "Forest", colors: ["#0a110c", "#152018", "#22c55e", "#4ade80", "#bbf7d0", "#ca8a04", "#f7fee7", "#14532d"] },
  { id: "carbon", name: "Carbon", colors: ["#08080a", "#141418", "#26262c", "#3f3f46", "#71717a", "#a1a1aa", "#e4e4e7", "#fafafa"] },
  { id: "candy", name: "Candy Pop", colors: ["#1b1020", "#2b1a33", "#f472b6", "#c084fc", "#818cf8", "#38bdf8", "#fde68a", "#fdf2f8"] },
  { id: "sand", name: "Dune", colors: ["#141008", "#251c10", "#d97706", "#f59e0b", "#fcd34d", "#a3a380", "#f5f0e1", "#44403c"] },
  { id: "vapor", name: "Vaporwave", colors: ["#140b2e", "#2a1157", "#ff71ce", "#01cdfe", "#05ffa1", "#b967ff", "#fffb96", "#f8fafc"] },
  { id: "blood", name: "Crimson", colors: ["#0f0405", "#22080b", "#dc2626", "#ef4444", "#f87171", "#fbbf24", "#fee2e2", "#450a0a"] },
  { id: "ice", name: "Glacier", colors: ["#0a1016", "#14202b", "#7dd3fc", "#bae6fd", "#e0f2fe", "#94a3b8", "#f8fafc", "#1e3a5f"] },
];

// ------------------------------------------------------------------------------- effects
export type EffectGroup = "Gradient" | "Shadow" | "Glow" | "Stroke" | "Blur";

export interface EffectPreset {
  id: string;
  name: string;
  group: EffectGroup;
  patch: Partial<DesignNode>;
}

const grad = (id: string, name: string, a: string, b: string, angle = 160): EffectPreset => ({
  id,
  name,
  group: "Gradient",
  patch: { fill: a, fill2: b, angle },
});

export const GRADIENTS: EffectPreset[] = [
  grad("sunset", "Sunset", "#ff6a3d", "#f472b6", 150),
  grad("ocean", "Ocean", "#0ea5e9", "#22d3ee", 160),
  grad("mint", "Mint", "#10b981", "#a3e635", 140),
  grad("grape", "Grape", "#6366f1", "#c084fc", 155),
  grad("ember", "Ember", "#ef2b3f", "#ffb547", 135),
  grad("candy", "Candy", "#f472b6", "#fbcfe8", 160),
  grad("cyber", "Cyber", "#22d3ee", "#8b5cf6", 120),
  grad("gold", "Gold", "#eab308", "#fde047", 150),
  grad("ice", "Ice", "#e0f2fe", "#7dd3fc", 150),
  grad("forest", "Forest", "#14532d", "#4ade80", 165),
  grad("blood", "Blood", "#450a0a", "#ef4444", 150),
  grad("steel", "Steel", "#1e293b", "#94a3b8", 155),
  grad("midnight", "Midnight", "#020617", "#1e3a8a", 160),
  grad("peach", "Peach", "#fda4af", "#fed7aa", 150),
  grad("lavender", "Lavender", "#c4b5fd", "#f5d0fe", 155),
  grad("aurora", "Aurora", "#22c55e", "#22d3ee", 130),
  grad("chrome", "Chrome", "#f8fafc", "#94a3b8", 120),
  grad("vapor", "Vaporwave", "#ff71ce", "#01cdfe", 145),
  grad("toxic", "Toxic", "#a3e635", "#22d3ee", 135),
  grad("coral", "Coral", "#fb7185", "#fbbf24", 150),
  grad("sand", "Sand", "#f5f0e1", "#d97706", 160),
  grad("slate", "Slate", "#334155", "#0f172a", 150),
  grad("neonpink", "Neon Pink", "#ff2d92", "#ff8a3d", 140),
  grad("deepblue", "Deep Blue", "#1e40af", "#06b6d4", 155),
  grad("holo", "Holographic", "#a5f3fc", "#f0abfc", 125),
  grad("lava", "Lava", "#7f1d1d", "#fb923c", 150),
];

const shadow = (id: string, name: string, x: number, y: number, blur: number, spread: number, color: string): EffectPreset => ({
  id,
  name,
  group: "Shadow",
  patch: { shadow: { x, y, blur, spread, color } },
});

export const SHADOWS: EffectPreset[] = [
  shadow("soft", "Soft", 0, 8, 24, 0, "#00000066"),
  shadow("card", "Card", 0, 12, 32, 0, "#00000080"),
  shadow("elevated", "Elevated", 0, 20, 48, 0, "#00000099"),
  shadow("hard", "Hard offset", 8, 8, 0, 0, "#000000cc"),
  shadow("long", "Long", 0, 32, 64, -4, "#000000aa"),
  shadow("floating", "Floating", 0, 16, 40, 4, "#00000070"),
  shadow("close", "Close", 0, 4, 10, 0, "#00000055"),
  shadow("neon-red", "Neon red", 0, 0, 26, 2, "#ef2b3fcc"),
  shadow("neon-cyan", "Neon cyan", 0, 0, 26, 2, "#22d3eecc"),
  shadow("neon-pink", "Neon pink", 0, 0, 26, 2, "#ff2d92cc"),
  shadow("neon-gold", "Neon gold", 0, 0, 26, 2, "#fbbf24cc"),
  shadow("drop", "Drop", 0, 10, 0, 0, "#000000bb"),
];

const glow = (id: string, name: string, color: string, blur: number): EffectPreset => ({ id, name, group: "Glow", patch: { glow: { color, blur } } });

export const GLOWS: EffectPreset[] = [
  glow("red", "Red", "#ef2b3f", 24),
  glow("orange", "Orange", "#ff8a3d", 24),
  glow("gold", "Gold", "#fbbf24", 24),
  glow("lime", "Lime", "#a3e635", 24),
  glow("mint", "Mint", "#34d399", 24),
  glow("cyan", "Cyan", "#22d3ee", 24),
  glow("azure", "Azure", "#3b82f6", 24),
  glow("violet", "Violet", "#8b5cf6", 24),
  glow("pink", "Pink", "#f472b6", 24),
  glow("white", "White", "#ffffff", 20),
  glow("red-strong", "Red strong", "#ef2b3f", 48),
  glow("cyan-strong", "Cyan strong", "#22d3ee", 48),
];

export const STROKES: EffectPreset[] = [
  { id: "hairline", name: "Hairline", group: "Stroke", patch: { stroke: "#ffffff", strokeWidth: 1 } },
  { id: "thin", name: "Thin", group: "Stroke", patch: { stroke: "#ffffff", strokeWidth: 2 } },
  { id: "medium", name: "Medium", group: "Stroke", patch: { stroke: "#ffffff", strokeWidth: 3 } },
  { id: "bold", name: "Bold", group: "Stroke", patch: { stroke: "#ffffff", strokeWidth: 5 } },
  { id: "accent", name: "Accent", group: "Stroke", patch: { stroke: "#ef2b3f", strokeWidth: 2 } },
  { id: "cyan", name: "Cyan", group: "Stroke", patch: { stroke: "#22d3ee", strokeWidth: 2 } },
  { id: "gold", name: "Gold", group: "Stroke", patch: { stroke: "#fbbf24", strokeWidth: 2 } },
];

export const BLURS: EffectPreset[] = [
  { id: "frost", name: "Frost (glass)", group: "Blur", patch: { blur: 12 } },
  { id: "fog", name: "Fog", group: "Blur", patch: { blur: 24 } },
  { id: "haze", name: "Haze", group: "Blur", patch: { blur: 6 } },
  { id: "clear", name: "Remove blur", group: "Blur", patch: { blur: 0 } },
];

export const EFFECTS: EffectPreset[] = [...GRADIENTS, ...SHADOWS, ...GLOWS, ...STROKES, ...BLURS];
export const EFFECT_GROUPS: EffectGroup[] = ["Gradient", "Shadow", "Glow", "Stroke", "Blur"];

// ------------------------------------------------------------------------------- blocks
export interface BlockLayer extends Partial<DesignNode> {
  kind: NodeKind;
}

export interface DesignBlock {
  id: string;
  name: string;
  category: "HUD" | "Menus" | "Shop" | "Social" | "System" | "Forms";
  w: number;
  h: number;
  /** layers, positioned relative to the block's top-left */
  build: () => BlockLayer[];
}

const L = (kind: NodeKind, patch: Partial<DesignNode>): BlockLayer => ({ kind, ...patch });

export const BLOCKS: DesignBlock[] = [
  {
    id: "stat-card",
    name: "Stat card",
    category: "HUD",
    w: 240,
    h: 110,
    build: () => [
      L("panel", { name: "Stat card", x: 0, y: 0, w: 240, h: 110, fill: "#15151f", radius: 14, stroke: "#2a2a36", strokeWidth: 1 }),
      L("icon", { name: "Stat icon", icon: "Coins", x: 16, y: 16, w: 28, h: 28, fill: "#00000000", stroke: "#ffd166", strokeWidth: 2 }),
      L("text", { name: "Label", x: 54, y: 18, w: 160, h: 20, text: "TOTAL COINS", fontSize: 11, fontWeight: "bold", letterSpacing: 1, align: "left", color: "#8a8a9c" }),
      L("text", { name: "Value", x: 16, y: 50, w: 200, h: 38, text: "12,480", fontSize: 32, fontWeight: "bold", align: "left", color: "#ffffff" }),
      L("text", { name: "Delta", x: 16, y: 86, w: 200, h: 18, text: "+8.2% today", fontSize: 11, align: "left", color: "#34d399" }),
    ],
  },
  {
    id: "health-bar",
    name: "Health bar",
    category: "HUD",
    w: 320,
    h: 48,
    build: () => [
      L("text", { name: "HP label", x: 0, y: 0, w: 120, h: 18, text: "HEALTH", fontSize: 11, fontWeight: "bold", letterSpacing: 1, align: "left", color: "#fda4af" }),
      L("text", { name: "HP value", x: 200, y: 0, w: 120, h: 18, text: "300 / 420", fontSize: 11, fontWeight: "bold", align: "right", color: "#fda4af" }),
      L("panel", { name: "Track", x: 0, y: 24, w: 320, h: 20, fill: "#1a1a22", radius: 999, stroke: "#ffffff", strokeWidth: 1 }),
      L("rect", { name: "Fill", x: 2, y: 26, w: 224, h: 16, fill: "#ef4444", fill2: "#f87171", angle: 0, radius: 999 }),
    ],
  },
  {
    id: "boss-bar",
    name: "Boss bar",
    category: "HUD",
    w: 640,
    h: 70,
    build: () => [
      L("text", { name: "Boss name", x: 0, y: 0, w: 640, h: 26, text: "THE HOLLOW KING", fontSize: 18, fontWeight: "bold", letterSpacing: 2, align: "center", color: "#f8fafc" }),
      L("panel", { name: "Track", x: 40, y: 34, w: 560, h: 18, fill: "#12050f", radius: 6, stroke: "#ef2b3f", strokeWidth: 2 }),
      L("rect", { name: "Fill", x: 44, y: 38, w: 410, h: 10, fill: "#8b5cf6", fill2: "#ef2b3f", angle: 0, radius: 3, glow: { color: "#ef2b3f", blur: 14 } }),
    ],
  },
  {
    id: "quest-card",
    name: "Quest card",
    category: "HUD",
    w: 380,
    h: 190,
    build: () => [
      L("panel", { name: "Quest card", x: 0, y: 0, w: 380, h: 190, fill: "#0f0f15", radius: 14, stroke: "#ffffff", strokeWidth: 1 }),
      L("rect", { name: "Accent", x: 0, y: 0, w: 4, h: 190, fill: "#ef2b3f", radius: 4 }),
      L("text", { name: "Kicker", x: 22, y: 18, w: 330, h: 18, text: "ACTIVE QUEST", fontSize: 11, fontWeight: "bold", letterSpacing: 1, align: "left", color: "#ef2b3f" }),
      L("text", { name: "Title", x: 22, y: 40, w: 330, h: 28, text: "The Broken Signal", fontSize: 20, fontWeight: "bold", align: "left", color: "#ffffff" }),
      L("text", { name: "Objective", x: 22, y: 76, w: 330, h: 36, text: "Reach the antenna on the east ridge", fontSize: 13, align: "left", color: "#aab0c4", lineHeight: 1.4 }),
      L("panel", { name: "Track", x: 22, y: 136, w: 336, h: 8, fill: "#22222c", radius: 999 }),
      L("rect", { name: "Progress", x: 22, y: 136, w: 210, h: 8, fill: "#ef2b3f", radius: 999 }),
      L("text", { name: "Progress label", x: 22, y: 152, w: 200, h: 16, text: "210 / 336 m", fontSize: 11, align: "left", color: "#6b7280" }),
    ],
  },
  {
    id: "hotbar",
    name: "Hotbar",
    category: "HUD",
    w: 430,
    h: 76,
    build: () => [
      ...Array.from({ length: 5 }, (_, i) =>
        L("panel", {
          name: `Slot ${i + 1}`,
          x: i * 88,
          y: 0,
          w: 74,
          h: 74,
          fill: i === 1 ? "#1d1d28" : "#12121a",
          radius: 12,
          stroke: i === 1 ? "#ef2b3f" : "#2a2a36",
          strokeWidth: i === 1 ? 2 : 1,
        }),
      ),
      L("icon", { name: "Sword icon", icon: "Sword", x: 96, y: 18, w: 38, h: 38, fill: "#00000000", stroke: "#e5e7eb", strokeWidth: 2 }),
      L("text", { name: "Key 1", x: 6, y: 4, w: 16, h: 14, text: "1", fontSize: 10, fontWeight: "bold", align: "left", color: "#8a8a9c" }),
      L("text", { name: "Key 2", x: 94, y: 4, w: 16, h: 14, text: "2", fontSize: 10, fontWeight: "bold", align: "left", color: "#f8fafc" }),
      L("text", { name: "Key 3", x: 182, y: 4, w: 16, h: 14, text: "3", fontSize: 10, fontWeight: "bold", align: "left", color: "#8a8a9c" }),
    ],
  },
  {
    id: "minimap",
    name: "Minimap",
    category: "HUD",
    w: 190,
    h: 190,
    build: () => [
      L("circle", { name: "Minimap frame", x: 0, y: 0, w: 190, h: 190, fill: "#0a1220", stroke: "#ffffff", strokeWidth: 2 }),
      L("circle", { name: "Terrain", x: 26, y: 42, w: 140, h: 120, fill: "#1f3b34", opacity: 0.9 }),
      L("circle", { name: "Water", x: 90, y: 96, w: 90, h: 70, fill: "#0e4a63" }),
      L("icon", { name: "Player", icon: "Navigation", x: 80, y: 80, w: 28, h: 28, fill: "#00000000", stroke: "#fbbf24", strokeWidth: 2.5 }),
      L("text", { name: "Compass", x: 0, y: 4, w: 190, h: 16, text: "N", fontSize: 10, fontWeight: "bold", align: "center", color: "#f8fafc" }),
    ],
  },
  {
    id: "main-menu",
    name: "Main menu",
    category: "Menus",
    w: 460,
    h: 460,
    build: () => [
      L("panel", { name: "Menu card", x: 0, y: 0, w: 460, h: 460, fill: "#0d0d14", radius: 24, stroke: "#ffffff", strokeWidth: 1, shadow: { x: 0, y: 24, blur: 48, spread: 0, color: "#000000aa" } }),
      L("text", { name: "Title", x: 0, y: 40, w: 460, h: 58, text: "NEON HEIST", fontSize: 44, fontWeight: "bold", letterSpacing: 2, color: "#ffffff" }),
      L("text", { name: "Subtitle", x: 0, y: 100, w: 460, h: 24, text: "SEASON 4 · NIGHT CITY", fontSize: 13, fontWeight: "medium", letterSpacing: 2, color: "#8b5cf6" }),
      L("button", { name: "Play", x: 60, y: 160, w: 340, h: 62, text: "PLAY", fontSize: 22, fontWeight: "bold", fill: "#ef2b3f", fill2: "#ff6a3d", angle: 135, radius: 12, shadow: { x: 0, y: 10, blur: 20, spread: 0, color: "#ef2b3f66" } }),
      L("button", { name: "Shop", x: 60, y: 234, w: 340, h: 54, text: "SHOP", fontSize: 17, fontWeight: "bold", fill: "#1c1c26", radius: 12, stroke: "#2c2c38", strokeWidth: 1 }),
      L("button", { name: "Settings", x: 60, y: 300, w: 340, h: 54, text: "SETTINGS", fontSize: 17, fontWeight: "bold", fill: "#1c1c26", radius: 12, stroke: "#2c2c38", strokeWidth: 1 }),
      L("text", { name: "Version", x: 0, y: 420, w: 460, h: 18, text: "v1.4.0", fontSize: 11, align: "center", color: "#4b5563" }),
    ],
  },
  {
    id: "pause-menu",
    name: "Pause menu",
    category: "Menus",
    w: 360,
    h: 300,
    build: () => [
      L("panel", { name: "Pause panel", x: 0, y: 0, w: 360, h: 300, fill: "#101016", radius: 18, stroke: "#ffffff", strokeWidth: 1 }),
      L("text", { name: "Paused", x: 0, y: 26, w: 360, h: 40, text: "PAUSED", fontSize: 32, fontWeight: "bold", letterSpacing: 4, color: "#ffffff" }),
      L("button", { name: "Resume", x: 30, y: 100, w: 300, h: 50, text: "RESUME", fontSize: 16, fontWeight: "bold", fill: "#ef2b3f", radius: 10 }),
      L("button", { name: "Options", x: 30, y: 160, w: 300, h: 46, text: "OPTIONS", fontSize: 15, fill: "#1c1c26", radius: 10 }),
      L("button", { name: "Quit", x: 30, y: 216, w: 300, h: 46, text: "LEAVE GAME", fontSize: 15, fill: "#1c1c26", radius: 10, stroke: "#ef2b3f", strokeWidth: 1 }),
    ],
  },
  {
    id: "settings-panel",
    name: "Settings panel",
    category: "Menus",
    w: 520,
    h: 340,
    build: () => [
      L("panel", { name: "Settings", x: 0, y: 0, w: 520, h: 340, fill: "#0d0d14", radius: 18, stroke: "#2a2a36", strokeWidth: 1 }),
      L("text", { name: "Heading", x: 28, y: 22, w: 460, h: 32, text: "Settings", fontSize: 24, fontWeight: "bold", align: "left", color: "#f8fafc" }),
      L("icon", { name: "Close", icon: "X", x: 468, y: 24, w: 24, h: 24, fill: "#00000000", stroke: "#8a8a9c", strokeWidth: 2 }),
      ...[0, 1, 2].map((i) => L("text", { name: `Row ${i + 1}`, x: 28, y: 86 + i * 64, w: 280, h: 24, text: ["Music volume", "Sound effects", "Camera shake"][i], fontSize: 14, align: "left", color: "#cbd5e1" })),
      ...[0, 1, 2].map((i) => L("panel", { name: `Slider ${i + 1}`, x: 28, y: 118 + i * 64, w: 460, h: 8, fill: "#22222c", radius: 999 })),
      ...[0, 1, 2].map((i) => L("rect", { name: `Slider fill ${i + 1}`, x: 28, y: 118 + i * 64, w: [300, 380, 220][i], h: 8, fill: "#8b5cf6", radius: 999 })),
    ],
  },
  {
    id: "dialogue",
    name: "Dialogue box",
    category: "Menus",
    w: 720,
    h: 190,
    build: () => [
      L("panel", { name: "Dialogue", x: 0, y: 0, w: 720, h: 190, fill: "#0b0b12", radius: 16, stroke: "#3b3b4a", strokeWidth: 1, shadow: { x: 0, y: 16, blur: 40, spread: 0, color: "#000000aa" } }),
      L("panel", { name: "Portrait", x: 22, y: 24, w: 140, h: 140, fill: "#1b1b26", radius: 12, stroke: "#8b5cf6", strokeWidth: 2 }),
      L("icon", { name: "Speaker", icon: "Ghost", x: 66, y: 68, w: 52, h: 52, fill: "#00000000", stroke: "#c4b5fd", strokeWidth: 1.6 }),
      L("text", { name: "Name", x: 182, y: 26, w: 300, h: 24, text: "THE ARCHIVIST", fontSize: 14, fontWeight: "bold", letterSpacing: 1, align: "left", color: "#c4b5fd" }),
      L("text", { name: "Line", x: 182, y: 58, w: 510, h: 84, text: "You came back. I kept the recording, the one from before the city fell.", fontSize: 16, align: "left", color: "#e5e7eb", lineHeight: 1.5 }),
      L("text", { name: "Hint", x: 500, y: 152, w: 192, h: 20, text: "[E] NEXT   [ESC] CLOSE", fontSize: 10, fontWeight: "bold", align: "right", color: "#4b5563" }),
    ],
  },
  {
    id: "shop-card",
    name: "Shop item",
    category: "Shop",
    w: 280,
    h: 400,
    build: () => [
      L("panel", { name: "Item card", x: 0, y: 0, w: 280, h: 400, fill: "#15151d", radius: 16, stroke: "#2a2a36", strokeWidth: 1 }),
      L("rect", { name: "Art", x: 16, y: 16, w: 248, h: 190, fill: "#2b3a67", fill2: "#5b2333", angle: 140, radius: 12 }),
      L("icon", { name: "Item icon", icon: "Sword", x: 112, y: 84, w: 56, h: 56, fill: "#00000000", stroke: "#ffffff", strokeWidth: 1.6 }),
      L("text", { name: "Item name", x: 16, y: 222, w: 248, h: 30, text: "Void Blade", fontSize: 20, fontWeight: "bold", align: "left", color: "#ffffff" }),
      L("text", { name: "Rarity", x: 16, y: 256, w: 248, h: 20, text: "LEGENDARY", fontSize: 10, fontWeight: "bold", letterSpacing: 2, align: "left", color: "#c084fc" }),
      L("text", { name: "Price", x: 16, y: 288, w: 248, h: 24, text: "1,200 coins", fontSize: 14, align: "left", color: "#ffd166" }),
      L("button", { name: "Buy", x: 16, y: 328, w: 248, h: 52, text: "BUY", fontSize: 16, fontWeight: "bold", fill: "#ef2b3f", radius: 10 }),
    ],
  },
  {
    id: "shop-grid",
    name: "Shop window",
    category: "Shop",
    w: 1000,
    h: 560,
    build: () => [
      L("panel", { name: "Window", x: 0, y: 0, w: 1000, h: 560, fill: "#0d0d13", radius: 20, stroke: "#ffffff", strokeWidth: 1 }),
      L("text", { name: "Heading", x: 40, y: 30, w: 500, h: 44, text: "Item shop", fontSize: 30, fontWeight: "bold", align: "left", color: "#ffffff" }),
      L("icon", { name: "Close", icon: "X", x: 928, y: 36, w: 28, h: 28, fill: "#00000000", stroke: "#9aa0b4", strokeWidth: 2 }),
      L("text", { name: "Tabs", x: 40, y: 92, w: 500, h: 24, text: "FEATURED         WEAPONS         COSMETICS", fontSize: 12, fontWeight: "bold", letterSpacing: 1, align: "left", color: "#ffd166" }),
      ...[0, 1, 2].flatMap((i) => [
        L("panel", { name: `Card ${i + 1}`, x: 40 + i * 306, y: 140, w: 274, h: 380, fill: "#15151d", radius: 16 }),
        L("rect", { name: `Art ${i + 1}`, x: 58 + i * 306, y: 158, w: 238, h: 180, fill: ["#2b3a67", "#5b2333", "#1f3b34"][i], radius: 12 }),
        L("text", { name: `Name ${i + 1}`, x: 58 + i * 306, y: 354, w: 238, h: 28, text: ["Void Blade", "Ember Coat", "Jade Mask"][i], fontSize: 18, fontWeight: "bold", align: "left", color: "#ffffff" }),
        L("text", { name: `Price ${i + 1}`, x: 58 + i * 306, y: 386, w: 238, h: 20, text: `${[1200, 2400, 800][i]} coins`, fontSize: 13, align: "left", color: "#ffd166" }),
        L("button", { name: `Buy ${i + 1}`, x: 58 + i * 306, y: 436, w: 238, h: 48, text: "BUY", fontSize: 15, fontWeight: "bold", fill: "#ef2b3f", radius: 10 }),
      ]),
    ],
  },
  {
    id: "currency-bar",
    name: "Currency bar",
    category: "Shop",
    w: 360,
    h: 46,
    build: () => [
      L("panel", { name: "Bar", x: 0, y: 0, w: 360, h: 46, fill: "#101016", radius: 999, stroke: "#2a2a36", strokeWidth: 1 }),
      L("icon", { name: "Coins", icon: "Coins", x: 16, y: 11, w: 24, h: 24, fill: "#00000000", stroke: "#ffd166", strokeWidth: 2 }),
      L("text", { name: "Coins", x: 48, y: 12, w: 120, h: 22, text: "12,480", fontSize: 15, fontWeight: "bold", align: "left", color: "#ffffff" }),
      L("icon", { name: "Gem", icon: "Gem", x: 190, y: 11, w: 24, h: 24, fill: "#00000000", stroke: "#22d3ee", strokeWidth: 2 }),
      L("text", { name: "Gems", x: 222, y: 12, w: 80, h: 22, text: "320", fontSize: 15, fontWeight: "bold", align: "left", color: "#ffffff" }),
      L("button", { name: "Plus", x: 310, y: 7, w: 34, h: 32, text: "+", fontSize: 20, fontWeight: "bold", fill: "#ef2b3f", radius: 999 }),
    ],
  },
  {
    id: "leaderboard",
    name: "Leaderboard",
    category: "Social",
    w: 360,
    h: 330,
    build: () => [
      L("panel", { name: "Board", x: 0, y: 0, w: 360, h: 330, fill: "#0f0f15", radius: 16, stroke: "#2a2a36", strokeWidth: 1 }),
      L("text", { name: "Title", x: 20, y: 16, w: 320, h: 26, text: "TOP PLAYERS", fontSize: 13, fontWeight: "bold", letterSpacing: 2, align: "left", color: "#ffd166" }),
      ...[0, 1, 2, 3, 4].flatMap((i) => [
        L("panel", { name: `Row ${i + 1}`, x: 12, y: 54 + i * 52, w: 336, h: 44, fill: i === 0 ? "#1d1a10" : "#14141b", radius: 10 }),
        L("text", { name: `Rank ${i + 1}`, x: 24, y: 64 + i * 52, w: 26, h: 24, text: String(i + 1), fontSize: 14, fontWeight: "bold", align: "left", color: i === 0 ? "#ffd166" : "#6b7280" }),
        L("text", { name: `Player ${i + 1}`, x: 60, y: 64 + i * 52, w: 190, h: 24, text: ["Nova", "Kite", "Bruno", "Ash", "Mika"][i], fontSize: 14, fontWeight: "medium", align: "left", color: "#f1f5f9" }),
        L("text", { name: `Score ${i + 1}`, x: 250, y: 64 + i * 52, w: 90, h: 24, text: `${[9840, 8720, 7410, 6120, 5080][i]}`, fontSize: 13, fontWeight: "bold", align: "right", color: "#cbd5e1" }),
      ]),
    ],
  },
  {
    id: "chat",
    name: "Chat feed",
    category: "Social",
    w: 380,
    h: 230,
    build: () => [
      L("panel", { name: "Chat", x: 0, y: 0, w: 380, h: 230, fill: "#0b0b12cc", radius: 12, stroke: "#ffffff", strokeWidth: 1 }),
      L("text", { name: "Line 1", x: 16, y: 16, w: 348, h: 22, text: "Nova: push mid, they are overextending", fontSize: 12, align: "left", color: "#e5e7eb" }),
      L("text", { name: "Line 2", x: 16, y: 44, w: 348, h: 22, text: "Kite: on my way", fontSize: 12, align: "left", color: "#a3a3b8" }),
      L("text", { name: "Line 3", x: 16, y: 72, w: 348, h: 22, text: "SYSTEM: the vault opens in 2:00", fontSize: 12, fontWeight: "bold", align: "left", color: "#ffd166" }),
      L("text", { name: "Line 4", x: 16, y: 100, w: 348, h: 22, text: "Bruno joined the squad", fontSize: 12, align: "left", color: "#34d399" }),
      L("panel", { name: "Input", x: 16, y: 178, w: 348, h: 38, fill: "#ffffff0f", radius: 8, stroke: "#ffffff", strokeWidth: 1 }),
      L("text", { name: "Placeholder", x: 28, y: 188, w: 300, h: 20, text: "Press Enter to chat…", fontSize: 12, align: "left", color: "#6b7280" }),
    ],
  },
  {
    id: "profile",
    name: "Player card",
    category: "Social",
    w: 360,
    h: 150,
    build: () => [
      L("panel", { name: "Profile", x: 0, y: 0, w: 360, h: 150, fill: "#12121a", radius: 16, stroke: "#2a2a36", strokeWidth: 1 }),
      L("circle", { name: "Avatar", x: 20, y: 26, w: 96, h: 96, fill: "#2a1a3a", stroke: "#8b5cf6", strokeWidth: 2 }),
      L("icon", { name: "Avatar icon", icon: "User", x: 52, y: 58, w: 32, h: 32, fill: "#00000000", stroke: "#c4b5fd", strokeWidth: 2 }),
      L("text", { name: "Name", x: 136, y: 30, w: 200, h: 28, text: "Nova_IX", fontSize: 20, fontWeight: "bold", align: "left", color: "#ffffff" }),
      L("text", { name: "Level", x: 136, y: 60, w: 200, h: 20, text: "LEVEL 24 · VOIDRUNNER", fontSize: 11, fontWeight: "bold", letterSpacing: 1, align: "left", color: "#8b5cf6" }),
      L("panel", { name: "XP track", x: 136, y: 92, w: 200, h: 8, fill: "#22222c", radius: 999 }),
      L("rect", { name: "XP fill", x: 136, y: 92, w: 132, h: 8, fill: "#8b5cf6", fill2: "#22d3ee", angle: 0, radius: 999 }),
      L("text", { name: "XP label", x: 136, y: 106, w: 200, h: 18, text: "6,600 / 10,000 XP", fontSize: 10, align: "left", color: "#6b7280" }),
    ],
  },
  {
    id: "toast",
    name: "Toast",
    category: "System",
    w: 380,
    h: 76,
    build: () => [
      L("panel", { name: "Toast", x: 0, y: 0, w: 380, h: 76, fill: "#101016", radius: 12, stroke: "#ffffff", strokeWidth: 1, shadow: { x: 0, y: 12, blur: 30, spread: 0, color: "#000000aa" } }),
      L("circle", { name: "Icon bg", x: 14, y: 18, w: 40, h: 40, fill: "#34d39922", stroke: "#34d399", strokeWidth: 1 }),
      L("icon", { name: "Check", icon: "Check", x: 26, y: 30, w: 16, h: 16, fill: "#00000000", stroke: "#34d399", strokeWidth: 3 }),
      L("text", { name: "Title", x: 68, y: 18, w: 296, h: 22, text: "Quest complete", fontSize: 14, fontWeight: "bold", align: "left", color: "#ffffff" }),
      L("text", { name: "Body", x: 68, y: 42, w: 296, h: 20, text: "+250 coins · Ember Coat unlocked", fontSize: 12, align: "left", color: "#9aa0b4" }),
    ],
  },
  {
    id: "loading",
    name: "Loading screen",
    category: "System",
    w: 640,
    h: 360,
    build: () => [
      L("rect", { name: "Backdrop", x: 0, y: 0, w: 640, h: 360, fill: "#05050a", fill2: "#12050f", angle: 160, radius: 0 }),
      L("text", { name: "Title", x: 0, y: 130, w: 640, h: 54, text: "NEON HEIST", fontSize: 44, fontWeight: "bold", letterSpacing: 6, color: "#ffffff", glow: { color: "#ff2d92", blur: 30 } }),
      L("panel", { name: "Track", x: 120, y: 226, w: 400, h: 8, fill: "#22222c", radius: 999 }),
      L("rect", { name: "Fill", x: 120, y: 226, w: 248, h: 8, fill: "#ff2d92", fill2: "#ff8a3d", angle: 0, radius: 999 }),
      L("text", { name: "Status", x: 120, y: 246, w: 400, h: 20, text: "Loading district… 62%", fontSize: 12, align: "left", color: "#8a8a9c" }),
    ],
  },
  {
    id: "death-screen",
    name: "Death screen",
    category: "System",
    w: 640,
    h: 420,
    build: () => [
      L("rect", { name: "Vignette", x: 0, y: 0, w: 640, h: 420, fill: "#160a0f", fill2: "#00000000", angle: 90, radius: 0 }),
      L("text", { name: "Title", x: 0, y: 74, w: 640, h: 70, text: "YOU DIED", fontSize: 60, fontWeight: "bold", letterSpacing: 6, color: "#ef2b3f", glow: { color: "#ef2b3f", blur: 40 } }),
      L("text", { name: "Killer", x: 0, y: 152, w: 640, h: 24, text: "KILLED BY THE HOLLOW KING", fontSize: 13, fontWeight: "bold", letterSpacing: 3, color: "#fda4af" }),
      L("panel", { name: "Stats", x: 150, y: 206, w: 340, h: 92, fill: "#ffffff08", radius: 12, stroke: "#ffffff", strokeWidth: 1 }),
      L("text", { name: "Stats", x: 170, y: 222, w: 300, h: 60, text: "TIME SURVIVED   12:48\nCOINS EARNED       620", fontSize: 13, align: "left", color: "#e5e7eb", lineHeight: 1.7 }),
      L("button", { name: "Respawn", x: 200, y: 328, w: 240, h: 54, text: "RESPAWN", fontSize: 17, fontWeight: "bold", fill: "#ef2b3f", radius: 10 }),
    ],
  },
  {
    id: "inventory",
    name: "Inventory grid",
    category: "System",
    w: 460,
    h: 420,
    build: () => [
      L("panel", { name: "Inventory", x: 0, y: 0, w: 460, h: 420, fill: "#0d0d14", radius: 18, stroke: "#2a2a36", strokeWidth: 1 }),
      L("text", { name: "Heading", x: 24, y: 20, w: 300, h: 28, text: "INVENTORY", fontSize: 18, fontWeight: "bold", letterSpacing: 2, align: "left", color: "#ffffff" }),
      L("text", { name: "Capacity", x: 300, y: 22, w: 136, h: 22, text: "18 / 24 SLOTS", fontSize: 11, fontWeight: "bold", align: "right", color: "#6b7280" }),
      ...Array.from({ length: 12 }, (_, i) =>
        L("panel", {
          name: `Slot ${i + 1}`,
          x: 24 + (i % 4) * 104,
          y: 64 + Math.floor(i / 4) * 104,
          w: 92,
          h: 92,
          fill: i < 7 ? "#1a1a24" : "#121218",
          radius: 10,
          stroke: i === 2 ? "#ffd166" : "#26262f",
          strokeWidth: i === 2 ? 2 : 1,
        }),
      ),
      L("icon", { name: "Item", icon: "Shield", x: 56, y: 96, w: 28, h: 28, fill: "#00000000", stroke: "#cbd5e1", strokeWidth: 1.8 }),
      L("icon", { name: "Item 2", icon: "Flame", x: 160, y: 96, w: 28, h: 28, fill: "#00000000", stroke: "#fb923c", strokeWidth: 1.8 }),
      L("icon", { name: "Item 3", icon: "Gem", x: 264, y: 96, w: 28, h: 28, fill: "#00000000", stroke: "#22d3ee", strokeWidth: 1.8 }),
    ],
  },
  {
    id: "battle-pass",
    name: "Battle pass",
    category: "Shop",
    w: 900,
    h: 250,
    build: () => [
      L("panel", { name: "Pass", x: 0, y: 0, w: 900, h: 250, fill: "#0f0f16", radius: 16, stroke: "#2a2a36", strokeWidth: 1 }),
      L("text", { name: "Season", x: 24, y: 18, w: 500, h: 28, text: "SEASON 4 PASS", fontSize: 16, fontWeight: "bold", letterSpacing: 3, align: "left", color: "#ffd166" }),
      L("text", { name: "Progress", x: 600, y: 20, w: 270, h: 22, text: "TIER 24 / 60", fontSize: 12, fontWeight: "bold", align: "right", color: "#8a8a9c" }),
      ...Array.from({ length: 7 }, (_, i) => [
        L("panel", { name: `Tier ${i + 1}`, x: 24 + i * 124, y: 62, w: 108, h: 120, fill: i < 4 ? "#1b1a22" : "#121218", radius: 12, stroke: i === 3 ? "#ffd166" : "#26262f", strokeWidth: i === 3 ? 2 : 1 }),
        L("text", { name: `Tier label ${i + 1}`, x: 24 + i * 124, y: 74, w: 108, h: 18, text: `TIER ${21 + i}`, fontSize: 9, fontWeight: "bold", align: "center", color: "#6b7280" }),
        L("icon", { name: `Reward ${i + 1}`, icon: ["Gift", "Crown", "Swords", "Sparkles", "Key", "Scroll", "Star"][i], x: 66 + i * 124, y: 104, w: 28, h: 28, fill: "#00000000", stroke: i < 4 ? "#e5e7eb" : "#4b5563", strokeWidth: 1.8 }),
      ]).flat(),
      L("panel", { name: "Track", x: 24, y: 204, w: 852, h: 8, fill: "#22222c", radius: 999 }),
      L("rect", { name: "Fill", x: 24, y: 204, w: 400, h: 8, fill: "#ffd166", fill2: "#ff8a3d", angle: 0, radius: 999 }),
    ],
  },
  {
    id: "tab-bar",
    name: "Tab bar",
    category: "Forms",
    w: 420,
    h: 48,
    build: () => [
      L("panel", { name: "Tabs", x: 0, y: 0, w: 420, h: 48, fill: "#12121a", radius: 10, stroke: "#26262f", strokeWidth: 1 }),
      ...["WEAPONS", "ARMOR", "ITEMS", "MAP"].map((label, i) =>
        L("text", { name: label, x: i * 105, y: 14, w: 105, h: 20, text: label, fontSize: 11, fontWeight: "bold", letterSpacing: 1, align: "center", color: i === 0 ? "#ffffff" : "#6b7280" }),
      ),
      L("rect", { name: "Active underline", x: 12, y: 42, w: 81, h: 3, fill: "#ef2b3f", radius: 999 }),
    ],
  },
  {
    id: "toggle",
    name: "Toggle",
    category: "Forms",
    w: 360,
    h: 44,
    build: () => [
      L("text", { name: "Label", x: 0, y: 12, w: 240, h: 22, text: "Enable voice chat", fontSize: 13, align: "left", color: "#e5e7eb" }),
      L("panel", { name: "Track", x: 296, y: 9, w: 64, h: 26, fill: "#10b981", radius: 999 }),
      L("circle", { name: "Knob", x: 336, y: 11, w: 22, h: 22, fill: "#ffffff", radius: 999 }),
    ],
  },
  {
    id: "input",
    name: "Text field",
    category: "Forms",
    w: 360,
    h: 76,
    build: () => [
      L("text", { name: "Label", x: 0, y: 0, w: 360, h: 18, text: "DISPLAY NAME", fontSize: 10, fontWeight: "bold", letterSpacing: 1, align: "left", color: "#8a8a9c" }),
      L("panel", { name: "Field", x: 0, y: 24, w: 360, h: 52, fill: "#ffffff08", radius: 10, stroke: "#ef2b3f", strokeWidth: 1 }),
      L("text", { name: "Value", x: 16, y: 39, w: 320, h: 22, text: "Nova_IX", fontSize: 14, align: "left", color: "#ffffff" }),
    ],
  },
  {
    id: "notification",
    name: "Notification",
    category: "System",
    w: 380,
    h: 96,
    build: () => [
      L("panel", { name: "Notice", x: 0, y: 0, w: 380, h: 96, fill: "#15151f", radius: 12, stroke: "#ffd166", strokeWidth: 1, shadow: { x: 0, y: 10, blur: 26, spread: 0, color: "#000000aa" } }),
      L("icon", { name: "Warning", icon: "TriangleAlert", x: 16, y: 16, w: 24, h: 24, fill: "#00000000", stroke: "#ffd166", strokeWidth: 2 }),
      L("text", { name: "Title", x: 52, y: 16, w: 310, h: 22, text: "Server restarting", fontSize: 14, fontWeight: "bold", align: "left", color: "#ffffff" }),
      L("text", { name: "Body", x: 52, y: 42, w: 310, h: 40, text: "Save your progress. You will be moved to a new server in 30 seconds.", fontSize: 12, align: "left", color: "#9aa0b4", lineHeight: 1.4 }),
    ],
  },
  {
    id: "key-hint",
    name: "Key hint",
    category: "HUD",
    w: 190,
    h: 40,
    build: () => [
      L("panel", { name: "Key", x: 0, y: 0, w: 40, h: 40, fill: "#ffffff12", radius: 8, stroke: "#ffffff", strokeWidth: 1 }),
      L("text", { name: "Key letter", x: 0, y: 10, w: 40, h: 22, text: "E", fontSize: 16, fontWeight: "bold", align: "center", color: "#ffffff" }),
      L("text", { name: "Action", x: 52, y: 10, w: 138, h: 22, text: "INTERACT", fontSize: 11, fontWeight: "bold", letterSpacing: 1, align: "left", color: "#cbd5e1" }),
    ],
  },
  {
    id: "damage-number",
    name: "Damage number",
    category: "HUD",
    w: 140,
    h: 80,
    build: () => [
      L("text", { name: "Damage", x: 0, y: 0, w: 140, h: 64, text: "1,284", fontSize: 46, fontWeight: "bold", color: "#fbbf24", glow: { color: "#f59e0b", blur: 18 }, stroke: "#451a03", strokeWidth: 2 }),
      L("text", { name: "Crit", x: 0, y: 54, w: 140, h: 20, text: "CRITICAL", fontSize: 10, fontWeight: "bold", letterSpacing: 3, color: "#fbbf24" }),
    ],
  },
  {
    id: "team-card",
    name: "Team card",
    category: "Social",
    w: 300,
    h: 96,
    build: () => [
      L("panel", { name: "Team", x: 0, y: 0, w: 300, h: 96, fill: "#101016", radius: 12, stroke: "#22d3ee", strokeWidth: 1 }),
      L("circle", { name: "Avatar", x: 16, y: 22, w: 52, h: 52, fill: "#0e4a63", stroke: "#22d3ee", strokeWidth: 1.5 }),
      L("text", { name: "Name", x: 82, y: 20, w: 180, h: 24, text: "Kite", fontSize: 15, fontWeight: "bold", align: "left", color: "#ffffff" }),
      L("text", { name: "Role", x: 82, y: 44, w: 180, h: 18, text: "SCOUT · 98 HP", fontSize: 10, fontWeight: "bold", letterSpacing: 1, align: "left", color: "#22d3ee" }),
      L("panel", { name: "HP track", x: 82, y: 70, w: 198, h: 6, fill: "#22222c", radius: 999 }),
      L("rect", { name: "HP fill", x: 82, y: 70, w: 190, h: 6, fill: "#22c55e", radius: 999 }),
    ],
  },
  {
    id: "crate",
    name: "Crate card",
    category: "Shop",
    w: 300,
    h: 330,
    build: () => [
      L("panel", { name: "Crate", x: 0, y: 0, w: 300, h: 330, fill: "#15151d", radius: 16, stroke: "#c084fc", strokeWidth: 1, shadow: { x: 0, y: 0, blur: 32, spread: 0, color: "#8b5cf644" } }),
      L("rect", { name: "Glow bg", x: 40, y: 26, w: 220, h: 160, fill: "#8b5cf622", radius: 14 }),
      L("icon", { name: "Crate icon", icon: "Package", x: 120, y: 78, w: 60, h: 60, fill: "#00000000", stroke: "#c084fc", strokeWidth: 1.6 }),
      L("text", { name: "Name", x: 20, y: 204, w: 260, h: 28, text: "Void Crate", fontSize: 20, fontWeight: "bold", color: "#ffffff" }),
      L("text", { name: "Odds", x: 20, y: 234, w: 260, h: 20, text: "1.2% legendary · 8% epic", fontSize: 11, color: "#9aa0b4" }),
      L("button", { name: "Open", x: 20, y: 266, w: 260, h: 48, text: "OPEN · 450", fontSize: 15, fontWeight: "bold", fill: "#8b5cf6", fill2: "#c084fc", angle: 135, radius: 10 }),
    ],
  },
  {
    id: "stream-overlay",
    name: "Stream overlay",
    category: "HUD",
    w: 380,
    h: 110,
    build: () => [
      L("panel", { name: "Overlay", x: 0, y: 0, w: 380, h: 110, fill: "#0b0b12dd", radius: 12, stroke: "#ef2b3f", strokeWidth: 2 }),
      L("circle", { name: "Live dot", x: 18, y: 20, w: 12, h: 12, fill: "#ef2b3f", radius: 999 }),
      L("text", { name: "Live", x: 38, y: 16, w: 100, h: 20, text: "LIVE", fontSize: 12, fontWeight: "bold", letterSpacing: 2, align: "left", color: "#ef2b3f" }),
      L("text", { name: "Viewers", x: 240, y: 16, w: 120, h: 20, text: "1,284 watching", fontSize: 11, align: "right", color: "#9aa0b4" }),
      L("text", { name: "Title", x: 18, y: 48, w: 344, h: 26, text: "Night City speedrun · WR attempt", fontSize: 15, fontWeight: "bold", align: "left", color: "#ffffff" }),
      L("text", { name: "Sub", x: 18, y: 78, w: 344, h: 20, text: "!discord · !loadout · !settings", fontSize: 11, align: "left", color: "#6b7280" }),
    ],
  },
];

export const BLOCK_CATEGORIES = ["HUD", "Menus", "Shop", "Social", "System", "Forms"] as const;
