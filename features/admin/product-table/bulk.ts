import { reserved, type Item, type Brand } from "./model";
export type Rule = {
  name: string;
  value: string;
  mode: "fill" | "set" | "remove";
};
export type Plan = {
  percent: string;
  brand: string;
  category: string;
  rules: Rule[];
};
export type Group = { targets: { id: string; stamp: string }[]; plan: Plan };
export type Catalogs = { brands: Brand[]; sections: Brand[] };
export const normalize = (s: string) =>
  s.trim().toLowerCase().replaceAll("ё", "е").replace(/\s+/g, " ");
export function checkPlan(p: Plan, { brands, sections }: Catalogs) {
  if (p.brand && p.brand !== "-" && !brands.some((b) => b.id === p.brand))
    return "Бренд недоступен";
  if (p.category && !sections.some((b) => b.id === p.category))
    return "Категория недоступна";
  if (
    typeof p.percent !== "string" ||
    !Array.isArray(p.rules) ||
    p.rules.length > 30
  )
    return "Проверьте параметры операции";
  if (
    p.percent &&
    (!/^[+-]?\d{1,5}([.,]\d{1,2})?$/.test(p.percent) ||
      Number(p.percent.replace(",", ".")) <= -100)
  )
    return "Введите процент больше −100 с точностью до сотых";
  const seen = new Set<string>();
  for (const r of p.rules) {
    if (
      typeof r.name !== "string" ||
      !r.name.trim() ||
      r.name.length > 200 ||
      reserved(r.name)
    )
      return "Укажите название обычной характеристики";
    if (
      !["fill", "set", "remove"].includes(r.mode) ||
      typeof r.value !== "string" ||
      (r.mode !== "remove" && !r.value.trim()) ||
      r.value.length > 4000
    )
      return "Проверьте значение характеристики";
    const key = normalize(r.name);
    if (seen.has(key)) return "Повторяется характеристика «" + r.name + "»";
    seen.add(key);
  }
  return "";
}
export function preview(x: Item, p: Plan, c: Catalogs) {
  const changes: { key: string; before: string; after: string }[] = [];
  const next = { ...x, specs: [...x.specs] };
  let note = "",
    error = "";
  const diff = (key: string, before: string, after: string) =>
    changes.push({ key, before: before || "—", after: after || "—" });
  if (p.percent) {
    const amount = Number(x.price);
    if (amount > 0) {
      const rate = Math.round(Number(p.percent.replace(",", ".")) * 100);
      const result = Math.round((amount * (10000 + rate)) / 10000);
      if (result < 1 || result > 2147483647)
        error = "Цена за пределами диапазона";
      else if (result !== amount) {
        next.price = String(result);
        diff("Цена, сом", x.price, next.price);
      } else note = "Цена после округления не изменилась";
    } else note = "Без положительной цены · процент пропущен";
  }
  if (p.brand) {
    next.brandId = p.brand === "-" ? "" : p.brand;
    const name = (id: string) =>
      c.brands.find((b) => b.id === id)?.name || "Без бренда";
    if (next.brandId !== x.brandId)
      diff("Бренд", name(x.brandId), name(next.brandId));
  }
  if (p.category && p.category !== x.categoryId) {
    next.categoryId = p.category;
    next.category = c.sections.find((b) => b.id === p.category)!.name;
    diff("Категория", x.category, next.category);
  }
  for (const r of p.rules) {
    const name = r.name.trim(),
      value = r.value.trim();
    const matches = next.specs.filter(
      (a) => normalize(a.name) === normalize(name),
    );
    if (matches.length > 1) {
      error = "Несколько значений «" + name + "»";
      continue;
    }
    const old = matches[0];
    if (r.mode === "remove") {
      if (old) {
        next.specs.splice(next.specs.indexOf(old), 1);
        diff(name, old.value, "Удалить");
      }
    } else if (!old) {
      next.specs.push({ name, value });
      diff(name, "", value);
    } else if ((r.mode === "set" || !old.value.trim()) && old.value !== value) {
      next.specs[next.specs.indexOf(old)] = { name: old.name, value };
      diff(old.name, old.value, value);
    }
  }
  return { x, next, changes, note, error };
}
