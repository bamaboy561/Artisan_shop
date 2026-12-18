import { stock, rate, type Role } from "./room-stock";
import { catalogColors } from "./room-decors";
import {
  buildCabinet,
  CABINET_KINDS,
  isFacadePart,
  type CabinetSpec,
} from "../services/cabinet-builder";
import { cabinetFittings } from "./assembly";
import { edgeDescription, BACK_THICKNESS } from "./cabinet-model";
import type { Item } from "./room-layout";

export const finishes = {
  ...catalogColors,
  "Дуб натуральный": "#d6b58e",
  Кашемир: "#ded2c3",
  Молочный: "#f4efe4",
  Шалфей: "#839e91",
  Графит: "#50595c",
  Терракота: "#bf7554",
};
export type Setup = Omit<CabinetSpec, "width" | "depth" | "name" | "kind"> & {
  links?: Partial<Record<Role, string>>;
  body: number;
  front: number;
  sheen?: "matte" | "silk" | "gloss";
  inside: keyof typeof finishes;
  outside: keyof typeof finishes;
};
export function isCabinet(i: Item) {
  return [
    "Тумба",
    "Ящики",
    "Мойка",
    "Варочная",
    "Пенал",
    "Шкаф",
    "Остров",
    "Навесной",
  ].includes(i.name);
}
export function calculate(i: Item) {
  const kind =
    i.name === "Навесной"
      ? "wall"
      : ["Шкаф", "Пенал"].includes(i.name)
        ? "wardrobe"
        : "base";
  const d = CABINET_KINDS[kind].defaults;
  const sink = i.name === "Мойка",
    drawers = i.name === "Ящики";
  const original: Setup = i.cabinet ?? {
    height: d.height,
    plinth: d.plinth,
    shelves: sink || drawers ? 0 : d.shelves,
    doors: drawers ? 0 : i.width <= 600 ? 1 : 2,
    drawers: drawers ? 3 : 0,
    rails: sink,
    noBack: sink,
    body: 16,
    front: 18,
    inside: "Дуб натуральный",
    outside: "Шалфей",
    partition:
      kind === "wardrobe" && i.width > 1200 ? (i.width - 16) / 2 : undefined,
  };
  const setup = { ...original, links: { ...original.links } };
  const get = (role: Role) => stock.get(setup.links[role] ?? "");
  setup.body = get("inside")?.thickness ?? original.body;
  setup.front = get("outside")?.thickness ?? original.front;
  const { body, front, inside, outside, ...options } = setup;
  const top = get("worktop"),
    panel = get("panel");

  const spec: CabinetSpec = {
    ...options,
    kind,
    width: i.width,
    depth: i.depth,
    name: i.name,
  };
  const result = buildCabinet(spec, body, front);
  const rows = result.parts.map((p) => {
    const face = isFacadePart(p);
    return [
      p.title.split(": ").slice(1).join(": ") || p.title,
      face
        ? (get("outside")?.label ?? outside)
        : (get("inside")?.label ?? inside),
      p.length,
      p.width,
      face ? front : body,
      p.quantity,
      edgeDescription(p.edgedSides),
    ];
  });
  if (result.back)
    rows.push([
      "Задняя стенка",
      "ХДФ",
      result.back.length,
      result.back.width,
      BACK_THICKNESS,
      1,
      "—",
    ]);
  const dr = result.drawers;
  if (dr)
    for (const b of dr.bottoms ?? [{ ...dr.bottom, count: dr.count }])
      rows.push([
        "Дно ящика",
        "ХДФ",
        b.length,
        b.width,
        BACK_THICKNESS,
        b.count,
        "—",
      ]);
  const fittings = cabinetFittings(spec, result, body).map((f) => [
    f.label,
    f.note,
    f.count,
    f.unit || "шт.",
  ]);
  if (kind === "base") {
    if (top)
      rows.push([
        "Столешница",
        top.label,
        i.width,
        i.depth + 35,
        top.thickness,
        1,
        "—",
      ]);
    if (panel)
      rows.push(["Фартук", panel.label, i.width, 600, panel.thickness, 1, "—"]);
  }
  const costs = (["inside", "outside", "worktop", "panel"] as Role[]).flatMap(
    (role) => {
      const area =
        role === "worktop" || role === "panel"
          ? kind === "base" && (role === "worktop" || setup.links.panel)
            ? i.width * (role === "panel" ? 600 : i.depth + 35)
            : 0
          : result.parts
              .filter((p) => Boolean(isFacadePart(p)) === (role === "outside"))
              .reduce((s, p) => s + p.length * p.width * p.quantity, 0);
      return area
        ? [{ role, area, amount: rate(setup.links[role], area) }]
        : [];
    },
  );
  return { spec, setup, result, rows, fittings, costs, top, panel };
}
export const columns = [
  "Деталь",
  "Отделка",
  "Длина",
  "Ширина",
  "Толщ.",
  "Кол-во",
  "Кромка",
];
export const labels = ["Фурнитура", "Описание", "Кол-во", "Ед."];
export function csv(items: Item[]) {
  const lines = items.filter(isCabinet).flatMap((i, index) => {
    const { rows, fittings, result, spec } = calculate(i);
    return [
      [
        index + 1,
        i.name,
        i.width,
        spec.height,
        i.depth,
        "мм",
        ...result.problems,
      ],
      columns,
      ...rows,
      labels,
      ...fittings,
      [],
    ];
  });
  return (
    "\uFEFF" +
    lines
      .map((row) =>
        row.map((v) => '"' + String(v).replaceAll('"', '""') + '"').join(";"),
      )
      .join("\r\n")
  );
}
