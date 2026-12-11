// Петли и полки: петля не должна упираться в полку или крышу. Планка
// петли (крестовая, ±21 мм от оси) и плечо петли заходят внутрь шкафа у
// переднего края, поэтому ось петли держим не ближе HINGE_SHELF_GAP от
// пласти полки. Используется и в окне присадки калькулятора, и в
// конструкторе.

export const HINGE_SHELF_GAP = 30;
/** Ближе этого две петли друг к другу не ставим, мм. */
export const HINGE_MIN_SPACING = 80;
/** От торца двери до оси петли не меньше, мм. */
export const HINGE_END_MIN = 70;

/** Полка или крыша по высоте: [низ, верх] пласти, мм. */
export type ShelfZone = [number, number];

export function hitsShelf(
  position: number,
  zones: ShelfZone[],
  gap = HINGE_SHELF_GAP,
) {
  return zones.find(
    ([from, to]) => position > from - gap + 0.01 && position < to + gap - 0.01,
  );
}

/**
 * Сдвинуть петли, которые упираются в полки, к ближайшему свободному
 * месту. Остальные не трогаются. min/max — где петля вообще может стоять
 * (с отступом от торцов двери). Если места нет — петля остаётся, где была.
 */
export function avoidShelves(
  positions: number[],
  zones: ShelfZone[],
  min: number,
  max: number,
  gap = HINGE_SHELF_GAP,
): number[] {
  const out = positions.slice();
  for (let index = 0; index < out.length; index += 1) {
    const position = out[index];
    if (!hitsShelf(position, zones, gap)) continue;
    const others = out.filter((_, other) => other !== index);
    const candidates = zones
      // Округляем от полки, чтобы не вернуться в запретную зону.
      .flatMap(([from, to]) => [Math.floor(from - gap), Math.ceil(to + gap)])
      .filter(
        (value) =>
          value >= min &&
          value <= max &&
          !hitsShelf(value, zones, gap) &&
          others.every((other) => Math.abs(other - value) >= HINGE_MIN_SPACING),
      )
      .sort((a, b) => Math.abs(a - position) - Math.abs(b - position));
    if (candidates.length > 0) out[index] = candidates[0];
  }
  return out;
}

/**
 * Высоты петель двери (от пола): ровно от отступа до отступа, а те, что
 * попали на полку, — к ближайшему свободному месту.
 */
export function hingeHeights(
  doorBottom: number,
  doorHeight: number,
  count: number,
  offset: number,
  zones: ShelfZone[],
): number[] {
  const even = Array.from({ length: count }, (_, index) =>
    count === 1
      ? doorBottom + doorHeight / 2
      : doorBottom + offset + ((doorHeight - 2 * offset) * index) / (count - 1),
  );
  return avoidShelves(
    even,
    zones,
    doorBottom + HINGE_END_MIN,
    doorBottom + doorHeight - HINGE_END_MIN,
  );
}

/**
 * Петли на двери по высотам от пола: если какую-то сдвинули от полки —
 * места вручную (от нижнего торца двери), иначе как обычно.
 */
export function doorHingePlaces(
  heights: number[],
  doorBottom: number,
  doorHeight: number,
  offset: number,
): { count: number; offset: number; places?: number[] } {
  const count = heights.length;
  const even = Array.from({ length: count }, (_, index) =>
    count === 1
      ? doorBottom + doorHeight / 2
      : doorBottom + offset + ((doorHeight - 2 * offset) * index) / (count - 1),
  );
  const moved = heights.some((value, index) => value !== even[index]);
  return moved
    ? {
        count,
        offset,
        places: heights.map(
          (value) => Math.round((value - doorBottom) * 10) / 10,
        ),
      }
    : { count, offset };
}
