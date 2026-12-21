import extra from "./extra.json";
import sources from "./sources.json";
import { parseFactory, type Result, type Match } from "./parse";
const index = sources.index as unknown as Match[];
const links: Record<string, string> = sources.links;
export const validSku = (sku: string) =>
  /^[A-Z0-9][A-Z0-9._/-]{2,47}$/.test(sku);
const hosts = new Set([
  "shop.hettich.com",
  "www.italianaferramenta.it",
  "nuomihome.com",
  "swisskrono.ru",
  "kitchen.slotex.com",
  "www.agtwood.ru",
  "www.agt.com.tr",
]);
export async function fetchPage(url: string) {
  const signal = AbortSignal.timeout(6500);
  for (let i = 0; i < 4; i++) {
    const u = new URL(url);
    if (
      u.protocol !== "https:" ||
      !hosts.has(u.host) ||
      u.username ||
      u.password
    )
      throw Error("source");
    const response = await fetch(u, {
      signal,
      redirect: "manual",
      cache: "no-store",
    });
    if (
      response.status >= 300 &&
      response.status < 400 &&
      response.headers.has("location")
    ) {
      const next = new URL(response.headers.get("location")!, u);
      if (next.origin !== u.origin) throw Error("redirect");
      await response.body?.cancel();
      url = next.href;
      continue;
    }
    if (response.status === 404) return "";
    if (!response.ok || !response.body) throw Error("unavailable");
    const reader = response.body.getReader(),
      decoder = new TextDecoder();
    let text = "",
      length = 0;
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      length += part.value.length;
      if (length > 2500000) {
        await reader.cancel();
        throw Error("size");
      }
      text += decoder.decode(part.value, { stream: true });
    }
    return text + decoder.decode();
  }
  throw Error("redirect");
}
export async function lookup(
  sku: string,
  read: typeof fetchPage | null = fetchPage,
): Promise<Result> {
  if (!validSku(sku)) return { matches: [] };
  const pdf = (extra as unknown as Match[]).filter((x) => x.sku === sku);
  if (pdf.length)
    return {
      matches: pdf.map((x) => ({ ...x, kind: "sku" as const, cached: true })),
    };
  const saved = index.filter((r) => r.sku === sku);
  if (!read) return { matches: saved.map((v) => ({ ...v, cached: true })) };
  const candidates = saved.map((r) => ({
    brand: r.brand,
    url: r.url,
    saved: r as Match | undefined,
  }));
  if (!candidates.length) {
    if (Object.hasOwn(links, sku))
      candidates.push({
        brand: "Italiana Ferramenta",
        url: links[sku],
        saved: undefined,
      });
    else if (/^\d{5,8}$/.test(sku))
      candidates.push({
        brand: "Hettich",
        url: "https://shop.hettich.com/gb_EN/p/" + sku,
        saved: undefined,
      });
  }
  let unavailable = false;
  const matches: Match[] = [];
  for (const c of candidates) {
    try {
      const html = await read(c.url);
      if (!html) continue;
      if (c.saved?.kind === "decor") {
        if (
          html.toLowerCase().includes(sku.toLowerCase()) &&
          html.toLowerCase().includes(c.saved.title.toLowerCase())
        )
          matches.push({ ...c.saved, cached: true });
        else unavailable = true;
        continue;
      }
      let hit = parseFactory(c.brand, sku, c.url, html);
      if (!hit && c.brand === "Hettich" && c.url.includes("/gb_EN/")) {
        const alt = c.url.replace("/gb_EN/", "/cz_EN/");
        hit = parseFactory(c.brand, sku, alt, await read(alt));
      }
      if (hit) matches.push(hit);
      else if (c.saved) unavailable = true;
    } catch {
      unavailable = true;
      if (c.saved) matches.push({ ...c.saved, cached: true });
    }
  }
  return { matches, unavailable };
}
