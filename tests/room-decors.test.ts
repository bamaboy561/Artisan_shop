import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { catalog, catalogColors } from "../features/constructor/room-decors";
import { example } from "../features/constructor/room-layout";
import { calculate, csv } from "../features/constructor/room-cabinet";
import { world } from "../features/constructor/room-world";
test("catalog swatches resolve to distinct local assets and match fronts in BOM and scene", () => {
  const room = example(),
    i = room.items.find((a) => a.id === "cab")!;
  assert.equal(
    new Set(Object.values(catalogColors)).size,
    Object.keys(catalog).length,
  );
  for (const name of Object.keys(
    catalogColors,
  ) as (keyof typeof catalogColors)[]) {
    const sample = catalog[name];
    assert.ok(existsSync("public" + sample.src));
    i.cabinet = {
      ...calculate(i).setup,
      outside: name,
      front: sample.thickness,
      sheen: "gloss",
    };
    assert.ok(
      calculate(i).rows.some(
        (row) => row[1] === name && row[4] === sample.thickness,
      ),
    );
    assert.ok(csv([i]).includes(name));
    assert.ok(
      world(room, {}).some(
        (s) =>
          s.id === i.id &&
          s.sheen === "gloss" &&
          s.color === catalogColors[name],
      ),
    );
  }
});
