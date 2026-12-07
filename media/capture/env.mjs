import fs from "node:fs";
const buf = fs.readFileSync(process.argv[2]);
const x = new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4);
const sr = 11025;
function biquad(sig, type, f0, q = 0.707) {
  const w = 2 * Math.PI * f0 / sr, a = Math.sin(w) / (2 * q), c = Math.cos(w);
  let b0, b1, b2; const a0 = 1 + a, a1 = -2 * c, a2 = 1 - a;
  if (type === "lp") { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; } else { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; }
  const y = new Float32Array(sig.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < sig.length; i++) { const v = (b0 * sig[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = sig[i]; y2 = y1; y1 = v; y[i] = v; }
  return y;
}
const lo = biquad(biquad(x, "lp", 120), "lp", 120), hi = biquad(biquad(x, "hp", 4000), "hp", 4000);
const w = Math.round(sr * 0.25);
const db = (a, s, e) => { let t = 0; for (let i = s; i < e; i++) t += a[i] * a[i]; return 10 * Math.log10(t / (e - s) + 1e-12); };
const from = +(process.argv[3] ?? 0), to = +(process.argv[4] ?? 40);
for (let t = from; t < to; t += 0.25) {
  const s = Math.round(t * sr), e = s + w; if (e > x.length) break;
  const A = db(x, s, e), L = db(lo, s, e), H = db(hi, s, e);
  console.log(t.toFixed(2).padStart(6), "all", A.toFixed(1).padStart(6), "low", L.toFixed(1).padStart(6), "hi", H.toFixed(1).padStart(6), "#".repeat(Math.max(0, Math.round((L + 40) / 1.5))));
}
