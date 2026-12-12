import assert from "node:assert/strict";
import test from "node:test";

import { workshopPackHtml } from "@/features/constructor/workshop-pack";
import {
  buildCabinet,
  CABINET_KINDS,
  type CabinetSpec,
} from "@/features/services/cabinet-builder";
import { hardwareHoles } from "@/features/services/drilling-hardware";

const spec: CabinetSpec = {
  kind: "base",
  ...CABINET_KINDS.base.defaults,
  width: 600,
  doors: 1,
  drawers: 2,
};

test("комплект для цеха: чертёж на каждую деталь, все отверстия в таблицах", () => {
  const result = buildCabinet(spec, 16);
  const parts = result.parts.map((part) => ({
    name: part.title,
    length: part.length,
    width: part.width,
    thickness: 16,
    quantity: part.quantity,
    edgedSides: part.edgedSides,
    edgeText: "—",
    material: "ЛДСП белый 16",
    hardware: part.hardware,
    milling: part.milling,
    fixedGrain: part.fixedGrain,
  }));
  const html = workshopPackHtml({
    title: "Тумба <600>",
    subtitle: "",
    parts,
    sheets: [{ name: "ХДФ", size: "580 × 700", count: 1 }],
    fittings: [],
    steps: [],
  });
  assert.equal(html.match(/<section class="part">/g)?.length, parts.length);
  assert.equal(html.match(/<svg /g)?.length, html.match(/<\/svg>/g)?.length);
  assert.ok(!html.includes("<600>"), "заголовок экранирован");
  const holes = parts.reduce(
    (sum, part) =>
      sum + hardwareHoles(part.hardware, part.length, part.width, 16).length,
    0,
  );
  assert.ok(holes > 0);
  // Строки таблиц отверстий: по одной на отверстие.
  const rows = html.match(
    /<tr><td class="n">\d+<\/td><td>(пласть|обратная|торец)/g,
  );
  assert.equal(rows?.length, holes);
  assert.ok(!/NaN|undefined/.test(html));
});
