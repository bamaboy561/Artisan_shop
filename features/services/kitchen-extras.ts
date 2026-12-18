import type { KitchenPlaced, KitchenSpec } from "./kitchen-builder";

export const defaults = {
  gola: false,
  upper: 30,
  middle: 35,
  recess: 24,
  finish: "Чёрный",
  plinthLed: false,
  insideLed: false,
  kelvin: 3000,
  watts: 10,
  slotWidth: 10,
  slotDepth: 10,
  indent: 30,
};
export type Extras = typeof defaults;
export type Run = {
  code: string;
  zone: "L" | "S" | "Дно" | "Внутри" | "Цоколь";
  length: number;
  at: number;
  x: number;
};
export function optionsFor(spec: KitchenSpec, problems: string[], t: number) {
  const e = { ...defaults, ...spec.extras };
  function check(key: keyof Extras, min: number, max: number, label: string) {
    const value = e[key];
    if (
      typeof value !== "number" ||
      !Number.isInteger(value * 10) ||
      value < min ||
      value > max
    ) {
      problems.push(
        label +
          " — укажите число с точностью до десятых от " +
          min +
          " до " +
          max +
          ".",
      );
      Object.assign(e, { [key]: defaults[key] });
    }
  }
  if (e.gola || spec.walls.some((w) => w.base.some((m) => m.gola))) {
    check("upper", 10, 100, "Верхний зазор GOLA, мм");
    check("middle", 10, 100, "Межфасадный зазор GOLA, мм");
    check("recess", 5, 80, "Глубина GOLA, мм");
    if (spec.baseDepth < 200 + e.recess)
      problems.push("Недостаточно глубины для царг и профиля GOLA.");
  }
  if (spec.topLed) {
    check("slotWidth", 4, 40, "Ширина паза, мм");
    check("slotDepth", 1, Math.max(1, t - 4), "Глубина паза, мм");
    check(
      "indent",
      1,
      Math.max(1, spec.topDepth - e.slotWidth - 1),
      "Отступ паза, мм",
    );
    if (e.indent + e.slotWidth >= spec.topDepth)
      problems.push("Паз LED выходит за дно шкафа.");
  }
  if (e.plinthLed && spec.legs < 25)
    problems.push("Для накладной подсветки нужен цоколь от 25 мм.");
  if (e.plinthLed || e.insideLed || spec.topLed)
    check("watts", 1, 50, "Мощность LED, Вт/м");
  return e;
}
export function makeRuns(
  e: Extras,
  modules: KitchenPlaced[],
  plinths: { from: number; to: number; wall: number }[],
  t: number,
) {
  const runs: Run[] = [];
  for (const m of modules) {
    const { code, width, height, spec, result } = m;
    // Профиль L идёт и над посудомойкой — линия GOLA не прерывается.
    if (m.facade?.gola)
      runs.push({ code, zone: "L", length: width, at: height - e.upper, x: 0 });
    if (!spec || !result) continue;
    if (spec.gola) {
      runs.push({ code, zone: "L", length: width, at: height - e.upper, x: 0 });
      for (const y of result.drawers?.frontsAt.slice(1) ?? [])
        runs.push({
          code,
          zone: "S",
          length: width,
          at: Math.round((y - e.middle) * 10) / 10,
          x: 0,
        });
    }
    if (
      spec.led === "bottom" &&
      result.parts.some(
        (p) => p.title.endsWith(": дно") && p.milling?.grooves?.length,
      )
    )
      runs.push({ code, zone: "Дно", length: width - 2 * t, at: 0, x: t });
    if (
      e.insideLed &&
      ((m.row === "top" && !["hood", "dryer"].includes(m.type)) ||
        m.type === "tallPantry")
    ) {
      const part = result.partitionAt;
      const spans =
        part == null
          ? [[t, width - t]]
          : [
              [t, part],
              [part + t, width - t],
            ];
      for (const [x, end] of spans)
        if (end > x)
          runs.push({
            code,
            zone: "Внутри",
            length: end - x,
            at: height - t,
            x,
          });
    }
  }
  if (e.plinthLed)
    for (const p of plinths)
      if (p.to > p.from)
        runs.push({
          code: "Стена " + (p.wall + 1),
          zone: "Цоколь",
          length: p.to - p.from,
          at: 0,
          x: p.from,
        });
  return runs;
}
export function extrasSummary(runs: Run[], e: Extras) {
  const total = (...zones: Run["zone"][]) =>
    Math.round(
      runs
        .filter((r) => zones.includes(r.zone))
        .reduce((n, r) => n + r.length, 0) * 10,
    ) / 10000;
  const inset = total("Дно"),
    surface = total("Цоколь", "Внутри"),
    meters = total("Цоколь", "Внутри", "Дно"),
    watts = Math.round(meters * e.watts * 100) / 100;
  const power = Math.ceil(meters * e.watts * 1.2 - 1e-8);
  const l = total("L"),
    s = total("S");
  const notes = [
    ...(l
      ? [
          "GOLA " +
            e.finish +
            " · L " +
            l +
            " м, верхний зазор " +
            e.upper +
            " мм" +
            (s ? ", S " + s + " м, между фасадами " + e.middle + " мм" : "") +
            ". Глубина " +
            e.recess +
            " мм. Предварительно. Проверить вырезы боковин, крепёж царг и зазоры по схеме поставщика.",
        ]
      : []),
    ...(meters
      ? [
          "LED " +
            e.kelvin +
            " К · " +
            meters +
            " м × " +
            e.watts +
            " Вт/м = " +
            watts +
            " Вт. Ориентир для блока питания с запасом 20% — от " +
            power +
            " Вт. Проводку, датчики и выводы согласовать отдельно.",
        ]
      : []),
    ...runs.map(
      (r) =>
        r.code +
        " · " +
        r.zone +
        " · " +
        r.length +
        " мм" +
        (r.zone === "L" || r.zone === "S"
          ? " · низ зазора " + r.at + " мм от низа корпуса"
          : ""),
    ),
  ];
  return { inset, surface, meters, watts, power, l, s, notes };
}
