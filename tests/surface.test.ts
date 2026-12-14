import assert from "node:assert/strict";
import test from "node:test";
import { surface, SWATCH_MM } from "../features/constructor/surface";

test("finishes distinguish matte PET, polished fronts and hardware", () => {
  const matte = surface("PET матовый акрил");
  const gloss = surface("PET глянцевый");
  assert.ok(gloss.roughness < matte.roughness);
  assert.ok(gloss.clearcoat > matte.clearcoat);
  assert.equal(surface("Soft Touch").roughness, matte.roughness);
  assert.ok(surface("ручка", "metal", true).metalness > surface("латунь").metalness);
  assert.equal(surface("дуб").metalness, 0);
  assert.ok(SWATCH_MM > 0);
});
