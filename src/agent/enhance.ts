import type { AssetMode, Studio } from "../core/types";
import { estimateTokens } from "../store/quota";

/**
 * Prompt enhancement.
 *
 * It is deterministic and local: no model call, no extra quota. The enhancer keeps the user's
 * words verbatim, detects which production dimensions the brief leaves open (silhouette, palette,
 * materials, animation, platform, scale…) and appends only those, in the brief's own language.
 * That keeps the added text short (about +30-60% tokens) and the agent's intent intact.
 */

export type EnhanceStyle = "precise" | "creative";

export interface EnhanceOptions {
  style?: EnhanceStyle;
  mode?: AssetMode;
  studio?: Studio;
  size?: string;
  animate?: boolean;
  target?: string;
}

export interface EnhanceResult {
  text: string;
  /** Dimensions that were filled in, for the UI chips */
  added: string[];
  before: number;
  after: number;
}

type Lang = "fr" | "en";

const FRENCH = /[àâçéèêëîïôûùüÿœ]|\b(un|une|des|le|la|les|avec|pour|qui|dans|sur|sans|doit|être|plus)\b/gi;

function detectLanguage(input: string): Lang {
  const accents = (input.match(/[àâçéèêëîïôûùüÿœ]/gi) ?? []).length;
  const words = (input.match(FRENCH) ?? []).length;
  return accents > 0 || words >= 3 ? "fr" : "en";
}

const CATEGORY_RULES: { id: string; fr: string; en: string; test: RegExp }[] = [
  { id: "character", fr: "personnage", en: "character", test: /personnage|h[ée]ros|guerrier|chevalier|knight|character|hero|warrior|npc|mage|soldat/i },
  { id: "creature", fr: "créature", en: "creature", test: /cr[ée]ature|monstre|dragon|b[êe]te|creature|monster|beast|pet|golem/i },
  { id: "weapon", fr: "arme", en: "weapon", test: /arme|épée|epee|hache|lance|pistolet|fusil|sword|axe|spear|gun|weapon|bow|arc/i },
  { id: "building", fr: "bâtiment", en: "building", test: /maison|b[âa]timent|tour|ch[âa]teau|temple|house|building|tower|castle|shop|cabin/i },
  { id: "vehicle", fr: "véhicule", en: "vehicle", test: /v[ée]hicule|voiture|moto|bateau|avion|car|vehicle|bike|boat|plane|tank/i },
  { id: "prop", fr: "prop", en: "prop", test: /objet|coffre|baril|caisse|lanterne|prop|chest|barrel|crate|lantern|item|pickup/i },
  { id: "environment", fr: "environnement", en: "environment", test: /arbre|for[êe]t|rocher|terrain|île|ile|tree|forest|rock|terrain|island|nature/i },
  { id: "effect", fr: "effet", en: "effect", test: /effet|explosion|particule|aura|slash|impact|effect|particle|beam|trail|vfx/i },
  { id: "sound", fr: "son", en: "sound", test: /son|bruit|impact|pas|ambiance|sound|sfx|footstep|noise|whoosh|crackle/i },
];

const SIGNALS = {
  palette: /couleur|palette|teinte|color|colour|hue|dor[ée]|rouge|bleu|vert|noir|blanc|gold|red|blue|green|black|white|violet|mint|orange/i,
  style: /style|low.?poly|voxel|r[ée]aliste|cartoon|stylis[ée]|pixel|realistic|stylized|chibi|faceted|smooth/i,
  material: /bois|m[ée]tal|pierre|cuir|tissu|verre|cristal|wood|metal|stone|leather|fabric|glass|crystal|rough|gloss/i,
  anatomy: /t[êe]te|bras|jambe|torse|aile|queue|tentacule|head|arm|leg|torso|wing|tail|tentacle|silhouette|proportion/i,
  motion: /animation|anim[ée]|idle|walk|marche|attack|attaque|rig|squelette|skeleton|pose|loop|boucle/i,
  details: /d[ée]tail|gravure|rune|[ée]cusson|embl[èe]me|d[ée]chirure|rayure|detail|engraving|badge|emblem|scratch|trim/i,
  platform: /roblox|studio|glb|gltf|fbx|export|stud|unity|unreal/i,
  scale: /\b\d+\s*(voxel|stud|cm|m|unit|pixel)|\b(petit|grand|small|large|huge|mini)\b/i,
};

function categoryOf(input: string) {
  const found = CATEGORY_RULES.find((c) => c.test.test(input));
  return found ?? { id: "asset", fr: "asset", en: "asset" };
}

const MODE_HINT: Record<AssetMode, { fr: string; en: string }> = {
  pixel: {
    fr: "Silhouette lisible en voxels : formes par blocs, pas de détail plus fin qu'un voxel, contours nets sur les 4 vues.",
    en: "Readable voxel silhouette: blocky forms, no detail finer than one voxel, clean outline from all four views.",
  },
  lowpoly: {
    fr: "Low Poly faceté : grands plans, segments minimaux (cylindres 6-10, icosphères détail 0-1), moins de 8k triangles, palette de 4 à 8 couleurs + 1-2 accents.",
    en: "Faceted low poly: large planes, minimal segments (cylinders 6-10, icospheres detail 0-1), under 8k triangles, 4-8 colors + 1-2 accents.",
  },
  normal: {
    fr: "Maillage lissé avec matériaux PBR (rugosité, métal, émission), biseaux légers sur les arêtes dures, formes organiques restylisées.",
    en: "Smooth mesh with PBR materials (roughness, metal, emissive), light bevels on hard edges, stylized organic forms.",
  },
};

const STUDIO_HINT: Record<Exclude<Studio, "model">, { fr: string; en: string }> = {
  animatorz: {
    fr: "Animation avec anticipation, poids et follow-through ; clés aux extrêmes, boucle propre, pieds qui ne glissent pas.",
    en: "Animation with anticipation, weight and follow-through; keys at the extremes, a clean loop, no foot sliding.",
  },
  soundz: {
    fr: "Son construit par couches : transitoire net (< 5 ms), corps, queue ; 2 à 4 couches avec leur propre timing.",
    en: "Layered sound: sharp transient (< 5 ms), body, tail; 2-4 layers with their own timing.",
  },
  visualz: {
    fr: "Trois temps de lecture : flash court, forme principale, dissipation lente ; cœur chaud, bords plus froids.",
    en: "Three beats: short bright flash, main shape, slow dissipation; hot core, cooler edges.",
  },
  roblox: {
    fr: "Respecter les conventions du lieu (nommage, dossiers, style de scripts) et tester dans un play test avant de conclure.",
    en: "Follow the place's conventions (naming, folders, script style) and verify with a play test before finishing.",
  },
};

const SIZE_HINT: Record<string, { fr: string; en: string }> = {
  s: { fr: "taille petite (environ 16 unités sur la plus grande dimension)", en: "small (about 16 units on the longest side)" },
  m: { fr: "taille moyenne (environ 32 unités)", en: "medium (about 32 units)" },
  l: { fr: "taille grande (environ 64 unités)", en: "large (about 64 units)" },
  xl: { fr: "taille très grande (100-120 unités)", en: "huge (100-120 units)" },
};

export function enhancePrompt(input: string, opts: EnhanceOptions = {}): EnhanceResult {
  const original = input.trim();
  if (!original) return { text: "", added: [], before: 0, after: 0 };
  const lang = detectLanguage(original);
  const fr = lang === "fr";
  const studio = opts.studio ?? "model";
  const mode = opts.mode ?? "pixel";
  const cat = categoryOf(original);
  const creative = opts.style === "creative";
  const filled: string[] = [];
  const lines: string[] = [];

  if (!SIGNALS.style.test(original)) {
    lines.push(fr ? "Style : cohérent avec le reste du projet, formes lisibles, pas de réalisme photographique." : "Style: coherent with the rest of the project, readable forms, no photographic realism.");
    filled.push(fr ? "Style" : "Style");
  }
  if (!SIGNALS.palette.test(original)) {
    lines.push(
      creative
        ? fr
          ? "Palette : une couleur dominante, une secondaire, un accent chaud pour les points d'intérêt ; saturation tenue, pas de gris boueux."
          : "Palette: one dominant color, one secondary, a warm accent on the points of interest; restrained saturation, no muddy greys."
        : fr
          ? "Palette : 4 à 6 couleurs de base + 1 accent, cohérentes entre les faces."
          : "Palette: 4-6 base colors + 1 accent, consistent across faces.",
    );
    filled.push(fr ? "Palette" : "Palette");
  }
  if (!SIGNALS.material.test(original) && studio !== "soundz") {
    lines.push(fr ? "Matériaux : distinguer les surfaces par la rugosité et la teinte (métal plus sombre et réfléchissant, bois mat, tissu doux)." : "Materials: separate surfaces by roughness and tint (metal darker and reflective, wood matte, cloth soft).");
    filled.push(fr ? "Matériaux" : "Materials");
  }
  if (!SIGNALS.anatomy.test(original) && (cat.id === "character" || cat.id === "creature")) {
    lines.push(fr ? "Proportions : tête et mains légèrement surdimensionnées, membres en trois segments, silhouette reconnaissable à contre-jour." : "Proportions: slightly oversized head and hands, three-segment limbs, silhouette readable against the light.");
    filled.push(fr ? "Proportions" : "Proportions");
  }
  if (!SIGNALS.details.test(original)) {
    lines.push(fr ? "Détails : 2 ou 3 éléments qui racontent l'usage (usure, attaches, gravures), pas de bruit visuel." : "Details: 2-3 elements that tell a story of use (wear, straps, engravings), no visual noise.");
    filled.push(fr ? "Détails" : "Details");
  }
  if (studio === "model" && opts.animate && !SIGNALS.motion.test(original)) {
    lines.push(
      fr
        ? "Rig : hiérarchie de parts nommées avec pivots corrects, puis Idle + une animation d'action adaptée (attaque, marche, ouverture…)."
        : "Rig: a hierarchy of named parts with correct pivots, then an Idle + a fitting action clip (attack, walk, open…).",
    );
    filled.push(fr ? "Rig & animation" : "Rig & animation");
  }
  if (!SIGNALS.platform.test(original) && (studio === "roblox" || studio === "model")) {
    lines.push(fr ? "Sortie : prête pour Roblox (Y vers le haut, face vers -Z, échelle en studs) sans retouche manuelle." : "Output: Roblox-ready (Y up, front facing -Z, stud scale) with no manual cleanup.");
    filled.push(fr ? "Cible Roblox" : "Roblox target");
  }
  if (!SIGNALS.scale.test(original) && opts.size && SIZE_HINT[opts.size]) {
    lines.push(`${fr ? "Échelle" : "Scale"} : ${SIZE_HINT[opts.size][fr ? "fr" : "en"]}.`);
    filled.push(fr ? "Échelle" : "Scale");
  }

  const craft = studio === "model" ? MODE_HINT[mode][fr ? "fr" : "en"] : STUDIO_HINT[studio][fr ? "fr" : "en"];
  const quality = fr
    ? `Barre de qualité : ${craft} Vérifier avec un rendu (4 vues) et corriger proportions, symétrie, trous et couleurs avant de terminer.`
    : `Quality bar: ${craft} Check with a render (four views) and fix proportions, symmetry, gaps and colors before finishing.`;

  const head = fr ? "Brief" : "Brief";
  const body = [
    `${head}: ${original}`,
    "",
    fr ? "À respecter en plus (n'invente pas au-delà) :" : "Also respect (do not invent beyond this):",
    ...lines.map((l) => `- ${l}`),
    "",
    quality,
  ].join("\n");

  const before = estimateTokens(original);
  const after = estimateTokens(body);
  return { text: body, added: filled, before, after };
}

/** Dimensions the brief leaves open, shown before the user applies the enhancement. */
export function missingDimensions(input: string, opts: EnhanceOptions = {}): string[] {
  const fr = detectLanguage(input) === "fr";
  const cat = categoryOf(input);
  const out: string[] = [];
  if (!SIGNALS.palette.test(input)) out.push(fr ? "palette" : "palette");
  if (!SIGNALS.style.test(input)) out.push(fr ? "style" : "style");
  if (!SIGNALS.material.test(input) && (opts.studio ?? "model") !== "soundz") out.push(fr ? "matériaux" : "materials");
  if (!SIGNALS.details.test(input)) out.push(fr ? "détails" : "details");
  if (!SIGNALS.anatomy.test(input) && (cat.id === "character" || cat.id === "creature")) out.push(fr ? "proportions" : "proportions");
  if (opts.animate && !SIGNALS.motion.test(input)) out.push(fr ? "animation" : "animation");
  return out;
}
