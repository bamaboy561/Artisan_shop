import type { DrawerSystemId } from "./hardware-systems";

// Только наружный накладной фасад. Отсчёт вдоль направляющей от передней
// кромки готовой детали, вертикаль от низа боковины ящика. Все размеры в мм.
export type Pilot = { diameter: number; depth: number };
export type RunnerTools = { cabinet: Pilot; drawer: Pilot };
// Кернение — настройка цеха, размеры не являются предписанием завода.
export const punch: Pilot = { diameter: 2, depth: 2 };
export type RunnerPlan = {
  skus: string[];
  source: string;
  cabinet: number[];
  side: number[];
  catches?: { skus: string[]; x: number[]; z: number };
  warning?: string;
  youth?: { offset: number; key: string; valid: boolean };
};
const hettich =
  "https://www.hettich.com/fileadmin/Media_Center/Catalogue/1608_014_Drawer_runner_0523_HUK_en.pdf";
const samet =
  "https://www.samet.com.tr/uploads/katalog/files/1584630748cc81.pdf";
const pairs: Partial<Record<DrawerSystemId, Record<number, string[]>>> = {
  "hettich-actro-you": {
    400: ["9318175", "9318176"],
    450: ["9318177", "9318178"],
    500: ["9318179", "9318180"],
  },
  "hettich-quadro-v6-you": {
    250: ["9256852", "9256853"],
    300: ["9256856", "9256857"],
    350: ["9256860", "9256861"],
    400: ["9256864", "9256865"],
    450: ["9256868", "9256869"],
    500: ["9256872", "9256873"],
  },
  "hettich-quadro-25-you": {
    400: ["9318634", "9318635"],
    450: ["9318638", "9318639"],
    500: ["9318642", "9318643"],
  },
  "samet-smart": {
    300: ["127240232"],
    350: ["127240233"],
    400: ["127240234"],
    450: ["127240235"],
    500: ["127240236"],
    550: ["127240237"],
  },
  "samet-so-class": {
    350: ["11662153000"],
    400: ["11662154000"],
    450: ["11662155000"],
    500: ["11662156000"],
  },
  "nuomi-youth": {
    350: ["7041351", "7041352"],
    400: ["7041401", "7041402"],
    450: ["7041451", "7041452"],
    500: ["7041501", "7041502"],
  },
};
export type YouthSetup = { offset: number; checked?: string };
export function runnerPlan(
  id: DrawerSystemId,
  nl: number,
  setup?: YouthSetup,
): RunnerPlan {
  const skus = pairs[id]?.[nl];
  const blank = { source: "", skus: [], cabinet: [], side: [] };
  if (!Number.isInteger(nl) || !Array.isArray(skus))
    return {
      ...blank,
      warning:
        "Только расчёт. Выберите модель и длину с заводской схемой. Присадка направляющих отключена.",
    };
  if (id === "nuomi-youth") {
    // NUOMI Furniture Motion Hardware 2023, разворот 163–164.
    // На внешней шине используем три доступных центра 35/64/A.
    // B под демпфером не сверлим. D дважды подписан на рисунке,
    // поэтому до сверки шины на месте профиль работает только как эскиз.
    const sizes: Record<number, [number, number, number]> = {
      350: [128, 96, 160],
      400: [160, 128, 160],
      450: [128, 160, 192],
      500: [192, 192, 192],
    };
    const [a, c, de] = sizes[nl];
    const offset = setup?.offset ?? 0;
    const valid =
      Number.isFinite(offset) &&
      offset >= 0 &&
      offset <= 4 &&
      Number.isInteger(offset * 10);
    const first = 35 + (valid ? offset : 0);
    const cabinet = [first, first + 64, first + 64 + a];
    const side = [first, first + c, first + c + de];
    const key = ["youth-2023", nl, ...cabinet, ...side].join("/");
    return {
      skus,
      source:
        "https://nuomihome.com/wp-content/uploads/2024/01/2023-Furniture-Motion-hardware-%E5%9F%BA%E7%A1%80%E4%BA%94%E9%87%91%E7%94%BB%E5%86%8CWM.pdf#page=84",
      cabinet,
      side,
      youth: { offset, key, valid },
      warning: !valid
        ? "Отступ должен быть от 0 до 4 мм с шагом 0,1 мм. Присадка отключена."
        : setup?.checked !== key
          ? "Только расчёт. Сверьте обе шины YOUTH с каталогом 2023 года и укажите отступ. Присадка пока отключена."
          : undefined,
    };
  }
  if (id === "samet-so-class") {
    // SO CLASS Soft Close 46, стр. 80. Отступ обеих шин 2 + 35.
    // A–D и F–H — центры. E и I относятся к технологическим окнам.
    const offsets: Record<number, [number[], number[]]> = {
      350: [[128], [96]],
      400: [[128], [96, 224]],
      450: [
        [128, 224],
        [96, 192],
      ],
      500: [
        [128, 224],
        [96, 192, 320],
      ],
    };
    const [outside, inside] = offsets[nl];
    const fromFront = (ds: number[]) => [37, ...ds.map((d) => 37 + d)];
    return {
      skus,
      source: samet + "#page=81",
      cabinet: fromFront(outside),
      side: fromFront(inside),
    };
  }
  if (id === "samet-smart") {
    // 84312140, стр. 6, 8, 9. Полное выдвижение Soft Close, Lock-Fix.
    return {
      skus,
      source:
        "https://sma.samet.com.tr/storage/uploads/product-files/brochure-en-12.pdf#page=6",
      cabinet: [37, 69, 165, 261, 293].slice(
        0,
        nl === 300 ? 3 : nl <= 400 ? 4 : 5,
      ),
      side: [],
      catches: { skus: ["12790774", "12790773"], x: [36, 68], z: 8 },
    };
  }
  // Hettich Runner systems for wooden drawers, стр. 9 и 26. Только
  // Silent System, без смещения под Push и без доп. крепежа класса XL.
  const actro = id === "hettich-actro-you";
  const b1: Record<number, number> = {
    250: 160,
    300: 160,
    350: 224,
    400: 224,
    450: 256,
    500: 256,
  };
  const b2: Record<number, number> = { 450: 288, 500: 320 };
  const last = 37 + b1[nl];
  return {
    skus,
    source: hettich + (actro ? "#page=11" : "#page=28"),
    cabinet: [
      37,
      69,
      last - 32,
      last,
      ...(actro && b2[nl] ? [37 + b2[nl]] : []),
    ],
    side: [],
    catches: actro
      ? { skus: ["9320331", "9320332"], x: [9.5, 55.5], z: 7.5 }
      : { skus: ["9257260", "9257261"], x: [22, 39], z: 7.5 },
  };
}

export function toolProblem(
  tools: RunnerTools | undefined,
  t: number,
  id: DrawerSystemId,
) {
  if (tools === undefined) return;
  if (!tools) return "Уточните параметры присадки направляющих.";
  for (const [part, pilot] of [
    ["корпус", tools.cabinet],
    ["ящик", tools.drawer],
  ] as const) {
    const max = part === "корпус" && id.startsWith("hettich-") ? 4 : 3.5;
    if (
      !pilot ||
      !Number.isFinite(pilot.diameter) ||
      !Number.isFinite(pilot.depth) ||
      pilot.diameter <= 0 ||
      pilot.diameter >= max ||
      (part === "ящик" && id === "samet-smart" && pilot.diameter !== 2) ||
      pilot.depth <= 0 ||
      pilot.depth > t - 0.1 ||
      Math.round(pilot.depth * 10) !== pilot.depth * 10 ||
      Math.round(pilot.diameter * 10) !== pilot.diameter * 10
    )
      return `Присадка направляющих (${part}) — проверьте диаметр под саморез и глубину глухого отверстия в плите ${t} мм. Шаг 0,1 мм.`;
  }
}

export function runnerSummary(d: {
  drilling?: RunnerPlan;
  tools?: RunnerTools;
  slide: number;
  system: DrawerSystemId;
}) {
  const p = d.drilling;
  if (!p) return "";
  if (p.warning) return p.warning;
  const tool = (v: Pilot = punch) => `Ø${v.diameter} × ${v.depth}`;
  return [
    `Направляющие ${d.slide} мм · ${p.skus.join(" / ")}. Корпус от передней кромки — ${p.cabinet.join(", ")} мм, ${tool(d.tools?.cabinet)}.`,
    p.catches
      ? `Задняя стенка снаружи — Ø6 × 10, по 7 мм от краёв, 11 мм от низа. Фиксаторы ${p.catches.skus.join(" / ")} снизу передней стенки — ${p.catches.x.join(" и ")} мм от каждого конца, ${p.catches.z} мм от наружной пласти, ${tool(d.tools?.drawer)}.`
      : `Боковины ящика снаружи по центру высоты — ${p.side.join(", ")} мм от переднего края, ${tool(d.tools?.drawer)}.`,
  ].join(" ");
}
