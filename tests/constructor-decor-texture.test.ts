import assert from "node:assert/strict";
import test from "node:test";

import { guessDecorColor } from "../features/bazis/decor-color";
import {
  decorPattern,
  isSwatch,
  paintDecor,
} from "../features/constructor/decor-texture";

const image = (pixel: (x: number, y: number) => number[], size = 64) => {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const [r, g, b] = pixel(x, y);
      data.set([r, g, b, 255], (y * size + x) * 4);
    }
  }
  return data;
};

test("decor pattern follows the name", () => {
  assert.equal(decorPattern("Swiss Krono — Дуб Вотан 2.75*1.83"), "wood");
  assert.equal(decorPattern("Столешница 8255/S Nero Marquina"), "marble");
  assert.equal(decorPattern("HPL Compact Calacatta Oro SPA"), "marble");
  assert.equal(decorPattern("S03 Серый бетонный E1"), "stone");
  assert.equal(decorPattern("M01 Латунь Барнаульская"), "metal");
  assert.equal(decorPattern("T01 Лён Тверской серый Е1"), "textile");
  assert.equal(decorPattern("S01 Серый древесный"), "wood");
  assert.equal(decorPattern("S01 Синий пыльный Е1"), "plain");
});

test("flat decor sample is a swatch, an interior photo is not", () => {
  // Ровная древесина: тонкие полосы одного тона.
  const wood = image((x) => {
    const tone = 180 + ((x * 7) % 11);
    return [tone, tone - 30, tone - 70];
  });
  assert.equal(isSwatch(wood, 64), true);
  // Интерьер: светлая стена сверху, тёмный стол снизу, окно.
  const room = image((x, y) =>
    y > 40
      ? [60, 50, 45]
      : x > 20 && x < 36 && y < 28
        ? [250, 250, 250]
        : [210, 205, 198],
  );
  assert.equal(isSwatch(room, 64), false);
});

test("painted decor keeps the decor colour", () => {
  const size = 64;
  for (const pattern of ["wood", "marble", "stone", "plain"] as const) {
    const data = new Uint8ClampedArray(size * size * 4);
    paintDecor(data, size, pattern, [200, 160, 110]);
    let red = 0;
    for (let i = 0; i < size * size; i += 1) red += data[i * 4];
    const average = red / (size * size);
    assert.ok(Math.abs(average - 200) < 30, `${pattern}: ${average}`);
    assert.equal(data[3], 255);
  }
});

test("English and Turkish decor names get a colour", () => {
  const brightness = (name: string) => {
    const color = guessDecorColor(name);
    assert.ok(color, `нет цвета для «${name}»`);
    return (color[0] + color[1] + color[2]) / 3;
  };
  assert.ok(brightness("SOFT TOUCH SIYAH (Черный мат)") < 80);
  assert.ok(brightness("Столешница 1111/S White") > 220);
  assert.ok(brightness("Столешница 8376/P Tampa Oak") > 140);
  assert.ok(brightness("Серый темный 2.75*1.83") < 120);
  assert.ok(brightness("S01 Коричневый мускатный") < 120);
});
