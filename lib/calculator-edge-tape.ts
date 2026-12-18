import { edgeSizeFromName } from "@/features/cutting/material-lines";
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
  // Ширина ленты, мм: 19 / 22 / 28… null — не удалось понять.
  widthMm: number | null;
  inStock: boolean;
};

// Толщина ленты из названия: «Дуб Вотан 1*19мм», «0,4х19», «19/1»,
// «22/1.0» — меньшее число пары и есть толщина.
export function parseEdgeTapeThickness(name: string): number | null {
  return edgeSizeFromName(name)?.thicknessMm ?? null;
}

type EdgeProductRow = {
  name: string;
  sku: string;
  price: number | null;
  brand: string;
  inStock: boolean;
  // Толщина из карточки товара, если заполнена.
  edgeThicknessMm?: number | null;
  edgeWidthMm?: number | null;
};

// Все ленты с декором плиты, с ценой. Сначала той же марки и в наличии.
// Слова декора и марка каждой ленты: считаются один раз на весь список.
// Плит в каталоге сотни, лент — сотни, и разбор названий заново для
// каждой пары держал страницу калькулятора 5–7 секунд на «Загрузка…».
export type PreparedEdgeRow = EdgeProductRow & {
  words: Set<string>;
  brandKey: string;
};

export function prepareEdgeTapes(edges: EdgeProductRow[]): PreparedEdgeRow[] {
  return edges
    .filter((edge) => edge.price !== null && edge.price > 0)
    .map((edge) => ({
      ...edge,
      words: new Set(decorWords(edge.name)),
      brandKey: edge.brand.trim().toLocaleLowerCase("ru-RU"),
    }));
}

function isPrepared(
  edges: EdgeProductRow[] | PreparedEdgeRow[],
): edges is PreparedEdgeRow[] {
  return edges.length === 0 || "words" in edges[0];
}

export function matchEdgeTapes(
  plate: { name: string; brand: string },
  edges: EdgeProductRow[] | PreparedEdgeRow[],
): EdgeTapeOption[] {
  const plateWords = decorWords(plate.name);
  if (plateWords.length === 0) return [];
  const plateBrand = plate.brand.trim().toLocaleLowerCase("ru-RU");
  const plateWordCount = new Set(plateWords).size;
  const prepared = isPrepared(edges) ? edges : prepareEdgeTapes(edges);

  return prepared
    .map((edge) => {
      const words = edge.words;
      return {
        edge,
        fits: plateWords.every((word) => words.has(word)),
        sameBrand: Boolean(plateBrand) && edge.brandKey === plateBrand,
        extra: words.size - plateWordCount,
      };
    })
    .filter((item) => item.fits)
    .sort(
      (left, right) =>
        Number(right.sameBrand) - Number(left.sameBrand) ||
        Number(right.edge.inStock) - Number(left.edge.inStock) ||
        left.extra - right.extra,
    )
    .map(({ edge }) => {
      const size = edgeSizeFromName(edge.name);
      return {
        name: edge.name,
        sku: edge.sku,
        price: edge.price as number,
        thicknessMm:
          edge.edgeThicknessMm && edge.edgeThicknessMm > 0
            ? edge.edgeThicknessMm
            : (size?.thicknessMm ?? null),
        widthMm:
          edge.edgeWidthMm && edge.edgeWidthMm > 0
            ? edge.edgeWidthMm
            : (size?.widthMm ?? null),
        inStock: edge.inStock,
      };
    });
}

// Лента для выбранной в калькуляторе кромки: та же толщина, а если
// такой нет — ближайшая (тоньше при равенстве). Ширина не уже нужной,
// из подходящих — самая узкая. Без подходящей ленты — null: тогда в
// «Ориентир» входит только работа кромления, а цену ленты добавит менеджер.
export function pickEdgeTape(
  options: EdgeTapeOption[] | null | undefined,
  thicknessMm: number,
  widthMm?: number | null,
): EdgeTapeOption | null {
  const wideEnough = (options ?? []).filter(
    (option) =>
      !widthMm || option.widthMm === null || option.widthMm >= widthMm - 0.01,
  );
  if (wideEnough.length === 0) return null;
  const known = wideEnough.filter((option) => option.thicknessMm !== null);
  if (known.length === 0) return narrowest(wideEnough);
  const distance = (option: EdgeTapeOption) =>
    Math.abs((option.thicknessMm as number) - thicknessMm);
  const best = known.reduce((left, right) =>
    distance(right) < distance(left) - 0.001 ||
    (Math.abs(distance(right) - distance(left)) <= 0.001 &&
      (right.thicknessMm as number) < (left.thicknessMm as number))
      ? right
      : left,
  );
  return narrowest(
    known.filter(
      (option) =>
        Math.abs(
          (option.thicknessMm as number) - (best.thicknessMm as number),
        ) < 0.01,
    ),
  );
}

// Самая узкая из лент (порядок подбора сохраняется при равной ширине).
function narrowest(options: EdgeTapeOption[]) {
  return options.reduce((best, option) =>
    (option.widthMm ?? Infinity) < (best.widthMm ?? Infinity) ? option : best,
  );
}
