import { decorWords } from "@/features/storefront/matching-edges";

// Кромочная лента «в тон» к плите калькулятора распила: товар из
// категории «Кромка» с тем же декором. Её цена за метр входит в
// «Ориентир», как и листы: клиент покупает ленту вместе с распилом.
export type EdgeTapeOption = {
  name: string;
  sku: string;
  // Цена за погонный метр из карточки товара.
  price: number;
  // Толщина ленты, мм: 0,4 / 0,8 / 1 / 2. null — не удалось понять.
  thicknessMm: number | null;
  inStock: boolean;
};

// «Дуб Вотан 1*19мм», «0,4х19», «2 x 22 мм», «ПВХ 1/22» — первое число
// перед «×» и есть толщина.
export function parseEdgeTapeThickness(
  name: string,
  fallback?: number | null,
): number | null {
  const match = name.match(/(\d+(?:[.,]\d+)?)\s*[*xх×/]\s*\d+/i);
  if (match) {
    const value = Number(match[1].replace(",", "."));
    if (value > 0 && value <= 3) return value;
  }
  return fallback && fallback > 0 && fallback <= 3 ? fallback : null;
}

type EdgeProductRow = {
  name: string;
  sku: string;
  price: number | null;
  brand: string;
  inStock: boolean;
  // Толщина из карточки товара, если заполнена.
  edgeThicknessMm?: number | null;
};

// Все ленты с декором плиты, с ценой. Сначала той же марки и в наличии.
export function matchEdgeTapes(
  plate: { name: string; brand: string },
  edges: EdgeProductRow[],
): EdgeTapeOption[] {
  const plateWords = decorWords(plate.name);
  if (plateWords.length === 0) return [];
  const plateBrand = plate.brand.trim().toLocaleLowerCase("ru-RU");

  return edges
    .filter((edge) => edge.price !== null && edge.price > 0)
    .map((edge) => {
      const words = new Set(decorWords(edge.name));
      return {
        edge,
        fits: plateWords.every((word) => words.has(word)),
        sameBrand:
          Boolean(plateBrand) &&
          edge.brand.trim().toLocaleLowerCase("ru-RU") === plateBrand,
        extra: words.size - new Set(plateWords).size,
      };
    })
    .filter((item) => item.fits)
    .sort(
      (left, right) =>
        Number(right.sameBrand) - Number(left.sameBrand) ||
        Number(right.edge.inStock) - Number(left.edge.inStock) ||
        left.extra - right.extra,
    )
    .map(({ edge }) => ({
      name: edge.name,
      sku: edge.sku,
      price: edge.price as number,
      thicknessMm:
        edge.edgeThicknessMm && edge.edgeThicknessMm > 0
          ? edge.edgeThicknessMm
          : parseEdgeTapeThickness(edge.name),
      inStock: edge.inStock,
    }));
}

// Лента для выбранной в калькуляторе толщины кромки: та же толщина, а
// если такой нет — ближайшая (тоньше при равенстве). Без ленты — null:
// тогда в «Ориентир» входит только работа кромления.
export function pickEdgeTape(
  options: EdgeTapeOption[] | null | undefined,
  thicknessMm: number,
): EdgeTapeOption | null {
  if (!options || options.length === 0) return null;
  const exact = options.find(
    (option) =>
      option.thicknessMm !== null &&
      Math.abs(option.thicknessMm - thicknessMm) < 0.01,
  );
  if (exact) return exact;
  const known = options.filter((option) => option.thicknessMm !== null);
  if (known.length === 0) return options[0];
  return known.reduce((best, option) => {
    const d = Math.abs((option.thicknessMm as number) - thicknessMm);
    const bestD = Math.abs((best.thicknessMm as number) - thicknessMm);
    return d < bestD ||
      (d === bestD &&
        (option.thicknessMm as number) < (best.thicknessMm as number))
      ? option
      : best;
  });
}
