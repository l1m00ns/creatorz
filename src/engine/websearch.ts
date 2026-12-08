import { fetchImageBase64, proxyFetch } from "../lib/net";
import { logger } from "../lib/logger";

/**
 * Web research for agents: reference images with license and attribution, and short web answers.
 *
 * Off by default (Settings → Generation → Web research, or the globe button in the composer).
 * Images come from Openverse (CC-licensed index, no key) with Wikimedia Commons as a fallback;
 * text comes from DuckDuckGo Instant Answers with a Wikipedia extract behind it.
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

async function getJson<T>(url: string): Promise<T> {
  const res = await proxyFetch(url, { headers: UA });
  if (!res.ok) throw new Error(`${res.status} from ${new URL(url).hostname}`);
  return (await res.json()) as T;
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

/** Search reference images across the configured source, with a fallback so one outage is not fatal. */
export async function searchImages(query: string, opts: { limit?: number; provider?: "openverse" | "wikimedia"; attribution?: boolean } = {}): Promise<ImageHit[]> {
  const limit = opts.limit ?? 6;
  const order: Array<"openverse" | "wikimedia"> = opts.provider === "wikimedia" ? ["wikimedia", "openverse"] : ["openverse", "wikimedia"];
  const errors: string[] = [];
  for (const provider of order) {
    try {
      const hits = provider === "openverse" ? await searchOpenverse(query, limit) : await searchWikimedia(query, limit);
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

export async function searchWeb(query: string, lang = "en"): Promise<WebAnswer> {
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
