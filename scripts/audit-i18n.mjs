// Audits the UI dictionaries in src/i18n/strings/:
//  - every language covers every key of the English source table,
//  - no value is empty or a raw "{key}" placeholder,
//  - {placeholders} match the English string exactly,
//  - values that are identical to English in ALL languages are flagged
//    (brand names like "Modelz" are fine — anything else is suspicious).
// Run: node scripts/audit-i18n.mjs   (also: npm run i18n:audit)
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "src", "i18n", "strings");

function parseTable(file) {
  const src = readFileSync(file, "utf8");
  const out = {};
  const re = /"([^"]+)":\s*"((?:\\.|[^"\\])*)"/g;
  let m;
  while ((m = re.exec(src))) out[m[1]] = m[2].replace(/\\"/g, '"').replace(/\\\\/g, "\\");
  return out;
}

const enPath = join(dir, "en.ts");
if (!existsSync(enPath)) {
  console.error("No source dictionary at src/i18n/strings/en.ts");
  process.exit(1);
}
const en = parseTable(enPath);
const enKeys = Object.keys(en);
const placeholders = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");

let errors = 0;
let warnings = 0;
const files = readdirSync(dir).filter((f) => f.endsWith(".ts") && f !== "en.ts");
console.log(`Source: en (${enKeys.length} keys)`);
for (const f of ["en.ts"].concat(files)) {
  const code = f.replace(/\.ts$/, "");
  const fpath = join(dir, f);
  const table = parseTable(fpath);
  const missing = enKeys.filter((k) => !(k in table));
  const extra = Object.keys(table).filter((k) => !(k in en));
  for (const k of missing) { console.error(`✗ ${code}: missing key "${k}"`); errors++; }
  for (const k of extra) { console.error(`✗ ${code}: unknown key "${k}"`); errors++; }
  for (const k of enKeys) {
    const v = table[k];
    if (v === undefined) continue;
    if (!v.trim()) { console.error(`✗ ${code}: empty value for "${k}"`); errors++; }
    if (v === k) { console.error(`✗ ${code}: value of "${k}" is the key itself`); errors++; }
    if (placeholders(v) !== placeholders(en[k])) {
      console.error(`✗ ${code}: placeholders of "${k}" differ (en: ${placeholders(en[k]) || "—"}, got: ${placeholders(v) || "—"})`);
      errors++;
    }
  }
  console.log(`✓ ${code}: ${Object.keys(table).length}/${enKeys.length} keys`);
}

// identical-to-English everywhere → likely untranslated (except brand/proper nouns)
console.log("\nIdentical to English in every language (review — brand names OK):");
const tables = files.map((f) => ({ code: f.replace(/\.ts$/, ""), t: parseTable(join(dir, f)) }));
for (const k of enKeys) {
  if (tables.every(({ t }) => t[k] === en[k])) console.log(`  · ${k} = "${en[k]}"`);
}
console.log(`\n${errors ? `FAILED with ${errors} error(s)` : "OK — all dictionaries complete and consistent"}`);
process.exit(errors ? 1 : 0);
