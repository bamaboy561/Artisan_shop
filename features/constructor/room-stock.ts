import { isSwatch } from "./decor-texture";
import { catalog } from "./room-decors";
export type Board = {
  slug: string;
  label: string;
  name: string;
  category: string;
  brand: string;
  thickness: number;
  sheetWidth: number;
  sheetHeight: number;
  pricePerSqM: number;
  imageUrls: string[];
};
export type Role = "inside" | "outside" | "worktop" | "panel";
export const roles = {
  inside: "Корпус",
  outside: "Фасады",
  worktop: "Столешница",
  panel: "Фартук",
};
export const stock = new Map<string, Board>();
export const fallback = new Map(
  Object.entries(catalog).map(([name, v]) => [v.slug, { ...v, name }]),
);
export const status = { updated: 0, failed: false, syncing: false };
export function apply(data: {
  rows: Board[];
  updated: number;
  failed: boolean;
  syncing: boolean;
}) {
  if (!data.rows?.length) throw Error("empty");
  stock.clear();
  for (const v of data.rows) stock.set(v.slug, v);
  status.updated = data.updated;
  status.failed = data.failed;
  status.syncing = data.syncing;
}
export const sampleUrl = (slug: string) =>
  "/sample?slug=" + encodeURIComponent(slug) + "&v=" + status.updated;
export function eligible(b: Board, role: Role) {
  return role === "worktop"
    ? b.category === "Столешницы" || b.category.includes("HPL")
    : role === "panel"
      ? b.category === "Пристенная панель" || b.category.includes("HPL")
      : b.category !== "Столешницы" && b.category !== "Пристенная панель";
}
export function rate(slug: string | undefined, area: number) {
  const price = slug ? stock.get(slug)?.pricePerSqM : undefined;
  return price && price > 0 ? (area * price) / 1e6 : null;
}

export function previewServer() {
  return location.hostname === "127.0.0.1" && location.port === "4187";
}
const cache = new Map<string, Promise<string | null>>();
export function resolveSample(board: Board) {
  if (previewServer()) return Promise.resolve(sampleUrl(board.slug));
  const key = JSON.stringify(board.imageUrls);
  const cached = cache.get(key);
  if (cached) return cached;
  const pending = (async () => {
    for (const source of board.imageUrls) {
      if (/inter[iy]er|kromka|interior/i.test(source)) continue;
      const url =
        source.startsWith("/") && !source.startsWith("//")
          ? source
          : "/_next/image?url=" + encodeURIComponent(source) + "&w=640&q=75";
      try {
        const image = new Image();
        image.src = url;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 64;
        const ctx = canvas.getContext("2d");
        if (!ctx) continue;
        ctx.drawImage(image, 0, 0, 64, 64);
        const data = ctx.getImageData(0, 0, 64, 64).data;
        if (data[3] > 220 && isSwatch(data, 64)) return url;
      } catch {
        continue;
      }
    }
    return null;
  })();
  cache.set(key, pending);
  return pending;
}
