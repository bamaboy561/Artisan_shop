// Снимок деталей заявки на распил: что именно ушло в цех. Если тот же
// проект (мебель из конструктора) отправили ещё раз, новая заявка — это
// следующая ревизия, и цех видит разницу с прошлой, а не тихую замену.

export type SnapshotPart = {
  title: string;
  material: string;
  length: number;
  width: number;
  quantity: number;
  // Стороны с кромкой: top/right/bottom/left. Сторона со второй
  // (другой толщины) кромкой — «top:2» (сторона:толщина, мм).
  edges: string[];
  // Фурнитура на детали: «петля ×2», «эксцентрик ×4»… — коротко.
  holes: string[];
  // Сами отверстия: «лиц. Ø35 гл.13 22;100», «торец низ Ø8 гл.30 50» —
  // чтобы сдвиг, диаметр или глубина тоже были видны как изменение.
  drill?: string[];
  milling?: string;
};

export type RequestSnapshot = {
  // Один и тот же проект конструктора: id из «Моих проектов» или ключ
  // вкладки браузера. Нет — заявка без ревизий.
  projectKey: string | null;
  label?: string;
  parts: SnapshotPart[];
};

export type SnapshotChange = {
  title: string;
  material: string;
  changes: string[];
};

export type SnapshotDiff = {
  added: SnapshotPart[];
  removed: SnapshotPart[];
  changed: SnapshotChange[];
};

export const SNAPSHOT_MAX_PARTS = 1500;
const TEXT_MAX = 160;
const LIST_MAX = 40;

const isObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const cleanText = (value: unknown, max = TEXT_MAX) =>
  typeof value === "string"
    ? value.replace(/\s+/g, " ").trim().slice(0, max)
    : "";

const cleanNumber = (value: unknown) =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  value > 0 &&
  value < 100_000
    ? Math.round(value * 10) / 10
    : 0;

const cleanList = (value: unknown) =>
  Array.isArray(value)
    ? value
        .map((item) => cleanText(item, 80))
        .filter(Boolean)
        .slice(0, LIST_MAX)
    : [];

const DRILL_MAX = 600;

const cleanDrill = (value: unknown) =>
  Array.isArray(value)
    ? value
        .map((item) => cleanText(item, 60))
        .filter(Boolean)
        .slice(0, DRILL_MAX)
        .sort()
    : undefined;

const EDGE_ORDER = ["top", "right", "bottom", "left"];

// То, что пришло от браузера: только понятная форма, без лишнего.
export function parseRequestSnapshot(value: unknown): RequestSnapshot | null {
  if (!isObject(value) || !Array.isArray(value.parts)) return null;
  const parts = value.parts
    .slice(0, SNAPSHOT_MAX_PARTS)
    .flatMap((raw): SnapshotPart[] => {
      if (!isObject(raw)) return [];
      const length = cleanNumber(raw.length);
      const width = cleanNumber(raw.width);
      const quantity = Math.round(cleanNumber(raw.quantity));
      if (!length || !width || !quantity) return [];
      const milling = cleanText(raw.milling, 400);
      const drill = cleanDrill(raw.drill);
      return [
        {
          title: cleanText(raw.title) || "Деталь",
          material: cleanText(raw.material),
          length,
          width,
          quantity,
          edges: cleanList(raw.edges)
            .filter((side) => EDGE_ORDER.includes(side))
            .sort((a, b) => EDGE_ORDER.indexOf(a) - EDGE_ORDER.indexOf(b)),
          holes: cleanList(raw.holes),
          ...(drill ? { drill } : {}),
          ...(milling ? { milling } : {}),
        },
      ];
    });
  if (parts.length === 0) return null;
  const projectKey = cleanText(value.projectKey, 64);
  const label = cleanText(value.label);
  return {
    projectKey: /^[A-Za-z0-9_-]{6,64}$/.test(projectKey) ? projectKey : null,
    ...(label ? { label } : {}),
    parts,
  };
}

const EDGE_LABELS: Record<string, string> = {
  top: "верх",
  right: "право",
  bottom: "низ",
  left: "лево",
};

const edgeLabel = (entry: string) => {
  const [side, thickness] = entry.split(":");
  const label = EDGE_LABELS[side] ?? side;
  return thickness ? `${label} ${thickness.replace(".", ",")} мм` : label;
};

export const formatEdges = (edges: string[]) =>
  edges.length === 0
    ? "без кромки"
    : edges.length === 4 && edges.every((entry) => !entry.includes(":"))
      ? "кромка по кругу"
      : `кромка: ${edges.map(edgeLabel).join(", ")}`;

export const formatPartSize = (part: SnapshotPart) =>
  `${part.length}×${part.width}`;

const sameList = (a: string[], b: string[]) =>
  a.length === b.length && a.every((item, index) => item === b[index]);

function partChanges(before: SnapshotPart, after: SnapshotPart) {
  const changes: string[] = [];
  if (before.length !== after.length || before.width !== after.width) {
    changes.push(`размер ${formatPartSize(before)} → ${formatPartSize(after)}`);
  }
  if (before.quantity !== after.quantity) {
    changes.push(`кол-во ${before.quantity} → ${after.quantity}`);
  }
  if (!sameList(before.edges, after.edges)) {
    changes.push(`${formatEdges(before.edges)} → ${formatEdges(after.edges)}`);
  }
  const holesBefore = [...before.holes].sort();
  const holesAfter = [...after.holes].sort();
  if (!sameList(holesBefore, holesAfter)) {
    changes.push(
      `присадка: ${holesBefore.join(", ") || "нет"} → ${holesAfter.join(", ") || "нет"}`,
    );
  } else if (
    before.drill &&
    after.drill &&
    !sameList(before.drill, after.drill)
  ) {
    changes.push(
      before.drill.length === after.drill.length
        ? `присадка: отверстия сдвинуты или изменены диаметр/глубина (${after.drill.length} отв.)`
        : `присадка: отверстий ${before.drill.length} → ${after.drill.length}`,
    );
  }
  if ((before.milling ?? "") !== (after.milling ?? "")) {
    changes.push(
      `фрезеровка: ${before.milling || "нет"} → ${after.milling || "нет"}`,
    );
  }
  return changes;
}

const nameKey = (part: SnapshotPart) =>
  `${part.title.toLowerCase()}|${part.material.toLowerCase()}`;
const fullKey = (part: SnapshotPart) =>
  JSON.stringify([
    nameKey(part),
    part.length,
    part.width,
    part.quantity,
    part.edges,
    [...part.holes].sort(),
    part.drill ?? null,
    part.milling ?? "",
  ]);

// Разница двух снимков. Детали сопоставляем по названию и материалу:
// сначала точные совпадения, остальные с тем же названием — «изменена».
export function diffSnapshots(
  before: SnapshotPart[],
  after: SnapshotPart[],
): SnapshotDiff {
  const left = [...before];
  const right: SnapshotPart[] = [];
  for (const part of after) {
    const index = left.findIndex((item) => fullKey(item) === fullKey(part));
    if (index >= 0) left.splice(index, 1);
    else right.push(part);
  }
  const changed: SnapshotChange[] = [];
  const added: SnapshotPart[] = [];
  for (const part of right) {
    const index = left.findIndex((item) => nameKey(item) === nameKey(part));
    if (index < 0) {
      added.push(part);
      continue;
    }
    const [previous] = left.splice(index, 1);
    changed.push({
      title: part.title,
      material: part.material,
      changes: partChanges(previous, part),
    });
  }
  return { added, removed: left, changed };
}

export const isEmptyDiff = (diff: SnapshotDiff) =>
  diff.added.length === 0 &&
  diff.removed.length === 0 &&
  diff.changed.length === 0;

const partLine = (part: SnapshotPart) =>
  `${part.title} ${formatPartSize(part)} ×${part.quantity}${part.material ? ` (${part.material})` : ""}`;

// Разница строками — для карточки заявки, заметки и Telegram.
export function describeDiff(diff: SnapshotDiff): string[] {
  if (isEmptyDiff(diff)) return ["Детали не изменились."];
  return [
    ...diff.changed.map(
      (item) => `Изменена: ${item.title} — ${item.changes.join("; ")}`,
    ),
    ...diff.added.map((part) => `Добавлена: ${partLine(part)}`),
    ...diff.removed.map((part) => `Убрана: ${partLine(part)}`),
  ];
}
