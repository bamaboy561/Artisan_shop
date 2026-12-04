// Цена за м² для товара в калькуляторе: цена листа из карточки товара
// («Материалы» в админке), делённая на площадь его формата. Без цены
// в карточке — общая цена материала из «Калькулятора».
export function presetPricePerSqM(
  sheetPrice: number | null | undefined,
  sheet: { width: number; height: number } | null | undefined,
  fallback: number,
) {
  const area = sheet ? (sheet.width * sheet.height) / 1_000_000 : 0;
  if (!sheetPrice || sheetPrice <= 0 || area <= 0) return fallback;
  return sheetPrice / area;
}
