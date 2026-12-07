// Петли из каталога artisan.shop.kg (раздел «Фурнитура», 7.12.2026) и их
// схема сверления на фасаде: чашка Ø35 и два отверстия под крепёж.
//
// Схема «52 × 5,5» (Hettich TH): крепёж в 52 мм друг от друга, на 5,5 мм
// дальше от края, чем центр чашки. «48 × 6» — 48 мм и 6 мм. Глубина чашки
// Sensys — 12,8 мм по каталогу Hettich, сверлим 13.
//
// C — расстояние от края фасада до края чашки. Центр чашки = C + 17,5.
//
// verified: false — схема не из каталога производителя, а обычная для
// таких петель. Её надо подтвердить у технолога, и окно присадки об этом
// говорит. Сверка с библиотекой фурнитуры Базиса на ПК цеха (2026-12-07):
// у Master (Samet) и Nuomi чашка «48 мм», у Star есть варианты 45AX, 48AX и
// 52AX — межосевое 48 подтверждено, смещение 6 мм — по стандарту 48 × 6.
// Sensys в Базисе: чашка Ø35 × 12, крепёж 52 × 5,5, наметки Ø2,5 × 2.

export type HingeMount = "overlay" | "half" | "inset" | "angle" | "special";

export type HingeModel = {
  id: string;
  brand: string;
  /** Как называется в каталоге, коротко. */
  name: string;
  mount: HingeMount;
  /** Навеска B из каталога Hettich, мм. */
  b?: number;
  cupDepth: number;
  /** Расстояние между отверстиями крепежа и их смещение от центра чашки. */
  pattern: { spacing: number; offset: number };
  /** Допустимое C, мм. */
  c: [number, number];
  /** Какая планка к ней на боковину. */
  plate: string;
  verified: boolean;
};

export const HINGE_MOUNT_LABELS: Record<HingeMount, string> = {
  overlay: "накладная",
  half: "полунакладная",
  inset: "вкладная",
  angle: "угловая",
  special: "особая",
};

const sensys = (
  id: string,
  name: string,
  mount: HingeMount,
  b: number,
  cupDepth = 13,
): HingeModel => ({
  id,
  brand: "Hettich",
  name,
  mount,
  b,
  cupDepth,
  pattern: { spacing: 52, offset: 5.5 },
  c: [3, 7],
  plate: "Hettich System 8099, LR37 (D0 / D1,5 / D3 / D5)",
  verified: true,
});

const pattern48 = (
  id: string,
  brand: string,
  name: string,
  mount: HingeMount,
  plate: string,
  verified = false,
): HingeModel => ({
  id,
  brand,
  name,
  mount,
  cupDepth: 12,
  pattern: { spacing: 48, offset: 6 },
  c: [3, 6],
  plate,
  verified,
});

export const HINGE_MODELS: HingeModel[] = [
  sensys("sensys-8645-overlay", "Sensys 8645i / 8675, 110°", "overlay", 12.5),
  sensys("sensys-8645-half", "Sensys 8645i / 8675, 110°", "half", 3),
  sensys("sensys-8645-inset", "Sensys 8645i / 8675, 110°", "inset", -4),
  sensys("sensys-8631", "Sensys 8631i / 8661, 95°", "overlay", 12.5),
  sensys("sensys-8657", "Sensys 8657i, 165°", "overlay", 12.5, 12),
  sensys("sensys-8646", "Sensys 8646i, тонкий фасад", "overlay", 12.5, 8),
  sensys("sensys-8639-w90", "Sensys 8639i, угол корпуса 90°", "angle", 4),
  sensys("sensys-8639-w45", "Sensys 8639i, угол корпуса 45°", "angle", 9),
  sensys("intermat-9973-overlay", "Intermat 9973, 110°", "overlay", 12.5),
  sensys("intermat-9973-half", "Intermat 9973, 110°", "half", 3),
  sensys("intermat-9973-inset", "Intermat 9973, 110°", "inset", -3.5),
  sensys("intermat-9930", "Intermat 9930, угловой шкаф", "angle", 24),
  pattern48(
    "master-0",
    "Master",
    "Master 48AX, 0 мм",
    "overlay",
    "Master 3D, 5 или 7 мм",
  ),
  pattern48(
    "master-9",
    "Master",
    "Master 48AX, 9 мм",
    "half",
    "Master 3D, 5 или 7 мм",
  ),
  pattern48(
    "master-18",
    "Master",
    "Master 48AX, 18 мм",
    "inset",
    "Master 3D, 5 или 7 мм",
  ),
  pattern48(
    "master-165",
    "Master",
    "Master 165°, 0 мм",
    "overlay",
    "Master 165° (H=0)",
  ),
  pattern48(
    "master-45",
    "Master",
    "Master 45°",
    "angle",
    "Master 3D, 5 или 7 мм",
  ),
  pattern48(
    "master-90",
    "Master",
    "Master 90°",
    "angle",
    "Master 3D, 5 или 7 мм",
  ),
  pattern48("star-0", "Star", "Star 48AX, 0 мм", "overlay", "Star, 5 или 7 мм"),
  pattern48("star-9", "Star", "Star 48AX, 9 мм", "half", "Star, 5 или 7 мм"),
  pattern48("star-18", "Star", "Star 48AX, 18 мм", "inset", "Star, 5 или 7 мм"),
  pattern48(
    "star-135",
    "Star",
    "Star угловая 135°",
    "angle",
    "Star, 5 или 7 мм",
  ),
  pattern48(
    "titus-t-0",
    "Titus",
    "T-type 110/48/0",
    "overlay",
    "T-type F0 или F3",
    // Брошюра Titus T-type: схема 48/6 (есть и 45/9,5), глубина
    // чашки 12 мм, фасад от 15 мм.
    true,
  ),
  pattern48(
    "titus-t-9",
    "Titus",
    "T-type 110/48/9",
    "half",
    "T-type F0 или F3",
    // Брошюра Titus T-type: схема 48/6 (есть и 45/9,5), глубина
    // чашки 12 мм, фасад от 15 мм.
    true,
  ),
  pattern48(
    "titus-t-17",
    "Titus",
    "T-type 110/48/17",
    "inset",
    "T-type F0 или F3",
    // Брошюра Titus T-type: схема 48/6 (есть и 45/9,5), глубина
    // чашки 12 мм, фасад от 15 мм.
    true,
  ),
  pattern48(
    "titus-t-45",
    "Titus",
    "T-type угловая 45°",
    "angle",
    "T-type F0 или F3",
  ),
  pattern48(
    "nuomi-overlay",
    "Nuomi",
    "Nuomi (C type, Bullet, 3D)",
    "overlay",
    "ответная планка Nuomi",
  ),
  pattern48(
    "nuomi-half",
    "Nuomi",
    "Nuomi (C type, Bullet, 3D)",
    "half",
    "ответная планка Nuomi",
  ),
  pattern48(
    "nuomi-inset",
    "Nuomi",
    "Nuomi (C type, Bullet, 3D)",
    "inset",
    "ответная планка Nuomi",
  ),
];

const BY_ID = new Map(HINGE_MODELS.map((model) => [model.id, model]));

export function hingeModel(id: string | undefined) {
  return id ? BY_ID.get(id) : undefined;
}

export function hingeModelLabel(model: HingeModel) {
  return `${model.name}, ${HINGE_MOUNT_LABELS[model.mount]}`;
}

/** Обычное число петель по высоте двери (фасад 16–19 мм, до ~6 кг). */
export function recommendedHinges(doorHeight: number) {
  if (doorHeight <= 900) return 2;
  if (doorHeight <= 1600) return 3;
  if (doorHeight <= 2000) return 4;
  return 5;
}
