// Ручная присадка на деталях из конструктора. Конструктор ставит
// отверстия сам; мебельщик может поправить их в калькуляторе. Если потом
// шкаф отправили в распил ещё раз, ручные правки не должны молча
// пропасть: деталь не изменилась — правки остаются, изменилась — сайт
// ставит новые отверстия и показывает конфликт, чтобы их проверили.

import type { PartMilling } from "./part-milling";
import type { HardwareItem } from "./drilling-hardware";

// JSON с ключами по алфавиту на всех уровнях (вложенные отверстия тоже).
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

// Отпечаток присадки без случайных id: те же отверстия — тот же отпечаток.
export function hardwareSignature(items: HardwareItem[] | undefined) {
  if (!items?.length) return "";
  return JSON.stringify(
    items
      .map((item) => {
        const { id: _id, linkedFrom: _linked, ...rest } = item;
        void _id;
        void _linked;
        return stableJson(rest);
      })
      .sort(),
  );
}

// Строка калькулятора, достаточная для сравнения.
export const millingSignature = (m?: PartMilling) => (m ? stableJson(m) : "");
export type DrillRow = {
  milling?: PartMilling;
  millSource?: string;
  quantity?: string;
  presetId?: string;
  title: string;
  width: string;
  height: string;
  hardware?: HardwareItem[];
  // Отпечаток присадки, которую поставил конструктор.
  drillSource?: string;
  // Конфликт ручной присадки после пересчёта: текст для мебельщика.
  drillConflict?: string;
};

// Присадку меняли вручную после конструктора.
export const isManualDrilling = (row: DrillRow) =>
  row.drillSource !== undefined &&
  (hardwareSignature(row.hardware) !== row.drillSource ||
    (row.millSource !== undefined &&
      millingSignature(row.milling) !== row.millSource));

export const DRILL_CONFLICT_TEXT =
  "Присадку этой детали меняли вручную, а после этого мебель пересчитали и деталь изменилась. Отверстия поставлены заново по конструктору — проверьте их и поправьте, если нужно.";

// Новые строки той же мебели вместо прежних: ручные правки переносим на
// неизменившиеся детали, на изменившихся — отмечаем конфликт.
export function carryManualDrilling<T extends DrillRow>(
  replaced: DrillRow[],
  added: T[],
): T[] {
  // Строки с непросмотренным конфликтом тоже переносим, иначе при
  // следующей отправке предупреждение пропадёт само.
  const manual = replaced.filter(
    (row) => isManualDrilling(row) || Boolean(row.drillConflict),
  );
  if (manual.length === 0) return added;
  const used = new Set<DrillRow>();
  return added.map((row) => {
    const previous =
      manual.find(
        (item) =>
          !used.has(item) &&
          item.title === row.title &&
          item.width === row.width &&
          item.height === row.height,
      ) ?? manual.find((item) => !used.has(item) && item.title === row.title);
    if (!previous) return row;
    used.add(previous);
    const sameSize =
      previous.width === row.width && previous.height === row.height;
    // Деталь та же и конструктор поставил те же отверстия — оставляем
    // ручную присадку мебельщика.
    const changedMilling =
      previous.millSource !== undefined &&
      millingSignature(previous.milling) !== previous.millSource;
    if (
      sameSize &&
      previous.drillSource === row.drillSource &&
      (!changedMilling || previous.millSource === row.millSource) &&
      previous.quantity === row.quantity &&
      previous.presetId === row.presetId
    ) {
      return {
        ...row,
        hardware: previous.hardware,
        ...(changedMilling ? { milling: previous.milling } : {}),
        ...(previous.drillConflict
          ? { drillConflict: previous.drillConflict }
          : {}),
      };
    }
    return {
      ...row,
      drillConflict: changedMilling
        ? "После пересчёта детали фрезеровку нужно задать заново. Проверьте размеры и обработку."
        : DRILL_CONFLICT_TEXT,
    };
  });
}
