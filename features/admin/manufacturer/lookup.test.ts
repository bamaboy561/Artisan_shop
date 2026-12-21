import { test } from "node:test";
import assert from "node:assert/strict";
import { lookup } from "./lookup";
import { parseFactory } from "./parse";
test("does not contact external hosts for unrecognised or malformed codes", async () => {
  for (const sku of [
    "",
    "://example.com",
    "../supplier",
    "BAD%CODE",
    "LOCAL-ABC",
  ]) {
    let count = 0;
    assert.deepEqual(
      (
        await lookup(sku, async () => {
          count++;
          return "";
        })
      ).matches,
      [],
    );
    assert.equal(count, 0);
  }
});
test("Hettich must confirm the same order number, even for a new SKU", async () => {
  const html =
    '<title>Runner | Example</title>Technical details</div><table><td class="attrib">Order no.</td><td>98765432</td><td class="attrib">Nominal length</td><td>450&nbsp;mm</td></table>';
  assert.equal(parseFactory("Hettich", "98765431", "", html), null);
  assert.equal(
    (await lookup("98765432", async () => html)).matches[0].specs[
      "Номинальная длина"
    ],
    "450 мм",
  );
});
test("a missing page does not silently confirm a stored match", async () => {
  assert.equal((await lookup("9256868", async () => "")).matches.length, 0);
  const fallback = await lookup("9256868", async () => {
    throw Error("offline");
  });
  assert.equal(fallback.matches[0].cached, true);
  assert.equal(fallback.unavailable, true);
});
test("decor and series are separate from exact manufactured part data", async () => {
  assert.equal((await lookup("D4069", null)).matches[0].kind, "decor");
  const result = (await lookup("3257001", null)).matches[0];
  assert.equal(result.brand, "Nuomi");
  assert.equal(result.specs["Ширина корпуса"], "700 мм");
});
