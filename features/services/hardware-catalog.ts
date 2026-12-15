// Ассортимент раздела «Фурнитура» сайта → схема присадки в калькуляторе.
//
// Мебельщик ищет изделие по названию, как оно записано на сайте, и
// получает ту присадку, которая ему нужна, или честный ответ: «на станке
// не сверлят» либо «схемы пока нет». Список товаров берётся из базы сайта
// (/api/catalog/hardware), здесь — только правила: какое изделие к какой
// схеме. Новый товар с тем же названием серии подхватывается сам.
//
// Откуда числа (статус):
//  maker   — каталог или страница производителя (Hettich eShop, брошюры
//            Titus, справочник Italiana Ferramenta);
//  shop    — схема крепежа самого цеха в Базисе (март 2026);
//  typical — обычная схема для такого изделия, производитель своих цифр
//            не публикует: проверить на первой детали;
//  noDrill — на станке не сверлят, крепится шурупами при сборке;
//  unknown — схемы пока нет, вопрос технологу.

import {
  createHardware,
  type HardwareItem,
  type PartSide,
} from "./drilling-hardware";
import { connectorModel } from "./connector-models";
import { minifixPlaces } from "./drilling-templates";
import { hingeModel, type HingeMount } from "./hinge-models";

export type CatalogStatus =
  | "maker"
  | "shop"
  | "typical"
  | "noDrill"
  | "unknown";

export const CATALOG_STATUS_LABELS: Record<CatalogStatus, string> = {
  maker: "по каталогу производителя",
  shop: "по схеме цеха в Базисе",
  typical: "обычная схема, проверьте на первой детали",
  noDrill: "на станке не сверлят",
  unknown: "схемы пока нет",
};

export type CatalogGroup =
  | "Петли"
  | "Планки петель"
  | "Стяжки и дюбели"
  | "Полкодержатели"
  | "Направляющие и ящики"
  | "Подъёмники и откидные фасады"
  | "Навесы"
  | "Ручки"
  | "Опоры и ножки"
  | "Push to open"
  | "Раздвижные и складные двери"
  | "Столешницы"
  | "Наполнение шкафов и кухни"
  | "Мелочи без присадки";

/** На какую деталь ставят: на боковину — в пласть, на крышу и дно — в торец. */
export type CatalogVariant = "side" | "roof";

export type CatalogMake = (
  side: PartSide,
  thickness: number,
  variant: CatalogVariant,
  edge: number,
) => HardwareItem;

export type CatalogFamily = {
  id: string;
  group: CatalogGroup;
  /** Коротко, что это: видно в результатах поиска. */
  title: string;
  status: CatalogStatus;
  /** Что сверлят — простыми словами, для мебельщика. */
  note: string;
  source: string;
  /** Есть ли разница «на боковину» / «на крышу, дно». */
  joint?: boolean;
  /** Присадка по названию товара (его размер, навеска, длина). */
  make?: (name: string) => CatalogMake | null;
  match: RegExp;
};

const round = (value: number) => Math.round(value * 10) / 10;

// ─── Петли ──────────────────────────────────────────────────────────

function mountOf(name: string): HingeMount | null {
  const text = name.toLowerCase();
  if (/полу|средн|на среднюю|\b9\s*мм|\/9\b|b\s*3\)/.test(text)) return "half";
  if (/вкладн|\b18\s*мм|\/1[78]\b|b\s*-\s*[34]/.test(text)) return "inset";
  if (/накл|накал|\b0\s*мм|\/0\b|b\s*12,5/.test(text)) return "overlay";
  return null;
}

function hingeMake(modelId: string | null): CatalogMake | null {
  const model = hingeModel(modelId ?? undefined);
  if (!model) return null;
  return (side) => ({
    ...createHardware("hinge", side),
    model: model.id,
    holes: [
      { diameter: 35, depth: model.cupDepth },
      { diameter: 3, depth: 5 },
    ],
  });
}

const MOUNT_SUFFIX: Record<string, string> = {
  overlay: "overlay",
  half: "half",
  inset: "inset",
};

function sensysModel(name: string) {
  const text = name.toLowerCase();
  if (/w\s*45/.test(text)) return "sensys-8639-w45";
  if (/w\s*90/.test(text)) return "sensys-8639-w90";
  if (/8657/.test(text)) return "sensys-8657";
  if (/8646/.test(text)) return "sensys-8646";
  if (/8631|8661/.test(text)) return "sensys-8631";
  const mount = mountOf(name);
  return mount ? `sensys-8645-${MOUNT_SUFFIX[mount]}` : null;
}

function intermatModel(name: string) {
  if (/9930/.test(name)) return "intermat-9930";
  const mount = mountOf(name);
  return mount ? `intermat-9973-${MOUNT_SUFFIX[mount]}` : null;
}

function sametModel(name: string) {
  const text = name.toLowerCase();
  const star = /star/.test(text);
  if (/165/.test(text)) return "master-165";
  if (/135/.test(text)) return "star-135";
  if (/45°|45\s*гр|\b45\b/.test(text)) return "master-45";
  if (/90°|\b90\b/.test(text)) return "master-90";
  const size = text.match(/\b(0|9|18)\s*(мм|mm)/)?.[1];
  const mount = size === "9" ? "9" : size === "18" ? "18" : size ? "0" : null;
  if (!mount) return null;
  return `${star ? "star" : "master"}-${mount}`;
}

function titusModel(name: string) {
  const text = name.toLowerCase();
  if (/углов|45\s*гр/.test(text)) return "titus-t-45";
  const third = text.match(/110\/48\/(\d+)/)?.[1];
  if (third === "0") return "titus-t-0";
  if (third === "9") return "titus-t-9";
  if (third === "17") return "titus-t-17";
  return null;
}

function nuomiModel(name: string) {
  const mount = mountOf(name);
  return mount ? `nuomi-${MOUNT_SUFFIX[mount]}` : null;
}

// ─── Планки петель ──────────────────────────────────────────────────

function plateMake(diameter: number, depth: number): CatalogMake {
  return (side) => ({
    ...createHardware("hingePlate", side),
    holes: [{ diameter, depth }],
  });
}

// ─── Стяжки ─────────────────────────────────────────────────────────

/** Стяжка из каталога: корпус в полку (крыша, дно), ответ — в боковину. */
function connectorMake(modelId: string): CatalogMake {
  const model = connectorModel(modelId)!;
  return (side, t, variant, edge) =>
    variant === "side"
      ? {
          ...createHardware("faceRow", side),
          ...minifixPlaces(edge),
          indent: round(t / 2),
          mirror: true,
          holes: [{ ...model.partner }],
        }
      : {
          ...createHardware("minifix", side),
          ...minifixPlaces(edge),
          mirror: true,
          model: model.id,
          indent: model.indent,
          holes: model.holes.map((hole) => ({ ...hole })),
        };
}

/**
 * Дюбель стяжки в пласть боковины: места — как у корпуса стяжки на полке
 * (minifixPlaces), иначе дюбель не попадёт в корпус.
 */
function faceDowelMake(diameter: number, depth: number): CatalogMake {
  return (side, t, _variant, edge) => ({
    ...createHardware("faceRow", side),
    ...minifixPlaces(edge),
    indent: round(t / 2),
    mirror: true,
    holes: [{ diameter, depth }],
  });
}

// ─── Полкодержатели ─────────────────────────────────────────────────

function shelfPinMake(diameter: number, depth: number): CatalogMake {
  return (side) => ({
    ...createHardware("shelfPins", side),
    holes: [{ diameter, depth }],
  });
}

// ─── Направляющие ───────────────────────────────────────────────────

const nominalLength = (name: string) => {
  const match = name.match(
    /(?:NL\s*|-|\b)(2[5-9]0|[3-5][05]0|600)\s*(?:мм|mm|MM)?\b/i,
  );
  return match ? Number(match[1]) : null;
};

// Hettich eShop, «Hole spacing b1»: Quadro V6 YOU M и Quadro 25 YOU S,
// 300 → 160, 350/400 → 224, 450/500 → 256 мм (артикулы 9256856–9256917,
// 9318634–9318642). Первое кернение — на линии 37 мм от переднего края.
const QUADRO_B1: Record<number, number> = {
  270: 160,
  300: 160,
  350: 224,
  400: 224,
  450: 256,
  500: 256,
  550: 256,
  600: 256,
};

function slideMake(length: number | null, b1?: number): CatalogMake {
  return (side, _t, variant) => ({
    ...createHardware("slide", variant === "side" ? "top" : side),
    ...(length ? { spacing: length } : {}),
    ...(b1 ? { depths: [37, 37 + b1] } : {}),
  });
}

// ─── Ручки ──────────────────────────────────────────────────────────

/** Межосевое из названия ручки: «AKS:128MM», «160-192MM», «128 мм». */
export function handleSpacing(name: string): number[] {
  const aks = name.match(/AKS\s*:?\s*(\d{2,3})(?:\s*-\s*(\d{2,3}))?/i);
  const plain = name.match(
    /(?:межосев[а-яё]*|м\/о|ЦЦ|cc)\s*:?\s*(\d{2,3})(?:\s*-\s*(\d{2,3}))?/i,
  );
  const match = aks ?? plain;
  if (!match) return [];
  return [match[1], match[2]]
    .filter(Boolean)
    .map(Number)
    .filter((value) => value >= 16 && value <= 1200);
}

function handleMake(name: string): CatalogMake | null {
  const [spacing] = handleSpacing(name);
  if (spacing)
    return (side) => ({ ...createHardware("handle", side), spacing });
  // Кнопка без межосевого — одно сквозное отверстие под винт.
  if (/кнопка/i.test(name)) {
    return (side) => ({
      ...createHardware("hole", side),
      holes: [{ diameter: 5, depth: 0 }],
    });
  }
  return null;
}

// ─── Семьи ──────────────────────────────────────────────────────────

const HETTICH_SHOP = "Hettich eShop (shop.hettich.com)";
const SHOP_SCHEME =
  "схема крепежа цеха в Базисе: Фурнитура/Italiana Ferramenta/Менсолодержатели";
const IF_GUIDE = "технический справочник Italiana Ferramenta (14.11.2026)";
const NO_DRILL =
  "На станке не сверлят: крепится шурупами при сборке, по месту.";

export const CATALOG_FAMILIES: CatalogFamily[] = [
  // Сначала то, что не сверлят, — иначе «Заглушка для чашки петли»
  // нашлась бы как петля.
  {
    id: "small-parts",
    group: "Мелочи без присадки",
    title: "Заглушки, крышки, винты, шурупы, ограничители",
    status: "noDrill",
    note: "Отдельной присадки нет: ставится на уже готовое место или крепится винтами из комплекта.",
    source: "по назначению изделия",
    match:
      /^(заглушк|крышк|чехол)|^винт|винта |шуруп|ограничитель угла|адаптер для уменьшения|заглушка на|прокладка|пластина для магнита|ответная планка механизма|крышка на петлю|шаблон|drill jig|приспособление|комплект принадлежностей|магнитных фиксаторов|амортизатор ходового/i,
  },
  {
    id: "lighting",
    group: "Мелочи без присадки",
    title: "Подсветка, датчики, блоки питания",
    status: "noDrill",
    note: "Свет и электрика — без присадки. Нужен паз или отверстие под провод — добавьте «Своё отверстие» или фрезеровку.",
    source: "по назначению изделия",
    match:
      /освещени|подсветк|светов|led|датчик|выключател|блок питания|рассеивател/i,
  },

  // Петли
  {
    id: "hinge-alu-glass",
    group: "Петли",
    title: "Петли для алюминиевых рамок и стекла",
    status: "unknown",
    note: "Чашку в ЛДСП не сверлят: фасад — алюминиевая рамка или стекло. На боковину — «Планка петли». Схему крепления к рамке/стеклу уточняем.",
    source: "Hettich: чашка TA32 для алюминиевых рамок, ET 5160 для стекла",
    match: /8638i|алюминиевых рам|стеклянной двери|ET\s*5160|ET\s*5150/i,
  },
  {
    id: "hinge-sensys",
    group: "Петли",
    title: "Петли Hettich Sensys (чашка TH52)",
    status: "maker",
    note: "Чашка Ø35 × 13 и два отверстия под крепёж 52 мм друг от друга, на 5,5 мм дальше от края. На боковину — «Планка петли».",
    source: `${HETTICH_SHOP}: TH drilling pattern 52 × 5,5`,
    make: (name) => hingeMake(sensysModel(name)),
    match: /sensys\s*86\d\d/i,
  },
  {
    id: "hinge-intermat",
    group: "Петли",
    title: "Петли Hettich Intermat",
    status: "maker",
    note: "Чашка Ø35 и два отверстия под крепёж 52 × 5,5. На боковину — «Планка петли».",
    source: `${HETTICH_SHOP}: Intermat 9973 TH drilling pattern 52 × 5,5`,
    make: (name) => hingeMake(intermatModel(name)),
    match: /intermat\s*99(73|30)/i,
  },
  {
    id: "hinge-samet",
    group: "Петли",
    title: "Петли Samet Master и Star (48AX)",
    status: "typical",
    note: "Чашка Ø35 × 12 и два отверстия под крепёж 48 мм друг от друга, на 6 мм дальше от края. Шаг 48 — из названия «48AX» и Базиса цеха, смещение 6 — обычное для схемы 48.",
    source: "название «48AX», библиотека Базиса цеха",
    make: (name) => hingeMake(sametModel(name)),
    match: /петля мебельная (master|star)/i,
  },
  {
    id: "hinge-titus-t",
    group: "Петли",
    title: "Петли Titus T-type 110/48",
    status: "maker",
    note: "Чашка Ø35 × 12 и два отверстия под крепёж 48 × 6. На боковину — «Планка петли».",
    source: "брошюра Titus T-type: схема 48/6, глубина чашки 12",
    make: (name) => hingeMake(titusModel(name)),
    match: /петля( с доводчиком)? t-type(?!.*фальшпанел)/i,
  },
  {
    id: "hinge-titus-special",
    group: "Петли",
    title: "Петли Titus для фальшпанели и откидных дверей (B-type)",
    status: "unknown",
    note: "Схема у этих петель своя (фальшпанель, откидная дверь), в открытых каталогах Titus её не нашли.",
    source: "—",
    match: /петля b-type|t-type.*фальшпанел/i,
  },
  {
    id: "hinge-nuomi",
    group: "Петли",
    title: "Петли Nuomi (C type, Bullet, 3D)",
    status: "typical",
    note: "Чашка Ø35 × 12 и два отверстия под крепёж 48 × 6. В Базисе цеха у Nuomi чашка «48 мм», смещение 6 — обычное.",
    source: "библиотека Базиса цеха (NUOMI RUS)",
    make: (name) => hingeMake(nuomiModel(name)),
    match: /петля nuomi/i,
  },
  {
    id: "hinge-kimana",
    group: "Подъёмники и откидные фасады",
    title: "Петли для откидных элементов KIMANA",
    status: "unknown",
    note: "Чашки Ø26: в корпусе Ø26 × 14, в фасаде Ø26 × 15. Где ставить центр чашки — по комбинации, на странице справочника нет.",
    source: `${IF_GUIDE}, стр. 4`,
    match: /kimana/i,
  },
  {
    id: "hinge-special",
    group: "Петли",
    title: "Особые петли (холодильник, складная дверь)",
    status: "unknown",
    note: "Схема своя у каждой: в открытом каталоге её нет.",
    source: "—",
    match: /ET\s*582|средн[а-яё]* петл|для складной двери/i,
  },

  // Планки петель
  {
    id: "plate-hettich-euro",
    group: "Планки петель",
    title: "Планки Hettich крестообразные с евровинтами",
    status: "maker",
    note: "Два отверстия Ø5 × 12 под евровинты: 37 мм от переднего края, 32 мм друг от друга по высоте, по оси петли.",
    source: `${HETTICH_SHOP}: Hole line 37 × 32 mm, with euro screws (for drilling ø 5 × 12 mm)`,
    make: () => plateMake(5, 12),
    match: /планка крестообразная.*евровинт/i,
  },
  {
    id: "plate-hettich-screw",
    group: "Планки петель",
    title: "Планки Hettich крестообразные под прикручивание",
    status: "maker",
    note: "Два кернения Ø2,5 под шурупы: 37 мм от переднего края, 32 мм друг от друга.",
    source: `${HETTICH_SHOP}: Hole line 37 × 32 mm, chipboard screws (for drilling ø 2,5 mm)`,
    make: () => plateMake(2.5, 5),
    match: /планка крестообразная.*под прикручивание/i,
  },
  {
    id: "plate-hettich-linear",
    group: "Планки петель",
    title: "Планки Hettich линейные LR20",
    status: "unknown",
    note: "У Hettich линия отверстий «20 × 32 мм». Как именно идут два отверстия (вдоль глубины или по высоте), по тексту не понять — уточняем по чертежу.",
    source: `${HETTICH_SHOP}: Linear mounting plate, Hole line 20 × 32 mm`,
    match: /планка линейная/i,
  },
  {
    id: "plate-titus-t",
    group: "Планки петель",
    title: "Планки Titus T-type крестообразные (винты 6,3)",
    status: "typical",
    note: "Два отверстия Ø5 × 12 под евровинты 6,3: 37 мм от переднего края, 32 мм друг от друга.",
    source: "каталог Titus: евровинты 6,3 в отверстия Ø5, сетка 37/32",
    make: () => plateMake(5, 12),
    match: /монтажная планка петли t-type/i,
  },
  {
    id: "plate-titus-b",
    group: "Планки петель",
    title: "Планки Titus B-type",
    status: "unknown",
    note: "Схема у B-type своя (фальшпанель, откидная дверь) — уточняем.",
    source: "—",
    match: /монтажная планка петли b-type/i,
  },
  {
    id: "plate-samet",
    group: "Планки петель",
    title: "Планки Samet Master и Star",
    status: "typical",
    note: "Два кернения Ø3 под шурупы: 37 мм от переднего края, 32 мм друг от друга.",
    source: "обычная сетка 37/32 для планок петель",
    make: () => plateMake(3, 5),
    match: /монтажная планка (для петли|с регулировкой|с 4-мя)/i,
  },

  // Стяжки и дюбели
  {
    id: "cam-15",
    group: "Стяжки и дюбели",
    title: "Эксцентрик Ø15 + шток (серия 153, CAM5000)",
    status: "shop",
    joint: true,
    note: "В полке (крыша, дно): корпус Ø15 × 13 в 34 мм от края и канал Ø8 × 34 в торец. В боковине — Ø5 × 12 под шток.",
    source: SHOP_SCHEME,
    make: () => connectorMake("cam15-34"),
    match:
      /эксцентрик cam5000|эксцентрик с дюбелем|эксцентриковая стяжка, комплект/i,
  },
  {
    id: "cam-rastex15",
    group: "Стяжки и дюбели",
    title: "Hettich Rastex 15 (полка 15 мм)",
    status: "shop",
    joint: true,
    note: "В полке: корпус Ø15 × 13 в 34 мм от края, канал Ø8 × 34 в торец. В боковине — Ø5 × 12 под дюбель Twister.",
    source: SHOP_SCHEME,
    make: () => connectorMake("rastex15"),
    match: /rastex\s*15/i,
  },
  {
    id: "cam-vb35",
    group: "Стяжки и дюбели",
    title: "Hettich VB 35 M/16 (стяжка-полкодержатель)",
    status: "shop",
    joint: true,
    note: "В полке: корпус Ø20 × 13 у самого края (9,5 мм), без канала. В боковине — Ø5 × 12.",
    source: SHOP_SCHEME,
    make: () => connectorMake("vb35"),
    match: /VB\s*35/i,
  },
  {
    id: "cam-titus-s6",
    group: "Стяжки и дюбели",
    title: "Titus SYSTEM 6 и стяжка-полкодержатель Д20",
    status: "typical",
    joint: true,
    note: "В полке: корпус Ø20 × 12,5 у края (9,5 мм). В боковине — Ø5 × 11,5 под дюбель SYSTEM 6.",
    source:
      "каталог соединителей Titus: корпус Ø20 × 12,5 для плиты 15/16; 9,5 от края — проверить",
    make: () => connectorMake("titus-s6-20"),
    match: /system 6 (drop|side)|стяжка полкодержатель, д20/i,
  },
  {
    id: "dowel-titus-s6",
    group: "Стяжки и дюбели",
    title: "Дюбели Titus SYSTEM 6 и для стяжки-полкодержателя",
    status: "typical",
    note: "В боковину: Ø5 × 11,5 напротив корпуса стяжки.",
    source: "название «6,3 × 11,5», каталог Titus",
    make: () => faceDowelMake(5, 11.5),
    match: /дюбель system 6|дюбель для стяжки полкодержателя/i,
  },
  {
    id: "dowel-twister",
    group: "Стяжки и дюбели",
    title: "Hettich дюбель Twister DU 232 T",
    status: "maker",
    note: "В боковину: Ø5 × 11,5 напротив корпуса Rastex.",
    source: "название Hettich: «для отверстия ø5 × 11,5 мм»",
    make: () => faceDowelMake(5, 11.5),
    match: /twister|DU\s*232/i,
  },
  {
    id: "dowel-du321",
    group: "Стяжки и дюбели",
    title: "Hettich дюбель DU 321 (ø5, L 6,7)",
    status: "typical",
    note: "В боковину: Ø5 на глубину 7 (длина дюбеля 6,7 мм).",
    source: "название Hettich: ø5 мм, L 6,7 мм",
    make: () => faceDowelMake(5, 7),
    match: /DU\s*321/i,
  },
  {
    id: "dowel-du868",
    group: "Стяжки и дюбели",
    title: "Hettich двусторонний дюбель DU 868 (средняя стенка 16)",
    status: "typical",
    note: "Сквозное Ø8 в средней стенке: дюбель держит две полки с двух сторон.",
    source: "название Hettich: ø8, для средних панелей 16 мм",
    make: () => faceDowelMake(8, 0),
    match: /DU\s*868/i,
  },
  {
    id: "dowel-target-j10",
    group: "Стяжки и дюбели",
    title: "Italiana Ferramenta TARGET J10",
    status: "maker",
    joint: true,
    note: "В полке: Ø10 × 40 в торец и Ø10 в пласть на 20 мм от края. В боковине — Ø5 × 12.",
    source: IF_GUIDE,
    make: () => connectorMake("if-target-j10"),
    match: /target j10/i,
  },
  {
    id: "connector-unknown",
    group: "Стяжки и дюбели",
    title:
      "Другие стяжки (Quickfit, TARGET J12, Samet, выпрямители, евро-болт)",
    status: "unknown",
    note: "Схема своя у каждого изделия — уточняем по чертежу производителя.",
    source: "—",
    match:
      /quickfit|target j12|lh7\.20|мебельная стяжка|бабочка|стяж[а-яё]*-выпрямител|евро-болт|зажима плинтуса|евродюбель/i,
  },

  // Полкодержатели
  {
    id: "shelf-k-line",
    group: "Полкодержатели",
    title: "Полкодержатели Italiana Ferramenta K-LINE Ø5",
    status: "typical",
    note: "Ряд Ø5 × 12 в боковине: 37 мм от края, шаг 32 — как у обычных полкодержателей Ø5.",
    source: `название «Ø5», ${SHOP_SCHEME}`,
    make: () => shelfPinMake(5, 12),
    match: /k-line/i,
  },
  {
    id: "shelf-grace",
    group: "Полкодержатели",
    title: "Опоры для стекла GRACE (штифт Ø5)",
    status: "typical",
    note: "Ряд Ø5 × 12 в боковине: 37 мм от края, шаг 32.",
    source: "название «f.5»",
    make: () => shelfPinMake(5, 12),
    match: /grace/i,
  },
  {
    id: "shelf-flipper-dowel",
    group: "Полкодержатели",
    title: "Гладкий дюбель Ø5 для FLIPPER",
    status: "typical",
    note: "Ряд Ø5 × 9 в боковине (дюбель Ø5 × 8,5), 37 мм от края, шаг 32.",
    source: "название «Ø5 × L 8,5»",
    make: () => shelfPinMake(5, 9),
    match: /гладкий дюбель для flipper/i,
  },
  {
    id: "shelf-hidden",
    group: "Полкодержатели",
    title:
      "Скрытые полкодержатели и кронштейны (FLIPPER, TRIADE, KALABRONE, PK2)",
    status: "unknown",
    note: "У каждой модели своя присадка (FLIPPER — выборка Ø15, PK2 — Ø18, база 37). Глубины и места в справочнике не даны — уточняем по листу модели.",
    source: `${IF_GUIDE}, стр. 2 и 5`,
    match: /flipper|triade|kalabrone|pk2|скрытый кронштейн|kubic|symetra/i,
  },

  // Направляющие и ящики
  {
    id: "slide-quadro",
    group: "Направляющие и ящики",
    title: "Hettich Quadro YOU (V6 YOU M, 25 YOU S)",
    status: "maker",
    note: "На боковину: два кернения на высоте ящика — 37 мм от переднего края и 37 + b1 (300 мм → 160, 350–400 → 224, 450–500 → 256).",
    source: `${HETTICH_SHOP}: Hole spacing b1`,
    make: (name) => {
      const length = nominalLength(name);
      return slideMake(length, length ? QUADRO_B1[length] : undefined);
    },
    match: /quadro (v6 )?(25 )?you/i,
  },
  {
    id: "slide-hettich-other",
    group: "Направляющие и ящики",
    title: "Hettich Actro YOU, Quadro V6 470, КА 5740",
    status: "typical",
    note: "На боковину: кернения на высоте ящика — 37 мм от переднего края и дальше по сетке 32 мм в пределах длины.",
    source:
      "сетка 37/32; расстояние b1 для этих артикулов Hettich в карточке не даёт",
    make: (name) => slideMake(nominalLength(name)),
    match: /actro you l|quadro v6 (silent|push)|КА 5740, номинальная/i,
  },
  {
    id: "slide-samet-nuomi",
    group: "Направляющие и ящики",
    title:
      "Направляющие Samet и Nuomi (SMART, PUSH OPEN, SO-CLASS, FLOWBOX, MEHR, YOUTH)",
    status: "typical",
    note: "На боковину: кернения на высоте ящика — 37 мм от переднего края и дальше по сетке 32 мм. Samet и Nuomi своих расстояний не публикуют.",
    source: "сетка 37/32",
    make: (name) => slideMake(nominalLength(name)),
    match:
      /направляющ[а-яё]* (smart|для ящиков|nuomi)|направляющие nuomi|so-class|flowbox/i,
  },
  {
    id: "drawer-box",
    group: "Направляющие и ящики",
    title: "Ящики AvanTech YOU, InnoTech Atira и их детали",
    status: "unknown",
    note: "Боковины ящика металлические, сверлят только фасад и заднюю стенку под соединители. Схему соединителей фасада уточняем.",
    source: "—",
    match: /avantech|innotech|atira|orgatray/i,
  },
  {
    id: "drawer-lock",
    group: "Направляющие и ящики",
    title: "Фиксаторы ящика",
    status: "noDrill",
    note: "Фиксатор прикручивают к дну ящика шурупами при сборке.",
    source: "по назначению изделия",
    match: /фиксатор actro|фиксаторы,|мебельное крепление для ящиков/i,
  },

  // Подъёмники
  {
    id: "lifts",
    group: "Подъёмники и откидные фасады",
    title: "Подъёмники (Samet MULTI/SOLO/SLIM MECH, K12, KIARO)",
    status: "unknown",
    note: "Места крепления зависят от высоты фасада и модели. Шаблоны производителей в открытом доступе не нашли — уточняем.",
    source: "—",
    match: /механизм подъ|mech|k12|kiaro|откидн/i,
  },

  // Двери
  {
    id: "doors",
    group: "Раздвижные и складные двери",
    title: "TopLine, SlideLine, SysLine, WingLine, Wing 77",
    status: "unknown",
    note: "Профили крепят шурупами по месту, фурнитуру дверей — по шаблону Hettich. Схему для фасадов уточняем (TopLine L — вопрос уже открыт).",
    source: "—",
    match: /topline|slideline|sysline|wingline|wing 77|silent system topline/i,
  },

  // Навесы
  {
    id: "hangers",
    group: "Навесы",
    title: "Навесы APC, LIBRA H11, DASET",
    status: "unknown",
    note: "Винтовое и штифтовое крепление сверлят по-разному; LIBRA H1 уже есть в «Italiana Ferramenta». Для этих моделей схему уточняем.",
    source: `${IF_GUIDE}, стр. 5`,
    match: /навес|libra|apc/i,
  },
  {
    id: "hanger-plates",
    group: "Навесы",
    title: "Настенные планки навесов",
    status: "noDrill",
    note: "Крепится к стене, мебель не сверлят.",
    source: "по назначению изделия",
    match: /планка для (навесов|кронштейна)|планка для 6341/i,
  },

  // Push to open
  {
    id: "push-screw",
    group: "Push to open",
    title: "Толкатели под прикручивание",
    status: "noDrill",
    note: NO_DRILL,
    source: "название: «под прикручивание», накладной корпус",
    match:
      /push to open (magnet|pin)|толкатель cubo|корпус с планкой|пластина прямая/i,
  },
  {
    id: "push-other",
    group: "Push to open",
    title: "Толкатели под запрессовку и прочие",
    status: "unknown",
    note: "Под запрессовку нужно отверстие в боковине — диаметр и глубину уточняем.",
    source: "—",
    match: /push to open|push latch|открывание от нажатия/i,
  },

  // Опоры
  {
    id: "legs-integrato",
    group: "Опоры и ножки",
    title: "Опоры Italiana Ferramenta INTEGRATO TECH",
    status: "unknown",
    note: "Шурупы Ø4 × 15 на 32 мм; отверстие для ключа Ø6 (S4) или Ø8 (S6) в 20 мм от боковины. Какому исполнению какой ключ — уточняем.",
    source: `${IF_GUIDE}, стр. 4`,
    match: /integrato/i,
  },
  {
    id: "legs-other-adj",
    group: "Опоры и ножки",
    title: "Опоры REKORD TECH",
    status: "unknown",
    note: "У REKORD TECH своя схема и отверстие под регулировку — уточняем.",
    source: `${IF_GUIDE}, стр. 4`,
    match: /rekord/i,
  },
  {
    id: "legs",
    group: "Опоры и ножки",
    title: "Ножки, цокольные опоры и держатели цоколя",
    status: "noDrill",
    note: NO_DRILL,
    source: "по назначению изделия",
    match: /опора|ножк|цокол|основание для опоры/i,
  },

  // Столешницы
  {
    id: "worktop-quick",
    group: "Столешницы",
    title: "Стяжки столешниц QUICK Ø35 и K-TOP",
    status: "unknown",
    note: "QUICK: столешница от 25 мм, выборки Ø35 на 64 / 100 / 150 мм (по длине стяжки). Глубину выборки и паз — по схеме длины, её в справочнике нет.",
    source: `${IF_GUIDE}, стр. 3`,
    match: /quick|k-top/i,
  },

  // Ручки
  {
    id: "handles-profile",
    group: "Ручки",
    title: "Профили-ручки GOLA",
    status: "noDrill",
    note: "Профиль крепят шурупами, фасад не сверлят.",
    source: "по назначению изделия",
    match: /gola|профиль/i,
  },
  {
    id: "handles",
    group: "Ручки",
    title: "Ручки (межосевое из названия)",
    status: "typical",
    note: "Два сквозных Ø5 под винты М4 на межосевом из названия товара (AKS). Кнопка без межосевого — одно сквозное Ø5.",
    source: "межосевое — из названия (AKS), Ø5 — под винт М4",
    make: handleMake,
    match: /AKS\s*:?\s*\d|ручка|кнопка/i,
  },

  // Наполнение
  {
    id: "storage",
    group: "Наполнение шкафов и кухни",
    title: "Корзины, брючницы, пантографы, штанги, обувницы",
    status: "noDrill",
    note: NO_DRILL,
    source: "по назначению изделия",
    match:
      /корзин|брючниц|вешалк|пантограф|штанг|обувн|полка|стеллаж|ведро|бутылочниц|посудосуш|уголок|гладильн|зеркало|органайзер|ящик|мини-шкаф|высотный блок|подъёмный механизм для посуды|система хранения|стойка|лоток/i,
  },
];

export type CatalogMatch = {
  family: CatalogFamily;
  make: CatalogMake | null;
};

/** Что делать с товаром сайта: семья и готовая присадка, если она есть. */
export function catalogMatch(name: string): CatalogMatch | null {
  const family = CATALOG_FAMILIES.find((entry) => entry.match.test(name));
  if (!family) return null;
  const make = family.make ? family.make(name) : null;
  return { family, make };
}

/** Есть ли у товара готовая присадка (можно добавить одной кнопкой). */
export function catalogStatus(name: string): CatalogStatus {
  const found = catalogMatch(name);
  if (!found) return "unknown";
  if (found.family.make && !found.make) return "unknown";
  return found.family.status;
}

export type CatalogProduct = {
  name: string;
  slug: string;
  sku?: string;
  brand?: string | null;
};

const normalize = (value: string) =>
  value.toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ").trim();

/** Поиск товара по словам из названия, артикулу или бренду. */
export function searchCatalog(
  products: CatalogProduct[],
  query: string,
  limit = 8,
): CatalogProduct[] {
  const words = normalize(query).split(" ").filter(Boolean);
  if (!words.length) return [];
  return products
    .filter((product) => {
      const text = normalize(
        `${product.name} ${product.sku ?? ""} ${product.brand ?? ""}`,
      );
      return words.every((word) => text.includes(word));
    })
    .slice(0, limit);
}
