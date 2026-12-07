// Проверка программ станка (XNC) в файле GibLab перед тем, как заявка
// уйдёт в цех: отверстие внутри детали, глухое не глубже плиты, торцевое
// в пределах толщины. Тот же разбор на сервере, что видит клиент, — чтобы
// ошибка не дошла до станка молча.

const unescape = (value: string) =>
  value
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

const attr = (tag: string, name: string) => {
  const match = new RegExp(`\\b${name}="([^"]*)"`).exec(tag);
  return match ? match[1] : null;
};

const num = (value: string | null) =>
  value === null || value.trim() === "" ? NaN : Number(value);

export type ProgramIssue = { part: string; text: string };

/** Ошибки в одной программе XNC (`<program dx dy dz>…`). */
export function checkXncProgram(program: string, part: string): ProgramIssue[] {
  const head = /<program\b[^>]*>/.exec(program)?.[0];
  if (!head) return [];
  const dx = num(attr(head, "dx"));
  const dy = num(attr(head, "dy"));
  const dz = num(attr(head, "dz"));
  if (!(dx > 0 && dy > 0 && dz > 0)) return [];
  const issues: ProgramIssue[] = [];
  const tools = new Map<string, number>();
  for (const tag of program.match(/<tool\b[^>]*>/g) ?? []) {
    const name = attr(tag, "name");
    const d = num(attr(tag, "d"));
    if (name && d > 0) tools.set(name, d);
  }
  for (const tag of program.match(/<bf\b[^>]*>/g) ?? []) {
    const x = num(attr(tag, "x"));
    const y = num(attr(tag, "y"));
    const dp = attr(tag, "dp");
    // Корпус стяжки VB 35 (Ø20) по схеме выходит в торец на 0,5 мм —
    // допуск 1 мм только для фрезы Ø20.
    const tool = tools.get(attr(tag, "name") ?? "") ?? 0;
    const r = tool / 2 - (tool === 20 ? 1 : 0);
    if (
      !(
        x - r >= -0.05 &&
        y - r >= -0.05 &&
        x + r <= dx + 0.05 &&
        y + r <= dy + 0.05
      )
    ) {
      issues.push({
        part,
        text: `отверстие x=${x} y=${y} выходит за деталь ${dx}×${dy}`,
      });
    }
    const depth = num(dp);
    if (dp !== "throughBoreDepth" && depth > dz + 0.05) {
      issues.push({
        part,
        text: `глубина ${depth} мм больше толщины ${dz} мм`,
      });
    }
  }
  for (const tag of program.match(/<b[tblr]\b[^>]*>/g) ?? []) {
    const z = num(attr(tag, "z"));
    const d = tools.get(attr(tag, "name") ?? "") ?? 0;
    if (z - d / 2 < -0.05 || z + d / 2 > dz + 0.05) {
      issues.push({
        part,
        text: `торцевое Ø${d} не помещается в толщину ${dz} мм`,
      });
    }
  }
  return issues;
}

/** Все программы в файле проекта GibLab (`program="…"` у операций XNC). */
export function checkGibLabProject(xml: string): ProgramIssue[] {
  const issues: ProgramIssue[] = [];
  const operations = xml.match(/<operation\b[^>]*typeId="XNC"[^>]*>/g) ?? [];
  for (const operation of operations) {
    const program = attr(operation, "program");
    if (!program) continue;
    const part = unescape(attr(operation, "typeName") ?? "деталь");
    issues.push(...checkXncProgram(unescape(program), part));
  }
  return issues;
}
