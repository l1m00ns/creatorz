// Builds the Creatorz AI provider catalog (public/catalog.json) and provider logos (public/providers/*).
// Sources: models.dev (providers + models + logos), LiteLLM OpenAI-compatible providers, OpenRouter upstream
// providers (reachable through OpenRouter routing), well-known OpenAI-compatible APIs and local runtimes.
// Usage: node scripts/build-catalog.mjs [--no-logos]
import { mkdirSync, writeFileSync, existsSync, readdirSync, unlinkSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const logoDir = join(root, "public", "providers");
const withLogos = !process.argv.includes("--no-logos");
mkdirSync(logoDir, { recursive: true });

const getJson = async (url) => {
  const r = await fetch(url, { headers: { "user-agent": "creatorz-catalog" } });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
};

console.log("Fetching sources…");
const [md, ll, orRaw, orModelsRaw] = await Promise.all([
  getJson("https://models.dev/api.json"),
  getJson("https://raw.githubusercontent.com/BerriAI/litellm/main/litellm/llms/openai_like/providers.json").catch(() => ({})),
  getJson("https://openrouter.ai/api/v1/providers").catch(() => ({ data: [] })),
  getJson("https://openrouter.ai/api/v1/models").catch(() => ({ data: [] })),
]);
const orProviders = orRaw.data ?? [];

// OpenRouter's own models API is more complete than its models.dev entry (same mapping as src/providers/live.ts)
const round = (n) => Math.round(n * 1000) / 1000;
const orModels = (orModelsRaw.data ?? [])
  .filter((m) => m.supported_parameters?.includes("tools") && !m.id.startsWith("~") && !m.id.endsWith(":batch"))
  .sort((a, b) => (b.created ?? 0) - (a.created ?? 0))
  .map((m) => {
    const pin = Number(m.pricing?.prompt ?? 0) * 1e6;
    const pout = Number(m.pricing?.completion ?? 0) * 1e6;
    const priced = pin >= 0 && pout >= 0;
    const free = m.id.endsWith(":free") || (priced && pin === 0 && pout === 0);
    const f = 1 | (m.architecture?.input_modalities?.includes("image") ? 2 : 0) | (m.supported_parameters?.includes("reasoning") ? 4 : 0) | (free ? 16 : 0);
    const o = { i: m.id, n: m.name ?? m.id, f };
    if (m.context_length) o.c = m.context_length;
    if (priced && (pin || pout)) o.p = [round(pin), round(pout)];
    if (m.created) o.d = new Date(m.created * 1000).toISOString().slice(0, 10);
    return o;
  });

// ------------------------------------------------------------------ protocol defaults
const NPM_BASE = {
  "@ai-sdk/openai": "https://api.openai.com/v1",
  "@ai-sdk/anthropic": "https://api.anthropic.com",
  "@ai-sdk/google": "https://generativelanguage.googleapis.com/v1beta/openai",
  "@ai-sdk/groq": "https://api.groq.com/openai/v1",
  "@ai-sdk/mistral": "https://api.mistral.ai/v1",
  "@ai-sdk/xai": "https://api.x.ai/v1",
  "@ai-sdk/cerebras": "https://api.cerebras.ai/v1",
  "@ai-sdk/perplexity": "https://api.perplexity.ai",
  "@ai-sdk/togetherai": "https://api.together.xyz/v1",
  "@ai-sdk/deepinfra": "https://api.deepinfra.com/v1/openai",
  "@ai-sdk/cohere": "https://api.cohere.ai/compatibility/v1",
  "@openrouter/ai-sdk-provider": "https://openrouter.ai/api/v1",
  "@ai-sdk/gateway": "https://ai-gateway.vercel.sh/v1",
  "venice-ai-sdk-provider": "https://api.venice.ai/api/v1",
  "@aihubmix/ai-sdk-provider": "https://aihubmix.com/v1",
};
const OVERRIDES = {
  "amazon-bedrock": { baseUrl: "https://bedrock-runtime.us-east-1.amazonaws.com/openai/v1", editBase: true, env: ["AWS_BEARER_TOKEN_BEDROCK"], note: "Use a Bedrock API key (bearer token). Change the region in the URL if needed." },
  azure: { baseUrl: "https://YOUR-RESOURCE.openai.azure.com/openai/v1", needsBaseUrl: true, auth: "api-key", note: "Replace YOUR-RESOURCE with your Azure OpenAI resource name; use a deployment name as model." },
  "azure-cognitive-services": { baseUrl: "https://YOUR-RESOURCE.cognitiveservices.azure.com/openai/v1", needsBaseUrl: true, auth: "api-key" },
  "google-vertex": { baseUrl: "https://LOCATION-aiplatform.googleapis.com/v1/projects/PROJECT/locations/LOCATION/endpoints/openapi", needsBaseUrl: true, note: "Paste an access token (gcloud auth print-access-token) as the key." },
  "google-vertex-anthropic": { protocol: "anthropic", baseUrl: "", needsBaseUrl: true, note: "Point to an Anthropic-compatible proxy for Vertex." },
  watsonx: { needsBaseUrl: true },
  "sap-ai-core": { needsBaseUrl: true },
  gitlab: { needsBaseUrl: true },
  "salad-cloud": { needsBaseUrl: true },
  "cloudflare-ai-gateway": { baseUrl: "https://gateway.ai.cloudflare.com/v1/ACCOUNT_ID/GATEWAY/compat", needsBaseUrl: true },
  "merge-gateway": { needsBaseUrl: true },
  qvac: { needsBaseUrl: true },
};

// ------------------------------------------------------------------ categories
const POPULAR = [
  "freebuff", "anthropic", "openai", "google", "openrouter", "xai", "mistral", "deepseek", "groq", "togetherai", "fireworks-ai", "cerebras",
  "moonshotai", "zai", "alibaba", "minimax", "perplexity", "cohere", "amazon-bedrock", "azure", "google-vertex", "nvidia",
  "huggingface", "deepinfra", "vercel", "github-copilot", "ollama", "lmstudio", "novita-ai", "sambanova", "ai21",
];
const GATEWAY = /router|gateway|openrouter|requesty|aihubmix|302ai|zenmux|helicone|litellm|portkey|unify|martian|glama|edenai|aimlapi|vercel|^poe$|^kilo$|anyapi|crossmodel|keywordsai|openpipe|bothub|cline|opencode|vivgrid|ofox|nano-gpt|kenari/;
const CHINA = /(-cn$|-cn-|zhipu|^zai|moonshot|minimax|alibaba|bailing|siliconflow|volcengine|tencent|baidu|qianfan|hunyuan|stepfun|xiaomi|sensenova|modelscope|moark|qiniu|302ai|spark|baichuan|01ai|infini|ppio|longcat|kimi|qihang|jiekou|scnet|ebcloud|kuae|daoxe|deepseek|meganova|qwen)/;
const ENTERPRISE = /(azure|bedrock|vertex|watsonx|sap-|databricks|snowflake|^oci$|ovhcloud|scaleway|stackit|hetzner|infomaniak|digitalocean|vultr|gitlab|github|nvidia|cloudflare|ibm|oracle)/;
function categoryOf(id, local) {
  if (local) return "local";
  if (id.startsWith("custom")) return "custom";
  if (GATEWAY.test(id)) return "gateway";
  if (ENTERPRISE.test(id)) return "enterprise";
  if (CHINA.test(id)) return "china";
  return "cloud";
}

const host = (u) => {
  try {
    return new URL(u).hostname.replace(/^(api|docs|platform|console|www|inference|cloud|portal|developers?)\./, "");
  } catch {
    return "";
  }
};

const titleCase = (id) =>
  id
    .split(/[-_]/)
    .map((w) => (w.length <= 3 && /^[a-z]+$/.test(w) && !["ai"].includes(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
    .join(" ")
    .replace(/\bAi\b/g, "AI");

// ------------------------------------------------------------------ build entries
const entries = [];
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "").replace(/(ai|inc|cloud|api|labs)$/, "");
const seen = new Set();
const mark = (...keys) => keys.forEach((k) => k && seen.add(norm(k)));
const isSeen = (...keys) => keys.some((k) => k && seen.has(norm(k)));

function compactModels(models, providerId = "") {
  // cost 0 on subscription "plan" providers means "included in the plan", not free
  const canBeFree = !/plan|coding/.test(providerId);
  return Object.values(models ?? {})
    .filter((m) => m.tool_call)
    .sort((a, b) => String(b.release_date ?? "").localeCompare(String(a.release_date ?? "")))
    .map((m) => {
      const free = canBeFree && m.cost && (m.cost.input ?? 0) === 0 && (m.cost.output ?? 0) === 0;
      const f = (m.tool_call ? 1 : 0) | (m.attachment || m.modalities?.input?.includes("image") ? 2 : 0) | (m.reasoning ? 4 : 0) | (m.open_weights ? 8 : 0) | (free ? 16 : 0);
      const o = { i: m.id, n: m.name ?? m.id, f };
      if (m.limit?.context) o.c = m.limit.context;
      if (m.cost && (m.cost.input || m.cost.output)) o.p = [m.cost.input ?? 0, m.cost.output ?? 0];
      if (m.release_date) o.d = m.release_date;
      // effort levels feed the effort picker; descriptions only where the local agents' pickers show them
      const efforts = m.reasoning_options?.find((r) => r.type === "effort")?.values;
      if (efforts?.length) o.e = efforts;
      if (m.description && (providerId === "anthropic" || providerId === "openai")) o.s = m.description;
      return o;
    });
}

for (const [id, p] of Object.entries(md)) {
  const ov = OVERRIDES[id] ?? {};
  const protocol = ov.protocol ?? (p.npm === "@ai-sdk/anthropic" ? "anthropic" : "openai");
  let baseUrl = ov.baseUrl ?? p.api ?? NPM_BASE[p.npm] ?? "";
  if (protocol === "anthropic") baseUrl = baseUrl.replace(/\/v1\/?$/, "");
  const needsBaseUrl = !!ov.needsBaseUrl || !baseUrl || baseUrl.includes("${");
  entries.push({
    id,
    name: p.name,
    protocol,
    baseUrl: baseUrl.includes("${") ? baseUrl.replace(/\$\{([A-Z_]+)\}/g, "$1") : baseUrl,
    needsBaseUrl,
    editBase: !!ov.editBase,
    auth: ov.auth ?? (protocol === "anthropic" ? "x-api-key" : "bearer"),
    env: ov.env ?? p.env ?? [],
    doc: p.doc,
    site: host(p.doc || p.api || ""),
    note: ov.note,
    keyOptional: /127\.0\.0\.1|localhost/.test(baseUrl),
    local: /127\.0\.0\.1|localhost/.test(baseUrl) || undefined,
    source: "models.dev",
    models: compactModels(p.models, id),
  });
  mark(id, p.name);
}

const LL_SKIP = new Set(["assemblyai"]);
for (const [id, p] of Object.entries(ll)) {
  if (LL_SKIP.has(id) || isSeen(id)) continue;
  entries.push({
    id: id.replace(/_/g, "-"),
    name: titleCase(id),
    protocol: "openai",
    baseUrl: String(p.base_url ?? "").replace(/\/$/, ""),
    needsBaseUrl: !p.base_url,
    auth: "bearer",
    env: p.api_key_env ? [p.api_key_env] : [],
    site: host(p.base_url ?? ""),
    source: "litellm",
    models: [],
  });
  mark(id);
}

const MANUAL = [
  ["hyperbolic", "Hyperbolic", "https://api.hyperbolic.xyz/v1", "HYPERBOLIC_API_KEY", "hyperbolic.xyz"],
  ["lambda", "Lambda Inference", "https://api.lambda.ai/v1", "LAMBDA_API_KEY", "lambda.ai"],
  ["kluster", "Kluster.ai", "https://api.kluster.ai/v1", "KLUSTER_API_KEY", "kluster.ai"],
  ["nscale", "Nscale", "https://inference.api.nscale.com/v1", "NSCALE_SERVICE_TOKEN", "nscale.com"],
  ["targon", "Targon", "https://api.targon.com/v1", "TARGON_API_KEY", "targon.com"],
  ["featherless", "Featherless AI", "https://api.featherless.ai/v1", "FEATHERLESS_API_KEY", "featherless.ai"],
  ["avian", "Avian", "https://api.avian.io/v1", "AVIAN_API_KEY", "avian.io"],
  ["openpipe", "OpenPipe", "https://api.openpipe.ai/api/v1", "OPENPIPE_API_KEY", "openpipe.ai"],
  ["unify", "Unify", "https://api.unify.ai/v0", "UNIFY_KEY", "unify.ai"],
  ["martian", "Martian Router", "https://withmartian.com/api/openai/v1", "MARTIAN_API_KEY", "withmartian.com"],
  ["keywordsai", "Keywords AI", "https://api.keywordsai.co/api", "KEYWORDSAI_API_KEY", "keywordsai.co"],
  ["glama", "Glama Gateway", "https://glama.ai/api/gateway/openai/v1", "GLAMA_API_KEY", "glama.ai"],
  ["github-models", "GitHub Models", "https://models.github.ai/inference", "GITHUB_TOKEN", "github.com"],
  ["writer", "Writer", "https://api.writer.com/v1", "WRITER_API_KEY", "writer.com"],
  ["baichuan", "Baichuan", "https://api.baichuan-ai.com/v1", "BAICHUAN_API_KEY", "baichuan-ai.com"],
  ["01ai", "01.AI (Yi)", "https://api.lingyiwanwu.com/v1", "YI_API_KEY", "01.ai"],
  ["spark", "iFlytek Spark", "https://spark-api-open.xf-yun.com/v1", "SPARK_API_KEY", "xfyun.cn"],
  ["qianfan", "Baidu Qianfan", "https://qianfan.baidubce.com/v2", "QIANFAN_API_KEY", "baidu.com"],
  ["hunyuan", "Tencent Hunyuan", "https://api.hunyuan.cloud.tencent.com/v1", "HUNYUAN_API_KEY", "cloud.tencent.com"],
  ["infini-ai", "Infini-AI", "https://cloud.infini-ai.com/maas/v1", "INFINI_API_KEY", "infini-ai.com"],
  ["ppio", "PPIO", "https://api.ppinfra.com/v3/openai", "PPIO_API_KEY", "ppinfra.com"],
  ["runpod", "RunPod Serverless", "https://api.runpod.ai/v2/ENDPOINT_ID/openai/v1", "RUNPOD_API_KEY", "runpod.io", true],
  // free-access providers
  ["pollinations", "Pollinations.ai", "https://text.pollinations.ai/openai", "POLLINATIONS_TOKEN", "pollinations.ai"],
  ["llm7", "LLM7.io", "https://api.llm7.io/v1", "LLM7_API_KEY", "llm7.io"],
  ["iflow", "iFlow", "https://apis.iflow.cn/v1", "IFLOW_API_KEY", "iflow.cn"],
  ["arliai", "ArliAI", "https://api.arliai.com/v1", "ARLIAI_API_KEY", "arliai.com"],
];
const KEY_OPTIONAL = new Set(["pollinations", "llm7"]);
for (const [id, name, base, env, site, needs] of MANUAL) {
  if (isSeen(id, name)) continue;
  entries.push({ id, name, protocol: "openai", baseUrl: base, needsBaseUrl: !!needs, auth: "bearer", env: [env], site, keyOptional: KEY_OPTIONAL.has(id), source: "creatorz", models: [] });
  mark(id, name);
}

/** The models Freebuff serves through its OpenAI-compatible API (no /models route on the backend). */
const FREEBUFF_MODELS = [
  ["deepseek/deepseek-v4-flash", "DeepSeek V4 Flash", 1 | 4 | 16, 1_048_576],
  ["deepseek/deepseek-v4-flash-fast", "DeepSeek V4 Flash Fast", 1 | 4 | 16, 1_048_576],
  ["deepseek/deepseek-v4.1-flash", "DeepSeek V4.1 Flash", 1 | 4 | 16, 1_048_576],
  ["upstage/solar-pro4", "Solar Pro 4", 1 | 4 | 16, 500_000],
  ["upstage/solar-mini4", "Solar Mini 4", 1 | 4 | 16, 500_000],
  ["openai/gpt-6-luna", "GPT-6 Luna", 1 | 2 | 4 | 16, 1_000_000],
  ["openai/gpt-6.1-terra", "GPT-6.1 Terra", 1 | 2 | 4, 1_000_000],
  ["openai/gpt-6.1-sol", "GPT-6.1 Sol", 1 | 2 | 4, 1_000_000],
  ["anthropic/claude-haiku-5.5", "Claude Haiku 5.5", 1 | 2 | 4, 200_000],
  ["anthropic/claude-sonnet-5", "Claude Sonnet 5", 1 | 2 | 4, 200_000],
  ["anthropic/claude-opus-5", "Claude Opus 5", 1 | 2 | 4, 200_000],
  ["z-ai/glm-5.3-flash", "GLM 5.3 Flash", 1 | 4 | 16, 1_000_000],
  ["z-ai/glm-5.3", "GLM 5.3", 1 | 4, 1_000_000],
  ["moonshotai/kimi-k3", "Kimi K3", 1 | 4, 262_144],
  ["x-ai/grok-4.7", "Grok 4.7", 1 | 2 | 4, 262_144],
  ["google/gemini-3.7-flash", "Gemini 3.7 Flash", 1 | 2 | 4, 1_000_000],
  ["qwen/qwen3.8-max-prime", "Qwen3.8 Max Prime", 1 | 4, 1_000_000],
].map(([i, n, f, c]) => ({ i, n, f, c }));
if (!isSeen("freebuff", "Freebuff")) {
  entries.push({
    id: "freebuff",
    name: "Freebuff",
    protocol: "openai",
    baseUrl: "https://www.codebuff.com/api/v1",
    needsBaseUrl: false,
    auth: "bearer",
    env: ["FREEBUFF_API_KEY"],
    doc: "https://freebuff.com",
    site: "freebuff.com",
    note: "Sign in with your freebuff.com account — no API key is needed.",
    source: "creatorz",
    models: FREEBUFF_MODELS,
  });
  mark("freebuff", "Freebuff");
}

/** Providers with a genuine free offer (checked by hand) — the note says what is free. */
const FREE = {
  openrouter: "Dozens of :free models with daily rate limits",
  google: "Gemini API free tier with an AI Studio key",
  groq: "Free tier with rate limits",
  cerebras: "Free tier with daily token limits",
  mistral: "Free Experiment plan on La Plateforme",
  "github-models": "Free with any GitHub account (rate-limited)",
  "github-copilot": "Included in Copilot Free",
  "cloudflare-workers-ai": "10,000 free Neurons per day",
  huggingface: "Free monthly credits for Inference Providers",
  sambanova: "Free tier on SambaNova Cloud",
  nvidia: "Free credits on build.nvidia.com",
  cohere: "Free trial API key",
  chutes: "Free models available",
  zhipuai: "GLM Flash models are free",
  zai: "GLM Flash models are free",
  siliconflow: "Several models are free",
  "siliconflow-cn": "Several models are free",
  modelscope: "Free daily API quota",
  scaleway: "1M free tokens to start",
  "ollama-cloud": "Free tier with usage limits",
  venice: "Free plan with daily limits",
  togetherai: "Free endpoints for some models",
  opencode: "OpenCode Zen free models",
  freebuff: "Free with a freebuff.com account · sign in, no API key",
  kilo: "Free models available",
  kluster: "Free credits for new accounts",
  hyperbolic: "Free starter credits",
  "novita-ai": "Free starter credits",
  nebius: "Free starter credits",
  qianfan: "ERNIE Speed / Lite models are free",
  hunyuan: "Hunyuan-lite is free",
  spark: "Spark Lite is free",
  pollinations: "Free, no key required",
  llm7: "Free, no sign-up required",
  iflow: "Free models (Qwen3 Coder, Kimi K2…)",
  arliai: "Free plan with limits",
};

const LOCAL = [
  ["ollama", "Ollama", "http://localhost:11434/v1", "ollama.com"],
  ["llamacpp", "llama.cpp server", "http://localhost:8080/v1", "ggml.ai"],
  ["vllm", "vLLM", "http://localhost:8000/v1", "vllm.ai"],
  ["localai", "LocalAI", "http://localhost:8080/v1", "localai.io"],
  ["jan", "Jan", "http://localhost:1337/v1", "jan.ai"],
  ["gpt4all", "GPT4All", "http://localhost:4891/v1", "nomic.ai"],
  ["koboldcpp", "KoboldCpp", "http://localhost:5001/v1", ""],
  ["textgen-webui", "Text Generation WebUI", "http://localhost:5000/v1", ""],
  ["tabbyapi", "TabbyAPI", "http://localhost:5000/v1", ""],
  ["sglang", "SGLang", "http://localhost:30000/v1", "lmsys.org"],
  ["tgi", "Hugging Face TGI", "http://localhost:8080/v1", "huggingface.co"],
  ["mlx-lm", "MLX LM Server", "http://localhost:8080/v1", ""],
  ["llamafile", "Llamafile", "http://localhost:8080/v1", "mozilla.ai"],
  ["litellm-proxy", "LiteLLM Proxy", "http://localhost:4000/v1", "litellm.ai"],
  ["msty", "Msty", "http://localhost:10000/v1", "msty.app"],
  ["lemonade", "Lemonade Server", "http://localhost:8000/api/v1", "lemonade-server.ai"],
  ["xinference", "Xinference", "http://localhost:9997/v1", "xorbits.io"],
  ["aphrodite", "Aphrodite Engine", "http://localhost:2242/v1", ""],
];
for (const [id, name, base, site] of LOCAL) {
  // local runtimes are only deduplicated by exact id ("ollama" must not collide with "Ollama Cloud")
  if (entries.some((e) => e.id === id)) continue;
  entries.push({ id, name, protocol: "openai", baseUrl: base, editBase: true, needsBaseUrl: false, auth: "bearer", env: [], site, keyOptional: true, local: true, source: "creatorz", models: [] });
  mark(id, name);
}

const OR_SKIP = new Set([
  "deepgram", "voyageai", "black-forest-labs", "krea", "recraft", "decart", "runway", "heygen", "fish-audio", "elevenlabs", "fake-provider", "stealth",
  "sourceful", "quiver", "cloudflare", "google-ai-studio", "claude-on-aws", "amazon-nova", "primeintellect", "sail-research", "inference-net", "seed",
  "baidu", "tencent", "featherless", "avian",
]);
for (const p of orProviders) {
  if (OR_SKIP.has(p.slug) || isSeen(p.slug, p.name)) continue;
  entries.push({
    id: `or-${p.slug}`,
    name: p.name,
    protocol: "openai",
    baseUrl: "https://openrouter.ai/api/v1",
    needsBaseUrl: false,
    auth: "bearer",
    env: ["OPENROUTER_API_KEY"],
    site: host(p.privacy_policy_url || p.terms_of_service_url || ""),
    via: "openrouter",
    route: p.slug,
    source: "openrouter",
    models: [],
  });
  mark(p.slug, p.name);
}

entries.push(
  { id: "custom-openai", name: "Custom OpenAI-compatible", protocol: "openai", baseUrl: "", needsBaseUrl: true, editBase: true, auth: "bearer", env: [], site: "", keyOptional: true, source: "creatorz", models: [] },
  { id: "custom-anthropic", name: "Custom Anthropic-compatible", protocol: "anthropic", baseUrl: "", needsBaseUrl: true, editBase: true, auth: "x-api-key", env: [], site: "", source: "creatorz", models: [] },
);

const orEntry = entries.find((e) => e.id === "openrouter");
if (orEntry && orModels.length) orEntry.models = orModels;

for (const e of entries) {
  e.category = categoryOf(e.id, e.local);
  if (POPULAR.includes(e.id)) e.popular = POPULAR.indexOf(e.id) + 1;
  const freeModels = e.models.filter((m) => m.f & 16).length;
  if (freeModels) e.freeModels = freeModels;
  if (FREE[e.id]) e.free = FREE[e.id];
  else if (e.local) e.free = "Runs on your machine — free";
}

// ------------------------------------------------------------------ logos
const ddg = (d) => `https://icons.duckduckgo.com/ip3/${d}.ico`;
const gh = (org) => `https://github.com/${org}.png?size=128`;
const LOGO_OVERRIDES = {
  freebuff: "https://freebuff.com/brand/freebuff-mark.png",
  chutes: ddg("chutes.ai"),
  pollinations: gh("pollinations"),
  llm7: ddg("llm7.io"),
  iflow: ddg("iflow.cn"),
  arliai: ddg("arliai.com"),
  morph: ddg("morphllm.com"),
  reka: ddg("reka.ai"),
  openinfer: ddg("openinfer.ai"),
  xinference: ddg("inference.readthedocs.io"),
  "or-crucible": ddg("crucible.ai"),
  koboldcpp: ddg("koboldai.com"),
  tensormesh: ddg("tensormesh.ai"),
  "or-cosine": ddg("cosine.sh"),
  llamacpp: gh("ggml-org"),
  "textgen-webui": gh("oobabooga"),
  tabbyapi: gh("theroyallab"),
  "mlx-lm": gh("ml-explore"),
  aphrodite: gh("PygmalionAI"),
  "xiaomi-mimo": gh("XiaomiMiMo"),
  "infini-ai": gh("infinigence"),
};
const imageExt = (b) => (b[0] === 0x89 && b[1] === 0x50 ? "png" : b[0] === 0xff && b[1] === 0xd8 ? "jpg" : b[0] === 0 && b[1] === 0 && b[2] === 1 ? "ico" : null);

if (withLogos) {
  for (const f of readdirSync(logoDir)) unlinkSync(join(logoDir, f));
  const md5 = (b) => createHash("md5").update(b).digest("hex");
  const fallback = Buffer.from(await (await fetch("https://models.dev/logos/__creatorz_unknown__.svg")).arrayBuffer());
  const fallbackHash = md5(fallback);
  const pngSize = (b) => (b.length > 24 && b[0] === 0x89 ? b.readUInt32BE(16) : 0);
  let done = 0;
  const queue = [...entries];
  const worker = async () => {
    while (queue.length) {
      const e = queue.shift();
      e.logo = null;
      try {
        if (LOGO_OVERRIDES[e.id]) {
          const r = await fetch(LOGO_OVERRIDES[e.id], { redirect: "follow" });
          if (r.ok) {
            const b = Buffer.from(await r.arrayBuffer());
            const ext = imageExt(b);
            if (ext && b.length > 300) {
              writeFileSync(join(logoDir, `${e.id}.${ext}`), b);
              e.logo = `providers/${e.id}.${ext}`;
              e.logoMono = false;
            }
          }
        }
        if (!e.logo && e.source === "models.dev") {
          const r = await fetch(`https://models.dev/logos/${e.id}.svg`);
          if (r.ok) {
            const b = Buffer.from(await r.arrayBuffer());
            const txt = b.toString("utf8");
            if (md5(b) !== fallbackHash && txt.includes("<svg") && !/<script|on\w+=/i.test(txt)) {
              writeFileSync(join(logoDir, `${e.id}.svg`), b);
              e.logo = `providers/${e.id}.svg`;
              e.logoMono = !/fill="#(?!000|fff)[0-9a-f]{3,6}"/i.test(txt) || /currentColor/.test(txt);
            }
          }
        }
        if (!e.logo && e.site) {
          const r = await fetch(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(e.site)}&sz=128`);
          if (r.ok) {
            const b = Buffer.from(await r.arrayBuffer());
            if (pngSize(b) >= 32) {
              writeFileSync(join(logoDir, `${e.id}.png`), b);
              e.logo = `providers/${e.id}.png`;
              e.logoMono = false;
            }
          }
        }
      } catch {
        /* keep monogram */
      }
      if (++done % 40 === 0) console.log(`  logos ${done}/${entries.length}`);
    }
  };
  await Promise.all(Array.from({ length: 16 }, worker));
}

const catalog = {
  generatedAt: new Date().toISOString(),
  sources: ["models.dev", "LiteLLM", "OpenRouter", "Creatorz"],
  providers: entries,
};
writeFileSync(join(root, "public", "catalog.json"), JSON.stringify(catalog));
const withLogo = entries.filter((e) => e.logo).length;
const models = entries.reduce((n, e) => n + e.models.length, 0);
console.log(`Catalog: ${entries.length} providers, ${models} tool-capable models, ${withLogo} logos, ${entries.filter((e) => e.free).length} free.`);
console.log(existsSync(join(root, "public", "catalog.json")) ? "Wrote public/catalog.json" : "write failed");
