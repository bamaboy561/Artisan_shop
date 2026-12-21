import assert from "node:assert/strict";
import test from "node:test";

import {
  describeDiff,
  diffSnapshots,
  formatEdges,
  isEmptyDiff,
  parseRequestSnapshot,
  type SnapshotPart,
} from "@/features/cutting/request-snapshot";

const part = (patch: Partial<SnapshotPart> = {}): SnapshotPart => ({
  title: "Шкаф: боковина левая",
  material: "Белый 16",
  length: 2000,
  width: 560,
  quantity: 1,
  edges: ["top"],
  holes: ["Петля ×3 Слева"],
  ...patch,
});

test("снимок: лишнее отбрасывается, кривые детали тоже", () => {
  const parsed = parseRequestSnapshot({
    projectKey: "tab-abc123",
    label: "Шкаф",
    extra: 1,
    parts: [
      { ...part(), edges: ["left", "top", "x"], secret: "x" },
      { title: "пустая", length: 0, width: 100, quantity: 1 },
    ],
  });
  assert.ok(parsed);
  assert.equal(parsed.parts.length, 1);
  assert.deepEqual(parsed.parts[0].edges, ["top", "left"]);
  assert.equal("secret" in parsed.parts[0], false);
  assert.equal(parsed.projectKey, "tab-abc123");
  assert.equal(parseRequestSnapshot({ parts: [] }), null);
  assert.equal(
    parseRequestSnapshot({ projectKey: "плохой ключ", parts: [part()] })
      ?.projectKey,
    null,
  );
});

test("разница: тот же проект без правок — пусто", () => {
  const diff = diffSnapshots(
    [part(), part({ title: "Полка" })],
    [part({ title: "Полка" }), part()],
  );
  assert.equal(isEmptyDiff(diff), true);
  assert.deepEqual(describeDiff(diff), ["Детали не изменились."]);
});

test("разница: размер, кромка, присадка, новая и убранная деталь", () => {
  const diff = diffSnapshots(
    [part(), part({ title: "Крыша" })],
    [
      part({ length: 2100, edges: [], holes: ["Петля ×4 Слева"] }),
      part({ title: "Полка", quantity: 2 }),
    ],
  );
  assert.equal(diff.changed.length, 1);
  assert.match(diff.changed[0].changes.join(" "), /2000×560 → 2100×560/);
  assert.match(diff.changed[0].changes.join(" "), /без кромки/);
  assert.match(diff.changed[0].changes.join(" "), /Петля ×4/);
  assert.equal(diff.added[0].title, "Полка");
  assert.equal(diff.removed[0].title, "Крыша");
  const lines = describeDiff(diff);
  assert.ok(lines.some((line) => line.startsWith("Добавлена: Полка")));
  assert.ok(lines.some((line) => line.startsWith("Убрана: Крыша")));
});

test("сдвиг отверстия без смены фурнитуры — тоже изменение", () => {
  const part = {
    title: "бок",
    material: "белый",
    length: 700,
    width: 560,
    quantity: 2,
    edges: ["top"],
    holes: ["петля ×2 низ"],
    drill: ["лиц. Ø35 гл.13 22;100"],
  };
  const parsed = parseRequestSnapshot({
    projectKey: "proj-123",
    parts: [{ ...part, drill: ["лиц. Ø35 гл.13 22;120"] }],
  });
  const lines = describeDiff(diffSnapshots([part], parsed!.parts));
  assert.match(lines.join("\n"), /отверстия сдвинуты/);
});

test("кромка другой толщины на стороне видна в снимке и в разнице", () => {
  assert.equal(
    formatEdges(["top", "right", "bottom", "left"]),
    "кромка по кругу",
  );
  assert.equal(
    formatEdges(["top:2", "right", "bottom", "left"]),
    "кромка: верх 2 мм, право, низ, лево",
  );
  const before = part({ edges: ["top", "bottom"] });
  const after = part({ edges: ["top:2", "bottom"] });
  const lines = describeDiff(diffSnapshots([before], [after]));
  assert.match(lines.join("\n"), /верх 2 мм/);
});
