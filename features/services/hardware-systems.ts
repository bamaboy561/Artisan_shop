// Системы фурнитуры, которые продаёт магазин: от выбранной системы
// зависят размеры коробов ящиков, глубина корпуса, сверловка петель и
// товары в списке фурнитуры. Цифры — из каталогов производителей
// (Hettich TA 2025, Samet Smart Slide), ссылки в комментариях.

export type DrawerSystemId =
  | "ball"
  | "samet-so-class"
  | "nuomi-youth"
  | "hettich-actro-you"
  | "hettich-quadro-v6-you"
  | "hettich-quadro-25-you"
  | "samet-smart";

export type DrawerSystem = {
  id: DrawerSystemId;
  brand: string;
  label: string;
  // Коротко для клиента: что это и чем отличается.
  hint: string;
  kind: "ball" | "undermount";
  // Длины направляющих, которые есть в магазине, мм.
  lengths: number[];
  // Внутренняя глубина корпуса = длина направляющей + reserve.
  depthReserve: number;
  // Ширина короба снаружи по проёму (между боковинами корпуса) и
  // толщине боковин короба.
  boxWidth: (opening: number, t: number) => number;
  // Длина короба по длине направляющей.
  boxLength: (slide: number) => number;
  // Самая толстая боковина короба, которую держит система, мм.
  maxSide?: number;
  // Товар в каталоге: направляющие этой системы.
  search: RegExp;
  // Направляющие продаются по одной, левая и правая отдельно.
  handed?: boolean;
  // Фиксаторы (защёлки) короба к скрытым направляющим: левый и правый
  // продаются отдельно.
  catch?: { label: string; search: RegExp };
  // Линия саморезов направляющей на боковине корпуса: на сколько выше
  // низа короба, мм. Шариковая — по центру высоты короба (null),
  // скрытая — у низа: направляющая под дном короба.
  screwLine: number | null;
  box?: { bottomRecess: number; minAxis: number };
};

// У скрытых систем ось крепления задана от нижней пласти поднятого дна.
// Выбранный подъём 13 из диапазона 12–13 Hettich, 12 из 10–12 Samet.
// Поиск левой или правой детали: и название системы, и сторона.
export function handedSearch(base: RegExp, side: "left" | "right") {
  // «L» / «R» только в конце названия: в «Actro YOU L» буква — модель.
  const hand =
    side === "left"
      ? "(?:^|[^а-яёa-z])лев|\\bL\\s*$"
      : "(?:^|[^а-яёa-z])прав|\\bR\\s*$";
  return new RegExp(`^(?=.*(?:${base.source}))(?=.*(?:${hand}))`, "i");
}

const round = (value: number) => Math.round(value * 10) / 10;

// Шариковые: зазор 13 мм с каждой стороны, короб во всю длину
// направляющей, глубина — длина + 4 мм.
const BALL_GAP = 13;
const ball = {
  kind: "ball" as const,
  screwLine: null,
  depthReserve: 4,
  boxWidth: (opening: number) => round(opening - 2 * BALL_GAP),
  boxLength: (slide: number) => slide,
};

// Hettich Actro YOU / Quadro YOU для деревянных ящиков (EB 21):
// внутренняя ширина ящика = проём − 42, длина ящика = NL − 10,
// глубина корпуса от NL + 3, боковина ящика до 16 мм
// (TA 2025 с. 376; shop.hettich.com 9318177, 9256868, 9318638).
const hettichYou = {
  brand: "Hettich",
  kind: "undermount" as const,
  screwLine: 13 + 9.5,
  box: { bottomRecess: 13, minAxis: 38 },
  depthReserve: 3,
  boxWidth: (opening: number, t: number) => round(opening - 42 + 2 * t),
  boxLength: (slide: number) => slide - 10,
  maxSide: 16,
  handed: true,
  catch: {
    label: "Фиксатор Actro YOU для деревянных ящиков",
    search: /фиксатор\s+actro\s+you/i,
  },
};

const quadroCatch = {
  label: "Фиксатор Quadro YOU для деревянных ящиков",
  search: /фиксатор.*quadro\s+you|^фиксаторы,\s*(левый|правый)$/i,
};
export const DRAWER_SYSTEMS: Record<DrawerSystemId, DrawerSystem> = {
  ball: {
    id: "ball",
    brand: "",
    label: "Шариковые, любой бренд",
    hint: "Направляющие сбоку короба, по 13 мм с каждой стороны.",
    ...ball,
    lengths: [250, 300, 350, 400, 450, 500, 550, 600],
    search: /направляющ.*шарик|шарик.*направляющ/i,
  },
  "samet-so-class": {
    id: "samet-so-class",
    brand: "Samet",
    label: "Samet SO-CLASS, шариковые с доводчиком",
    hint: "Шариковые 46 мм, сбоку короба, по 13 мм с каждой стороны.",
    ...ball,
    depthReserve: 3,
    lengths: [350, 400, 450, 500],
    search: /so-?class/i,
  },
  "nuomi-youth": {
    id: "nuomi-youth",
    brand: "Nuomi",
    label: "Nuomi YOUTH, шариковые 35 кг",
    hint: "Шариковые с доводчиком, сбоку короба, по 13 мм с каждой стороны.",
    ...ball,
    lengths: [350, 400, 450, 500],
    search: /nuomi.*youth|youth.*nuomi/i,
  },
  "hettich-actro-you": {
    id: "hettich-actro-you",
    label: "Hettich Actro YOU L, скрытые 40 кг",
    hint: "Под дном, не видно сбоку. Короб уже проёма на 42 мм внутри, короче направляющей на 10 мм.",
    ...hettichYou,
    lengths: [400, 450, 500],
    search: /направляющ.*actro\s+you|actro\s+you.*направляющ/i,
  },
  "hettich-quadro-v6-you": {
    id: "hettich-quadro-v6-you",
    label: "Hettich Quadro V6 YOU M, скрытые 30 кг, Silent System",
    hint: "Под дном, не видно сбоку. Короб уже проёма на 42 мм внутри, короче направляющей на 10 мм.",
    ...hettichYou,
    catch: quadroCatch,
    lengths: [250, 300, 350, 400, 450, 500],
    search: /^(?!.*push).*quadro\s+v6\s+you/i,
  },
  "hettich-quadro-25-you": {
    id: "hettich-quadro-25-you",
    label: "Hettich Quadro 25 YOU S, частичное выдвижение 25 кг",
    hint: "Ход 326 / 355 / 395 мм при длине 400 / 450 / 500 мм. Короб уже проёма на 42 мм внутри.",
    ...hettichYou,
    catch: quadroCatch,
    lengths: [400, 450, 500],
    search: /quadro\s+25\s+you/i,
  },
  // Samet Smart Slide: внутренняя ширина ящика = проём − 45, при плите
  // 19 мм − 46 (брошюра Smart Full 84312140). Длина короба NL − 10 —
  // размер DD на стр. 6.
  "samet-smart": {
    id: "samet-smart",
    brand: "Samet",
    label: "Samet SMART, скрытые полного выдвижения",
    hint: "Под дном, не видно сбоку. Короб уже проёма на 45 мм внутри.",
    kind: "undermount",
    screwLine: 12 + 12,
    box: { bottomRecess: 12, minAxis: 41 },
    depthReserve: 3,
    boxWidth: (opening, t) => round(opening - (t >= 19 ? 46 : 45) + 2 * t),
    boxLength: (slide) => slide - 10,
    maxSide: 19,
    lengths: [300, 350, 400, 450, 500, 550],
    search: /smart.*\sполного|полного.*smart/i,
    catch: {
      label: "Крепление ящика к направляющей Samet",
      search: /samet.*креплени.*ящик|креплени.*для\s+ящик/i,
    },
  },
};

export const DRAWER_SYSTEM_ORDER: DrawerSystemId[] = [
  "ball",
  "samet-so-class",
  "nuomi-youth",
  "hettich-actro-you",
  "hettich-quadro-v6-you",
  "hettich-quadro-25-you",
  "samet-smart",
];

export function drawerSystem(id?: DrawerSystemId) {
  return DRAWER_SYSTEMS[id ?? "ball"] ?? DRAWER_SYSTEMS.ball;
}

// Самая длинная направляющая системы, которая входит в глубину.
export function drawerSlide(system: DrawerSystem, depth: number) {
  return (
    [...system.lengths]
      .reverse()
      .find((length) => length + system.depthReserve <= depth) ?? 0
  );
}

// Ящики не входят по глубине: какая глубина нужна этой системе и какие
// системы из магазина встают в нынешнюю глубину. available — глубина
// под направляющую, extra — сколько к ней добавить, чтобы вышла глубина
// шкафа, которую вводит клиент (у купе — плита и отступ под двери).
export function drawerDepthAdvice(
  system: DrawerSystem,
  available: number,
  t: number,
  extra = 0,
): string | null {
  if (drawerSlide(system, available) > 0) return null;
  const shortest = Math.min(...system.lengths);
  const need = shortest + system.depthReserve + extra;
  const now = Math.round(available + extra);
  const fits = DRAWER_SYSTEM_ORDER.map((id) => DRAWER_SYSTEMS[id])
    .filter(
      (other) =>
        other.id !== system.id &&
        drawerSlide(other, available) > 0 &&
        !drawerSystemProblem(other, t),
    )
    .map(
      (other) =>
        `${other.label} (направляющая ${drawerSlide(other, available)} мм)`,
    )
    .slice(0, 3);
  return [
    `${DRAWER_DEPTH_PROBLEM}: ${system.label} — самая короткая направляющая ${shortest} мм, нужна глубина шкафа от ${need} мм, сейчас ${now} мм.`,
    fits.length
      ? `В эту глубину встанут: ${fits.join("; ")}.`
      : `Увеличьте глубину до ${need} мм.`,
  ].join(" ");
}

export const DRAWER_DEPTH_PROBLEM = "Ящики не помещаются по глубине";

// Почему короб не собрать на этой системе (толщина боковин).
export function drawerSystemProblem(system: DrawerSystem, t: number) {
  if (system.maxSide && t > system.maxSide) {
    return `${system.label}: боковина ящика до ${system.maxSide} мм, а плита ${t} мм — выберите плиту тоньше или шариковые направляющие.`;
  }
  return null;
}

// Петли. Чашка Ø35 у всех; глубина чашки по каталогу производителя.
export type HingeSystemId =
  | "standard"
  | "hettich-sensys"
  | "hettich-intermat"
  | "samet-master"
  | "samet-star"
  | "nuomi";

export type HingeSystem = {
  id: HingeSystemId;
  brand: string;
  label: string;
  hint: string;
  // Глубина сверления чашки, мм.
  cupDepth: number;
  // Толщина двери, мм.
  door?: [number, number];
  search: RegExp;
  plate?: { label: string; search: RegExp };
  // Модель из hinge-models.ts: по ней к чашке добавляются отверстия под
  // крепёж петли (Hettich 52 × 5,5, Samet и Nuomi 48 × 6).
  model?: string;
  // Отверстия под крепёж петли в фасаде: диаметр и глубина.
  pilot?: { diameter: number; depth: number };
};

export const HINGE_SYSTEMS: Record<HingeSystemId, HingeSystem> = {
  standard: {
    id: "standard",
    brand: "",
    label: "Накладная Ø35, любой бренд",
    hint: "Чашка Ø35 глубиной 13 мм.",
    cupDepth: 13,
    search: /петл/i,
  },
  // Sensys 8645i / 8675: чашка 35 × 12,8, двери 15–24 мм (TA 2025 с. 23–24).
  "hettich-sensys": {
    id: "hettich-sensys",
    brand: "Hettich",
    label: "Hettich Sensys 110° с доводчиком",
    hint: "Чашка Ø35 × 12,8 мм, двери 15–24 мм.",
    cupDepth: 13,
    door: [15, 24],
    search: /sensys\s*86(45|75)/i,
    // Библиотека фурнитуры Базиса (Hettich BY): наметки Ø2,5 × 2 по 52 × 5,5.
    model: "sensys-8645-overlay",
    pilot: { diameter: 2.5, depth: 2 },
    plate: {
      label: "Монтажная планка Hettich 8099",
      search: /планк.*hettich|hettich.*планк|монтажн.*8099/i,
    },
  },
  "hettich-intermat": {
    id: "hettich-intermat",
    brand: "Hettich",
    label: "Hettich Intermat 9973 110°",
    hint: "Чашка Ø35, без доводчика.",
    cupDepth: 13,
    search: /intermat/i,
    model: "intermat-9973-overlay",
    pilot: { diameter: 2.5, depth: 2 },
    plate: {
      label: "Монтажная планка Hettich 8099",
      search: /планк.*hettich|hettich.*планк|монтажн.*8099/i,
    },
  },
  // Samet Master: чашка 35 × 12,5; Star: 35 × 11,2 (Samet CATALOGUE/1 с. 12).
  "samet-master": {
    id: "samet-master",
    brand: "Samet",
    label: "Samet MASTER с доводчиком",
    hint: "Чашка Ø35 × 12,5 мм.",
    cupDepth: 12.5,
    search: /samet.*master.*soft|master.*48ax.*soft/i,
    model: "master-0",
    pilot: { diameter: 3, depth: 5 },
    plate: {
      label: "Монтажная планка Samet 3D",
      search: /samet.*планк|планк.*master/i,
    },
  },
  "samet-star": {
    id: "samet-star",
    brand: "Samet",
    label: "Samet STAR, без доводчика",
    hint: "Чашка Ø35 × 11,2 мм — сверлим мельче.",
    cupDepth: 11.5,
    search: /samet.*star|star\s+48ax/i,
    model: "star-0",
    pilot: { diameter: 3, depth: 5 },
    plate: {
      label: "Монтажная планка Samet STAR",
      search: /планк.*star/i,
    },
  },
  nuomi: {
    id: "nuomi",
    brand: "Nuomi",
    label: "Nuomi 105° с доводчиком",
    hint: "Чашка Ø35 глубиной 13 мм.",
    cupDepth: 13,
    search: /nuomi.*петл|петл.*nuomi/i,
    model: "nuomi-overlay",
    pilot: { diameter: 3, depth: 5 },
  },
};

export const HINGE_SYSTEM_ORDER: HingeSystemId[] = [
  "standard",
  "hettich-sensys",
  "hettich-intermat",
  "samet-master",
  "samet-star",
  "nuomi",
];

export function hingeSystem(id?: HingeSystemId) {
  return HINGE_SYSTEMS[id ?? "standard"] ?? HINGE_SYSTEMS.standard;
}

export function hingeSystemProblem(system: HingeSystem, t: number) {
  if (system.door && (t < system.door[0] || t > system.door[1])) {
    return `${system.label}: двери ${system.door[0]}–${system.door[1]} мм, а плита ${t} мм.`;
  }
  return null;
}

// Полкодержатели: все под отверстие Ø5. У скрытого KINTAI отверстие в
// боковине мельче (Ø5 × 9 по справочнику Italiana Ferramenta), а в полке
// своя присадка — по шаблону.
export type ShelfSupportId = "pin" | "if-flipper" | "if-k-line" | "if-kintai";

export const SHELF_SUPPORTS: Record<
  ShelfSupportId,
  {
    label: string;
    note: string;
    search: RegExp;
    // Глубина отверстия Ø5 в боковине, мм (нет — 12).
    pinDepth?: number;
    // Что сверлят в самой полке.
    shelfNote?: string;
  }
> = {
  pin: {
    label: "Полкодержатель Ø5, любой",
    note: "Ø5 мм",
    search: /полкодерж/i,
  },
  "if-flipper": {
    label: "Italiana Ferramenta FLIPPER",
    note: "14 мм, штифт Ø5",
    search: /flipper/i,
  },
  "if-k-line": {
    label: "Italiana Ferramenta K-LINE",
    note: "штифт Ø5",
    search: /k-?line/i,
  },
  "if-kintai": {
    label: "Italiana Ferramenta KINTAI, скрытый",
    note: "скрытый, полка от 16 мм",
    search: /kintai/i,
    pinDepth: 9,
    shelfNote:
      "В полке под KINTAI: в торец Ø15 × 15 и дальше Ø8 до 37 мм, ось в 6 мм от низа полки — по справочнику Italiana Ferramenta.",
  },
};

export const SHELF_SUPPORT_ORDER: ShelfSupportId[] = [
  "pin",
  "if-flipper",
  "if-k-line",
  "if-kintai",
];

// Стяжка корпуса при соединении «минификс»: модель из connector-models.ts
// задаёт корпус, канал под шток и ответное отверстие в боковине.
export type ConnectorId =
  | "cam15-34"
  | "rastex15"
  | "rastex-rapid-18"
  | "if-target-j10";

export const CONNECTOR_SYSTEMS: Record<
  ConnectorId,
  { label: string; hint: string; search: RegExp }
> = {
  "cam15-34": {
    label: "Эксцентрик Ø15 + шток, любой",
    hint: "Корпус Ø15 × 13 в 34 мм от торца, канал Ø8, в боковину Ø5 × 12.",
    search: /эксцентрик|минификс/i,
  },
  rastex15: {
    label: "Hettich Rastex 15 + Twister",
    hint: "Плита 15–16 мм. Корпус Ø15 × 13, канал Ø8 × 34, в боковину Ø5 × 12.",
    search: /rastex/i,
  },
  "rastex-rapid-18": {
    label: "Hettich Rastex + Rapid S, плита 18",
    hint: "Плита 18–19 мм. Корпус Ø15 × 14, канал Ø8 × 34, дюбель Ø8 × 12.",
    search: /rastex|rapid/i,
  },
  "if-target-j10": {
    label: "Italiana Ferramenta TARGET J10",
    hint: "Плита 15–25 мм. Ø10 в пласть в 20 мм от торца, Ø10 × 40 в торец, в боковину Ø5 × 12.",
    search: /target/i,
  },
};

export const CONNECTOR_ORDER: ConnectorId[] = [
  "cam15-34",
  "rastex15",
  "rastex-rapid-18",
  "if-target-j10",
];

// Складные двери Hettich WingLine L (каталог WingLine L, HNZ 2017):
// створка 250–600 мм, высота до 2400 мм, плита 16–25 мм, до 25 кг,
// чашка петли Ø35 × 13.
export const WINGLINE_L = {
  leaf: [250, 600] as [number, number],
  height: 2400,
  door: [16, 25] as [number, number],
  weight: 25,
};

// Петель на створку WingLine L по высоте: до 1000 — 2, до 1700 — 3,
// до 2200 — 4, до 2400 — 5.
export function wingLineHinges(height: number) {
  if (height <= 1000) return 2;
  if (height <= 1700) return 3;
  if (height <= 2200) return 4;
  return 5;
}

// Подъёмники для навесных шкафов кухни.
export type LiftSystemId = "any" | "samet-multi-mech" | "if-kiaro-easy";

export type LiftSystem = {
  label: string;
  hint: string;
  // Высота корпуса, мм, для которой подходит механизм.
  height?: [number, number];
  search: RegExp;
  // Типоразмер по высоте корпуса.
  size?: (height: number) => string;
};

export const LIFT_SYSTEMS: Record<LiftSystemId, LiftSystem> = {
  any: {
    label: "Подъёмник, любой бренд",
    hint: "Подберём по каталогу.",
    search: /подъ[её]м|lift|mech|kiaro/i,
  },
  // Samet Multi Mech: корпус 480–1040 мм, до 30 кг (sametglobal.com).
  "samet-multi-mech": {
    label: "Samet MULTI MECH",
    hint: "Корпус высотой 480–1040 мм, фасад до 30 кг.",
    height: [480, 1040],
    search: /multi\s*mech/i,
    size: (height) =>
      height < 600
        ? "145"
        : height < 700
          ? "195"
          : height < 860
            ? "237"
            : "345",
  },
  "if-kiaro-easy": {
    label: "Italiana Ferramenta KIARO EASY",
    hint: "Ставится на любую боковину, усилие Soft или Strong.",
    search: /kiaro/i,
  },
};

export const LIFT_SYSTEM_ORDER: LiftSystemId[] = [
  "any",
  "samet-multi-mech",
  "if-kiaro-easy",
];

export function liftSystemProblem(id: LiftSystemId, height: number) {
  const system = LIFT_SYSTEMS[id];
  if (
    system?.height &&
    (height < system.height[0] || height > system.height[1])
  ) {
    return `${system.label}: корпус ${system.height[0]}–${system.height[1]} мм, а навесной шкаф ${height} мм.`;
  }
  return null;
}

// Выбор фурнитуры для корпуса или всей кухни.
export type CabinetHardware = {
  drawers?: DrawerSystemId;
  hinges?: HingeSystemId;
  shelves?: ShelfSupportId;
  lift?: LiftSystemId;
  connector?: ConnectorId;
};

// Terminal angles for the overlay variants, not pivot offsets or a linkage model.
// SAMET Master /en-EN/detail/412/, Star /us-EN/services/support.
const angles: Record<HingeSystemId, number> = {
  standard: 100,
  "hettich-sensys": 110,
  "hettich-intermat": 110,
  "samet-master": 110,
  "samet-star": 110,
  nuomi: 105,
};
export const openingAngle = (id?: HingeSystemId) => angles[hingeSystem(id).id];
// Hettich CVD_Runners_Cat_Master_Complete_LR, p.35, NL / EL (mm).
// Use the nominal envelope where the supplier gives no measured stroke.
const loss: Record<number, number> = { 400: 74, 450: 95, 500: 105 };
export function runnerStroke(id: DrawerSystemId | undefined, nl: number) {
  // SAMET 1599208994418c.pdf p.97: SO CLASS Soft Close 46, Slide Travel
  if (id === "samet-so-class" && (nl === 350 || nl === 400)) return nl - 15;
  return id === "hettich-quadro-25-you" ? nl - (loss[nl] ?? 0) : nl;
}
