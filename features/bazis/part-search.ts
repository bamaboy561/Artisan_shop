// Поиск детали в списке сборки по тому, что написано на этикетке:
// название («бок»), размеры («720 560», «720х560») или номер позиции («№12»).
// Нужен для этикеток, где в QR нет номера детали: сборщик вводит
// название или размер и сразу видит деталь.

type SearchablePart = {
  name: string;
  position: string;
  length: number;
  width: number;
  thickness: number;
};

const normalize = (value: string) =>
  value.toLowerCase().replaceAll("ё", "е").trim();

export function parsePartQuery(query: string) {
  const positions: string[] = [];
  const text = normalize(query)
    // «№14», «#14», «поз 14» — номер позиции, не размер.
    .replace(/(?:[№#]|поз\.?:?)\s*(\d[\d-]*)/g, (_, value: string) => {
      positions.push(value.replace(/^0+(?=\d)/, ""));
      return " ";
    })
    // «720х560», «720x560», «720*560» — два размера.
    .replace(/(\d)\s*[xх×*]\s*(?=\d)/g, "$1 ")
    .replace(/[№#]/g, " ");
  const numbers: number[] = [];
  const words: string[] = [];

  for (const token of text.split(/[\s;]+|,(?!\d)/).filter(Boolean)) {
    const value = Number(token.replace(",", "."));

    if (/^\d+([.,]\d+)?$/.test(token) && Number.isFinite(value)) {
      numbers.push(value);
    } else {
      words.push(token);
    }
  }

  return { numbers, words, positions };
}

// Все слова — в названии, каждое число — размер детали (±1 мм) или её
// позиция. Пустой запрос подходит ко всему.
export function partMatchesQuery(
  part: SearchablePart,
  query: ReturnType<typeof parsePartQuery>,
) {
  const name = normalize(part.name);

  if (!query.words.every((word) => name.includes(word))) {
    return false;
  }

  const sizes = [part.length, part.width, part.thickness];
  const position = part.position.trim().replace(/^0+(?=\d)/, "");

  if (query.positions.some((value) => value !== position)) {
    return false;
  }

  const used = new Set<number>();

  return query.numbers.every((value) => {
    const index = sizes.findIndex(
      (size, i) => !used.has(i) && Math.abs(size - value) <= 1,
    );

    if (index >= 0) {
      used.add(index);
      return true;
    }

    return position !== "" && position === String(value);
  });
}

// «007» и «7» — одна позиция.
const normalizePosition = (value: string) =>
  value.trim().replace(/^0+(?=\d)/, "");

export type LabelPartHit = { fileIndex: number; panelIndex: number };

// Деталь по номеру позиции с этикетки во всех файлах Базиса заявки.
// «2-5» — файл 2, позиция 5 (так подписаны этикетки заказов из нескольких
// файлов). Старые этикетки несут только позицию: тогда ищем её в каждом
// файле, и если она есть в нескольких, сборщик выбирает деталь сам.
// В одном файле одинаковые детали делят позицию — берём первую.
export function findPartsByLabelPosition(
  files: { panels: { position: string }[] }[],
  label: string,
): LabelPartHit[] {
  const value = label.trim();

  if (!value) {
    return [];
  }

  const indexIn = (fileIndex: number, position: string) => {
    const wanted = normalizePosition(position);

    return (
      files[fileIndex]?.panels.findIndex(
        (panel) => normalizePosition(panel.position) === wanted,
      ) ?? -1
    );
  };
  const prefixed = /^(\d+)-(.+)$/.exec(value);

  if (files.length > 1 && prefixed) {
    const fileIndex = Number.parseInt(prefixed[1], 10) - 1;
    const panelIndex = indexIn(fileIndex, prefixed[2]);

    if (panelIndex >= 0) {
      return [{ fileIndex, panelIndex }];
    }
  }

  return files.flatMap((_, fileIndex) => {
    const panelIndex = indexIn(fileIndex, value);

    return panelIndex >= 0 ? [{ fileIndex, panelIndex }] : [];
  });
}
