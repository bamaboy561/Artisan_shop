import assert from "node:assert/strict";
import test from "node:test";

import { isSpammySeoTitle } from "../lib/seo";

test("keyword-stuffed titles are rejected, normal ones kept", () => {
  assert.equal(
    isSpammySeoTitle("ЛДСП Бишкек большой формат акция дешево выгодно"),
    true,
  );
  assert.equal(isSpammySeoTitle("Фурнитура недорого"), true);
  assert.equal(
    isSpammySeoTitle("ЛДСП в Бишкеке — каталог, наличие и распил"),
    false,
  );
  assert.equal(
    isSpammySeoTitle("Дуб Коми 2.75*1.83 — Swiss Krono — ЛДСП в Бишкеке"),
    false,
  );
  assert.equal(isSpammySeoTitle("МДФ панели"), false);
});

test("all-caps product names become readable, Latin codes kept", async () => {
  const { readableProductName } = await import("../lib/seo");
  assert.equal(
    readableProductName("KÖPRÜ AKS:192MM РУЧКА ЧЕРНЫЙ МАТОВЫЙ"),
    "KÖPRÜ AKS:192MM ручка черный матовый",
  );
  assert.equal(
    readableProductName("Брючница Ralphie на 1000мм"),
    "Брючница Ralphie на 1000мм",
  );
  assert.equal(readableProductName("ПЕТЛЯ С ДОВОДЧИКОМ"), "Петля с доводчиком");
  assert.equal(
    readableProductName("ЛДСП ДУБ СОНОМА 16ММ"),
    "ЛДСП дуб сонома 16мм",
  );
});

test("catalog pages: page 2 gets own canonical, filters are noindex", async () => {
  const { createListingSeoMetadata } = await import("../lib/seo");
  const input = {
    title: "ЛДСП",
    description: "ЛДСП в Бишкеке",
    path: "/catalog/ldsp",
  };
  assert.equal(
    createListingSeoMetadata(input, {}).alternates?.canonical,
    "/catalog/ldsp",
  );
  const second = createListingSeoMetadata(input, { page: "2" });
  assert.equal(second.alternates?.canonical, "/catalog/ldsp?page=2");
  assert.equal(second.title, "ЛДСП — страница 2");
  const filtered = createListingSeoMetadata(input, { thickness: "16" });
  assert.equal(filtered.alternates?.canonical, "/catalog/ldsp");
  assert.deepEqual(filtered.robots, { index: false, follow: true });
  const beyond = createListingSeoMetadata(input, { page: "9999" }, 30);
  assert.equal(beyond.alternates?.canonical, "/catalog/ldsp");
  assert.deepEqual(beyond.robots, { index: false, follow: true });
  const last = createListingSeoMetadata(input, { page: "3" }, 30);
  assert.equal(last.alternates?.canonical, "/catalog/ldsp?page=3");
});
