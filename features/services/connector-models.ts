// Стяжки-эксцентрики из каталога artisan.shop.kg (7.12.2026): корпус в
// пласть, канал под шток в торец. verified: false — размеры по названию
// товара и обычной схеме, их подтверждает технолог.

import type { HoleSpec } from "./drilling-hardware";

export type ConnectorModel = {
  id: string;
  name: string;
  /** Корпус в пласть и канал под шток в торец. */
  holes: [HoleSpec, HoleSpec];
  /** От края до центра корпуса, мм. */
  indent: number;
  /** Для какой толщины плиты. */
  thickness: [number, number];
  verified: boolean;
};

export const CONNECTOR_MODELS: ConnectorModel[] = [
  {
    id: "cam15-34",
    name: "Эксцентрик Ø15 (CAM5000 15×11,9, комплект серии 153)",
    holes: [
      { diameter: 15, depth: 12 },
      { diameter: 8, depth: 34 },
    ],
    indent: 34,
    thickness: [15, 18],
    verified: false,
  },
  {
    id: "rastex15",
    name: "Hettich Rastex 15",
    holes: [
      { diameter: 15, depth: 12.5 },
      { diameter: 8, depth: 24 },
    ],
    indent: 24,
    thickness: [15, 16],
    verified: false,
  },
];

const BY_ID = new Map(CONNECTOR_MODELS.map((model) => [model.id, model]));

export function connectorModel(id: string | undefined) {
  return id ? BY_ID.get(id) : undefined;
}
