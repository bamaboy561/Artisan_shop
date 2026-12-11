import assert from "node:assert/strict";
import test from "node:test";

import { parseVoicePhrase } from "../features/services/cut-voice";

function brief(text: string) {
  return parseVoicePhrase(text).details.map(
    (detail) =>
      `${detail.title} ${detail.length}x${detail.width} ${detail.quantity}шт ${detail.edgedSides.join(",") || "-"}`,
  );
}

const ALL = "top,right,bottom,left";

test("диктовка по-русски: числа словами и цифрами", () => {
  assert.deepEqual(
    brief("шестьсот на четыреста, две штуки, кромка с двух сторон"),
    ["Деталь 600x400 2шт top,bottom"],
  );
  assert.deepEqual(brief("600 на 400 2 штуки кромка кругом"), [
    `Деталь 600x400 2шт ${ALL}`,
  ]);
  assert.deepEqual(brief("Боковина 720х560 2шт без кромки"), [
    "Боковина 720x560 2шт -",
  ]);
  assert.deepEqual(brief("720,5 на 300"), ["Деталь 720.5x300 1шт -"]);
  assert.deepEqual(brief("600 x 400 x 2"), ["Деталь 600x400 2шт -"]);
});

test("количество не слипается с размером", () => {
  assert.deepEqual(
    brief("тысяча двести на шестьсот три штуки кромка по длине"),
    ["Деталь 1200x600 3шт top,bottom"],
  );
  assert.deepEqual(brief("шестьсот четыреста две штуки"), [
    "Деталь 600x400 2шт -",
  ]);
  assert.deepEqual(
    brief("семьсот шестнадцать на триста девяносто шесть четыре штуки"),
    ["Деталь 716x396 4шт -"],
  );
});

test("тысячи через пробел и количество цифрой", () => {
  assert.deepEqual(brief("полка 1 200 на 350, 4 штуки, кромка одна длинная"), [
    "Полка 1200x350 4шт top",
  ]);
  assert.deepEqual(brief("цоколь 2 400 на 100 2 штуки"), [
    "Цоколь 2400x100 2шт -",
  ]);
  assert.deepEqual(brief("600 на 400, 2, 800 на 300, 4"), [
    "Деталь 600x400 2шт -",
    "Деталь 800x300 4шт -",
  ]);
});

test("несколько деталей в одной фразе", () => {
  assert.deepEqual(
    brief(
      "600 на 400 2 штуки следующая 800 на 300 кромка две длинные и одна короткая",
    ),
    ["Деталь 600x400 2шт -", "Деталь 800x300 1шт top,right,bottom"],
  );
  assert.deepEqual(
    brief(
      "дверь семьсот шестнадцать на триста девяносто шесть четыре штуки кромка со всех сторон. полка пятьсот шестьдесят четыре на пятьсот одна штука кромка с одной стороны",
    ),
    [`Дверь 716x396 4шт ${ALL}`, "Полка 564x500 1шт top"],
  );
});

test("кыргызча", () => {
  assert.deepEqual(brief("алты жүз төрт жүзгө, эки даана, кромка тегерете"), [
    `Деталь 600x400 2шт ${ALL}`,
  ]);
  assert.deepEqual(
    brief("бир миң эки жүз элүү алты жүзгө үч даана кромка узун жагына"),
    ["Деталь 1250x600 3шт top,bottom"],
  );
  assert.deepEqual(
    brief("жети жүз жыйырма беш жүз алтымышка эки даана кромка жок"),
    ["Деталь 720x560 2шт -"],
  );
  // Без кыргызских букв — так пишут некоторые распознавалки.
  assert.deepEqual(brief("алты жуз торт жузго эки даана"), [
    "Деталь 600x400 2шт -",
  ]);
  assert.deepEqual(
    brief(
      "узуну сегиз жүз туурасы үч жүз элүү төрт даана кромка эки узун жагына",
    ),
    ["Деталь 800x350 4шт top,bottom"],
  );
});

test("метры, сантиметры и размеры по именам", () => {
  assert.deepEqual(
    brief(
      "два метра на шестьдесят сантиметров одна штука кромка с трёх сторон",
    ),
    ["Деталь 2000x600 1шт top,right,bottom"],
  );
  assert.deepEqual(brief("полтора метра на полметра две штуки"), [
    "Деталь 1500x500 2шт -",
  ]);
  assert.deepEqual(
    brief("длина шестьсот ширина четыреста количество три кромка не надо"),
    ["Деталь 600x400 3шт -"],
  );
  assert.deepEqual(brief("600 на 400 одна сторона по длине"), [
    "Деталь 600x400 1шт top",
  ]);
});

test("неполная фраза и команда отмены", () => {
  const partial = parseVoicePhrase("шестьсот");
  assert.equal(partial.details[0].width, 0);
  assert.match(partial.details[0].warnings[0], /второй размер/);
  assert.equal(parseVoicePhrase("удали последнюю").command, "undo");
  assert.deepEqual(parseVoicePhrase("привет как дела"), {
    details: [],
    command: null,
  });
  assert.match(
    parseVoicePhrase("6000 на 400").details[0].warnings[0],
    /Проверьте размер/,
  );
});
