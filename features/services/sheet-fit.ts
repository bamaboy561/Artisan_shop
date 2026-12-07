// Помещается ли деталь в лист: по размеру выбранного листа за вычетом
// торцовки, с учётом текстуры. Общая проверка для конструктора мебели и
// калькулятора распила, чтобы они не расходились.

// Торцовка листа с каждой стороны, как в настройках раскроя GibLab, мм.
export const SHEET_TRIM = 5;

// Лист из каталога: length — вдоль текстуры (длинная сторона), width —
// поперёк, мм.
export type SheetSize = { length: number; width: number };

// Лист, если плита неизвестна (каталог не загрузился): ЛДСП 2750 × 1830.
export const FALLBACK_SHEET: SheetSize = { length: 2750, width: 1830 };

export function usableSheet(sheet: SheetSize, trim = SHEET_TRIM): SheetSize {
  return {
    length: Math.max(0, sheet.length - 2 * trim),
    width: Math.max(0, sheet.width - 2 * trim),
  };
}

// Деталь length × width: с текстурой (grain "fixed") режется длиной вдоль
// листа, повёрнутая ("rotated") — поперёк, без текстуры — как поместится.
export function fitsSheet(
  piece: {
    length: number;
    width: number;
    grain: "free" | "fixed" | "rotated";
  },
  sheet: SheetSize,
  trim = SHEET_TRIM,
) {
  const usable = usableSheet(sheet, trim);
  const straight = piece.length <= usable.length && piece.width <= usable.width;
  const turned = piece.width <= usable.length && piece.length <= usable.width;
  if (piece.grain === "fixed") return straight;
  if (piece.grain === "rotated") return turned;
  return straight || turned;
}

const sizeFormatter = new Intl.NumberFormat("ru-RU", {
  maximumFractionDigits: 1,
});

export function sheetLabel(sheet: SheetSize) {
  return `${sizeFormatter.format(sheet.length)} × ${sizeFormatter.format(sheet.width)} мм`;
}
