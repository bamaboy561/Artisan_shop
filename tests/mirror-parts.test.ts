// Зеркальные детали подписаны однозначно: одно название — одна деталь
// (тот же размер и та же присадка, если она есть). Иначе в цеху левую и правую
// перепутают, и отверстия окажутся не с той стороны.
import assert from "node:assert/strict";
import test from "node:test";

import {
  CABINET_KINDS,
  buildCabinet,
  type CabinetResult,
  type CabinetSpec,
} from "../features/services/cabinet-builder";
import {
  KITCHEN_DEFAULTS,
  buildKitchen,
  kitchenPreset,
  type KitchenLayout,
} from "../features/services/kitchen-builder";
import {
  DRILL_CONFLICT_TEXT,
  carryManualDrilling,
  hardwareSignature,
  isManualDrilling,
  type DrillRow,
} from "../features/services/drilling-manual";
import { createHardware } from "../features/services/drilling-hardware";

function sameTitleSameDrilling(label: string, parts: CabinetResult["parts"]) {
  const seen = new Map<string, string>();
  for (const part of parts) {
    // Полосы без отверстий (цоколь) могут быть разной длины под одним
    // названием: размер виден в таблице, перепутать сторону нельзя.
    const drilling = hardwareSignature(part.hardware);
    const print = drilling ? `${part.length}×${part.width}|${drilling}` : "";
    const before = seen.get(part.title);
    assert.ok(
      before === undefined || before === print,
      `${label}: «${part.title}» — две разные детали под одним названием`,
    );
    seen.set(part.title, print);
  }
}

test("шкафы и тумбы: одно название — одна деталь", () => {
  for (const kind of Object.keys(CABINET_KINDS) as CabinetSpec["kind"][]) {
    for (const doors of [0, 1, 2] as const) {
      for (const hinge of ["left", "right"] as const) {
        const spec = {
          kind,
          ...CABINET_KINDS[kind].defaults,
          doors,
          hinge,
        } as CabinetSpec;
        const result = buildCabinet(spec, 16);
        sameTitleSameDrilling(
          `${kind}, дверей ${doors}, петли ${hinge}`,
          result.parts,
        );
      }
    }
  }
});

test("одна дверь: в названии сторона петель", () => {
  for (const hinge of ["left", "right"] as const) {
    const spec = {
      kind: "base",
      ...CABINET_KINDS.base.defaults,
      doors: 1,
      hinge,
    } as CabinetSpec;
    const door = buildCabinet(spec, 16).parts.find((part) =>
      /: дверь/.test(part.title),
    );
    assert.ok(door, "дверь есть");
    assert.match(
      door.title,
      hinge === "right" ? /петли справа/ : /петли слева/,
    );
    const hingeItem = door.hardware?.find((item) => item.kind === "hinge");
    assert.equal(hingeItem?.side, hinge === "right" ? "top" : "bottom");
  }
});

test("кухни: одно название — одна деталь", () => {
  for (const layout of ["line", "corner", "u"] as KitchenLayout[]) {
    const result = buildKitchen(
      { ...KITCHEN_DEFAULTS, layout, walls: kitchenPreset(layout) },
      16,
    );
    sameTitleSameDrilling(`кухня ${layout}`, result.parts);
  }
});

test("ручная присадка: деталь не изменилась — правки остаются", () => {
  const source = [createHardware("hinge", "bottom")];
  const manual = [{ ...source[0], offset: 150 }];
  const old = {
    title: "Шкаф: дверь левая",
    width: "2000",
    height: "400",
    hardware: manual,
    drillSource: hardwareSignature(source),
  };
  assert.equal(isManualDrilling(old), true);
  const fresh: DrillRow = {
    title: "Шкаф: дверь левая",
    width: "2000",
    height: "400",
    hardware: [createHardware("hinge", "bottom")],
    drillSource: hardwareSignature(source),
  };
  const [kept] = carryManualDrilling([old], [fresh]);
  assert.equal(kept.hardware, manual);
  assert.equal(kept.drillConflict, undefined);
});

test("ручная присадка: деталь изменилась — конфликт, а не тихая замена", () => {
  const source = [createHardware("hinge", "bottom")];
  const old = {
    title: "Шкаф: дверь левая",
    width: "2000",
    height: "400",
    hardware: [{ ...source[0], offset: 150 }],
    drillSource: hardwareSignature(source),
  };
  const changed = [{ ...createHardware("hinge", "bottom"), count: 3 }];
  const fresh: DrillRow = {
    title: "Шкаф: дверь левая",
    width: "2100",
    height: "400",
    hardware: changed,
    drillSource: hardwareSignature(changed),
  };
  const [row] = carryManualDrilling([old], [fresh]);
  assert.equal(row.hardware, changed);
  assert.equal(row.drillConflict, DRILL_CONFLICT_TEXT);
  // Без ручных правок — просто новые строки.
  const untouched = { ...old, hardware: source };
  assert.equal(
    carryManualDrilling([untouched], [fresh])[0].drillConflict,
    undefined,
  );
});

test("правка диаметра отверстия считается ручной присадкой", () => {
  const base = createHardware("hinge", "bottom");
  const edited = {
    ...base,
    id: "другой",
    holes: base.holes.map((hole, index) =>
      index === 0 ? { ...hole, diameter: hole.diameter + 1 } : hole,
    ),
  };
  assert.notEqual(hardwareSignature([base]), hardwareSignature([edited]));
  assert.equal(
    hardwareSignature([base]),
    hardwareSignature([{ ...base, id: "x" }]),
  );
});

test("непросмотренный конфликт не пропадает при следующей отправке", () => {
  const prev: DrillRow = {
    title: "бок",
    width: "700",
    height: "560",
    hardware: [],
    drillSource: "",
    drillConflict: DRILL_CONFLICT_TEXT,
  };
  const fresh: DrillRow = {
    title: "бок",
    width: "700",
    height: "560",
    hardware: [],
    drillSource: "",
  };
  const [row] = carryManualDrilling([prev], [fresh]);
  assert.equal(row.drillConflict, DRILL_CONFLICT_TEXT);
});
