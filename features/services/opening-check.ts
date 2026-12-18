// Проверка открывания: двери и ящики должны открыться полностью и не
// упереться в стену, остров или мебель напротив. Нужен замер: сколько
// свободно перед мебелью и есть ли стена вплотную сбоку.
//
// На сколько выходит фасад вперёд:
// - распашная дверь — на свою ширину;
// - ящик — на ход направляющей плюс
//   фасад с ручкой (толщина плиты + 36 мм);
// - посудомойка и духовка — дверь откидывается вниз: посудомойка на высоту
//   фасада, духовка — около 550 мм (типовая, сверяйте с паспортом);
// - холодильник — дверь на ширину места;
// - выдвижной фасад (карго) — на глубину корпуса − 60 мм плюс ручка.
// Проход, где можно стоять с открытым ящиком, — от 900 мм, вдвоём — от
// 1200 мм (обычная рекомендация для кухонь).

import { runnerStroke } from "./hardware-systems";
import type { CabinetResult, CabinetSpec } from "./cabinet-builder";
import type {
  KitchenPlaced,
  KitchenResult,
  KitchenSpec,
} from "./kitchen-builder";
import type { SiteNote, SiteRoom } from "./site-measure";

export const HANDLE_REACH = 36;
// Карго выдвигается на глубину корпуса минус 60 мм (cabinet-model.ts).
export const CARGO_REAR = 60;
export const OVEN_DOOR = 550;
export const PASSAGE_MIN = 900;
export const PASSAGE_TWO = 1200;
// Заглушка у стены, чтобы дверь с петлями у стены открылась и ручка не
// упиралась в стену.
export const WALL_FILLER = 50;

const fmt = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 });
const mm = (value: number) => `${fmt.format(Math.round(value))} мм`;

const positive = (value: number | undefined) =>
  typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : undefined;

type Swing = { what: string; reach: number };

// На сколько выходит вперёд самый длинный фасад корпуса.
function cabinetSwing(
  spec: Pick<
    CabinetSpec,
    "kind" | "doors" | "doorStyle" | "depth" | "pullOut" | "gola"
  >,
  result: CabinetResult,
  t: number,
): Swing | null {
  const swings: Swing[] = [];
  // Выдвижной фасад (карго) едет вперёд на ход механизма — как в 3D:
  // глубина корпуса − 60 мм, плюс ручка.
  if (spec.pullOut) {
    swings.push({
      what: "выдвижной фасад (карго)",
      reach:
        Math.max(0, spec.depth - CARGO_REAR) + (spec.gola ? 0 : HANDLE_REACH),
    });
  } else if (spec.kind !== "kupe" && spec.doors > 0 && result.doorWidth > 0) {
    swings.push(
      spec.doorStyle === "folding" && result.leafWidth
        ? { what: "складная дверь", reach: result.leafWidth }
        : { what: "дверь", reach: result.doorWidth },
    );
  }
  if (result.drawers && result.drawers.slide > 0) {
    swings.push({
      what: "ящик",
      reach:
        runnerStroke(result.drawers.system, result.drawers.slide) +
        t +
        (spec.gola ? 0 : HANDLE_REACH),
    });
  }
  return swings.sort((a, b) => b.reach - a.reach)[0] ?? null;
}

function moduleSwing(item: KitchenPlaced, t: number): Swing | null {
  if (item.row !== "base") return null;
  if (item.type === "dishwasher" && item.facade) {
    return { what: "дверь посудомойки", reach: item.facade.height };
  }
  if (item.type === "fridge") {
    return { what: "дверь холодильника", reach: item.width };
  }
  const swings: Swing[] = [];
  if (item.type === "oven" || item.type === "tallOven") {
    swings.push({ what: "дверь духовки", reach: OVEN_DOOR });
  }
  if (item.spec && item.result) {
    const own = cabinetSwing(item.spec, item.result, t);
    if (own) swings.push(own);
  }
  return swings.sort((a, b) => b.reach - a.reach)[0] ?? null;
}

const passageNote = (free: number): SiteNote | null =>
  free < PASSAGE_MIN
    ? {
        level: "warning",
        text: `Перед мебелью ${mm(free)}: с открытым ящиком или дверью встать негде. Удобно от ${mm(PASSAGE_MIN)}, вдвоём — от ${mm(PASSAGE_TWO)}.`,
      }
    : null;

const doorAtWall = (code: string, side: "слева" | "справа"): SiteNote => ({
  level: "warning",
  text: `${code}: дверь с петлями у стены ${side} откроется только до стены, ручку прижмёт. Оставьте у стены заглушку ${mm(WALL_FILLER)} или сделайте мебель уже.`,
});

// Шкаф: двери и ящики перед свободным местом, двери у стены.
export function wardrobeOpeningNotes(
  spec: CabinetSpec & { room?: SiteRoom },
  result: CabinetResult,
  t: number,
): SiteNote[] {
  const notes: SiteNote[] = [];
  const room = spec.room;
  const free = positive(room?.front);
  const placed = result.set?.modules.map((item) => ({
    code: item.code,
    wall: item.wall,
    at: item.at,
    spec: item.spec,
    result: item.result,
  })) ?? [{ code: "Шкаф", wall: 0, at: 0, spec, result }];

  if (free !== undefined) {
    // У углового шкафа «перед ним» — только перед главной стеной.
    for (const item of placed.filter((entry) => entry.wall === 0)) {
      const swing = cabinetSwing(item.spec, item.result, t);
      if (swing && swing.reach > free) {
        notes.push({
          level: "error",
          text: `${item.code}: ${swing.what} выходит на ${mm(swing.reach)}, а перед шкафом ${mm(free)} — не откроется полностью.`,
        });
      }
    }
    const note = passageNote(free);
    if (note) notes.push(note);
  }

  const main = placed
    .filter((entry) => entry.wall === 0)
    .sort((a, b) => a.at - b.at);
  const hinged = (entry: (typeof main)[number]) =>
    entry.spec.kind !== "kupe" &&
    entry.spec.doors > 0 &&
    entry.spec.doorStyle !== "folding";
  // Две двери — петли снаружи; одна — со стороны hinge (по умолчанию
  // слева).
  const hingeLeft = (entry: (typeof main)[number]) =>
    entry.spec.doors === 2 || entry.spec.hinge !== "right";
  const hingeRight = (entry: (typeof main)[number]) =>
    entry.spec.doors === 2 || entry.spec.hinge === "right";
  const first = main[0];
  const last = main[main.length - 1];
  const leftFree = spec.shape !== "cornerLeft";
  const rightFree = spec.shape !== "cornerRight";
  if (
    room?.walls?.left &&
    leftFree &&
    first &&
    hinged(first) &&
    hingeLeft(first)
  ) {
    notes.push(doorAtWall(first.code, "слева"));
  }
  if (
    room?.walls?.right &&
    rightFree &&
    last &&
    hinged(last) &&
    hingeRight(last)
  ) {
    notes.push(doorAtWall(last.code, "справа"));
  }
  return notes;
}

const overlap = (a0: number, a1: number, b0: number, b1: number) =>
  Math.min(a1, b1) - Math.max(a0, b0) > 0;

// Кухня: место перед рядами, ряды П-образной напротив друг друга, двери
// у стены в торце прямой кухни.
export function kitchenOpeningNotes(
  spec: KitchenSpec & { room?: SiteRoom },
  result: KitchenResult,
  wallLengths: number[],
  t: number,
): SiteNote[] {
  const notes: SiteNote[] = [];
  const room = spec.room;
  const base = result.modules.filter((item) => item.row === "base");
  const front = positive(room?.front);
  const u = spec.layout === "u" && wallLengths.length > 2;
  const passage = u ? wallLengths[0] - 2 * spec.countertopDepth : undefined;

  // Сколько свободно перед рядом этой стены.
  const freeFor = (wall: number) => (u && wall > 0 ? passage : front);

  for (const item of base) {
    const free = freeFor(item.wall);
    const swing = moduleSwing(item, t);
    if (free === undefined || !swing) continue;
    if (swing.reach > free) {
      notes.push({
        level: "error",
        text: `${item.code}: ${swing.what} выходит на ${mm(swing.reach)}, а свободно ${mm(free)} — не откроется полностью.`,
      });
    }
  }

  if (u && passage !== undefined) {
    // Ряды боковых стен смотрят друг на друга: открытые напротив друг
    // друга фасады не должны встретиться.
    const left = base.filter((item) => item.wall === 1);
    const right = base.filter((item) => item.wall === 2);
    const pairs: string[] = [];
    for (const a of left) {
      const swingA = moduleSwing(a, t);
      if (!swingA) continue;
      for (const b of right) {
        const swingB = moduleSwing(b, t);
        if (
          swingB &&
          overlap(a.at, a.at + a.width, b.at, b.at + b.width) &&
          swingA.reach + swingB.reach > passage &&
          swingA.reach <= passage &&
          swingB.reach <= passage
        ) {
          pairs.push(`${a.code} и ${b.code}`);
        }
      }
    }
    if (pairs.length > 0) {
      notes.push({
        level: "warning",
        text: `Напротив друг друга ${pairs.slice(0, 4).join(", ")}${pairs.length > 4 ? " и другие" : ""}: открытые вместе встретятся — между рядами ${mm(passage)}.`,
      });
    }
    const note = passageNote(passage);
    if (note)
      notes.push({ ...note, text: `Между боковыми рядами: ${note.text}` });
  }
  if (front !== undefined) {
    const note = passageNote(front);
    if (note) notes.push(note);
  }

  // Торцы прямой кухни у стены (у угловой — правый торец задней стены).
  const row = base
    .filter((item) => item.wall === 0)
    .sort((a, b) => a.at - b.at);
  const hingedDoor = (item: KitchenPlaced | undefined) =>
    Boolean(
      item?.spec &&
      item.result &&
      item.spec.doors > 0 &&
      !item.spec.pullOut &&
      !item.spec.blind,
    );
  const first = row[0];
  const last = row[row.length - 1];
  if (
    room?.walls?.left &&
    spec.layout === "line" &&
    hingedDoor(first) &&
    (first.spec!.doors === 2 || first.spec!.hinge !== "right")
  ) {
    notes.push(doorAtWall(first.code, "слева"));
  }
  if (
    room?.walls?.right &&
    spec.layout !== "u" &&
    hingedDoor(last) &&
    (last.spec!.doors === 2 || last.spec!.hinge === "right")
  ) {
    notes.push(doorAtWall(last.code, "справа"));
  }
  return notes;
}
