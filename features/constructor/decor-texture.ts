// Текстура декора для 3D конструктора.
//
// Картинка товара часто не образец плиты, а фото интерьера: кухня, шкаф,
// комната («Дуб Вотан», почти все Extravert и столешницы Slotex). Такое
// фото на шкафу выглядит как обои с чужой кухней. Поэтому картинку
// проверяем: на 3D идёт только ровный образец декора, а если образца нет,
// рисуем декор сами — древесину, мрамор, камень или однотонный — в цвете
// по названию.

export type DecorPattern =
  | "wood"
  | "marble"
  | "stone"
  | "metal"
  | "textile"
  | "plain";

// Порядок важен: «Calacatta Oro» — мрамор, а не металл; «Серый древесный» —
// древесина, а не камень.
const patterns: Array<[DecorPattern, RegExp]> = [
  [
    "marble",
    /мрамор|marble|marmo|calacatta|калакатт|оникс|onyx|кварцит|quartzite|алебастр|marquina|breccia|azurita|mermer/,
  ],
  [
    "wood",
    /дуб|ясен|бук(?![а-яё])|кл[её]н|сосн|берез|вяз|ольх|орех|каштан|венге|сонома|махагон|вишн|груш|яблон|кедр|акаци|зебрано|дерев|древес|oak|wood|pine|walnut|rosewood|cedar|teak|maple|beech|bamboo/,
  ],
  [
    "stone",
    /бетон|цемент|камен|сланец|гранит|песчаник|терраццо|лофт|галечн|доломит|шунгит|сплав|кварцев|мостов|stone|beton|cement|concrete|granite|ceppo|slate|rock|pietra|gemstone|terracotta|cakil/,
  ],
  [
    "metal",
    /золот|латун|серебр|мед[ьн]|бронз|металл|инокс|хром|gold|brass|silver|copper|inox|metal|krom/,
  ],
  ["textile", /л[её]н(?![а-яё])|льнян|мережк|linen|fabric|textile/],
];

export function decorPattern(name: string): DecorPattern {
  const text = name.toLowerCase();
  return patterns.find(([, pattern]) => pattern.test(text))?.[0] ?? "plain";
}

// Цвет, если по названию его не понять.
export const PATTERN_COLORS: Record<DecorPattern, number[]> = {
  wood: [196, 158, 112],
  marble: [232, 229, 224],
  stone: [164, 162, 156],
  metal: [196, 170, 120],
  textile: [214, 204, 186],
  plain: [214, 206, 192],
};

// Образец ли это декора. Пиксели — RGBA квадрата size×size, вырезанного
// из середины картинки. У образца нет крупных пятен (светлая стена и
// тёмный стол) и резких контуров мебели: средняя яркость кусков 4×4 почти
// одинакова, а сильных перепадов между соседними пикселями мало.
// Пороги подобраны по всем 650 картинкам декоров сайта (декабрь 2026).
export const SWATCH_SAMPLE = 64;

export function swatchScore(data: ArrayLike<number>, size: number) {
  const luma = new Float32Array(size * size);
  for (let i = 0; i < size * size; i += 1) {
    luma[i] =
      0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  }
  const blocks = 4;
  const step = Math.floor(size / blocks);
  const means: number[] = [];
  for (let by = 0; by < blocks; by += 1) {
    for (let bx = 0; bx < blocks; bx += 1) {
      let sum = 0;
      for (let y = 0; y < step; y += 1) {
        for (let x = 0; x < step; x += 1) {
          sum += luma[(by * step + y) * size + bx * step + x];
        }
      }
      means.push(sum / (step * step));
    }
  }
  const average = means.reduce((sum, value) => sum + value, 0) / means.length;
  const spread = Math.sqrt(
    means.reduce((sum, value) => sum + (value - average) ** 2, 0) /
      means.length,
  );
  let edges = 0;
  for (let y = 1; y < size - 1; y += 1) {
    for (let x = 1; x < size - 1; x += 1) {
      const k = y * size + x;
      if (Math.abs(luma[k + 1] - luma[k - 1]) > 40) edges += 1;
      if (Math.abs(luma[k + size] - luma[k - size]) > 40) edges += 1;
    }
  }
  // Пороги заданы для квадрата 64×64.
  return { spread, edges: (edges * 64 * 64) / (size * size) };
}

export function isSwatch(data: ArrayLike<number>, size: number) {
  const { spread, edges } = swatchScore(data, size);
  return spread <= 10 && edges <= 130;
}

// --- Рисованный декор -------------------------------------------------

function hash(x: number, y: number, seed: number) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ seed;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

// Шум повторяется через period клеток по каждой оси: рисунок бесшовный,
// и плитка декора на большой двери не видна стыками.
function noise(
  x: number,
  y: number,
  seed: number,
  periodX: number,
  periodY: number,
) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const x0 = ((ix % periodX) + periodX) % periodX;
  const y0 = ((iy % periodY) + periodY) % periodY;
  const x1 = (x0 + 1) % periodX;
  const y1 = (y0 + 1) % periodY;
  const a = hash(x0, y0, seed);
  const b = hash(x1, y0, seed);
  const c = hash(x0, y1, seed);
  const d = hash(x1, y1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

// Сумма октав шума; x, y — доли квадрата (0…1), fx, fy — сколько клеток
// на квадрат в первой октаве.
function fbm(
  x: number,
  y: number,
  fx: number,
  fy: number,
  seed: number,
  octaves = 4,
) {
  let sum = 0;
  let amplitude = 0.5;
  let scale = 1;
  for (let i = 0; i < octaves; i += 1) {
    sum +=
      noise(
        x * fx * scale,
        y * fy * scale,
        seed + i * 101,
        fx * scale,
        fy * scale,
      ) * amplitude;
    scale *= 2;
    amplitude *= 0.5;
  }
  return sum / (1 - 0.5 ** octaves);
}

function clamp(value: number) {
  return value < 0 ? 0 : value > 255 ? 255 : value;
}

// Рисует декор в RGBA-массив size×size. Квадрат — тот же кусок плиты,
// что и фото (DECOR_PHOTO_MM), волокна идут сверху вниз (ось v).
export function paintDecor(
  data: Uint8ClampedArray,
  size: number,
  pattern: DecorPattern,
  color: number[],
  seed = 1,
) {
  const [r, g, b] = color;
  const brightness = (r + g + b) / 3;
  const TAU = Math.PI * 2;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const v = y / size;
      let shade = 1;
      let mix = 0;
      let vein = [r, g, b];
      if (pattern === "wood") {
        // Годовые кольца: волнистые полосы вдоль доски и тонкие волокна.
        const warp = fbm(u, v, 8, 1, seed, 3) * 4;
        const rings = (u * 30 + warp) % 1;
        const ring = Math.pow(Math.abs(Math.sin(Math.PI * rings)), 4);
        const fibre = noise(u * 464, v * 6, seed + 7, 464, 6);
        const cloud = fbm(u, v, 3, 1, seed + 13, 3);
        shade = 0.92 + cloud * 0.14 - ring * 0.12 - fibre * 0.08;
      } else if (pattern === "marble") {
        // Облачный фон и извилистые прожилки.
        const cloud = fbm(u, v, 4, 4, seed, 5);
        const line = Math.abs(
          Math.sin(TAU * (u + v) + fbm(u, v, 3, 3, seed + 3, 4) * 6),
        );
        mix = Math.pow(1 - line, 18) * 0.6;
        const thin = Math.abs(
          Math.sin(TAU * (2 * u - v) + fbm(u, v, 5, 5, seed + 9, 3) * 5),
        );
        mix += Math.pow(1 - thin, 60) * 0.35;
        shade = 0.95 + cloud * 0.08;
        vein =
          brightness > 140
            ? [r * 0.55, g * 0.55, b * 0.57]
            : [r + 120, g + 110, b + 90];
      } else if (pattern === "stone") {
        // Бетон и камень: пятна и мелкие поры.
        const cloud = fbm(u, v, 8, 8, seed, 5);
        const pore = hash(x, y, seed + 5) > 0.985 ? 0.14 : 0;
        shade = 0.88 + cloud * 0.24 - pore;
      } else if (pattern === "metal") {
        // Шлифованный металл: тонкие штрихи вдоль листа.
        shade = 0.92 + noise(u * 512, v * 3, seed, 512, 3) * 0.12;
      } else if (pattern === "textile") {
        // Лён: частое плетение.
        const weave =
          noise(u * 427, v * 17, seed, 427, 17) * 0.5 +
          noise(u * 17, v * 427, seed + 3, 17, 427) * 0.5;
        shade = 0.93 + weave * 0.12;
      } else {
        shade = 0.985 + noise(u * 171, v * 171, seed, 171, 171) * 0.02;
      }
      const k = (y * size + x) * 4;
      data[k] = clamp((r * (1 - mix) + vein[0] * mix) * shade);
      data[k + 1] = clamp((g * (1 - mix) + vein[1] * mix) * shade);
      data[k + 2] = clamp((b * (1 - mix) + vein[2] * mix) * shade);
      data[k + 3] = 255;
    }
  }
}
