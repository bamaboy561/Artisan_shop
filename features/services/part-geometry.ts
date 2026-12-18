import type { CabinetPart } from "./cabinet-builder";
export const defaults = { left: 3, right: 3, top: 0, bottom: 3, between: 3 };
export type Gaps = typeof defaults;
export type Edit = {
  length: number;
  width: number;
  rows: string;
  columns: string;
  gap: number;
};
export type GeometrySettings = {
  drawerRows?: string;
  gaps?: Gaps;
  geometry?: Record<string, Edit>;
};
export const review =
  "Эскиз. Не для всех правок удалось подтвердить присадку и обработку. Передача в распил отключена.";
export function faceGaps(
  s: GeometrySettings & {
    doorStyle?: string;
    blind?: unknown;
    diagonal?: unknown;
    gola?: { upper: number; middle: number };
  },
) {
  const g = { ...defaults };
  if (!s.blind && !s.diagonal && s.doorStyle !== "folding") {
    for (const k of Object.keys(g) as (keyof Gaps)[]) {
      const n = s.gaps?.[k];
      if (typeof n === "number" && n >= 0 && n <= 30)
        g[k] = Math.round(n * 10) / 10;
    }
  }
  // GOLA: зазор S — только между фасадами по высоте (ящик над ящиком,
  // ящик под дверью). Между дверями рядом зазор обычный: иначе створки
  // двухдверной тумбы расходятся на ширину профиля.
  const stack = s.gola ? s.gola.middle : g.between;
  if (s.gola) g.top = s.gola.upper;
  return { ...g, stack };
}
const valid = (v: number) => Number.isInteger(v * 10) && v >= 1 && v <= 6000;
export function divide(text: string, total: number, gap: number) {
  const tokens = (text.trim() || "*").split(/[;\s]+/);
  if (tokens.length > 12) throw Error("До 12 частей по каждой оси.");
  const nums = tokens.map((t) =>
    t === "*"
      ? 0
      : /^\d+([.,]\d)?$/.test(t) && valid(Number(t.replace(",", ".")))
        ? Number(t.replace(",", ".")) * 10
        : NaN,
  );
  if (nums.some(isNaN))
    throw Error("Введите размеры от 1 мм с точностью до 0,1 мм.");
  const free = nums.filter((n) => !n).length;
  let left =
    Math.round(total * 10) -
    gap * 10 * (nums.length - 1) -
    nums.reduce((a, b) => a + b, 0);
  if (!free && left !== 0)
    throw Error(
      "Сумма с зазорами отличается на " +
        Math.abs(left) / 10 +
        " мм. Поставьте * для остатка.",
    );
  let count = free;
  return nums.map((n) => {
    if (!n) {
      n = Math.round(left / count--);
      left -= n;
    }
    if (n < 10) throw Error("Недостаточно места с учётом зазоров.");
    return n / 10;
  });
}
export function layout(e: Edit, facade: boolean) {
  if (
    !valid(e.length) ||
    !valid(e.width) ||
    !Number.isInteger(e.gap * 10) ||
    e.gap < 0 ||
    e.gap > 30
  )
    throw Error("Размеры 1–6000 мм, зазор 0–30 мм, шаг 0,1 мм.");
  const rows = divide(e.rows, e.length, e.gap),
    cols = divide(e.columns, e.width, e.gap);
  if (!facade && rows.length * cols.length > 1)
    throw Error("Деление доступно для прямых фасадов.");
  let y = 0;
  return rows.flatMap((length, i) => {
    let x = 0;
    const row = cols.map((width, j) => {
      const cell = {
        x: x / 10,
        y: y / 10,
        width,
        length,
        label: i + 1 + "." + (j + 1),
      };
      x += width * 10 + e.gap * 10;
      return cell;
    });
    y += length * 10 + e.gap * 10;
    return row;
  });
}
export type Source = {
  key: string;
  scope: string;
  name: string;
  title: string;
  copy: number;
  length: number;
  width: number;
  facade: boolean;
  edit?: Edit;
};
export type Change = Source & { cells: ReturnType<typeof layout> };
export function geometryFor<
  T extends CabinetPart & { copies?: number[]; workKey?: string },
>(
  parts: T[],
  settings: Record<string, GeometrySettings>,
  scopeOf: (part: T) => string = () => "",
) {
  const sources: Source[] = [],
    changes: Change[] = [],
    manual = new Set<T>(),
    counts = new Map<string, number>();
  const stale = Object.entries(settings).flatMap(([scope, s]) =>
    Object.keys(s.geometry ?? {}).map((key) => ({ scope, key })),
  );
  const output = parts.flatMap((p) => {
    const scope = scopeOf(p),
      title = p.title.replace(/ · №\d+$/, "");
    const name = title.slice(title.lastIndexOf(": ") + 2);
    const base = JSON.stringify([
      title.replace(/^.*?(?=, [^,:]+: |: )/, ""),
      p.length,
      p.width,
    ]);
    const occurrence = counts.get(base) ?? 0;
    counts.set(base, occurrence + 1);
    const ids = p.copies ?? Array.from({ length: p.quantity }, (_, i) => i + 1);
    const list = ids.map((copy) => {
      const key = (p.workKey ?? base + "-" + occurrence) + "/" + copy;
      const edit = settings[scope]?.geometry?.[key];
      const source = {
        key,
        scope,
        name,
        title,
        copy,
        length: p.length,
        width: p.width,
        facade: /^(дверь(?! складная)|фасад ящика|фасад посудомойки)/i.test(
          name,
        ),
        edit,
      };
      sources.push(source);
      if (edit)
        try {
          const cells = layout(edit, source.facade);
          const index = stale.findIndex(
            (x) => x.scope === scope && x.key === key,
          );
          if (index >= 0) stale.splice(index, 1);
          changes.push({ ...source, cells });
          return cells.map((c) => {
            const part = {
              ...p,
              title:
                title +
                " · №" +
                copy +
                (cells.length > 1 ? " · " + c.label : ""),
              length: c.length,
              width: c.width,
              quantity: 1,
              hardware: undefined,
              milling: undefined,
              ...(p.copies ? { copies: [copy] } : {}),
            };
            manual.add(part);
            return part;
          });
        } catch {
          /* Invalid project edits stay in the list for explicit reset. */
        }
      return null;
    });
    if (list.every((x) => !x)) return [p];
    return list.flatMap(
      (items, i) =>
        items ?? [
          {
            ...p,
            title: title + " · №" + ids[i],
            quantity: 1,
            ...(p.copies ? { copies: [ids[i]] } : {}),
          },
        ],
    );
  });
  return {
    sources,
    changes,
    manual,
    stale,
    parts: output,
    review: changes.length > 0 || stale.length > 0,
  };
}
