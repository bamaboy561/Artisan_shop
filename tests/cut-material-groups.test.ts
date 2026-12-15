import assert from "node:assert/strict";
import test from "node:test";

import {
  CABINET_KINDS,
  isFacadePart,
  type CabinetSpec,
} from "../features/services/cabinet-builder";
import {
  HDF_PRESET_ID,
  MAIN_MATERIAL_GROUP,
  planMaterialGroups,
  resolveMaterialPresetId,
  splitDecor,
  withDecor,
} from "../features/services/cut-material-groups";
import { fitsSheet } from "../features/services/sheet-fit";
import {
  DEFAULT_MODULE,
  ROD_MODULE,
  buildWardrobe,
} from "../features/services/wardrobe-builder";
import {
  describeChamfers,
  millingMeters,
  roundedContour,
} from "../features/services/part-milling";
import { estimateParts } from "../features/constructor/estimate";
import { defaultSiteCuttingPrices } from "../features/cutting/site-prices";

import { kitchenBatches } from "../features/constructor/kitchen-cut";
import {
  buildKitchen,
  KITCHEN_DEFAULTS,
  kitchenCutoutNote,
} from "../features/services/kitchen-builder";
import { buildKitchenModel } from "../features/constructor/kitchen-model";
import { needsHandle } from "../features/constructor/assembly";
import { workshopPackHtml } from "../features/constructor/workshop-pack";

const materials = [
  { id: "ldsp-16", label: "ЛДСП 16 мм", thicknessMm: 16, pricePerSqM: 610 },
  { id: "mdf-18", label: "МДФ 18 мм", thicknessMm: 18, pricePerSqM: 900 },
  { id: "hdf-3", label: "ХДФ 3 мм", thicknessMm: 3, pricePerSqM: 190 },
];
const sheets = [
  { id: "2800x2070", label: "2800 × 2070 мм", width: 2800, height: 2070 },
  { id: "2750x1830", label: "2750 × 1830 мм", width: 2750, height: 1830 },
];
const presets = [
  {
    id: "egger-belyj-16",
    label: "Egger Белый W1000 16 мм",
    sku: "W1000-16",
    materialId: "ldsp-16",
    sheetPresetId: "2800x2070",
  },
  {
    id: "agt-mdf-18",
    label: "AGT МДФ белый глянец 18 мм",
    sku: "AGT-18",
    materialId: "mdf-18",
    sheetPresetId: "2800x2070",
  },
  {
    id: HDF_PRESET_ID,
    label: "Материал: ХДФ 3 мм · 2800 × 2070 мм",
    sku: "",
    materialId: "hdf-3",
    sheetPresetId: "2800x2070",
  },
];

const spec: CabinetSpec = {
  kind: "wardrobe",
  ...CABINET_KINDS.wardrobe.defaults,
  modules: [{ ...DEFAULT_MODULE, drawers: 2 }, { ...ROD_MODULE }],
  sheets: { body: { length: 2800, width: 2070 } },
};

test("шкаф: корпус ЛДСП 16, фасады МДФ 18, ХДФ 3 — три группы, одна заявка", () => {
  const result = buildWardrobe(spec, 16);
  assert.deepEqual(result.problems, []);
  // Как «Весь шкаф в распил»: у каждой детали свой материал.
  const body = result.parts.filter((part) => !isFacadePart(part));
  const facades = result.parts.filter(isFacadePart);
  const backs = result.set!.backs;
  assert.ok(body.length > 0 && facades.length > 0 && backs.length > 0);
  const rows = [
    ...body.map(() => "egger-belyj-16"),
    ...facades.map(() => "agt-mdf-18"),
    ...backs.map(() => HDF_PRESET_ID),
  ];
  // Основной материал калькулятора — плита корпуса (передаётся
  // конструктором), её детали сливаются с ним в одну группу.
  const plan = planMaterialGroups({
    main: {
      material: materials[0],
      sheet: sheets[0],
      article: presets[0].sku,
      label: presets[0].label,
      presetId: presets[0].id,
    },
    wanted: rows,
    presets,
    materials,
    sheets,
    fallbackMaterial: materials[0],
    fallbackSheet: sheets[0],
  });
  assert.equal(plan.groups.length, 3);
  assert.equal(plan.keyByPreset.get("egger-belyj-16"), MAIN_MATERIAL_GROUP);
  assert.deepEqual(
    plan.groups.map((group) => [
      group.material.thicknessMm,
      group.sheet.width,
      group.hdf,
    ]),
    [
      [16, 2800, false],
      [18, 2800, false],
      [3, 2800, true],
    ],
  );
});

test("два декора на одной плите сайта — две группы со своими листами", () => {
  const white = withDecor(presets[0].id, "Белый  снежный");
  const oak = withDecor(presets[0].id, "Дуб сонома");
  assert.deepEqual(splitDecor(white), {
    presetId: presets[0].id,
    decor: "Белый снежный",
  });
  assert.equal(resolveMaterialPresetId(oak, presets, materials), presets[0].id);
  const plan = planMaterialGroups({
    main: {
      material: materials[0],
      sheet: sheets[0],
      article: presets[0].sku,
      label: presets[0].label,
      presetId: presets[0].id,
    },
    wanted: [white, oak, oak, presets[0].id],
    presets,
    materials,
    sheets,
    fallbackMaterial: materials[0],
    fallbackSheet: sheets[0],
  });
  // Основной + белый + дуб: декоры не сливаются с основным и друг с другом.
  assert.equal(plan.groups.length, 3);
  assert.equal(plan.keyByPreset.get(presets[0].id), MAIN_MATERIAL_GROUP);
  assert.notEqual(plan.keyByPreset.get(white), plan.keyByPreset.get(oak));
  assert.match(plan.groups[2].label, /Дуб сонома/);
  assert.match(plan.groups[2].material.label, /Дуб сонома/);
  assert.equal(plan.groups[2].presetId, oak);
  assert.deepEqual(plan.missing, []);
});

test("ХДФ из конструктора находит любой ХДФ калькулятора, неизвестная плита — основной материал", () => {
  const plan = planMaterialGroups({
    main: {
      material: materials[0],
      sheet: sheets[0],
      article: "ldsp-16",
      label: "ЛДСП 16 мм",
      presetId: null,
    },
    wanted: [HDF_PRESET_ID, "net-takoj-plity"],
    presets: [
      presets[0],
      {
        ...presets[2],
        id: "manual:hdf-3:2440x1220",
        sheetPresetId: "2800x2070",
      },
    ],
    materials,
    sheets,
    fallbackMaterial: materials[0],
    fallbackSheet: sheets[0],
  });
  assert.equal(plan.groups.length, 2);
  assert.equal(plan.groups[1].hdf, true);
  assert.equal(plan.keyByPreset.get("net-takoj-plity"), MAIN_MATERIAL_GROUP);
  // Ненайденная плита помечается: калькулятор не даст отправить заявку.
  assert.deepEqual(plan.missing, ["net-takoj-plity"]);
});

test("заготовка 1984 × 1984: проходит на 2800 × 2070, не проходит на 2750 × 1830", () => {
  const piece = { length: 1984, width: 1984, grain: "fixed" as const };
  assert.equal(fitsSheet(piece, { length: 2800, width: 2070 }), true);
  assert.equal(fitsSheet(piece, { length: 2750, width: 1830 }), false);
  // Текстура: 2060 поперёк не встаёт вдоль длинной стороны.
  assert.equal(
    fitsSheet(
      { length: 2065, width: 600, grain: "fixed" },
      { length: 2800, width: 2070 },
    ),
    true,
  );
  assert.equal(
    fitsSheet(
      { length: 600, width: 2065, grain: "fixed" },
      { length: 2800, width: 2070 },
    ),
    false,
  );
  assert.equal(
    fitsSheet(
      { length: 600, width: 2065, grain: "free" },
      { length: 2800, width: 2070 },
    ),
    true,
  );
});

test("диагональный модуль: срез угла — операция, рез и кромка по срезу считаются", () => {
  const result = buildWardrobe(
    {
      ...spec,
      shape: "cornerRight",
      cornerType: "diagonal",
      modules: [
        { ...DEFAULT_MODULE, width: 800 },
        { ...DEFAULT_MODULE, width: 1000 },
      ],
      sideModules: [{ ...ROD_MODULE, width: 800 }],
    },
    16,
  );
  const roof = result.parts.find((part) => /М2: крыша/.test(part.title))!;
  assert.doesNotMatch(roof.title, /срез/);
  const meters = millingMeters(roof.length, roof.width, roof.milling);
  assert.ok(Math.abs(meters.chamfer - (Math.SQRT2 * 404) / 1000) < 0.001);
  assert.equal(meters.chamferEdge, meters.chamfer);
  assert.match(describeChamfers(roof.milling), /кромка по срезу 571 мм/);
  // Контур для GibLab: прямая вместо угла.
  const contour = roundedContour(roof.length, roof.width, roof.milling);
  assert.ok(
    contour.some(
      (item) =>
        item.type === 1 &&
        item.x1 === roof.length &&
        item.y2 === roof.width &&
        item.x2 === roof.length - 404,
    ),
  );
  // Смета конструктора: кромка по срезу входит в метраж.
  const plate = { pricePerSqM: 600, sheetWidth: 2800, sheetHeight: 2070 };
  const withCut = estimateParts([roof], 16, plate, defaultSiteCuttingPrices)!;
  const plain = estimateParts(
    [{ ...roof, milling: undefined }],
    16,
    plate,
    defaultSiteCuttingPrices,
  )!;
  assert.ok(withCut.edgeMeters - plain.edgeMeters > 0.5);
  assert.ok(withCut.milling > plain.milling);
});

test("смета конструктора не добавляет лист за деталь больше листа", () => {
  const plate = { pricePerSqM: 600, sheetWidth: 2750, sheetHeight: 1830 };
  const estimate = estimateParts(
    [
      {
        title: "Шкаф: крыша",
        length: 1984,
        width: 1984,
        quantity: 1,
        edgedSides: [],
        fixedGrain: true,
      },
    ],
    16,
    plate,
    defaultSiteCuttingPrices,
  )!;
  assert.equal(estimate.sheets, 0);
});

test("ХДФ с отсутствующей плитой не получает подмену из ЛДСП", () => {
  const plan = planMaterialGroups({
    main: {
      material: materials[0],
      sheet: sheets[0],
      article: "ldsp-16",
      label: "ЛДСП",
      presetId: null,
    },
    wanted: [HDF_PRESET_ID],
    presets,
    materials: materials.filter((item) => item.id !== "hdf-3"),
    sheets,
    fallbackMaterial: materials[0],
    fallbackSheet: sheets[0],
  });
  assert.deepEqual(plan.missing, [HDF_PRESET_ID]);
  assert.equal(plan.groups.length, 1);
});

test("Кухня 16/18/3 — одна группа проекта, отдельные карты, дно и задники по блокам", () => {
  const s = KITCHEN_DEFAULTS;
  const r = buildKitchen(s, 16, 18);
  assert.deepEqual(r.problems, []);
  const group = {
    id: "constructor-project",
    projectKey: "kitchen-id",
    label: "Кухня",
    note: "",
  };
  const batches = kitchenBatches(
    r,
    "Кухня",
    group,
    presets[0].id,
    presets[1].id,
  );
  const rows = batches.flatMap((b) => b.parts);
  assert.ok(rows.every((p) => p.group === group));
  assert.ok(batches[1].parts.some((p) => /цоколь/.test(p.title)));
  assert.ok(batches[1].parts.some((p) => /фасад посудомойки/.test(p.title)));
  const hdf = batches[2].parts;
  assert.equal(
    hdf
      .filter((p) => p.title.includes("дно ящика"))
      .reduce((n, p) => n + p.quantity, 0),
    6,
  );
  assert.equal(hdf.filter((p) => p.title.includes("задняя стенка")).length, 8);
  assert.ok(
    hdf.every(
      (p) =>
        !p.edgedSides.length &&
        !p.fixedGrain &&
        !p.hardware &&
        !p.title.includes("Н2:"),
    ),
  );
  const plan = planMaterialGroups({
    main: {
      material: materials[0],
      sheet: sheets[0],
      article: presets[0].sku,
      label: presets[0].label,
      presetId: presets[0].id,
    },
    wanted: batches.map((b) => b.presetId!),
    presets,
    materials,
    sheets,
    fallbackMaterial: materials[0],
    fallbackSheet: sheets[0],
  });
  assert.deepEqual(
    plan.groups.map((g) => g.material.thicknessMm),
    [16, 18, 3],
  );
  const block = kitchenBatches(
    r,
    "Кухня",
    group,
    presets[0].id,
    presets[1].id,
    "Н4",
  );
  assert.equal(block.length, 3);
  assert.ok(
    block.flatMap((b) => b.parts).every((p) => p.title.includes("Н4:")),
  );
  const boxes = buildKitchenModel(s, 16, r, {
    doorOpen: 0,
    bodyMaterial: "ЛДСП",
    facadeMaterial: "МДФ",
    facadeThickness: 18,
  });
  for (const name of ["фасад ящика", "фасад посудомойки", "дверь", "цоколь"]) {
    const b = boxes.find((b) => b.info?.name.includes(name));
    assert.equal(b?.info?.thickness, 18, name);
    assert.equal(b?.thickness, 18, name);
  }
  assert.equal(
    boxes.find((b) => b.info?.name.includes("боковина"))?.info?.thickness,
    16,
  );
  assert.match(kitchenCutoutNote(s, r), /паспорт/i);
  assert.ok(
    buildKitchen(s, 16, 10).problems.some((p) => p.includes("чашки петли")),
  );
  const smaller = { ...s, countertopDepth: 580 };
  assert.ok(
    !buildKitchen(smaller, 16, 16).problems.some((p) => p.includes("мельче")),
  );
  assert.ok(
    buildKitchen(smaller, 16, 18).problems.some((p) => p.includes("мельче")),
  );
});

test("Ручки на чертеже фасада ящика помечены как ручная операция", () => {
  const p = buildKitchen(KITCHEN_DEFAULTS, 16, 18).parts.find((p) =>
    /фасад ящика/.test(p.title),
  )!;
  assert.ok(needsHandle(p.title));
  assert.ok(!needsHandle("Кухня, Н1: дно ящика"));
  const html = workshopPackHtml({
    title: "Тест",
    subtitle: "",
    parts: [
      {
        ...p,
        name: p.title,
        material: "МДФ",
        edgeText: "",
        thickness: 18,
        manual: "Сверлить ручку по месту",
      },
    ],
    sheets: [],
    fittings: [],
    steps: [],
  });
  assert.match(html, /Сверлить ручку по месту/);
  assert.doesNotMatch(html, /Без присадки/);
});
