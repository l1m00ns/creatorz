import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "./ipc";

interface ProxyResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

/**
 * fetch() replacement that performs the request from Rust (no CORS limits, works with every provider).
 * Responses are buffered: streaming APIs still work because the full SSE body is returned at once.
 */
export const proxyFetch: typeof fetch = async (input, init) => {
  if (!isTauri) return fetch(input, init);
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  const method = init?.method ?? (input instanceof Request ? input.method : "GET");
  const headers: Record<string, string> = {};
  const h = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  h.forEach((v, k) => {
    headers[k] = v;
  });
  let body: string | undefined;
  const b = init?.body;
  if (typeof b === "string") body = b;
  else if (b instanceof URLSearchParams) body = b.toString();
  else if (b instanceof ArrayBuffer || ArrayBuffer.isView(b)) body = new TextDecoder().decode(b as ArrayBuffer);
  else if (b instanceof Blob) body = await b.text();
  const signal = init?.signal;
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  const call = invoke<ProxyResponse>("http_request", { req: { url, method, headers, body: body ?? null, timeout_secs: 900 } });
  const res = await (signal
    ? Promise.race([
        call,
        new Promise<never>((_, rej) => signal.addEventListener("abort", () => rej(new DOMException("Aborted", "AbortError")), { once: true })),
      ])
    : call);
  const noBody = [101, 204, 205, 304].includes(res.status);
  return new Response(noBody ? null : res.body, { status: Math.max(200, Math.min(599, res.status)), headers: res.headers });
};

export async function readEnvKeys(names: string[]): Promise<Record<string, string>> {
  if (!isTauri || !names.length) return {};
  return invoke<Record<string, string>>("read_env_keys", { names });
}
