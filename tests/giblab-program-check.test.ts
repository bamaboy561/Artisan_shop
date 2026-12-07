import assert from "node:assert/strict";
import test from "node:test";

import {
  checkGibLabProject,
  checkXncProgram,
} from "../lib/giblab-program-check";

const program = (body: string) =>
  `<program dx="720" dy="560" dz="16"><tool name="D35" d="35"/><tool name="D8" d="8"/>${body}</program>`;

test("правильная присадка проходит проверку", () => {
  assert.deepEqual(
    checkXncProgram(
      program(
        '<bf x="100" y="22.5" dp="13" name="D35"/><bt x="50" z="8" dp="30" name="D8"/><bf x="300" y="300" dp="throughBoreDepth" name="D8"/>',
      ),
      "Дверь",
    ),
    [],
  );
});

test("находит отверстие за деталью, глубину и торец", () => {
  const issues = checkXncProgram(
    program(
      '<bf x="100" y="5" dp="13" name="D35"/><bf x="300" y="300" dp="20" name="D8"/><bt x="50" z="2" dp="30" name="D8"/>',
    ),
    "Дверь",
  );
  assert.equal(issues.length, 3);
  assert.match(issues[0].text, /выходит за деталь/);
  assert.match(issues[1].text, /глубина 20/);
  assert.match(issues[2].text, /торцевое Ø8/);
});

test("читает программы из файла GibLab", () => {
  const inner = program('<bf x="100" y="5" dp="13" name="D35"/>')
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  const xml = `<project><operation id="3" typeId="XNC" side="1" typeName="Дверь &quot;А&quot;" program="${inner}"><part id="1"/></operation></project>`;
  const issues = checkGibLabProject(xml);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].part, 'Дверь "А"');
});
