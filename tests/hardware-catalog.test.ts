import assert from "node:assert/strict";
import test from "node:test";

import {
  CATALOG_FAMILIES,
  catalogMatch,
  catalogStatus,
  handleSpacing,
  searchCatalog,
} from "../features/services/hardware-catalog";
import { hardwareHoles } from "../features/services/drilling-hardware";

const make = (name: string, variant: "side" | "roof" = "roof") => {
  const found = catalogMatch(name);
  assert.ok(found?.make, `нет присадки для «${name}»`);
  return found.make("bottom", 16, variant, 600);
};

test("петли с сайта получают свою модель", () => {
  const cases: [string, string][] = [
    [
      "Петля Sensys 8645i, угол 110°, чашка TH52, D35, накладная навеска (B 12,5), никелированная",
      "sensys-8645-overlay",
    ],
    [
      "Петля Sensys 8675, угол 110°, чашка TH52, D35, навеска на среднюю стенку (B 3), черный обсидиан",
      "sensys-8645-half",
    ],
    [
      "Петля Sensys 8645i, угол 110°, чашка TH52, D35, вкладная навеска (B -4 мм),(горб) черный обсидиан",
      "sensys-8645-inset",
    ],
    [
      "Петля Sensys 8639i, угол корпуса W90, угол 95°, чашка TH52, D35, вкладная навеска (B 4), никелированная",
      "sensys-8639-w90",
    ],
    [
      "Петля Intermat 9973, угол 110°, чашка TH42, D35, вкладная навеска (B -3,5), никелированная",
      "intermat-9973-inset",
    ],
    ["ПЕТЛЯ МЕБЕЛЬНАЯ MASTER 9ММ 48AX NI SOFT CLOSE", "master-9"],
    ["ПЕТЛЯ МЕБЕЛЬНАЯ MASTER 165° 48AX 0MM SOFT CLOSE", "master-165"],
    ["ПЕТЛЯ МЕБЕЛЬНАЯ STAR 18 MM 48AX (NI)", "star-18"],
    ["ПЕТЛЯ МЕБЕЛЬНАЯ STAR УГЛ.СЕК. 48AX (NI) 135*", "star-135"],
    ["ПЕТЛЯ МЕБЕЛЬНАЯ MASTER 45° 48 EKS NI SOFT CLOSE", "master-45"],
    ["Петля T-type Glissando с доводчиком 110/48/9 мм(полугорб)", "titus-t-9"],
    [
      "Петля с доводчиком T-type Glissando угловая (45 гр) 110/48/17 мм",
      "titus-t-45",
    ],
    [
      "Петля Nuomi Bullet с доводчиком 100 град, ответная планка прямая ответная планка, хром полу-накаладная",
      "nuomi-half",
    ],
    [
      "Петля Nuomi C type 1.5 короткая, без доводчика, Накаладная",
      "nuomi-overlay",
    ],
  ];
  for (const [name, model] of cases) {
    assert.equal(make(name).model, model, name);
  }
});

test("заглушка петли — не петля", () => {
  assert.equal(
    catalogMatch("Заглушка для чашки петли Sensys (TH / TS), сталь")?.family.id,
    "small-parts",
  );
  assert.equal(
    catalogStatus("Ограничитель угла открывания для Sensys 8645i, 110°/85°"),
    "noDrill",
  );
});

test("планки Hettich: евровинты Ø5 × 12 на 37/32", () => {
  const plate = make(
    "Монтажная планка крестообразная System 8099 для Sensys/Intermat, LR37, D1,5, с предустановленными евровинтами, с эксцентриком",
  );
  assert.equal(plate.kind, "hingePlate");
  assert.equal(plate.indent, 37);
  assert.equal(plate.spacing, 32);
  assert.deepEqual(plate.holes, [{ diameter: 5, depth: 12 }]);
  assert.equal(
    catalogStatus(
      "Монтажная планка линейная System 8099, для Sensys/Intermat, LR20, D1,5",
    ),
    "unknown",
  );
});

test("стяжки: в полку корпус, в боковину ответ", () => {
  const roof = make(
    "Стяжка эксцентриковая Rastex 15, без буртика, для панелей толщиной 15 мм",
  );
  assert.equal(roof.kind, "minifix");
  assert.equal(roof.model, "rastex15");
  const side = make("Стяжка эксцентриковая Rastex 15, без буртика", "side");
  assert.equal(side.kind, "faceRow");
  assert.deepEqual(side.holes, [{ diameter: 5, depth: 12 }]);
  assert.equal(
    make(
      "Эксцентриковая соединительная фурнитураVB 35 M / 16 для полок толщиной 16 мм с фиксатором, белая",
    ).model,
    "vb35",
  );
  assert.equal(
    make("Эксцентрик SYSTEM 6 Drop-on 16 мм, установка сверху, белый").model,
    "titus-s6-20",
  );
});

test("Quadro YOU: две пары кернений по Hettich", () => {
  const slide = make(
    "Quadro V6 YOU M (30 кг) с демпфер Silent System, 450 мм, левый",
    "side",
  );
  assert.equal(slide.kind, "slide");
  assert.equal(slide.side, "top");
  assert.equal(slide.spacing, 450);
  assert.deepEqual(slide.depths, [37, 69, 261, 293]);
  const holes = hardwareHoles([slide], 560, 720, 16);
  assert.deepEqual(
    [
      ...new Set(
        holes.map((hole) => (hole.kind === "face" ? 720 - hole.y : -1)),
      ),
    ],
    [37, 69, 261, 293],
  );
  const smart = make(
    "МЕБЕЛЬНАЯ НАПРАВЛЯЮЩАЯ SMART ПОЛНОГО ВЫДВИЖЕНИЯ 500 MM",
    "side",
  );
  assert.equal(smart.spacing, 500);
  assert.deepEqual(smart.depths, [37, 69, 165, 261, 293]);
  for (const name of [
    "МЕБЕЛЬНАЯ НАПРАВЛЯЮЩАЯ SMART НЕПОЛНОГО ВЫДВИЖЕНИЯ 500 MM",
    "Направляющие Nuomi YOUTH 450 мм",
    "Quadro V6 YOU M Push to open 450 мм",
    "Quadro V6 YOU M Silent System 600 мм",
  ])
    assert.equal(catalogStatus(name), "unknown");
});

test("ручки: межосевое из названия", () => {
  assert.deepEqual(handleSpacing("ARLO AKS:128MM РУЧКА ИНОКС"), [128]);
  assert.deepEqual(handleSpacing("NEXUS AKS:320/BOY:356MM РУЧКА ИНОКС"), [320]);
  assert.deepEqual(
    handleSpacing("ATLANTİK AKS:160-192MM РУЧКА ИНОКС"),
    [160, 192],
  );
  assert.equal(make("ARLO AKS:192MM РУЧКА ХРOM").spacing, 192);
  assert.equal(make("KAPİTAN КНОПКА ELMİRA СУСАЛЬНОЕ ЗОЛОТО").kind, "hole");
  assert.equal(
    catalogStatus("GOLA Скрытая ручка для шкафа с двумя распашными дверцами"),
    "noDrill",
  );
});

test("без схемы — честно «нет схемы»", () => {
  assert.equal(
    catalogStatus("MULTI MECH МЕХАНИЗМ ПОДЪЁМА B1 345 АНТРАЦИТ"),
    "unknown",
  );
  assert.equal(catalogStatus("Совсем новый товар"), "unknown");
  assert.equal(
    catalogStatus("Hera Брючница с плавным закрыванием на 800мм"),
    "noDrill",
  );
});

test("у каждой семьи с присадкой есть источник и пояснение", () => {
  for (const family of CATALOG_FAMILIES) {
    assert.ok(family.note.length > 10, family.id);
    assert.ok(family.source.length > 0, family.id);
  }
});

test("поиск по словам", () => {
  const products = [
    { name: "Петля Sensys 8645i, накладная навеска (B 12,5)", slug: "a" },
    { name: "Quadro V6 YOU M, 450 мм, левый", slug: "b", sku: "9256868" },
  ];
  assert.deepEqual(
    searchCatalog(products, "sensys 8645").map((p) => p.slug),
    ["a"],
  );
  assert.deepEqual(
    searchCatalog(products, "9256868").map((p) => p.slug),
    ["b"],
  );
});

test("дюбель стяжки стоит напротив корпуса стяжки", () => {
  const cam = make("Стяжка эксцентриковая Rastex 15, без буртика");
  const dowel = make(
    "Дюбель ввинчиваемый Twister DU 232 T, для отверстия ø5х11,5 мм",
    "side",
  );
  assert.equal(dowel.count, cam.count);
  assert.equal(dowel.offset, cam.offset);
});
