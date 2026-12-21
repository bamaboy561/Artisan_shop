import { isBundleAttributeName } from "../../catalog/bundles";
export type Fields = {
  price: string;
  stock: string;
  brandId: string;
  photos: string[];
  specs: { name: string; value: string }[];
};
export type Item = Fields & {
  id: string;
  name: string;
  sku: string;
  category: string;
  categoryId: string;
  stamp: string;
};
export type Brand = { id: string; name: string };
export type Update = { id: string; stamp: string; fields: Fields };
export type Save = (
  patch: Update[] | import("./bulk").Group,
) => Promise<{ saved: Item[]; error?: string }>;
export const reserved = (n: string) =>
  isBundleAttributeName(n) || /^(бренд|артикул)$/i.test(n.trim());
export function missing(x: Fields) {
  return [
    Number(x.price) > 0 &&
    /^\d+$/.test(x.price) &&
    Number(x.price) <= 2147483647
      ? ""
      : "Цена",
    !/^\d+$/.test(x.stock) || Number(x.stock) > 2147483647 ? "Остаток" : "",
    x.photos.length ? "" : "Фото",
    x.brandId ? "" : "Бренд",
    x.specs.some((s) => s.name.trim() && s.value.trim() && !reserved(s.name))
      ? ""
      : "Характеристики",
  ].filter(Boolean);
}
export function validate(f: Fields, old: Item) {
  for (const k of ["price", "stock"] as const)
    if (
      typeof f[k] !== "string" ||
      !/^\d*$/.test(f[k]) ||
      Number(f[k]) > 2147483647
    )
      return "Введите целое неотрицательное число";
  if (typeof f.brandId !== "string") return "Проверьте бренд";
  if (
    !Array.isArray(f.photos) ||
    f.photos.length > Math.max(50, old.photos.length) ||
    f.photos.some(
      (p) =>
        typeof p !== "string" ||
        (!old.photos.includes(p) &&
          !(
            (/^\/files\/products\/[\w./%-]+$/.test(p) && !p.includes("..")) ||
            /^https:\/\/[^/\s]+\.(public\.)?blob\.vercel-storage\.com\/products\/\S+$/.test(
              p,
            )
          )),
    )
  )
    return "Загрузите фотографию заново";
  if (!Array.isArray(f.specs)) return "Проверьте параметры";
  if (JSON.stringify(f.specs) !== JSON.stringify(old.specs)) {
    const names = new Set<string>();
    for (const s of f.specs) {
      if (
        typeof s.name !== "string" ||
        !s.name.trim() ||
        typeof s.value !== "string" ||
        !s.value.trim() ||
        s.name.length > 200 ||
        s.value.length > 4000
      )
        return "Укажите название и значение характеристики";
      if (reserved(s.name)) return "Служебное поле — " + s.name;
      const key = s.name.trim().toLowerCase();
      if (names.has(key)) return "Повторяется характеристика " + s.name;
      names.add(key);
    }
  }
  return "";
}
export function fields(x: Fields): Fields {
  return {
    price: x.price,
    stock: x.stock,
    brandId: x.brandId,
    photos: x.photos,
    specs: x.specs,
  };
}
