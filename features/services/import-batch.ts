// Пачка деталей из одного файла (Базис, Excel, SketchUp…) или одной
// вставки списка. Каждая строка помнит свою пачку: повторное «Раскроить»
// после смены сопоставления материалов заменяет строки этой пачки, а не
// добавляет их второй раз. Строки, введённые вручную, пачки не имеют и
// остаются на месте.

export type BatchedRow = { importBatch?: string };

// Ключ пачки: файл + материал файла. Один материал можно раскроить
// отдельно, «Раскроить все» заменяет все материалы этого файла.
export function batchKey(batch: string, group = "") {
  return `${batch}|${group}`;
}

export function isBatchRow(
  row: BatchedRow,
  batch: string | undefined,
  group?: string,
) {
  if (!batch || !row.importBatch) return false;
  return group === undefined
    ? row.importBatch.startsWith(batchKey(batch))
    : row.importBatch === batchKey(batch, group);
}

// Новые строки пачки встают туда, где стояли её прежние строки; ручные
// строки до и после остаются как были.
export function replaceBatchRows<T extends BatchedRow>(
  current: T[],
  isOld: (row: T) => boolean,
  incoming: T[],
) {
  const first = current.findIndex(isOld);
  if (first === -1) return [...current, ...incoming];
  return [
    ...current.slice(0, first),
    ...incoming,
    ...current.slice(first).filter((row) => !isOld(row)),
  ];
}
