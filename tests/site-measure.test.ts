import assert from "node:assert/strict";
import test from "node:test";

import {
  buildKitchen,
  KITCHEN_DEFAULTS,
  kitchenWalls,
  type KitchenSpec,
} from "@/features/services/kitchen-builder";
import {
  kitchenSiteNotes,
  obstacleDefaults,
  siteQuestions,
  wardrobeSiteNotes,
} from "@/features/services/site-measure";

const kitchen = (spec: KitchenSpec) => {
  const result = buildKitchen(spec, 16);
  return kitchenSiteNotes(
    spec,
    result,
    kitchenWalls(spec).map((wall) => wall.length),
  );
};

test("шкаф: потолок, подъём из положения лёжа, щель сверху", () => {
  assert.deepEqual(wardrobeSiteNotes({ height: 2400, depth: 600 }), []);
  const tooTall = wardrobeSiteNotes({
    height: 2600,
    depth: 600,
    room: { ceiling: 2600 },
  });
  assert.equal(tooTall[0].level, "error");
  // 2450² + 600² → 2522 мм: под потолком 2500 не поднять.
  const tilt = wardrobeSiteNotes({
    height: 2450,
    depth: 600,
    room: { ceiling: 2500 },
  });
  assert.equal(tilt.length, 1);
  assert.match(tilt[0].text, /не поднять/);
  const gap = wardrobeSiteNotes({
    height: 2100,
    depth: 600,
    room: { ceiling: 2700 },
  });
  assert.match(gap[0].text, /останется 600 мм/);
  const skirting = wardrobeSiteNotes({
    height: 2400,
    depth: 600,
    room: { ceiling: 2700, skirting: { height: 80, thickness: 20 } },
  });
  assert.ok(
    skirting.some((note) => /вырез в боковинах .*85×25/.test(note.text)),
  );
});

test("кухня по умолчанию без замечаний", () => {
  assert.deepEqual(kitchen(KITCHEN_DEFAULTS), []);
  assert.deepEqual(
    kitchen({ ...KITCHEN_DEFAULTS, room: { ceiling: 2700 } }),
    [],
  );
});

test("кухня: вытяжка низко над варочной", () => {
  const notes = kitchen({ ...KITCHEN_DEFAULTS, hoodHeight: 720 });
  const hood = notes.find((note) => /до шкафа над вытяжкой/.test(note.text));
  assert.equal(hood?.level, "error");
});

test("кухня: окно на навесных, трубы за тумбой, розетка за тумбой", () => {
  const notes = kitchen({
    ...KITCHEN_DEFAULTS,
    room: {
      obstacles: [
        { ...obstacleDefaults("window"), from: 400, width: 800 },
        { ...obstacleDefaults("pipe"), from: 0, width: 100 },
        { ...obstacleDefaults("socket"), from: 2500 },
        { ...obstacleDefaults("pipe"), from: 600 },
      ],
    },
  });
  const text = notes.map((note) => note.text).join("\n");
  assert.match(text, /Окно попадает на навесные В2:/);
  assert.match(text, /Трубы за Н1/);
  assert.match(text, /Трубы выступают на 60 мм: корпуса Н1 /);
  // За мойкой трубы — это нормально.
  assert.doesNotMatch(text, /Н2/);
  assert.match(text, /Розетка за Н5/);
});

test("кухня: посудомойка далеко от мойки, варочная у пенала", () => {
  const base = KITCHEN_DEFAULTS.walls[0].base;
  const spec: KitchenSpec = {
    ...KITCHEN_DEFAULTS,
    walls: [
      {
        ...KITCHEN_DEFAULTS.walls[0],
        length: 3600,
        base: [
          { type: "dishwasher", width: 600 },
          { type: "drawers", width: 600 },
          { type: "drawers", width: 600 },
          { type: "sink", width: 600 },
          { type: "hob", width: 600 },
          { type: "tallPantry", width: 600 },
        ],
      },
    ],
  };
  assert.ok(base.length > 0);
  const text = kitchen(spec)
    .map((note) => note.text)
    .join("\n");
  assert.match(text, /Посудомойка Н1 далеко от мойки/);
  assert.match(text, /Варочная Н5 вплотную к пенал с полками Н6/);
});

test("уточнить на замере: только то, чего не знаем", () => {
  const empty = siteQuestions("kitchen", undefined, { hasSink: true });
  assert.ok(empty.some((item) => /потолка/.test(item)));
  assert.ok(empty.some((item) => /воды и канализации/.test(item)));
  const known = siteQuestions(
    "kitchen",
    {
      ceiling: 2700,
      skirting: { height: 60, thickness: 15 },
      obstacles: [obstacleDefaults("pipe")],
    },
    { hasSink: true },
  );
  assert.ok(!known.some((item) => /потолка|канализации|плинтус/.test(item)));
  assert.ok(
    siteQuestions("wardrobe", undefined).some((item) => /заноса/.test(item)),
  );
});

test("кухня: «Пусто» над окном снимает замечание", () => {
  const walls = KITCHEN_DEFAULTS.walls.map((wall) => ({
    ...wall,
    top: wall.top.map((item, index) =>
      index === 1 ? { type: "none" as const, width: item.width } : item,
    ),
  }));
  const notes = kitchen({
    ...KITCHEN_DEFAULTS,
    walls,
    room: {
      obstacles: [{ ...obstacleDefaults("window"), from: 400, width: 800 }],
    },
  });
  assert.ok(!notes.some((note) => /Окно попадает/.test(note.text)));
});
