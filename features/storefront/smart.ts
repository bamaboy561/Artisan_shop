import type { FeaturedProduct } from "@/features/catalog/types";
export const clean = (v: string) =>
  v
    .toLowerCase()
    .replaceAll("ё", "е")
    .replace(/(\d),(?=\d)/g, "$1.")
    .trim();
export const code = (s: string) => clean(s).replace(/[\s_–-]/g, "");
const number = (s?: string) => {
  const value = parseFloat((s || "").replace(",", "."));
  return Number.isFinite(value) ? String(value) : "";
};
const kinds: Record<string, RegExp> = {
  "Монтажные планки": /монтажная планка|ответная планка для/,
  Заглушки: /^заглуш/,
  Петли: /^петл/,
  Направляющие: /направляющ|quadro|actro/,
  Корзины: /корзин/,
  Полки: /полк/,
  Профили: /профил/,
  "Блоки питания": /блок питания/,
  Опоры: /опора/,
  Ящики: /ящик/,
  Подъёмники: /подъемник/,
  Ручки: /ручк/,
  Крепёж: /крепеж|винт|саморез/,
};

export function index(x: FeaturedProduct) {
  const fields = Object.fromEntries(
    x.specifications.map((s) => [s.key, s.value]),
  );
  const door = /wingline|slideline|topline|складн.*двер|раздвижн.*двер/i.test(
    x.name,
  );
  const runner =
    !door &&
    /^(?:направляющ|quadro|actro)|шариковые направляющ|направляющие (?:полного|скрытого)/i.test(
      x.name,
    );

  const name = clean(x.name),
    spec = (k: string) =>
      x.specifications.find((a) => a.key === k)?.value || "";
  const edge =
    x.categorySlug === "kromka"
      ? name.match(/(\d+(?:\.\d+)?)\s*[*хx×]\s*(\d+)\s*(?:мм|mm)/)
      : null;
  const dims = x.format.match(/(\d+)\s*×\s*(\d+)/);
  const size = name.match(/(\d+(?:\.\d+)?)\s*(?:мм|mm)/);
  const facets: Record<string, string> = {
    Категория: x.categoryName,
    Бренд: x.brand,
    "Тип товара": door
      ? fields["Группа механизма"] || "Дверные системы"
      : runner
        ? "Направляющие"
        : Object.keys(kinds).find(
            (k) => k !== "Направляющие" && kinds[k].test(name),
          ) || "",
    "Толщина, мм": number(
      fields["Толщина"] ||
        edge?.[1] ||
        spec("Толщина").match(/\d+(?:[.,]\d+)?/)?.[0] ||
        x.format.match(/(\d+(?:[.,]\d+)?)\s*мм$/)?.[1],
    ),
    "Ширина кромки, мм": number(fields["Ширина кромки"] || edge?.[2]),
    "Формат, мм":
      fields["Формат"]?.replace(" мм", "") ||
      (dims ? dims[1] + " × " + dims[2] : ""),
    Поверхность: spec("Поверхность"),
    "Межосевое AKS, мм": number(name.match(/aks\s*:?\s*(\d+)/)?.[1]),
    "Размер из названия, мм":
      !fields["Формат"] &&
      x.categorySlug !== "kromka" &&
      !edge &&
      !dims &&
      !name.includes("aks")
        ? number(size?.[1])
        : "",
    "Мощность, Вт":
      x.categorySlug === "osveschenie"
        ? number(
            fields["Мощность"]?.match(/^(\d+(?:[.,]\d+)?)\s*(?:w|вт)$/i)?.[1],
          )
        : "",
    "Температура, К":
      x.categorySlug === "osveschenie"
        ? [
            ...new Set([...name.matchAll(/(\d{4})\s*[kк]/g)].map((m) => m[1])),
          ].join(" / ")
        : "",
    Наложение: fields["Наложение"] || "",
    Система: fields["Система"] || "",
    "Номинальная длина": fields["Номинальная длина"] || "",
    Нагрузка: fields["Нагрузка"] || "",
    "Сторона установки": fields["Сторона установки"] || "",
    Выдвижение: fields["Выдвижение"] || "",
    "Мин. глубина монтажа": fields["Мин. глубина монтажа"] || "",
    "Схема сверления": fields["Схема сверления"] || "",
    Исполнение: fields["Исполнение"] || "",
    "Код поверхности": fields["Код поверхности"] || "",
    "Угол открывания": fields["Угол открывания"] || "",
    "Тип чашки": fields["Тип чашки"] || "",
    "Диаметр чашки": fields["Диаметр чашки"] || "",
    "Глубина чашки": fields["Глубина чашки"] || "",
    "Ширина корпуса": fields["Ширина корпуса"] || "",
    "Материал кромки": fields["Материал кромки"] || "",
    Поставка: fields["Поставка"] || "",
    Напряжение: fields["Напряжение"] || "",
    "Оттенок / декор":
      [
        "Дуб",
        "Ясень",
        "Орех",
        "Мрамор",
        "Бетон",
        "Чёрн",
        "Белый",
        "Серый",
        "Золото",
        "Хром",
        "Графит",
        "Бежевый",
      ]
        .find((s, i) =>
          [
            /(?:дуб|oak)/,
            /ясень|ash\b/,
            /орех|walnut/,
            /мрамор|marble/,
            /бетон|concrete/,
            /черн|black/,
            /бел(?:ый|ая|ое)|white/,
            /сер(?:ый|ая|ое)|grey/,
            /золот|gold/,
            /хром/,
            /графит/,
            /бежев/,
          ][i].test(name),
        )
        ?.replace("Чёрн", "Чёрный") || "",
  };
  const text = clean(
    [
      name,
      x.sku,
      x.searchText,
      x.brand,
      x.categoryName,
      x.format,
      spec("Цвет"),
      ...Object.values(facets),
      ...Object.values(fields),
      /soft[ -]?close|silent|плавн.*закрыв/.test(name) ? "доводчик" : "",
    ].join(" "),
  );
  return { x, facets, text, id: code(x.sku), name };
}
const aliases: Record<string, string> = {
  петля: "петл",
  петли: "петл",
  петель: "петл",
  направляющие: "направляющ",
  направляющая: "направляющ",
  ручки: "ручк",
  ручка: "ручк",
  кромку: "кромка",
  хеттих: "hettich",
  хетич: "hettich",
  нуоми: "nuomi",
  агт: "agt",
  слотекс: "slotex",
  доводчиком: "доводчик",
  черные: "черн",
  черная: "черн",
  черный: "черн",
  белая: "бел",
  белый: "бел",
  белые: "бел",
};
export function search(q: string, records: ReturnType<typeof index>[]) {
  const raw = clean(q.slice(0, 200)),
    id = code(raw);
  if (!raw) return records;
  const parts = raw
    .replace(/(\d)\s*[×*xх](?=\s*\d)/g, "$1 ")
    .replace(/(\d)\s*(мм|mm)(?=\s|$)/gu, "$1")
    .split(/\s+/)
    .filter((t) => !["с", "для", "на", "мм", "mm"].includes(t))
    .map((t) => (Object.hasOwn(aliases, t) ? aliases[t] : t));
  const tests = parts.map((t) =>
    /^\d+(\.\d+)?$/.test(t)
      ? new RegExp("(^|[^0-9.])0*" + t.replace(".", "\\.") + "(?![0-9.])")
      : t,
  );
  return records
    .flatMap((r) => {
      if (
        parts.includes("направляющ") &&
        r.facets["Тип товара"] !== "Направляющие"
      )
        return [];
      if (
        parts.includes("петл") &&
        !/планк|заглуш|чашк|шаблон/.test(raw) &&
        r.facets["Тип товара"] !== "Петли"
      )
        return [];
      const score =
        id && r.id === id
          ? 100
          : id && r.id.startsWith(id)
            ? 35
            : r.name.startsWith(raw)
              ? 20
              : 0;
      if (
        !score &&
        (!tests.length ||
          !tests.every((t) =>
            typeof t === "string" ? r.text.includes(t) : t.test(r.text),
          ))
      )
        return [];
      return [{ r, n: score + Number(r.x.inStock) * 5 }];
    })
    .sort((a, b) => b.n - a.n)
    .map((v) => v.r);
}
