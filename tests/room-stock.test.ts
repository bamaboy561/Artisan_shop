import test from "node:test";
import assert from "node:assert/strict";
import {
  apply,
  eligible,
  sampleUrl,
  rate,
  type Board,
} from "../features/constructor/room-stock";
import { calculate } from "../features/constructor/room-cabinet";
const board: Board = {
  slug: "oak",
  name: "oak",
  label: "Дуб",
  category: "ЛДСП",
  brand: "A",
  sheetWidth: 1830,
  sheetHeight: 2750,
  thickness: 16,
  pricePerSqM: 600,
  imageUrls: [],
};
test("catalog refresh updates BOM, samples and area rates by slug", () => {
  const item = {
    name: "Тумба",
    id: "1",
    x: 0,
    y: 0,
    width: 600,
    depth: 560,
    angle: 0,
  };
  const cabinet = {
    ...calculate(item).setup,
    links: { inside: "oak", worktop: "stone", panel: "wall" },
  };
  const top = {
    ...board,
    slug: "stone",
    category: "Столешницы",
    thickness: 38,
  };
  const panel = {
    ...board,
    slug: "wall",
    category: "Пристенная панель",
    thickness: 10,
  };
  assert.ok(!eligible(top, "inside") && eligible(panel, "panel"));
  const update = (b: Board, updated: number) =>
    apply({ rows: [b, top, panel], updated, failed: false, syncing: false });
  update(board, 1);
  const a = calculate({ ...item, cabinet }),
    url = sampleUrl("oak");
  assert.equal(a.setup.body, 16);
  assert.equal(a.rows.at(-2)?.[4], 38);
  assert.equal(a.rows.at(-1)?.[4], 10);
  update({ ...board, thickness: 18, pricePerSqM: 750 }, 2);
  const b = calculate({ ...item, cabinet });
  assert.equal(b.setup.body, 18);
  assert.notEqual(url, sampleUrl("oak"));
  assert.equal(rate("oak", 2e6), 1500);
  assert.notDeepEqual(a.rows, b.rows);
  assert.equal(cabinet.body, 16);
  assert.equal(rate("unknown", 1e6), null);
});
