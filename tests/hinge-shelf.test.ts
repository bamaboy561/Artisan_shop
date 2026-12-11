// Петли и полки: петля не упирается в полку, места двигаются по одному.
import assert from "node:assert/strict";
import test from "node:test";

import {
  CABINET_KINDS,
  buildCabinet,
  type CabinetPart,
} from "../features/services/cabinet-builder";
import {
  HARDWARE,
  createHardware,
  hardwareHoles,
  movePlace,
  placesAlong,
  plateForHinge,
  sanitizeHardware,
  syncLinkedPlates,
  type HardwareItem,
} from "../features/services/drilling-hardware";
import {
  describeItem,
  drillingWarnings,
  shelfZones,
} from "../features/services/drilling-insights";
import {
  HINGE_SHELF_GAP,
  avoidShelves,
  hitsShelf,
} from "../features/services/hinge-clearance";

const warningsOf = (items: HardwareItem[], length: number, width: number) =>
  drillingWarnings(
    items,
    (id) =>
      hardwareHoles(
        items.filter((item) => item.id === id),
        length,
        width,
        16,
      ),
    length,
    width,
    (item) => HARDWARE[item.kind].label,
    16,
  );

test("only the hinge that hits a shelf moves, to the nearest free place", () => {
  assert.deepEqual(
    avoidShelves([100, 700, 1300], [[692, 708]], 70, 1330),
    [100, 662, 1300],
  );
  // Полки с десятыми: округление уводит от полки, а не обратно в неё.
  assert.deepEqual(
    avoidShelves(
      [173, 300],
      [
        [174.7, 190.7],
        [279.3, 295.3],
      ],
      143,
      330,
    ),
    [144, 326],
  );
  // Ничего не мешает — ничего не двигаем.
  assert.deepEqual(avoidShelves([100, 600], [[300, 316]], 70, 630), [100, 600]);
});

test("one place moves alone and survives the saved draft", () => {
  const hinge = { ...createHardware("hinge", "bottom"), count: 3, offset: 100 };
  assert.deepEqual(placesAlong(hinge, 1400, 500), [100, 700, 1300]);
  const patch = movePlace(hinge, 1400, 500, 1, 650);
  const moved = { ...hinge, ...patch };
  assert.deepEqual(placesAlong(moved, 1400, 500), [100, 650, 1300]);
  const cups = hardwareHoles([moved], 1400, 500, 16).map((hole) =>
    hole.kind === "face" ? hole.x : 0,
  );
  assert.deepEqual(cups, [100, 650, 1300]);
  assert.deepEqual(sanitizeHardware([moved])?.[0].places, [100, 650, 1300]);
  assert.match(describeItem(moved, "door"), /100, 650, 1300 мм/);
  // Планка идёт за петлёй и с ручными местами.
  const plate = plateForHinge(hinge);
  const [synced] = syncLinkedPlates([plate], [moved])!;
  assert.deepEqual(synced.places, [100, 650, 1300]);
});

function sideWithShelf(): HardwareItem[] {
  return [
    // Неподвижная полка посередине боковины 1400: конфирматы насквозь.
    {
      ...createHardware("faceRow", "left"),
      count: 2,
      offset: 50,
      indent: 700,
      holes: [{ diameter: 7, depth: 0 }],
    },
    { ...createHardware("hingePlate", "top"), count: 3, offset: 100 },
  ];
}

test("hinge plate at a fixed shelf is an error with a one-tap fix", () => {
  const items = sideWithShelf();
  assert.deepEqual(shelfZones(items, 1400, 16), [[692, 708]]);
  const warning = warningsOf(items, 1400, 560).find((entry) =>
    /упрётся в полку/.test(entry.text),
  );
  assert.ok(warning, "нет предупреждения про полку");
  assert.equal(warning.level ?? "error", "error");
  assert.ok(warning.fix);
  const fixed = items.map((item) =>
    item.id === warning.itemId ? { ...item, ...warning.fix!.patch } : item,
  );
  assert.equal(
    warningsOf(fixed, 1400, 560).filter((entry) =>
      /упрётся в полку/.test(entry.text),
    ).length,
    0,
  );
});

test("overlapping holes come with a shift that clears them", () => {
  const items: HardwareItem[] = [
    { ...createHardware("shelfPins", "top"), count: 1, offset: 300 },
    { ...createHardware("hingePlate", "top"), count: 1, offset: 316 },
  ];
  const overlap = warningsOf(items, 700, 560).find(
    (entry) => entry.itemId === items[1].id && /Налезает/.test(entry.text),
  );
  assert.ok(overlap?.fix, "нет кнопки сдвинуть");
  const fixed = [items[0], { ...items[1], ...overlap.fix.patch }];
  assert.equal(
    warningsOf(fixed, 700, 560).filter((entry) => /Налезает/.test(entry.text))
      .length,
    0,
  );
});

// Конструктор: перебираем шкафы и тумбы — ни одна планка петли не стоит
// ближе HINGE_SHELF_GAP к полке, а планки совпадают с чашками на двери.
const zonesOf = (part: CabinetPart) =>
  (part.hardware ?? []).flatMap((item) =>
    item.kind === "shelfPins" && item.count === 1
      ? [[item.offset + 8, item.offset + 8 + 16] as [number, number]]
      : [],
  );

test("constructor never puts a hinge on a shelf", () => {
  let checked = 0;
  for (const kind of Object.keys(
    CABINET_KINDS,
  ) as (keyof typeof CABINET_KINDS)[]) {
    for (const height of [700, 900, 1400, 2100, 2400]) {
      for (const shelves of [0, 1, 2, 3, 4]) {
        for (const drawers of [0, 1, 2]) {
          const spec = {
            kind,
            ...CABINET_KINDS[kind].defaults,
            height,
            shelves,
            drawers,
          } as Parameters<typeof buildCabinet>[0];
          const result = buildCabinet(spec, 16);
          if (result.problems.length > 0) continue;
          for (const side of result.parts.filter((part) =>
            /боковина (левая|правая)$/.test(part.title),
          )) {
            const zones = zonesOf(side);
            for (const plate of side.hardware ?? []) {
              if (plate.kind !== "hingePlate") continue;
              for (const at of placesAlong(plate, side.length, side.width)) {
                assert.equal(
                  hitsShelf(at, zones),
                  undefined,
                  `${kind} ${height}/${shelves}/${drawers}: петля на ${at} у полки`,
                );
                checked += 1;
              }
            }
          }
        }
      }
    }
  }
  assert.ok(checked > 100, `проверено петель ${checked}`);
  assert.equal(HINGE_SHELF_GAP, 30);
});

test("moved hinges on the door match the plates on the side", () => {
  const spec = {
    kind: "wardrobe" as const,
    ...CABINET_KINDS.wardrobe.defaults,
    height: 1400,
    shelves: 1,
  };
  const result = buildCabinet(spec, 16);
  const side = result.parts.find((part) =>
    part.title.endsWith("боковина левая"),
  )!;
  const door = result.parts.find((part) => /дверь( левая)?$/.test(part.title))!;
  const plates = (side.hardware ?? [])
    .filter((item) => item.kind === "hingePlate")
    .map((item) => item.offset);
  const hinge = door.hardware!.find((item) => item.kind === "hinge")!;
  const cups = placesAlong(hinge, door.length, door.width);
  const doorBottom = plates[0] - cups[0];
  assert.deepEqual(
    cups.map((x) => Math.round((x + doorBottom) * 10) / 10),
    plates.map((x) => Math.round(x * 10) / 10),
  );
});
