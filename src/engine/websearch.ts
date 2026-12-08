import { fetchImageBase64, proxyFetch } from "../lib/net";
import { logger } from "../lib/logger";

/**
 * Web research for agents: reference images with license and attribution, and short web answers.
 *
 * Off by default (Settings → Generation → Web research, or the globe button in the composer).
 * Images come from Google Programmable Search when the user configured it, then Openverse
 * (CC-licensed index, no key), then Wikimedia Commons. Text uses Google when configured, then
 * DuckDuckGo Instant Answers, then a Wikipedia extract.
 */

export interface ImageHit {
  title: string;
  imageUrl: string;
  thumbnail: string;
  pageUrl: string;
  creator: string;
  license: string;
  source: string;
  width?: number;
  height?: number;
}

const UA = { "User-Agent": "Creatorz/1.3 (asset studio; web research)" };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Public image indexes regularly return 502/503/504; retry those and 429 instead of failing the tool. */
async function getJson<T>(url: string, attempts = 3): Promise<T> {
  let last = "unknown error";
  for (let i = 0; i < attempts; i++) {
    const ctrl = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), 9000);
    try {
      const res = await proxyFetch(url, { headers: UA, signal: ctrl.signal });
      if (res.ok) return (await res.json()) as T;
      last = `${res.status} from ${new URL(url).hostname}`;
      if (![429, 500, 502, 503, 504].includes(res.status)) break;
    } catch (e) {
      last = ctrl.signal.aborted ? `timeout from ${new URL(url).hostname}` : e instanceof Error ? e.message : String(e);
    } finally {
      clearTimeout(timeout);
    }
    if (i < attempts - 1) await sleep(450 * 2 ** i);
  }
  throw new Error(last);
}

function stripHtml(s: string | undefined): string {
  if (!s) return "";
  return s
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

interface OpenverseResult {
  results?: Array<{
    title?: string;
    url?: string;
    thumbnail?: string;
    creator?: string;
    license?: string;
    license_version?: string;
    foreign_landing_url?: string;
    source?: string;
    width?: number;
    height?: number;
  }>;
}

export async function searchOpenverse(query: string, limit: number): Promise<ImageHit[]> {
  const url = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&page_size=${Math.min(20, limit)}&license_type=all&mature=false`;
  const data = await getJson<OpenverseResult>(url);
  return (data.results ?? [])
    .filter((r) => r.url)
    .map((r) => ({
      title: r.title || query,
      imageUrl: r.url!,
      thumbnail: r.thumbnail || r.url!,
      pageUrl: r.foreign_landing_url || "",
      creator: r.creator || "unknown",
      license: `CC ${r.license?.toUpperCase() ?? ""}${r.license_version ? ` ${r.license_version}` : ""}`.trim(),
      source: r.source || "Openverse",
      width: r.width,
      height: r.height,
    }));
}

interface CommonsResponse {
  query?: {
    pages?: Record<
      string,
      {
        title?: string;
        imageinfo?: Array<{
          url?: string;
          thumburl?: string;
          descriptionurl?: string;
          extmetadata?: Record<string, { value?: string }>;
        }>;
      }
    >;
  };
}

export async function searchWikimedia(query: string, limit: number, lang = "en"): Promise<ImageHit[]> {
  const url =
    `https://${lang}.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query)}` +
    `&gsrnamespace=6&gsrlimit=${Math.min(20, limit)}&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=800&format=json&origin=*`;
  const data = await getJson<CommonsResponse>(url);
  const pages = Object.values(data.query?.pages ?? {});
  return pages
    .map((p) => {
      const info = p.imageinfo?.[0];
      if (!info?.url) return null;
      const meta = info.extmetadata ?? {};
      const hit: ImageHit = {
        title: stripHtml(meta.ObjectName?.value) || (p.title ?? query).replace(/^File:/, ""),
        imageUrl: info.url,
        thumbnail: info.thumburl || info.url,
        pageUrl: info.descriptionurl || "",
        creator: stripHtml(meta.Artist?.value) || "unknown",
        license: stripHtml(meta.LicenseShortName?.value) || "see source",
        source: "Wikimedia Commons",
      };
      return hit;
    })
    .filter((h): h is ImageHit => !!h);
}

interface GoogleSearch {
  items?: Array<{
    title?: string;
    link?: string;
    snippet?: string;
    displayLink?: string;
    image?: { contextLink?: string; thumbnailLink?: string };
  }>;
}

export interface GoogleSearchKeys {
  key: string;
  cx: string;
}

function googleReady(keys?: GoogleSearchKeys | null): keys is GoogleSearchKeys {
  return !!keys?.key.trim() && !!keys?.cx.trim();
}

/** Google Programmable Search (Custom Search JSON API). The user brings their key + CX. */
export async function searchGoogleImages(query: string, limit: number, keys: GoogleSearchKeys): Promise<ImageHit[]> {
  const url =
    `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(keys.key.trim())}` +
    `&cx=${encodeURIComponent(keys.cx.trim())}&q=${encodeURIComponent(query)}&searchType=image&num=${Math.min(10, limit)}&safe=active`;
  const data = await getJson<GoogleSearch>(url, 2);
  return (data.items ?? [])
    .filter((x) => x.link)
    .map((x) => ({
      title: stripHtml(x.title) || query,
      imageUrl: x.link!,
      thumbnail: x.image?.thumbnailLink || x.link!,
      pageUrl: x.image?.contextLink || x.link!,
      creator: x.displayLink || "unknown",
      license: "Google Images · verify rights",
      source: "Google",
    }));
}

/** Search reference images across the configured source, with a fallback so one outage is not fatal. */
export async function searchImages(
  query: string,
  opts: { limit?: number; provider?: "auto" | "google" | "openverse" | "wikimedia"; attribution?: boolean; google?: GoogleSearchKeys | null } = {},
): Promise<ImageHit[]> {
  const limit = opts.limit ?? 6;
  const google = opts.google;
  const preferred = opts.provider ?? "auto";
  const order: Array<"google" | "openverse" | "wikimedia"> =
    preferred === "google" ? ["google", "openverse", "wikimedia"] :
    preferred === "wikimedia" ? ["wikimedia", "openverse", "google"] :
    preferred === "openverse" ? ["openverse", "wikimedia", "google"] :
    googleReady(google) ? ["google", "openverse", "wikimedia"] : ["openverse", "wikimedia", "google"];
  const errors: string[] = [];
  for (const provider of order) {
    if (provider === "google" && !googleReady(google)) {
      if (preferred === "google") errors.push("google: add your API key and search engine ID (CX) in Settings → Generation → Web research");
      continue;
    }
    try {
      const hits = provider === "google"
        ? await searchGoogleImages(query, limit, google!)
        : provider === "openverse" ? await searchOpenverse(query, limit) : await searchWikimedia(query, limit);
      if (hits.length) {
        logger.info("web", `${hits.length} images for “${query}” from ${provider}`);
        return hits.slice(0, limit);
      }
    } catch (e) {
      errors.push(`${provider}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  if (errors.length) throw new Error(`Image search failed (${errors.join("; ")})`);
  return [];
}

interface DuckDuckGoResponse {
  AbstractText?: string;
  AbstractURL?: string;
  Heading?: string;
  RelatedTopics?: Array<{ Text?: string; FirstURL?: string; Topics?: Array<{ Text?: string; FirstURL?: string }> }>;
}

interface WikipediaResponse {
  query?: { pages?: Record<string, { title?: string; extract?: string }> };
}

export interface WebAnswer {
  title: string;
  answer: string;
  url: string;
  related: { text: string; url: string }[];
}

export async function searchWeb(query: string, lang = "en", google?: GoogleSearchKeys | null): Promise<WebAnswer> {
  if (googleReady(google)) {
    try {
      const url = `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(google.key.trim())}&cx=${encodeURIComponent(google.cx.trim())}&q=${encodeURIComponent(query)}&num=5&safe=active`;
      const data = await getJson<GoogleSearch>(url, 2);
      const items = (data.items ?? []).filter((x) => x.link);
      if (items.length) {
        return {
          title: stripHtml(items[0].title) || query,
          answer: items.map((x) => `${stripHtml(x.title)}: ${stripHtml(x.snippet)}`).join("\n\n").slice(0, 5000),
          url: items[0].link!,
          related: items.slice(1, 6).map((x) => ({ text: stripHtml(x.title), url: x.link! })),
        };
      }
    } catch (e) {
      logger.debug("web", `Google miss: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  try {
    const ddg = await getJson<DuckDuckGoResponse>(`https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`);
    const related = (ddg.RelatedTopics ?? []).flatMap((t) => (t.Topics ? t.Topics : [t])).filter((t) => t.Text && t.FirstURL).slice(0, 6).map((t) => ({ text: t.Text!, url: t.FirstURL! }));
    if (ddg.AbstractText?.trim()) {
      return { title: ddg.Heading || query, answer: ddg.AbstractText, url: ddg.AbstractURL ?? "", related };
    }
  } catch (e) {
    logger.debug("web", `DuckDuckGo miss: ${e instanceof Error ? e.message : String(e)}`);
  }
  const wiki = await getJson<WikipediaResponse>(
    `https://${lang}.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query)}&gsrlimit=3&prop=extracts&exintro=1&explaintext=1&format=json&origin=*`,
  );
  const pages = Object.values(wiki.query?.pages ?? {}).filter((p) => p.extract);
  if (!pages.length) throw new Error(`No web results for “${query}”. Try different words.`);
  return {
    title: pages[0].title ?? query,
    answer: pages.map((p) => `${p.title}: ${p.extract!.slice(0, 900)}`).join("\n\n"),
    url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(pages[0].title ?? "")}`,
    related: pages.slice(1).map((p) => ({ text: p.title ?? "", url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(p.title ?? "")}` })),
  };
}

/** Downloads the best images so a vision model can actually look at them. */
export async function loadImagePreviews(hits: ImageHit[], max = 3): Promise<{ mimeType: string; data: string }[]> {
  const out: { mimeType: string; data: string }[] = [];
  for (const hit of hits.slice(0, max)) {
    const img = await fetchImageBase64(hit.thumbnail || hit.imageUrl);
    if (img?.base64) out.push({ mimeType: img.mime, data: img.base64 });
  }
  return out;
}

export function formatImageHits(hits: ImageHit[], withAttribution = true): string {
  if (!hits.length) return "No image found.";
  const lines = hits.map(
    (h, i) => `${i + 1}. ${h.title} — ${h.source}${withAttribution ? ` · ${h.creator} · ${h.license}` : ""}${h.pageUrl ? `\n   page: ${h.pageUrl}` : ""}\n   image: ${h.imageUrl}`,
  );
  return `Reference images:\n${lines.join("\n")}\n\nUse them as visual reference only: create original geometry and colors, never copy a specific protected design. Credit the author when the asset is published with the reference.`;
}
