import { getPublicProductBySlug } from "@/lib/server/catalog-public";
import sharp from "sharp";

const sources = new Set([
  "www.agtwood.ru",
  "www.agtwood.com",
  "extravert.ru",
  "swisskrono.ru",
  "kitchen.slotex.com",
  "proxy-tessa.swikr-web51.eimed-server.de",
  "egger-russia.ru",
]);
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const slug = params.get("slug");
  if (!slug || slug.length > 500) return new Response(null, { status: 400 });
  const p = await getPublicProductBySlug(slug);
  const src = p?.gallery.filter((u) => /^https:\/\/|^\/files\//.test(u))[
    Number(params.get("index"))
  ];
  if (!src) return new Response(null, { status: 404 });
  try {
    const url = new URL(src);
    if (url.protocol !== "https:" || url.port || !sources.has(url.hostname))
      throw Error();
    const res = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(6500),
    });
    if (
      !res.ok ||
      !res.body ||
      !res.headers.get("content-type")?.startsWith("image/")
    )
      throw Error();
    const reader = res.body.getReader(),
      parts: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 12000000) {
        await reader.cancel();
        throw Error();
      }
      parts.push(value);
    }
    const data = await sharp(Buffer.concat(parts), {
      limitInputPixels: 32000000,
    })
      .rotate()
      .resize({
        width: 1100,
        height: 1100,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 90 })
      .toBuffer();
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": "public,max-age=86400",
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
