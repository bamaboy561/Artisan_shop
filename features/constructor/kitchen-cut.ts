import type { CabinetPart } from "@/features/services/cabinet-builder";
import type {
  KitchenPlaced,
  KitchenResult,
} from "@/features/services/kitchen-builder";
import { HDF_PRESET_ID } from "@/features/services/cut-material-groups";

export const isKitchenFacade = (part: CabinetPart) =>
  /: (дверь|фасад ящика|фасад посудомойки|заглушка|цоколь|фальшпанель)/.test(
    part.title,
  );

export const moduleCode = (name: string) =>
  /, ((?:\d+-)?[НВ]\d+):/.exec(name)?.[1] ?? null;

export function kitchenHdf(modules: KitchenPlaced[], name: string) {
  const parts: CabinetPart[] = [];
  for (const { code, result } of modules) {
    if (!result) continue;
    const add = (
      title: string,
      size: { length: number; width: number },
      quantity: number,
    ) =>
      parts.push({
        title: `${name}, ${code}: ${title}`,
        length: size.length,
        width: size.width,
        quantity,
        edgedSides: [],
        fixedGrain: false,
      });
    if (result.back) add("задняя стенка", result.back, 1);
    const d = result.drawers;
    if (d?.slide) {
      for (const bottom of d.bottoms ?? [{ ...d.bottom, count: d.count }])
        add("дно ящика", bottom, bottom.count);
    }
  }
  return parts;
}

export function kitchenBatches(
  result: KitchenResult,
  kitchen: string,
  group: NonNullable<CabinetPart["group"]>,
  bodyId: string | undefined,
  facadeId: string | undefined,
  block?: string,
  backs?: CabinetPart[],
) {
  const parts = result.parts.filter(
    (p) => !block || moduleCode(p.title) === block,
  );
  const modules = result.modules.filter((m) => !block || m.code === block);
  const batch = (list: CabinetPart[], presetId?: string) => ({
    presetId,
    parts: list.map((part) => ({ ...part, group })),
  });
  return [
    batch(
      parts.filter((p) => !isKitchenFacade(p)),
      bodyId,
    ),
    batch(parts.filter(isKitchenFacade), facadeId ?? bodyId),
    batch(
      backs?.filter((p) => !block || moduleCode(p.title) === block) ??
        kitchenHdf(modules, kitchen),
      HDF_PRESET_ID,
    ),
  ].filter((b) => b.parts.length);
}
