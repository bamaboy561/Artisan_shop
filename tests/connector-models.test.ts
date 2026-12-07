import assert from "node:assert/strict";
import test from "node:test";

import {
  CONNECTOR_MODELS,
  SHELF_PIN_MODELS,
  connectorModel,
} from "../features/services/connector-models";
import {
  createHardware,
  hardwareHoles,
  sanitizeHardware,
} from "../features/services/drilling-hardware";
import { expectedHoles, roleWarnings } from "../features/services/drilling-insights";

const withModel = (id: string) => {
  const model = connectorModel(id)!;
  return {
    ...createHardware("minifix", "left"),
    count: 1,
    offset: 0,
    model: id,
    indent: model.indent,
    holes: model.holes.map((hole) => ({ ...hole })),
  };
};

test("Hettich eccentrics follow the workshop's Bazis scheme", () => {
  const rastex = connectorModel("rastex15")!;
  assert.deepEqual(rastex.holes, [
    { diameter: 15, depth: 13 },
    { diameter: 8, depth: 34 },
  ]);
  assert.equal(rastex.indent, 34);
  assert.deepEqual(connectorModel("rastex15-rapid")!.partner, {
    diameter: 8,
    depth: 12,
  });
  assert.equal(connectorModel("rastex-rapid-18")!.holes[0].depth, 14);
  assert.ok(
    CONNECTOR_MODELS.filter((model) => model.brand === "Hettich").every(
      (model) => model.verified,
    ),
  );
});

test("VB 35 drills only the Ø20 housing near the edge", () => {
  const item = withModel("vb35");
  const holes = hardwareHoles([item], 600, 400, 16);
  assert.equal(holes.length, 1);
  assert.equal(holes[0].kind, "face");
  assert.equal(holes[0].diameter, 20);
  assert.equal(expectedHoles(item), 1);
  assert.equal(roleWarnings([item], "shelf", 16).length, 0);
  assert.match(roleWarnings([item], "shelf", 18)[0].text, /плиту 16 мм/);
});

test("TARGET J10 is Italiana Ferramenta and waits for the technologist", () => {
  const item = withModel("if-target-j10");
  const holes = hardwareHoles([item], 600, 400, 18);
  assert.deepEqual(
    holes.map((hole) => [hole.kind, hole.diameter]),
    [
      ["face", 10],
      ["edge", 10],
    ],
  );
  assert.equal(connectorModel("if-target-j10")!.verified, false);
  assert.equal(sanitizeHardware([item])?.[0].model, "if-target-j10");
});

test("shelf pin models: plain Ø5×12 and IF KINTAI Ø5×9", () => {
  assert.deepEqual(
    SHELF_PIN_MODELS.map((model) => [model.id, model.hole.depth]),
    [
      ["pin-5", 12],
      ["if-kintai", 9],
    ],
  );
});
