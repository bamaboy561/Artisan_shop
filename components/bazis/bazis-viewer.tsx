"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Maximize2, Minimize2, Minus, Plus, RotateCcw } from "lucide-react";

import type { BazisHole, BazisGroove } from "@/lib/bazis-b3d";

// Что показать о детали, когда на неё нажали на макете.
export type BazisPartInfo = {
  name: string;
  // Номер позиции в проекте Базиса.
  position?: string;
  material?: string;
  length: number;
  width: number;
  thickness: number;
  // Кромка словами: «по длине 2, по ширине 1».
  edges?: string;
  edgeMaterial?: string;
  block?: string;
  // Номер экземпляра блока: по нему, а не по названию, детали собираются
  // в блок (у скопированных ящиков названия одинаковые).
  blockId?: string;
  textured?: boolean;
  complexContour?: boolean;
  holes?: number;
  // Отверстия присадки в координатах детали: рисуются на выбранной детали.
  drillHoles?: BazisHole[];
};

// Деталь для объёмного просмотра: прямоугольник контура (x, y, sizeX, sizeY)
// в плоскости детали, толщина по оси Z, матрица 3×4 в координаты модели и
// номер материала для цвета. info — подпись детали для карточки по нажатию.
export type BazisViewerBox = {
  grooves?: BazisGroove[];
  x: number;
  y: number;
  sizeX: number;
  sizeY: number;
  thickness: number;
  matrix: number[];
  tone: number;
  info?: BazisPartInfo;
  // Форма непрямоугольной детали точками контура (против часовой
  // стрелки): с ней видны овалы, скругления и вырезы.
  outline?: number[][];
  // Вырезы внутри детали, тоже против часовой стрелки.
  cutouts?: number[][][];
};

type Face = {
  points: number[][];
  normal: number[];
  tone: number;
  box: number;
  // Середина детали: при показе деталь «дышит», увеличиваясь от неё.
  pivot: number[];
  // Вырезы в грани (пласть детали с окном): рисуются пустыми.
  holes?: number[][][];
};

// Показ детали после сканирования QR-кода: камера облетает изделие,
// деталь дважды выдвигается из своего места и возвращается, всё это время
// мигая. Потом остаётся просто выделенной.
const INTRO_MS = 1300;
const PULSE_MS = 1300;
const PULSES = 2;
const ANIMATION_MS = INTRO_MS + PULSE_MS * PULSES;
const MARK_COLOR = [201, 104, 78];
const FLASH_COLOR = [255, 176, 72];

// После показа камера остаётся приближенной к детали, а от неё несколько
// раз расходится кольцо, как от маяка: на длинном изделии деталь иначе
// теряется на экране телефона.
const BEACON_MS = 2200;
const BEACON_WAVES = 6;
const FOCUS_MAX_ZOOM = 2.6;

// Плавный показ (страница сборки): камера не облетает изделие заново, а
// мягко переезжает от того, что видно сейчас, к новой детали; деталь один
// раз чуть приподнимается, без мигания.
type ShowTiming = {
  intro: number;
  focus: number;
  pulse: number;
  pulses: number;
  grow: number;
  flash: boolean;
  total: number;
};
const CLASSIC_SHOW: ShowTiming = {
  intro: INTRO_MS,
  focus: PULSE_MS,
  pulse: PULSE_MS,
  pulses: PULSES,
  grow: 0.22,
  flash: true,
  total: ANIMATION_MS,
};
const GLIDE_MS = 820;
const SOFT_PULSE_MS = 1100;
const SMOOTH_SHOW: ShowTiming = {
  intro: 0,
  focus: GLIDE_MS,
  pulse: SOFT_PULSE_MS,
  pulses: 1,
  grow: 0.07,
  flash: false,
  total: Math.max(GLIDE_MS, SOFT_PULSE_MS),
};
const SMOOTH_BEACON_WAVES = 2;
const SMOOTH_MAX_ZOOM = 1.8;

// Разборка: насколько далеко детали расходятся от середины изделия и как
// долго идёт переход между собранным и разобранным видом.
const EXPLODE_SPREAD = 0.85;
// Насколько детали блока расходятся друг от друга, когда блок показан
// отдельно.
const BLOCK_SPREAD = 0.6;
// Сколько места справа занимает карточка детали.
const CARD_WIDTH = 340;
const EXPLODE_PUSH = 0.14;
const EXPLODE_MS = 900;
// Анимация сборки: каждая деталь подлетает на своё место за PART_FLY_MS,
// следующая стартует через PART_STEP_MS (на больших проектах чаще, чтобы
// сборка укладывалась в BUILD_MAX_MS).
const PART_FLY_MS = 650;
const PART_STEP_MS = 160;
const BUILD_MAX_MS = 9000;
const SELECT_COLOR = [64, 128, 176];
// Поставленная деталь на странице сборки.
const DONE_COLOR = [127, 191, 138];
const HOLE_COLOR = "rgba(38, 28, 20, 0.85)";
// Нажатие, а не поворот: палец сдвинулся меньше чем на столько пикселей.
const TAP_SLOP = 6;
// Инерция поворота: за кадр скорость падает на столько, остановка ниже порога.
const SPIN_DECAY = 0.93;
const SPIN_STOP = 0.0004;
// panX / panY — сдвиг изделия на экране в пикселях (правая кнопка мыши,
// Shift или два пальца).
const DEFAULT_VIEW = { yaw: -0.5, pitch: 0.3, zoom: 1, panX: 0, panY: 0 };
type ViewState = typeof DEFAULT_VIEW;
const MIN_ZOOM = 0.3;
const MAX_ZOOM = 40;
const DOUBLE_TAP_MS = 320;

// Масштаб в factor раз так, чтобы точка (x, y) от центра окна осталась на
// месте: под курсором, между пальцами.
function zoomAround(view: ViewState, factor: number, x: number, y: number) {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.zoom * factor));
  const applied = zoom / view.zoom;

  return {
    ...view,
    zoom,
    panX: x * (1 - applied) + view.panX * applied,
    panY: y * (1 - applied) + view.panY * applied,
  };
}

const numberFormatter = new Intl.NumberFormat("ru-RU", {
  maximumFractionDigits: 1,
});

const easeInOutCubic = (value: number) =>
  value < 0.5 ? 4 * value ** 3 : 1 - (-2 * value + 2) ** 3 / 2;
const easeOutCubic = (value: number) => 1 - (1 - value) ** 3;
const mix = (from: number, to: number, amount: number) =>
  from + (to - from) * amount;

const palette = [
  [214, 190, 160],
  [236, 232, 224],
  [168, 142, 116],
  [196, 205, 208],
  [222, 170, 140],
];

// Рисунок волокон: полупрозрачные тёмные и светлые штрихи вдоль плитки.
// Ложится поверх цвета декора, поэтому один на все древесные декоры.
const GRAIN_TILE = 256;
// Плитка — это 960 мм вдоль волокон и 340 мм поперёк.
const GRAIN_LENGTH = 960;
const GRAIN_WIDTH = 340;
let grainTile: HTMLCanvasElement | null = null;

function grainCanvas() {
  if (grainTile) return grainTile;

  const canvas = document.createElement("canvas");

  canvas.width = GRAIN_TILE;
  canvas.height = GRAIN_TILE;

  const context = canvas.getContext("2d");

  if (context) {
    let seed = 41;
    const random = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };

    for (let line = 0; line < 110; line += 1) {
      const y = random() * GRAIN_TILE;
      const dark = random() > 0.3;
      const wave = 0.6 + random() * 2.2;
      const phase = random() * Math.PI * 2;

      context.strokeStyle = dark
        ? `rgba(46, 28, 12, ${0.05 + random() * 0.16})`
        : `rgba(255, 244, 226, ${0.05 + random() * 0.12})`;
      context.lineWidth = 0.6 + random() * 1.8;
      // Плитка повторяется без шва: линия рисуется трижды со сдвигом на
      // высоту плитки, а волна укладывается в ширину целое число раз.
      for (const shift of [-GRAIN_TILE, 0, GRAIN_TILE]) {
        context.beginPath();
        for (let x = 0; x <= GRAIN_TILE; x += 16) {
          const offset =
            Math.sin((x / GRAIN_TILE) * Math.PI * 2 + phase) * wave;

          if (x === 0) context.moveTo(x, y + shift + offset);
          else context.lineTo(x, y + shift + offset);
        }
        context.stroke();
      }
    }
  }

  grainTile = canvas;
  return canvas;
}

const PLAIN_DECOR =
  /бел|white|сер(?!еб)|grey|gray|ч[её]рн|black|антрацит|графит|беж|крем|ванил|кашемир|однотон|глян|gloss|акрил|acryl|зеркал|стекл|алюм|металл|хдф|двп|мдф|mdf|эмал|пластик|бетон|цемент|камень|мрамор|гранит|сланец|stone|marble/i;

// Насколько виден рисунок дерева у материала: однотонные и «каменные»
// декоры остаются гладкими.
function grainStrength(material: string | undefined) {
  if (!material) return 0.5;
  return PLAIN_DECOR.test(material) ? 0 : 1;
}

const cornerIndexes = [
  [0, 1, 2, 3],
  [5, 4, 7, 6],
  [4, 0, 3, 7],
  [1, 5, 6, 2],
  [3, 2, 6, 7],
  [4, 5, 1, 0],
];

const views = [
  { label: "Общий вид", yaw: -0.5, pitch: 0.3 },
  { label: "Спереди", yaw: 0, pitch: 0 },
  { label: "Сверху", yaw: 0, pitch: Math.PI / 2 },
  { label: "Сбоку", yaw: -Math.PI / 2, pitch: 0 },
];

function toWorld(matrix: number[], x: number, y: number, z: number) {
  return [
    matrix[0] * x + matrix[1] * y + matrix[2] * z + matrix[3],
    matrix[4] * x + matrix[5] * y + matrix[6] * z + matrix[7],
    matrix[8] * x + matrix[9] * y + matrix[10] * z + matrix[11],
  ];
}

// Направление из координат детали в координаты модели (без сдвига).
function toWorldDirection(matrix: number[], x: number, y: number, z: number) {
  return [
    matrix[0] * x + matrix[1] * y + matrix[2] * z,
    matrix[4] * x + matrix[5] * y + matrix[6] * z,
    matrix[8] * x + matrix[9] * y + matrix[10] * z,
  ];
}

function buildScene(boxes: BazisViewerBox[], joints: number[][] | undefined) {
  const faces: Face[] = [];
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const boxCorners = boxes.map((box) =>
    [0, 1].flatMap((layer) =>
      [
        [box.x, box.y],
        [box.x + box.sizeX, box.y],
        [box.x + box.sizeX, box.y + box.sizeY],
        [box.x, box.y + box.sizeY],
      ].map(([x, y]) => toWorld(box.matrix, x, y, layer * box.thickness)),
    ),
  );

  for (const corners of boxCorners) {
    for (const corner of corners) {
      for (let axis = 0; axis < 3; axis += 1) {
        min[axis] = Math.min(min[axis], corner[axis]);
        max[axis] = Math.max(max[axis], corner[axis]);
      }
    }
  }

  for (const [boxIndex, box] of boxes.entries()) {
    const corners = boxCorners[boxIndex];
    const boxCenter = [0, 1, 2].map(
      (axis) =>
        corners.reduce((sum, corner) => sum + corner[axis], 0) / corners.length,
    );

    if (box.outline && box.outline.length >= 3) {
      const unit = (vector: number[]) => {
        const size = Math.hypot(vector[0], vector[1], vector[2]) || 1;
        return vector.map((value) => value / size);
      };
      const outline = box.outline;
      const layer = (z: number) =>
        outline.map(([x, y]) => toWorld(box.matrix, x, y, z));
      const bottom = layer(0);
      const top = layer(box.thickness);
      const up = unit(toWorldDirection(box.matrix, 0, 0, 1));
      const cutouts = (box.cutouts ?? []).filter((loop) => loop.length >= 3);
      const face = (
        points: number[][],
        normal: number[],
        holes?: number[][][],
      ) =>
        faces.push({
          points,
          normal,
          tone: box.tone,
          box: boxIndex,
          pivot: boxCenter,
          ...(holes && holes.length > 0 ? { holes } : {}),
        });
      const holesAt = (z: number) =>
        cutouts.map((loop) =>
          loop.map(([x, y]) => toWorld(box.matrix, x, y, z)),
        );

      face(
        [...bottom].reverse(),
        up.map((value) => -value),
        holesAt(0).map((loop) => [...loop].reverse()),
      );
      face(top, up, holesAt(box.thickness));
      // Стенки вырезов смотрят внутрь выреза: влево от обхода.
      for (const loop of cutouts) {
        const low = loop.map(([x, y]) => toWorld(box.matrix, x, y, 0));
        const high = loop.map(([x, y]) =>
          toWorld(box.matrix, x, y, box.thickness),
        );
        for (let index = 0; index < loop.length; index += 1) {
          const next = (index + 1) % loop.length;
          const dx = loop[next][0] - loop[index][0];
          const dy = loop[next][1] - loop[index][1];
          if (Math.hypot(dx, dy) < 0.01) continue;
          face(
            [low[index], low[next], high[next], high[index]],
            unit(toWorldDirection(box.matrix, -dy, dx, 0)),
          );
        }
      }
      // Боковые грани: контур против часовой стрелки, наружу — вправо от
      // направления обхода.
      for (let index = 0; index < outline.length; index += 1) {
        const next = (index + 1) % outline.length;
        const dx = outline[next][0] - outline[index][0];
        const dy = outline[next][1] - outline[index][1];
        if (Math.hypot(dx, dy) < 0.01) continue;
        face(
          [bottom[index], bottom[next], top[next], top[index]],
          unit(toWorldDirection(box.matrix, dy, -dx, 0)),
        );
      }
      continue;
    }

    for (const indexes of cornerIndexes) {
      const points = indexes.map((index) => corners[index]);
      const a = points[0];
      const b = points[1];
      const c = points[2];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const normal = [
        u[1] * v[2] - u[2] * v[1],
        u[2] * v[0] - u[0] * v[2],
        u[0] * v[1] - u[1] * v[0],
      ];
      const length = Math.hypot(normal[0], normal[1], normal[2]) || 1;

      faces.push({
        points,
        normal: normal.map((value) => value / length),
        tone: box.tone,
        box: boxIndex,
        pivot: boxCenter,
      });
    }
  }

  const center = min.map((value, axis) => (value + max[axis]) / 2);
  const radius =
    Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2 || 1;
  const boxCenters = boxCorners.map((corners) =>
    [0, 1, 2].map(
      (axis) =>
        corners.reduce((sum, corner) => sum + corner[axis], 0) / corners.length,
    ),
  );
  // Детали одного блока (ящик, тумба) сначала расходятся вместе с блоком,
  // а внутри блока — ещё и друг от друга. Иначе стенки ящика остаются
  // кучкой посреди разобранного шкафа.
  const blockSums = new Map<string, number[]>();
  const blockLabels = new Map<string, string>();

  for (const [index, box] of boxes.entries()) {
    const block = blockKey(box);

    if (!block) continue;

    blockLabels.set(block, box.info?.block ?? "");

    const sum = blockSums.get(block) ?? [0, 0, 0, 0];

    boxCenters[index].forEach((value, axis) => (sum[axis] += value));
    sum[3] += 1;
    blockSums.set(block, sum);
  }

  // Блок, в который входит всё изделие (так Базис часто называет модель
  // целиком), отдельно не разбираем.
  const insideBlock = (box: BazisViewerBox, block: string) => {
    const own = blockKey(box);

    return (
      own === block ||
      own.startsWith(`${block}/`) ||
      own.startsWith(`${block} / `)
    );
  };
  const innerBlocks = new Set(
    [...blockSums.entries()]
      .filter(
        ([name, sum]) =>
          sum[3] > 1 && !boxes.every((box) => insideBlock(box, name)),
      )
      .map(([name]) => name),
  );
  // Куда деталь уходит при разборке всего изделия (explodeOffsets) и при
  // разборке только своего блока (blockOffsets): от середины блока и
  // изделия и ещё немного поперёк своей пласти, чтобы стенки, полки
  // и фасады не слипались.
  const blockOffsets: number[][] = [];
  const explodeOffsets = boxes.map((box, index) => {
    const own = boxCenters[index];
    const block = blockKey(box);
    const sum = block && innerBlocks.has(block) ? blockSums.get(block) : null;
    const blockCenter = sum
      ? [0, 1, 2].map((axis) => sum[axis] / sum[3])
      : center;
    const away = own.map((value, axis) => value - center[axis]);
    const normal = [box.matrix[2], box.matrix[6], box.matrix[10]];
    const normalLength = Math.hypot(normal[0], normal[1], normal[2]) || 1;
    const side = Math.sign(
      away[0] * normal[0] + away[1] * normal[1] + away[2] * normal[2],
    );
    const push = (axis: number) =>
      (normal[axis] / normalLength) * side * radius * EXPLODE_PUSH;

    blockOffsets.push(
      own.map((value, axis) =>
        sum ? (value - blockCenter[axis]) * BLOCK_SPREAD + push(axis) : 0,
      ),
    );

    return own.map(
      (value, axis) =>
        (blockCenter[axis] - center[axis]) * EXPLODE_SPREAD +
        (value - blockCenter[axis]) * EXPLODE_SPREAD * (sum ? 1.6 : 1) +
        push(axis),
    );
  });

  // Параллельные детали блока, стоящие вплотную (передняя стенка ящика
  // и его фасад), при разборке блока расходятся друг за другом, а не
  // остаются одной пластиной.
  for (const block of innerBlocks) {
    const members = boxes
      .map((box, index) => (blockKey(box) === block ? index : -1))
      .filter((index) => index >= 0);
    const sum = blockSums.get(block)!;
    const blockCenter = [0, 1, 2].map((axis) => sum[axis] / sum[3]);
    const extent = Math.max(
      ...[0, 1, 2].map(
        (axis) =>
          Math.max(
            ...members.flatMap((index) =>
              boxCorners[index].map((corner) => corner[axis]),
            ),
          ) -
          Math.min(
            ...members.flatMap((index) =>
              boxCorners[index].map((corner) => corner[axis]),
            ),
          ),
      ),
    );
    const stacks = new Map<string, Array<{ index: number; along: number }>>();

    for (const index of members) {
      const matrix = boxes[index].matrix;
      const normal = [matrix[2], matrix[6], matrix[10]].map(Math.abs);
      const axis = normal.indexOf(Math.max(...normal));
      const along = boxCenters[index][axis] - blockCenter[axis];
      const key = `${axis}${along < 0 ? "-" : "+"}`;
      const stack = stacks.get(key) ?? [];

      stack.push({ index, along });
      stacks.set(key, stack);
    }

    for (const [key, stack] of stacks) {
      const axis = Number(key[0]);
      const sign = key[1] === "-" ? -1 : 1;

      stack
        .sort((left, right) => Math.abs(left.along) - Math.abs(right.along))
        .forEach(({ index }, order) => {
          blockOffsets[index][axis] += sign * order * extent * 0.3;
        });
    }
  }

  // Сколько места занимает полностью разобранное изделие: под него
  // подбираем масштаб, чтобы детали не уходили за край окна.
  const explodedRadius = Math.max(
    radius,
    ...boxCorners.flatMap((corners, index) =>
      corners.map((corner) =>
        Math.hypot(
          ...corner.map(
            (value, axis) => value + explodeOffsets[index][axis] - center[axis],
          ),
        ),
      ),
    ),
  );
  // Где стоит и сколько места занимает каждый разобранный блок: на него
  // наводится камера, когда блок показывают отдельно от изделия.
  const blockViews = new Map<string, { center: number[]; radius: number }>();

  for (const block of innerBlocks) {
    const corners = boxCorners.flatMap((list, index) =>
      blockKey(boxes[index]) === block
        ? list.map((corner) =>
            corner.map((value, axis) => value + blockOffsets[index][axis]),
          )
        : [],
    );
    const low = [0, 1, 2].map((axis) =>
      Math.min(...corners.map((corner) => corner[axis])),
    );
    const high = [0, 1, 2].map((axis) =>
      Math.max(...corners.map((corner) => corner[axis])),
    );
    const blockCenter = low.map((value, axis) => (value + high[axis]) / 2);

    blockViews.set(block, {
      center: blockCenter,
      radius:
        Math.max(
          ...corners.map((corner) =>
            Math.hypot(
              ...corner.map((value, axis) => value - blockCenter[axis]),
            ),
          ),
        ) || radius,
    });
  }

  // С кем деталь скреплена фурнитурой.
  const neighbors = boxes.map(() => new Set<number>());

  for (const [a, b] of joints ?? []) {
    if (neighbors[a] && neighbors[b]) {
      neighbors[a].add(b);
      neighbors[b].add(a);
    }
  }

  return {
    faces,
    center,
    min,
    radius,
    explodedRadius,
    boxCorners,
    boxCenters,
    explodeOffsets,
    blockOffsets,
    innerBlocks,
    blockLabels,
    blockViews,
    neighbors,
    buildOrder: buildOrder(boxes, boxCorners, neighbors),
  };
}

// Порядок сборки: сначала корпус снизу вверх (крупные детали раньше),
// потом задняя стенка, ящики и в конце фасады.
// Приметы детали: место и размер. По ним видно, что под тем же номером
// та же деталь (название меняют в списке, оно не в счёт).
function partSignature(box: BazisViewerBox) {
  return [
    box.x,
    box.y,
    box.sizeX,
    box.sizeY,
    box.thickness,
    ...box.matrix,
  ].join("|");
}

// Блок, в который входит деталь: номер экземпляра, а в проектах, где его
// нет, название.
function blockKey(box: BazisViewerBox) {
  return box.info?.blockId || box.info?.block || "";
}

// «1 деталь», «2 детали», «5 деталей».
function pluralParts(count: number) {
  const last = count % 10;
  const lastTwo = count % 100;

  if (last === 1 && lastTwo !== 11) return "деталь";
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return "детали";

  return "деталей";
}

function buildStage(box: BazisViewerBox) {
  const name = box.info?.name.toLowerCase() ?? "";

  if (/фасад|двер/.test(name)) return 3;
  if (/ящ/.test(name)) return 2;
  if (/хдф|двп|зад/.test(name) || box.thickness <= 6) return 1;
  return 0;
}

// Если в проекте есть присадка, следующей ставится деталь, которая
// крепится к уже поставленным: так сборка идёт по связям, а не по именам.
// Детали без крепежа (задняя стенка на гвоздях) идут по общему порядку.
function buildOrder(
  boxes: BazisViewerBox[],
  boxCorners: number[][][],
  neighbors: Set<number>[],
) {
  const bottoms = boxCorners.map((corners) =>
    Math.min(...corners.map((corner) => corner[1])),
  );
  const ranked = boxes
    .map((box, index) => ({
      index,
      stage: buildStage(box),
      bottom: bottoms[index],
      area: box.sizeX * box.sizeY,
    }))
    .sort(
      (left, right) =>
        left.stage - right.stage ||
        // Детали на одной высоте (в пределах 2 см) ставим крупные первыми.
        Math.round(left.bottom / 20) - Math.round(right.bottom / 20) ||
        right.area - left.area,
    )
    .map((item) => item.index);

  if (neighbors.every((set) => set.size === 0)) {
    return ranked;
  }

  const placed = new Set<number>();
  const order: number[] = [];
  let remaining = ranked;

  while (remaining.length > 0) {
    // Внутри одной стадии ставим деталь, которая крепится к уже стоящим;
    // нет такой, берём следующую по общему порядку. Стадии не смешиваем:
    // фасады не вырываются вперёд корпуса, хотя к ним ничего не крепится.
    const head = remaining[0];
    const stage = buildStage(boxes[head]);
    const next =
      remaining.find(
        (index) =>
          buildStage(boxes[index]) === stage &&
          [...neighbors[index]].some((other) => placed.has(other)),
      ) ?? head;

    placed.add(next);
    order.push(next);
    remaining = remaining.filter((index) => index !== next);
  }

  return order;
}

// Расстояние от точки до ближайшей стороны многоугольника на экране.
function distanceToPolygon(x: number, y: number, polygon: number[][]) {
  let best = Infinity;

  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [ax, ay] = polygon[j];
    const [bx, by] = polygon[i];
    const lengthSquared = (bx - ax) ** 2 + (by - ay) ** 2;
    const t =
      lengthSquared > 0
        ? Math.min(
            1,
            Math.max(
              0,
              ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / lengthSquared,
            ),
          )
        : 0;

    best = Math.min(
      best,
      Math.hypot(x - (ax + (bx - ax) * t), y - (ay + (by - ay) * t)),
    );
  }

  return best;
}

// Точка внутри многоугольника на экране (чёт-нечет).
function insidePolygon(x: number, y: number, polygon: number[][]) {
  let inside = false;

  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];

    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }

  return inside;
}

// Порядок рисования деталей «от дальней к ближней». Сортировка граней по
// средней глубине ошибается на длинных деталях: полка просвечивала сквозь
// боковину. Детали не пересекаются, поэтому две детали, которые на экране
// накрывают друг друга, почти всегда разделены по одной из осей модели —
// по ней и видно, какая ближе. Остальные пары — по средней глубине.
type PaintFace = {
  box: number;
  depth: number;
  points: number[][];
  placed: number[][];
};

export function paintOrder(faces: PaintFace[], toViewer: number[]) {
  type Bounds = {
    box: number;
    min: number[];
    max: number[];
    screenMin: number[];
    screenMax: number[];
    depth: number;
    faces: number;
  };
  const byBox = new Map<number, Bounds>();
  for (const face of faces) {
    let item = byBox.get(face.box);
    if (!item) {
      item = {
        box: face.box,
        min: [Infinity, Infinity, Infinity],
        max: [-Infinity, -Infinity, -Infinity],
        screenMin: [Infinity, Infinity],
        screenMax: [-Infinity, -Infinity],
        depth: 0,
        faces: 0,
      };
      byBox.set(face.box, item);
    }
    for (const point of face.placed) {
      for (let axis = 0; axis < 3; axis += 1) {
        item.min[axis] = Math.min(item.min[axis], point[axis]);
        item.max[axis] = Math.max(item.max[axis], point[axis]);
      }
    }
    for (const point of face.points) {
      for (let axis = 0; axis < 2; axis += 1) {
        item.screenMin[axis] = Math.min(item.screenMin[axis], point[axis]);
        item.screenMax[axis] = Math.max(item.screenMax[axis], point[axis]);
      }
    }
    item.depth += face.depth;
    item.faces += 1;
  }
  const items = [...byBox.values()];
  for (const item of items) item.depth /= item.faces;

  // 1 — a ближе b, -1 — дальше, 0 — не понять по осям.
  const compare = (a: Bounds, b: Bounds) => {
    let best = 0;
    let bestWeight = 0.05;
    for (let axis = 0; axis < 3; axis += 1) {
      const weight = Math.abs(toViewer[axis]);
      if (weight <= bestWeight) continue;
      const eps = 0.5;
      if (a.min[axis] >= b.max[axis] - eps) {
        best = toViewer[axis] > 0 ? 1 : -1;
        bestWeight = weight;
      } else if (a.max[axis] <= b.min[axis] + eps) {
        best = toViewer[axis] > 0 ? -1 : 1;
        bestWeight = weight;
      }
    }
    return best;
  };

  // Ребро «far → near» для пар, которые накрывают друг друга на экране.
  const count = items.length;
  const after: number[][] = items.map(() => []);
  const incoming = new Array<number>(count).fill(0);
  for (let i = 0; i < count; i += 1) {
    const a = items[i];
    for (let j = i + 1; j < count; j += 1) {
      const b = items[j];
      if (
        a.screenMax[0] < b.screenMin[0] ||
        b.screenMax[0] < a.screenMin[0] ||
        a.screenMax[1] < b.screenMin[1] ||
        b.screenMax[1] < a.screenMin[1]
      ) {
        continue;
      }
      const order = compare(a, b) || Math.sign(a.depth - b.depth);
      if (order > 0) {
        after[j].push(i);
        incoming[i] += 1;
      } else if (order < 0) {
        after[i].push(j);
        incoming[j] += 1;
      }
    }
  }

  // Топологическая сортировка; из готовых первой берём самую дальнюю.
  // Если попался цикл, разрываем его самой дальней из оставшихся.
  const order = new Map<number, number>();
  const done = new Array<boolean>(count).fill(false);
  const byDepth = items
    .map((_, index) => index)
    .sort((left, right) => items[left].depth - items[right].depth);
  for (let placed = 0; placed < count; placed += 1) {
    let next = byDepth.find((index) => !done[index] && incoming[index] === 0);
    if (next === undefined) next = byDepth.find((index) => !done[index])!;
    done[next] = true;
    order.set(items[next].box, placed);
    for (const near of after[next]) incoming[near] -= 1;
  }
  return order;
}

export function BazisViewer({
  boxes,
  joints,
  highlightTone = null,
  toneColors,
  heightClassName = "h-[60vh] min-h-72",
  highlightBoxes,
  animationKey,
  defaultSelected = null,
  defaultExploded = false,
  bare = false,
  selectedIndex,
  onSelectChange,
  hiddenBoxes,
  doneBoxes,
  exploded,
  selectColor,
  canvasClassName = "bg-[#f6f4f0]",
  ghostBoxes,
  smooth = false,
}: {
  boxes: BazisViewerBox[];
  // Пары деталей, скреплённых одной фурнитурой: по ним строится порядок
  // сборки и подпись «крепится к».
  joints?: number[][];
  // Если задан, выделенные детали показываются с анимацией. Новое значение
  // запускает показ заново.
  animationKey?: number;
  // Номера деталей в boxes, которые нужно выделить: остальные бледнеют.
  // Так показываем, где в изделии стоит конкретная деталь.
  highlightBoxes?: number[];
  // Высота окна макета: в формах оно ниже, чем на отдельной странице.
  heightClassName?: string;
  // Цвет материала по его номеру (красный, зелёный, синий). Если цвета нет,
  // берём условный из палитры.
  toneColors?: Array<number[] | null>;
  // Номер материала, который нужно выделить: остальные детали бледнеют.
  highlightTone?: number | null;
  // Деталь, карточка которой открыта сразу (страница детали из QR-кода).
  defaultSelected?: number | null;
  // Открыть макет сразу разобранным.
  defaultExploded?: boolean;
  // Только окно макета: без ряда кнопок, своей карточки детали и подсказки.
  // Страница сборки рисует их сама (features/bazis/assembly).
  bare?: boolean;
  // Выбранная деталь задаётся снаружи (строка списка) и сообщается наружу
  // (нажатие на макете).
  selectedIndex?: number | null;
  onSelectChange?: (index: number | null) => void;
  // Детали, которые не рисуются (например, фасады).
  hiddenBoxes?: number[];
  // Уже поставленные детали: слегка зеленеют.
  doneBoxes?: number[];
  // Разобрать или собрать изделие кнопкой снаружи.
  exploded?: boolean;
  // Цвет выбранной детали (красный, зелёный, синий).
  selectColor?: number[];
  // Фон окна макета.
  canvasClassName?: string;
  // Детали-призраки: видны едва-едва, по ним не нажать (ещё не поставленные
  // в пошаговой сборке — чтобы видеть, во что всё превратится).
  ghostBoxes?: number[];
  // Плавные переходы камеры между деталями и шагами (см. SMOOTH_SHOW).
  smooth?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // Тёмный или светлый фон у макета: от этого зависит пятно света на полу.
  const stageDark = useRef<{ key: string; dark: boolean } | null>(null);
  const [view, setView] = useState<ViewState>(DEFAULT_VIEW);
  // Окно на весь экран (своим слоем: Fullscreen API нет в Safari на iPhone).
  const [expanded, setExpanded] = useState(false);
  const panning = useRef(false);
  const lastTap = useRef<{ at: number; x: number; y: number } | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const scene = useMemo(() => buildScene(boxes, joints), [boxes, joints]);
  const markedBoxes = useMemo(
    () => (highlightBoxes ? new Set(highlightBoxes) : null),
    [highlightBoxes],
  );
  // Сколько миллисекунд идёт показ; null — показа нет.
  const [elapsed, setElapsed] = useState<number | null>(null);
  const frameRef = useRef(0);
  // Камера наведена на выделенные детали; кнопки видов возвращают весь макет.
  const [focused, setFocused] = useState(true);
  // Сколько миллисекунд идёт «маяк» после показа; null — кольца нет.
  const [beacon, setBeacon] = useState<number | null>(null);
  const showing = animationKey !== undefined && (markedBoxes?.size ?? 0) > 0;
  // Насколько изделие разобрано: 0 — собрано, 1 — детали разнесены.
  const [explode, setExplode] = useState(defaultExploded ? 1 : 0);
  const explodeFrame = useRef(0);
  // Разобранный отдельно блок (ящик) и насколько он разобран.
  const [explodedBlock, setExplodedBlock] = useState<string | null>(null);
  const [blockAmount, setBlockAmount] = useState(0);
  const blockFrame = useRef(0);
  // Сколько миллисекунд идёт анимация сборки; null — не идёт.
  const [building, setBuilding] = useState<number | null>(null);
  const buildFrame = useRef(0);
  // Пошаговая сборка: сколько деталей уже поставлено (null — режим выключен)
  // и сколько миллисекунд летит на место последняя из них.
  const [step, setStep] = useState<number | null>(null);
  const [stepFlight, setStepFlight] = useState(PART_FLY_MS);
  const stepFrame = useRef(0);
  // Инерция поворота после отпускания.
  const spin = useRef({ yaw: 0, pitch: 0, at: 0 });
  const spinFrame = useRef(0);
  const buildTiming = useMemo(() => {
    const stepMs =
      scene.buildOrder.length > 1
        ? Math.min(
            PART_STEP_MS,
            (BUILD_MAX_MS - PART_FLY_MS) / (scene.buildOrder.length - 1),
          )
        : 0;
    const startAt = new Map<number, number>();

    scene.buildOrder.forEach((box, order) => startAt.set(box, order * stepMs));

    return {
      startAt,
      total: stepMs * Math.max(0, scene.buildOrder.length - 1) + PART_FLY_MS,
    };
  }, [scene]);
  // Деталь, на которую нажали, и деталь под мышью.
  // Деталь запоминаем вместе с её приметами: если список деталей
  // поменялся (строку удалили), под тем же номером уже другая деталь,
  // и карточка закрывается.
  const [selected, setSelectedPart] = useState<{
    index: number;
    signature: string;
  } | null>(() =>
    defaultSelected !== null && boxes[defaultSelected]
      ? {
          index: defaultSelected,
          signature: partSignature(boxes[defaultSelected]),
        }
      : null,
  );
  const [hovered, setHovered] = useState<number | null>(null);
  // Выбор задан снаружи (страница сборки): берём его, а не свой.
  const selectedBox =
    selectedIndex !== undefined
      ? selectedIndex !== null && boxes[selectedIndex]
        ? selectedIndex
        : null
      : selected !== null &&
          boxes[selected.index] &&
          partSignature(boxes[selected.index]) === selected.signature
        ? selected.index
        : null;
  const setSelected = (index: number | null) => {
    const next = index !== null && boxes[index] ? index : null;

    setSelectedPart(
      next !== null
        ? { index: next, signature: partSignature(boxes[next]) }
        : null,
    );
    onSelectChange?.(next);
  };
  const hiddenSet = useMemo(
    () => (hiddenBoxes?.length ? new Set(hiddenBoxes) : null),
    [hiddenBoxes],
  );
  const doneSet = useMemo(
    () => (doneBoxes?.length ? new Set(doneBoxes) : null),
    [doneBoxes],
  );
  const ghostSet = useMemo(
    () => (ghostBoxes?.length ? new Set(ghostBoxes) : null),
    [ghostBoxes],
  );
  // Тайминг текущего показа и откуда камера начинает переезд: середина
  // и приближение последнего нарисованного кадра.
  const showTiming = useRef<ShowTiming>(CLASSIC_SHOW);
  const lastCamera = useRef<{ center: number[]; zoom: number } | null>(null);
  const glideFrom = useRef<{ center: number[]; zoom: number } | null>(null);
  const shownOnce = useRef(false);
  // Грани, нарисованные в последний раз, в экранных точках: по ним ищем
  // деталь под пальцем. Последние в списке лежат сверху.
  const hitFaces = useRef<Array<{ box: number; points: number[][] }>>([]);
  const tapStart = useRef<{ x: number; y: number } | null>(null);
  // Куда и насколько приблизить камеру, чтобы выделенные детали были крупно,
  // но вокруг оставалась часть изделия и было понятно, где они стоят.
  const focusTarget = useMemo(() => {
    if (!showing || !highlightBoxes) {
      return null;
    }

    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];

    for (const box of highlightBoxes) {
      for (const corner of scene.boxCorners[box] ?? []) {
        for (let axis = 0; axis < 3; axis += 1) {
          const value =
            corner[axis] + scene.explodeOffsets[box][axis] * explode;

          min[axis] = Math.min(min[axis], value);
          max[axis] = Math.max(max[axis], value);
        }
      }
    }

    if (!Number.isFinite(min[0])) {
      return null;
    }

    const radius =
      Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2 || 1;

    return {
      center: min.map((value, axis) => (value + max[axis]) / 2),
      // В плавном режиме ближе не подлетаем: вокруг детали остаётся
      // изделие, видно, куда она встаёт.
      zoom: Math.min(
        smooth ? SMOOTH_MAX_ZOOM : FOCUS_MAX_ZOOM,
        Math.max(1, (scene.radius * (smooth ? 0.32 : 0.4)) / radius),
      ),
    };
  }, [explode, highlightBoxes, scene, showing, smooth]);

  function stopAnimation() {
    cancelAnimationFrame(frameRef.current);
    setElapsed(null);
  }

  function stopBuilding() {
    cancelAnimationFrame(buildFrame.current);
    setBuilding(null);
  }

  function stopSpin() {
    cancelAnimationFrame(spinFrame.current);
    spin.current = { yaw: 0, pitch: 0, at: 0 };
  }

  // Плавно разбирает или собирает изделие.
  function animateExplode(target: number) {
    stopBuilding();
    cancelAnimationFrame(explodeFrame.current);
    setStep(null);

    if (target > 0 && explodedBlock !== null) {
      animateBlock(null);
    }

    const from = explode;
    const duration = EXPLODE_MS * Math.abs(target - from);
    let start: number | null = null;
    const tick = (now: number) => {
      start ??= now;
      const progress = duration > 0 ? Math.min(1, (now - start) / duration) : 1;

      setExplode(mix(from, target, easeInOutCubic(progress)));

      if (progress < 1) {
        explodeFrame.current = requestAnimationFrame(tick);
      }
    };

    explodeFrame.current = requestAnimationFrame(tick);
  }

  // Кнопка «Разнести» снаружи окна (страница сборки).
  const explodeRef = useRef(animateExplode);
  const firstExploded = useRef(true);

  useEffect(() => {
    explodeRef.current = animateExplode;
  });

  useEffect(() => {
    if (exploded === undefined) {
      return;
    }

    if (firstExploded.current) {
      firstExploded.current = false;

      if (exploded === defaultExploded) {
        return;
      }
    }

    explodeRef.current(exploded ? 1 : 0);
  }, [exploded, defaultExploded]);

  // Разбирает один блок (ящик): его детали расходятся, остальное изделие
  // стоит собранным. null — собрать блок обратно.
  function animateBlock(block: string | null) {
    cancelAnimationFrame(blockFrame.current);
    stopBuilding();
    setStep(null);

    const from = blockAmount;
    const target = block === null ? 0 : 1;

    if (block !== null) {
      setExplodedBlock(block);
    }

    const duration = EXPLODE_MS * Math.abs(target - from);
    let start: number | null = null;
    const tick = (now: number) => {
      start ??= now;
      const progress = duration > 0 ? Math.min(1, (now - start) / duration) : 1;

      setBlockAmount(mix(from, target, easeInOutCubic(progress)));

      if (progress < 1) {
        blockFrame.current = requestAnimationFrame(tick);
      } else if (block === null) {
        setExplodedBlock(null);
      }
    };

    blockFrame.current = requestAnimationFrame(tick);
  }

  // Детали по одной прилетают на свои места в порядке сборки.
  function playBuild() {
    stopAnimation();
    cancelAnimationFrame(explodeFrame.current);
    cancelAnimationFrame(buildFrame.current);
    cancelAnimationFrame(blockFrame.current);
    setExplode(0);
    setBlockAmount(0);
    setExplodedBlock(null);
    setStep(null);
    setFocused(false);
    setSelected(null);

    let start: number | null = null;
    const tick = (now: number) => {
      start ??= now;
      const passed = now - start;

      if (passed >= buildTiming.total) {
        setBuilding(null);
        return;
      }

      setBuilding(passed);
      buildFrame.current = requestAnimationFrame(tick);
    };

    setBuilding(0);
    buildFrame.current = requestAnimationFrame(tick);
  }

  // Пошаговая сборка: показать первые count деталей, последняя прилетает
  // на место и остаётся выделенной с карточкой.
  function goToStep(count: number) {
    const total = scene.buildOrder.length;
    const next = Math.min(total, Math.max(1, count));

    stopAnimation();
    stopBuilding();
    cancelAnimationFrame(explodeFrame.current);
    cancelAnimationFrame(blockFrame.current);
    cancelAnimationFrame(stepFrame.current);
    setExplode(0);
    setBlockAmount(0);
    setExplodedBlock(null);
    setFocused(false);
    setStep(next);
    setSelected(scene.buildOrder[next - 1] ?? null);

    let start: number | null = null;
    const tick = (now: number) => {
      start ??= now;
      const passed = now - start;

      setStepFlight(Math.min(PART_FLY_MS, passed));

      if (passed < PART_FLY_MS) {
        stepFrame.current = requestAnimationFrame(tick);
      }
    };

    setStepFlight(0);
    stepFrame.current = requestAnimationFrame(tick);
  }

  function leaveSteps() {
    cancelAnimationFrame(stepFrame.current);
    setStep(null);
    setSelected(null);
  }

  // Всё как при открытии: собрано, общий вид, ничего не выбрано.
  function resetView() {
    stopAnimation();
    stopBuilding();
    stopSpin();
    cancelAnimationFrame(explodeFrame.current);
    cancelAnimationFrame(blockFrame.current);
    cancelAnimationFrame(stepFrame.current);
    setExplode(0);
    setBlockAmount(0);
    setExplodedBlock(null);
    setStep(null);
    setSelected(null);
    setFocused(false);
    setView(DEFAULT_VIEW);
  }

  // Поворот докручивается по инерции после отпускания.
  function startSpin() {
    const { yaw, pitch, at } = spin.current;

    // Палец остановился перед отпусканием: инерции нет.
    if (performance.now() - at > 80) {
      return;
    }

    let velocity = { yaw, pitch };
    const tick = () => {
      velocity = {
        yaw: velocity.yaw * SPIN_DECAY,
        pitch: velocity.pitch * SPIN_DECAY,
      };

      if (Math.hypot(velocity.yaw, velocity.pitch) < SPIN_STOP) {
        return;
      }

      setView((current) => ({
        ...current,
        yaw: current.yaw + velocity.yaw,
        pitch: Math.min(
          Math.PI / 2,
          Math.max(-Math.PI / 2, current.pitch + velocity.pitch),
        ),
      }));
      spinFrame.current = requestAnimationFrame(tick);
    };

    spinFrame.current = requestAnimationFrame(tick);
  }

  useEffect(
    () => () => {
      cancelAnimationFrame(explodeFrame.current);
      cancelAnimationFrame(buildFrame.current);
      cancelAnimationFrame(blockFrame.current);
      cancelAnimationFrame(stepFrame.current);
      cancelAnimationFrame(spinFrame.current);
    },
    [],
  );

  // Стрелки на клавиатуре листают шаги сборки.
  const stepRef = useRef(step);
  const goToStepRef = useRef(goToStep);

  useEffect(() => {
    stepRef.current = step;
    goToStepRef.current = goToStep;
  });

  useEffect(() => {
    if (step === null) {
      return;
    }

    const onKey = (event: KeyboardEvent) => {
      const current = stepRef.current;

      if (current === null || event.altKey || event.metaKey || event.ctrlKey) {
        return;
      }

      const target = event.target as HTMLElement | null;

      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) {
        return;
      }

      if (event.key === "ArrowRight" || event.key === "ArrowDown") {
        event.preventDefault();
        goToStepRef.current(current + 1);
      } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
        event.preventDefault();
        goToStepRef.current(current - 1);
      }
    };

    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
  }, [step]);

  function boxAt(clientX: number, clientY: number) {
    const rect = canvasRef.current?.getBoundingClientRect();

    if (!rect) {
      return null;
    }

    const x = clientX - rect.left;
    const y = clientY - rect.top;

    for (let index = hitFaces.current.length - 1; index >= 0; index -= 1) {
      const face = hitFaces.current[index];

      if (insidePolygon(x, y, face.points)) {
        return face.box;
      }
    }

    // Тонкие детали с торца на экране не шире линии: ищем грань, край
    // которой проходит рядом с точкой нажатия.
    let nearest: { box: number; distance: number } | null = null;

    for (const face of hitFaces.current) {
      const distance = distanceToPolygon(x, y, face.points);

      if (distance <= TAP_SLOP && (!nearest || distance < nearest.distance)) {
        nearest = { box: face.box, distance };
      }
    }

    return nearest?.box ?? null;
  }

  useEffect(() => {
    if (
      animationKey === undefined ||
      !markedBoxes ||
      markedBoxes.size === 0 ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    let start: number | null = null;
    // Первый показ (деталь из QR-кода) — с облётом; дальше в плавном режиме
    // камера просто переезжает, повороты сборщика сохраняются.
    const glide = smooth && shownOnce.current;
    const timing = glide ? SMOOTH_SHOW : CLASSIC_SHOW;
    shownOnce.current = true;
    const tick = (now: number) => {
      start ??= now;
      const passed = now - start;

      if (passed >= timing.total) {
        setElapsed(null);
        return;
      }

      setElapsed(passed);
      frameRef.current = requestAnimationFrame(tick);
    };

    frameRef.current = requestAnimationFrame((now) => {
      showTiming.current = timing;
      glideFrom.current = glide ? lastCamera.current : null;

      if (glide) {
        // Сдвиг рукой сбрасываем плавно вместе с переездом: без рывка.
        setView((current) => ({ ...current, panX: 0, panY: 0 }));
      } else {
        // Показ заканчивается в обычном общем виде.
        setView(DEFAULT_VIEW);
      }
      setFocused(true);
      tick(now);
    });

    return () => cancelAnimationFrame(frameRef.current);
    // smooth задаётся один раз при создании окна.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [animationKey, markedBoxes]);

  useEffect(() => {
    if (
      !showing ||
      !focused ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    let frame = 0;
    const start = performance.now() + showTiming.current.total;
    const waves = smooth ? SMOOTH_BEACON_WAVES : BEACON_WAVES;
    const tick = (now: number) => {
      const passed = now - start;

      if (passed >= BEACON_MS * waves) {
        setBeacon(null);
        return;
      }

      setBeacon(passed >= 0 ? passed : null);
      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      setBeacon(null);
    };
  }, [animationKey, focused, showing, smooth]);

  // Колесо мыши: свой обработчик с passive: false, иначе страница
  // прокручивается вместе с приближением. Приближаем к точке под курсором.
  const stopForWheel = useRef(() => {});
  useEffect(() => {
    stopForWheel.current = () => {
      stopAnimation();
      stopSpin();
    };
  });
  useEffect(() => {
    const canvas = canvasRef.current;

    if (!canvas) {
      return;
    }

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      stopForWheel.current();
      const rect = canvas.getBoundingClientRect();
      // Тачпад присылает мелкие шаги: масштаб плавно по величине прокрутки.
      const factor = Math.exp(
        -Math.max(-120, Math.min(120, event.deltaY)) / 600,
      );

      setView((current) =>
        zoomAround(
          current,
          factor,
          event.clientX - rect.left - rect.width / 2,
          event.clientY - rect.top - rect.height / 2,
        ),
      );
    };

    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, []);

  // Во весь экран: Esc сворачивает, страница под окном не прокручивается.
  useEffect(() => {
    if (!expanded) {
      return;
    }

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setExpanded(false);
      }
    };
    const overflow = document.body.style.overflow;

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);

    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [expanded]);

  useEffect(() => {
    const canvas = canvasRef.current;

    if (!canvas) {
      return;
    }

    const observer = new ResizeObserver(() => {
      setSize({ width: canvas.clientWidth, height: canvas.clientHeight });
    });

    observer.observe(canvas);

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");

    if (!canvas || !context || size.width === 0) {
      return;
    }

    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(size.width * ratio);
    canvas.height = Math.round(size.height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, size.width, size.height);

    // Первые мгновения показа камера подлетает к изделию сбоку и сверху.
    const timing = showTiming.current;
    const intro =
      elapsed !== null && elapsed < timing.intro
        ? easeOutCubic(elapsed / timing.intro)
        : 1;
    // Камера наезжает на деталь во время первого «вдоха».
    const focusRaw =
      focusTarget && focused
        ? elapsed === null
          ? 1
          : Math.min(1, Math.max(0, (elapsed - timing.intro) / timing.focus))
        : 0;
    const from = elapsed !== null ? glideFrom.current : null;
    const focus = from ? easeInOutCubic(focusRaw) : easeOutCubic(focusRaw);
    // Разобранный блок показываем отдельно: камера переезжает к нему,
    // остальное изделие растворяется.
    const blockView =
      explodedBlock !== null ? scene.blockViews.get(explodedBlock) : undefined;
    const isolate = blockView ? blockAmount : 0;
    const startCenter = from?.center ?? scene.center;
    const startZoom = from?.zoom ?? 1;
    const baseCenter = focusTarget
      ? startCenter.map((value, axis) =>
          mix(value, focusTarget.center[axis], focus),
        )
      : from && focused
        ? startCenter.map((value, axis) =>
            mix(value, scene.center[axis], focus),
          )
        : scene.center;
    const center = blockView
      ? baseCenter.map((value, axis) =>
          mix(value, blockView.center[axis], isolate),
        )
      : baseCenter;
    const shown = {
      yaw: mix(view.yaw - 1.2, view.yaw, intro),
      pitch: mix(0.75, view.pitch, intro),
      zoom:
        mix(0.6, view.zoom, intro) *
        (focusTarget ? mix(startZoom, focusTarget.zoom, focus) : 1),
    };
    lastCamera.current = {
      center: baseCenter,
      zoom: focusTarget ? mix(startZoom, focusTarget.zoom, focus) : 1,
    };
    // Деталь дважды плавно увеличивается и возвращается к своему размеру,
    // оставаясь на своём месте в изделии.
    const pulse =
      elapsed !== null && elapsed >= timing.intro
        ? Math.sin(
            (((elapsed - timing.intro) % timing.pulse) / timing.pulse) *
              Math.PI,
          ) ** 2
        : 0;
    const grow = 1 + timing.grow * pulse;
    // Мигание цветом во время показа (в плавном режиме не мигаем).
    const flash =
      elapsed !== null && timing.flash
        ? 0.5 + 0.5 * Math.sin((elapsed / 330) * Math.PI)
        : 0;
    const markColor = MARK_COLOR.map((value, index) =>
      mix(value, FLASH_COLOR[index], flash),
    );
    const cosYaw = Math.cos(shown.yaw);
    const sinYaw = Math.sin(shown.yaw);
    const cosPitch = Math.cos(shown.pitch);
    const sinPitch = Math.sin(shown.pitch);
    // Поворот вокруг вертикали (Y), затем наклон вокруг горизонтали (X).
    const rotate = (point: number[]) => {
      const x = point[0] * cosYaw + point[2] * sinYaw;
      const z = -point[0] * sinYaw + point[2] * cosYaw;

      return [
        x,
        point[1] * cosPitch - z * sinPitch,
        point[1] * sinPitch + z * cosPitch,
      ];
    };
    // Открытый блок не прячем под карточку детали: на широком экране она
    // лежит поверх правого края окна.
    const cardWidth =
      selectedBox !== null && size.width >= 600 ? CARD_WIDTH * isolate : 0;
    const width = size.width - cardWidth;
    // Разобранное изделие занимает больше места: отдаляем камеру, а блок,
    // показанный отдельно, наоборот, приближаем.
    const scale =
      (Math.min(width, size.height) /
        mix(
          mix(scene.radius, scene.explodedRadius, explode) * 2.05,
          (blockView?.radius ?? scene.radius) * 1.8,
          isolate,
        )) *
      shown.zoom;
    const toScreen = (point: number[]) => [
      width / 2 + view.panX + point[0] * scale,
      size.height / 2 + view.panY - point[1] * scale,
    ];
    const light = [0.35, 0.55, 0.76];
    const stepOrder = new Map<number, number>();

    if (step !== null) {
      scene.buildOrder.forEach((box, order) => stepOrder.set(box, order));
    }

    // Сдвиг каждой детали: разборка, разборка блока или полёт на место при
    // сборке. appear — насколько деталь уже видна (0 — ещё не вылетела).
    const placement = scene.boxCenters.map((_, box) => {
      const exploded = scene.explodeOffsets[box];
      const flyIn = (progress: number) => {
        const flight = 1 - easeOutCubic(progress);

        return {
          offset: exploded.map(
            (value, axis) =>
              (value * 1.2 + (axis === 1 ? scene.radius * 0.35 : 0)) * flight,
          ),
          appear: progress,
        };
      };

      if (building !== null) {
        return flyIn(
          Math.min(
            1,
            Math.max(
              0,
              (building - (buildTiming.startAt.get(box) ?? 0)) / PART_FLY_MS,
            ),
          ),
        );
      }

      if (step !== null) {
        const order = stepOrder.get(box) ?? 0;

        if (order >= step) return { offset: [0, 0, 0], appear: 0 };
        if (order === step - 1) return flyIn(stepFlight / PART_FLY_MS);

        return { offset: [0, 0, 0], appear: 1 };
      }

      const inBlock =
        explodedBlock !== null && blockKey(boxes[box]) === explodedBlock
          ? blockAmount
          : 0;

      // Детали открытого блока собираются у своего блока, даже если всё
      // изделие было разнесено.
      return {
        offset: exploded.map(
          (value, axis) =>
            value * explode * (1 - inBlock) +
            scene.blockOffsets[box][axis] * inBlock,
        ),
        appear: 1,
      };
    });
    const drawn = scene.faces
      .map((face) => {
        const normal = rotate(face.normal);
        const { offset, appear } = placement[face.box];

        // Грань смотрит от зрителя, деталь ещё не вылетела или скрыта
        // (фасады): не рисуем.
        if (normal[2] <= 0.001 || appear <= 0 || hiddenSet?.has(face.box)) {
          return null;
        }

        const marked =
          (markedBoxes?.has(face.box) ?? false) || face.box === selectedBox;
        const factor = markedBoxes?.has(face.box) ? grow : 1;
        const placed = face.points.map((point) =>
          point.map(
            (value, axis) =>
              face.pivot[axis] +
              (value - face.pivot[axis]) * factor +
              offset[axis] -
              center[axis],
          ),
        );
        const points = placed.map(rotate);
        const holes = face.holes?.map((loop) =>
          loop
            .map((point) =>
              point.map(
                (value, axis) =>
                  face.pivot[axis] +
                  (value - face.pivot[axis]) * factor +
                  offset[axis] -
                  center[axis],
              ),
            )
            .map(rotate),
        );
        const depth =
          points.reduce((sum, point) => sum + point[2], 0) / points.length;
        // Разница между освещённой и боковой гранью заметная: изделие
        // читается как объём даже в одном цвете.
        const shade =
          0.42 +
          0.62 *
            Math.max(
              0,
              normal[0] * light[0] +
                normal[1] * light[1] +
                normal[2] * light[2],
            );

        return {
          points,
          holes,
          placed,
          depth,
          shade,
          tone: face.tone,
          box: face.box,
          marked,
          appear,
        };
      })
      .filter((face) => face !== null);
    // Направление на зрителя в координатах модели: чем больше проекция
    // точки на него, тем ближе точка.
    const toViewer = [-sinYaw * cosPitch, sinPitch, cosYaw * cosPitch];
    const boxOrder = paintOrder(drawn, toViewer);
    // Выделенные детали рисуем последними, чтобы их было видно сквозь
    // остальные.
    drawn.sort(
      (left, right) =>
        Number(left.marked) - Number(right.marked) ||
        (boxOrder.get(left.box) ?? 0) - (boxOrder.get(right.box) ?? 0) ||
        left.depth - right.depth,
    );

    // Мягкая тень на полу под изделием: без неё макет «висит» в воздухе.
    // Когда изделие разнесено или блок показан отдельно, тень уходит.
    const shadowAmount = (1 - explode) * (1 - isolate);

    if (shadowAmount > 0.02 && drawn.length > 0) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;

      for (const face of drawn) {
        if (face.appear < 1 || ghostSet?.has(face.box)) continue;
        for (const point of face.placed) {
          minX = Math.min(minX, point[0]);
          maxX = Math.max(maxX, point[0]);
          minY = Math.min(minY, point[1]);
          minZ = Math.min(minZ, point[2]);
          maxZ = Math.max(maxZ, point[2]);
        }
      }

      if (minX < maxX && minZ < maxZ) {
        // Пятно света на полу: на тёмном фоне — тёплый отсвет, на светлом —
        // лёгкое затемнение. На нём видна тень, и у макета появляется пол.
        if (stageDark.current?.key !== canvasClassName) {
          const channels = getComputedStyle(canvas)
            .backgroundColor.match(/[\d.]+/g)
            ?.map(Number) ?? [246, 244, 240];

          stageDark.current = {
            key: canvasClassName,
            dark:
              channels[0] * 0.299 + channels[1] * 0.587 + channels[2] * 0.114 <
              110,
          };
        }

        const middle = toScreen(
          rotate([(minX + maxX) / 2, minY, (minZ + maxZ) / 2]),
        );
        const reach = Math.hypot(maxX - minX, maxZ - minZ) * 0.95 * scale + 40;
        const squash = Math.max(0.2, Math.abs(sinPitch));
        const pool = context.createRadialGradient(0, 0, 0, 0, 0, reach);
        const poolColor = stageDark.current.dark
          ? "255, 232, 204"
          : "70, 52, 34";
        const poolAlpha = (stageDark.current.dark ? 0.16 : 0.09) * shadowAmount;

        pool.addColorStop(0, `rgba(${poolColor}, ${poolAlpha})`);
        pool.addColorStop(0.55, `rgba(${poolColor}, ${poolAlpha * 0.55})`);
        pool.addColorStop(1, `rgba(${poolColor}, 0)`);
        context.save();
        context.translate(middle[0], middle[1]);
        context.scale(1, squash);
        context.fillStyle = pool;
        context.beginPath();
        context.arc(0, 0, reach, 0, Math.PI * 2);
        context.fill();
        context.restore();

        const pad = scene.radius * 0.03;
        const corners = [
          [minX - pad, minY, minZ - pad],
          [maxX + pad, minY, minZ - pad],
          [maxX + pad, minY, maxZ + pad],
          [minX - pad, minY, maxZ + pad],
        ].map((corner) => toScreen(rotate(corner)));
        // Сам контур рисуется далеко за холстом, на холст попадает только
        // его размытая тень: так работает во всех браузерах.
        const away = 20000;

        context.save();
        context.shadowColor = `rgba(12, 8, 4, ${0.5 * shadowAmount})`;
        context.shadowBlur = Math.max(10, scale * scene.radius * 0.09) * ratio;
        context.shadowOffsetX = away * ratio;
        context.fillStyle = "#000";
        context.beginPath();
        corners.forEach(([x, y], index) => {
          if (index === 0) context.moveTo(x - away, y);
          else context.lineTo(x - away, y);
        });
        context.closePath();
        context.fill();
        context.restore();
      }
    }

    const grain = context.createPattern(grainCanvas(), "repeat");

    context.lineJoin = "round";
    context.lineWidth = 0.6;
    context.strokeStyle = "rgba(60, 48, 38, 0.55)";

    // Границы выделенных деталей на экране: вокруг них рисуем кольцо,
    // а под выбранной подписываем размеры.
    const markedBounds = new Map<number, number[]>();
    const hits: Array<{ box: number; points: number[][] }> = [];
    // В пошаговой сборке остальные детали не бледнеют: нужно видеть, куда
    // встаёт новая.
    const dimOthers = step === null && selectedBox !== null;

    for (const face of drawn) {
      const isSelected = face.box === selectedBox;
      // Разобранный блок виден целиком, остальное изделие бледнеет.
      const inOpenBlock =
        explodedBlock !== null &&
        blockAmount > 0 &&
        blockKey(boxes[face.box]) === explodedBlock;
      const isMarked = face.marked && !isSelected;
      const ghost =
        ghostSet?.has(face.box) === true && !isSelected && !isMarked;
      // Пошаговая сборка снаружи: поставленные детали в своём цвете,
      // будущие — призраками, новая выделена.
      const stepView = ghostBoxes !== undefined;
      const selecting =
        !stepView && (markedBoxes !== null || highlightTone !== null);
      const muted =
        isSelected || stepView
          ? false
          : markedBoxes
            ? !isMarked
            : (dimOthers && !inOpenBlock) ||
              (highlightTone !== null && face.tone !== highlightTone);
      const base = isSelected
        ? (selectColor ?? SELECT_COLOR)
        : muted
          ? [226, 224, 220]
          : isMarked
            ? markColor
            : selecting
              ? MARK_COLOR
              : doneSet?.has(face.box)
                ? (
                    toneColors?.[face.tone] ??
                    palette[face.tone % palette.length]
                  ).map((value, index) => mix(value, DONE_COLOR[index], 0.45))
                : (toneColors?.[face.tone] ??
                  palette[face.tone % palette.length]);
      // Деталь под мышью чуть светлее.
      const color =
        face.box === hovered && !isSelected
          ? base.map((value) => mix(value, 255, 0.25))
          : base;

      // Чужие для открытого блока детали почти исчезают.
      const outside = isolate > 0 && !inOpenBlock && !isSelected;

      context.globalAlpha =
        (ghost
          ? 0.11
          : muted
            ? markedBoxes
              ? 0.22
              : dimOthers
                ? 0.35
                : 0.45
            : 1) *
        Math.min(1, face.appear * 2.5) *
        (outside ? 1 - isolate * 0.94 : 1);
      // У выделенной детали контур темнее и толще.
      context.lineWidth = face.marked ? 1.4 : 0.6;
      context.strokeStyle = isSelected
        ? "rgba(20, 52, 82, 0.95)"
        : face.marked
          ? "rgba(110, 38, 18, 0.9)"
          : "rgba(60, 48, 38, 0.55)";

      const screen = face.points.map(toScreen);

      if (ghost) {
        context.lineWidth = 0.6;
        context.strokeStyle = "rgba(236, 222, 200, 0.9)";
      }

      // По растворившимся деталям и призракам не попадаем.
      if (!(outside && isolate > 0.5) && !ghost) {
        hits.push({ box: face.box, points: screen });
      }
      context.beginPath();
      screen.forEach(([x, y], index) => {
        if (index === 0) {
          context.moveTo(x, y);
        } else {
          context.lineTo(x, y);
        }
      });
      context.closePath();
      for (const loop of face.holes ?? []) {
        loop.map(toScreen).forEach(([x, y], index) => {
          if (index === 0) {
            context.moveTo(x, y);
          } else {
            context.lineTo(x, y);
          }
        });
        context.closePath();
      }
      // Грань чуть светлее с одного угла и темнее с другого: плоскости
      // читаются как объём, а не как заливка.
      const tint = (amount: number) =>
        `rgb(${color
          .map((value) =>
            Math.round(Math.min(255, value * face.shade * amount)),
          )
          .join(",")})`;

      if (screen.length === 4) {
        const sheen = context.createLinearGradient(
          screen[0][0],
          screen[0][1],
          screen[2][0],
          screen[2][1],
        );

        sheen.addColorStop(0, tint(1.05));
        sheen.addColorStop(1, tint(0.93));
        context.fillStyle = sheen;
      } else {
        context.fillStyle = tint(1);
      }
      context.fill(face.holes ? "evenodd" : "nonzero");

      // Рисунок дерева на детали в своём цвете: вдоль длинной стороны.
      const natural =
        !isSelected && !muted && !isMarked && !selecting && !ghost;
      const wood = natural ? grainStrength(boxes[face.box]?.info?.material) : 0;

      if (grain && wood > 0 && screen.length === 4) {
        const side = (from: number, to: number) =>
          Math.hypot(
            face.placed[to][0] - face.placed[from][0],
            face.placed[to][1] - face.placed[from][1],
            face.placed[to][2] - face.placed[from][2],
          );
        const lengthU = side(0, 1);
        const lengthV = side(0, 3);

        // Мелкие грани (торцы на отдалении) оставляем гладкими.
        if (
          lengthU > 0 &&
          lengthV > 0 &&
          lengthU * lengthV * scale * scale > 260
        ) {
          const alpha = context.globalAlpha;

          context.save();
          context.clip(face.holes ? "evenodd" : "nonzero");
          // Дальше координаты — миллиметры детали от угла грани.
          context.transform(
            (screen[1][0] - screen[0][0]) / lengthU,
            (screen[1][1] - screen[0][1]) / lengthU,
            (screen[3][0] - screen[0][0]) / lengthV,
            (screen[3][1] - screen[0][1]) / lengthV,
            screen[0][0],
            screen[0][1],
          );
          if (lengthV > lengthU) context.transform(0, 1, 1, 0, 0, 0);
          context.scale(GRAIN_LENGTH / GRAIN_TILE, GRAIN_WIDTH / GRAIN_TILE);
          // У каждой детали свой кусок рисунка.
          const shiftX = (face.box * 97) % GRAIN_TILE;
          const shiftY = (face.box * 53) % GRAIN_TILE;

          context.translate(-shiftX, -shiftY);
          // Грань, на которую смотрим вскользь, сжата на экране: рисунок
          // там слипается в рябь, поэтому делаем его слабее.
          const facing = Math.min(
            1,
            (Math.abs(
              (screen[1][0] - screen[0][0]) * (screen[3][1] - screen[0][1]) -
                (screen[1][1] - screen[0][1]) * (screen[3][0] - screen[0][0]),
            ) /
              (lengthU * lengthV * scale * scale)) *
              1.3,
          );

          context.globalAlpha = alpha * wood * 0.7 * facing * facing;
          context.fillStyle = grain;
          context.fillRect(
            shiftX,
            shiftY,
            (Math.max(lengthU, lengthV) / GRAIN_LENGTH) * GRAIN_TILE,
            (Math.min(lengthU, lengthV) / GRAIN_WIDTH) * GRAIN_TILE,
          );
          context.restore();
        }
      }
      context.stroke();

      if (face.marked) {
        const bounds = markedBounds.get(face.box) ?? [
          Infinity,
          Infinity,
          -Infinity,
          -Infinity,
        ];

        for (const [x, y] of screen) {
          bounds[0] = Math.min(bounds[0], x);
          bounds[1] = Math.min(bounds[1], y);
          bounds[2] = Math.max(bounds[2], x);
          bounds[3] = Math.max(bounds[3], y);
        }

        markedBounds.set(face.box, bounds);
      }
    }
    context.globalAlpha = 1;
    hitFaces.current = hits;

    // Отверстия присадки на выбранной детали: кружок в месте сверления
    // и штрих вглубь по направлению отверстия.
    const selectedInfo = selectedBox !== null ? boxes[selectedBox] : null;

    if (
      selectedInfo?.info?.drillHoles &&
      selectedBox !== null &&
      placement[selectedBox].appear > 0
    ) {
      const { offset } = placement[selectedBox];
      const project = (local: number[]) =>
        toScreen(
          rotate(
            toWorld(selectedInfo.matrix, local[0], local[1], local[2]).map(
              (value, axis) => value + offset[axis] - center[axis],
            ),
          ),
        );

      context.fillStyle = HOLE_COLOR;
      context.strokeStyle = HOLE_COLOR;
      context.lineWidth = 1.5;

      for (const hole of selectedInfo.info.drillHoles) {
        const start = project([hole.x, hole.y, hole.z]);
        const end = project([
          hole.x + hole.dx * hole.depth,
          hole.y + hole.dy * hole.depth,
          hole.z + hole.dz * hole.depth,
        ]);
        const direction = toWorldDirection(
          selectedInfo.matrix,
          hole.dx,
          hole.dy,
          hole.dz,
        );
        // Отверстие смотрит от зрителя: оно на обратной стороне детали.
        const towardViewer = rotate(direction)[2] < 0;

        context.globalAlpha = towardViewer ? 0.95 : 0.3;
        context.beginPath();
        context.moveTo(start[0], start[1]);
        context.lineTo(end[0], end[1]);
        context.stroke();
        context.beginPath();
        context.arc(
          start[0],
          start[1],
          Math.max(2.2, (hole.diameter / 2) * scale),
          0,
          Math.PI * 2,
        );
        context.fill();
      }

      context.globalAlpha = 1;
    }

    // Размеры выбранной детали под ней на макете.
    const selectedBounds =
      selectedBox !== null ? markedBounds.get(selectedBox) : undefined;

    if (selectedBounds && selectedInfo) {
      const info = selectedInfo.info;
      const label = info
        ? `${numberFormatter.format(info.length)} × ${numberFormatter.format(info.width)} × ${numberFormatter.format(info.thickness)} мм`
        : `${numberFormatter.format(selectedInfo.sizeX)} × ${numberFormatter.format(selectedInfo.sizeY)} × ${numberFormatter.format(selectedInfo.thickness)} мм`;

      context.font =
        "600 12px ui-sans-serif, system-ui, -apple-system, sans-serif";
      context.textBaseline = "middle";
      context.textAlign = "center";

      const width = context.measureText(label).width + 14;
      const x = Math.min(
        size.width - width / 2 - 4,
        Math.max(width / 2 + 4, (selectedBounds[0] + selectedBounds[2]) / 2),
      );
      const y = Math.min(size.height - 14, selectedBounds[3] + 14);

      context.fillStyle = "rgba(255, 255, 255, 0.92)";
      context.fillRect(x - width / 2, y - 10, width, 20);
      context.strokeStyle = "rgba(20, 52, 82, 0.6)";
      context.lineWidth = 1;
      context.strokeRect(x - width / 2, y - 10, width, 20);
      context.fillStyle = "rgb(20, 52, 82)";
      context.fillText(label, x, y);
    }

    if (beacon !== null && elapsed === null) {
      const wave = (beacon % BEACON_MS) / BEACON_MS;
      // Соседние детали обводим одним кольцом, чтобы кольца не путались.
      const circles = [...markedBounds.entries()]
        .filter(([box]) => box !== selectedBox || markedBoxes?.has(box))
        .map(([, [minX, minY, maxX, maxY]]) => ({
          x: (minX + maxX) / 2,
          y: (minY + maxY) / 2,
          r: Math.max(14, Math.hypot(maxX - minX, maxY - minY) / 2 + 8),
        }));

      for (let merged = true; merged; ) {
        merged = false;

        for (let i = 0; i < circles.length && !merged; i += 1) {
          for (let j = i + 1; j < circles.length && !merged; j += 1) {
            const a = circles[i];
            const b = circles[j];
            const distance = Math.hypot(a.x - b.x, a.y - b.y);

            if (distance < a.r + b.r) {
              const r = Math.max(a.r, b.r, (distance + a.r + b.r) / 2);
              const shift = distance > 0 ? (r - a.r) / distance : 0;

              circles[i] = {
                x: a.x + (b.x - a.x) * shift,
                y: a.y + (b.y - a.y) * shift,
                r,
              };
              circles.splice(j, 1);
              merged = true;
            }
          }
        }
      }

      context.lineWidth = 2.5;
      context.strokeStyle = `rgba(232, 104, 40, ${0.75 * (1 - wave)})`;

      for (const { x, y, r } of circles) {
        context.beginPath();
        context.arc(x, y, r + wave * 36, 0, Math.PI * 2);
        context.stroke();
      }
    }
  }, [
    beacon,
    blockAmount,
    boxes,
    building,
    buildTiming,
    elapsed,
    explode,
    explodedBlock,
    focusTarget,
    focused,
    hiddenSet,
    doneSet,
    ghostSet,
    ghostBoxes,
    selectColor,
    highlightTone,
    hovered,
    markedBoxes,
    scene,
    selectedBox,
    size,
    step,
    stepFlight,
    toneColors,
    canvasClassName,
    view,
  ]);

  const info = selectedBox !== null ? boxes[selectedBox]?.info : undefined;
  const sameCount = useMemo(() => {
    if (!info) return 0;

    const key = (part: BazisPartInfo) =>
      [part.name, part.material, part.length, part.width, part.thickness].join(
        "|",
      );
    const own = key(info);

    return boxes.filter((box) => box.info && key(box.info) === own).length;
  }, [boxes, info]);
  // Где деталь стоит в изделии: ближний к началу координат угол,
  // считая от угла всего изделия.
  const placeAt =
    selectedBox !== null
      ? [0, 1, 2].map((axis) =>
          Math.round(
            Math.min(
              ...(scene.boxCorners[selectedBox] ?? []).map(
                (corner) => corner[axis],
              ),
            ) - scene.min[axis],
          ),
        )
      : null;
  // К каким деталям крепится выбранная (по общему крепежу).
  const attachedTo =
    selectedBox !== null
      ? [...scene.neighbors[selectedBox]]
          .filter(
            (other) =>
              step === null ||
              scene.buildOrder.indexOf(other) <
                scene.buildOrder.indexOf(selectedBox),
          )
          .map((other) => boxes[other]?.info?.name || `деталь ${other + 1}`)
      : [];
  const attachedLabel =
    attachedTo.length > 0
      ? [...new Set(attachedTo)]
          .map((name) => {
            const count = attachedTo.filter((item) => item === name).length;

            return count > 1 ? `${name} ×${count}` : name;
          })
          .join(", ")
      : "";
  const holesLabel = info?.drillHoles?.length
    ? (() => {
        const face = info.drillHoles.filter((hole) => hole.kind === "face");
        const edge = info.drillHoles.filter((hole) => hole.kind === "edge");

        return [
          face.length > 0 ? `в пласть ${face.length}` : "",
          edge.length > 0 ? `в торец ${edge.length}` : "",
        ]
          .filter(Boolean)
          .join(", ");
      })()
    : info?.holes
      ? `${info.holes} отв.`
      : "";
  const facts: Array<[string, string]> = info
    ? [
        [
          "Размер",
          `${numberFormatter.format(info.length)} × ${numberFormatter.format(info.width)} × ${numberFormatter.format(info.thickness)} мм`,
        ],
        ["Материал", info.material || "не указан"],
        ...(info.edges !== undefined
          ? ([
              [
                "Кромка, сторон",
                info.edgeMaterial && info.edges !== "нет"
                  ? `${info.edges} (${info.edgeMaterial})`
                  : info.edges,
              ],
            ] as Array<[string, string]>)
          : []),
        ...(info.position
          ? ([["Позиция в проекте", `№ ${info.position}`]] as Array<
              [string, string]
            >)
          : []),
        ...(info.block
          ? ([["Входит в", info.block]] as Array<[string, string]>)
          : []),
        ...(placeAt
          ? ([
              [
                "Положение в изделии",
                `X ${placeAt[0]} · Y ${placeAt[1]} · Z ${placeAt[2]} мм`,
              ],
            ] as Array<[string, string]>)
          : []),
        ...(attachedLabel
          ? ([
              [step !== null ? "Крепится к" : "Скреплена с", attachedLabel],
            ] as Array<[string, string]>)
          : []),
        ...(holesLabel
          ? ([["Присадка", holesLabel]] as Array<[string, string]>)
          : []),
        ...(info.textured
          ? ([["Текстура", "по длине, не поворачивать"]] as Array<
              [string, string]
            >)
          : []),
        ...(info.complexContour
          ? ([["Контур", "фигурный (вырезы или скругления)"]] as Array<
              [string, string]
            >)
          : []),
        ...(sameCount > 1
          ? ([["Таких в проекте", `${sameCount} шт.`]] as Array<
              [string, string]
            >)
          : []),
      ]
    : [];
  const selectedBlock =
    selectedBox !== null && scene.innerBlocks.has(blockKey(boxes[selectedBox]))
      ? blockKey(boxes[selectedBox])
      : null;
  const selectedBlockLabel =
    selectedBlock !== null ? scene.blockLabels.get(selectedBlock) : null;
  const stepTotal = scene.buildOrder.length;
  const openBlockCount =
    explodedBlock !== null
      ? boxes.filter((box) => blockKey(box) === explodedBlock).length
      : 0;
  const buttonClassName =
    "border border-[color:var(--line)] bg-[var(--surface-strong)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] transition hover:border-[color:var(--line-strong)] disabled:cursor-default disabled:opacity-40 disabled:hover:border-[color:var(--line)]";

  // Кнопки масштаба поверх окна макета.
  const zoomBy = (factor: number) => {
    stopAnimation();
    stopSpin();
    setView((current) => zoomAround(current, factor, 0, 0));
  };
  const overlayButtonClassName =
    "flex size-10 items-center justify-center rounded-full border border-[color:var(--line)] bg-[var(--surface-strong)]/95 text-[var(--foreground)] shadow-sm transition hover:border-[color:var(--line-strong)] sm:size-9";
  const canvasCenter = () => {
    const rect = canvasRef.current?.getBoundingClientRect();
    return rect
      ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
      : { x: 0, y: 0 };
  };

  return (
    <div
      className={
        expanded
          ? "fixed inset-0 z-[85] flex flex-col gap-2 bg-[var(--surface-strong)] p-2 sm:p-4"
          : "grid gap-2"
      }
    >
      {/* На телефоне кнопки в одну строку с прокруткой, а не в 3–4 ряда. */}
      {bare ? null : (
        <div className="-mx-1 flex [scrollbar-width:none] items-center gap-2 overflow-x-auto px-1 pb-0.5 whitespace-nowrap sm:flex-wrap sm:overflow-visible">
          {views.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                stopAnimation();
                stopSpin();
                setFocused(false);
                setView({ ...DEFAULT_VIEW, yaw: item.yaw, pitch: item.pitch });
              }}
              className={buttonClassName}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => animateExplode(explode > 0.5 ? 0 : 1)}
            className={buttonClassName}
          >
            {explode > 0.5 ? "Собрать" : "Разобрать"}
          </button>
          <button
            type="button"
            onClick={() => (building !== null ? stopBuilding() : playBuild())}
            className={buttonClassName}
          >
            {building !== null ? "Остановить сборку" : "▶ Анимация сборки"}
          </button>
          <button
            type="button"
            onClick={() => (step === null ? goToStep(1) : leaveSteps())}
            aria-pressed={step !== null}
            className={`${buttonClassName} ${step !== null ? "border-[color:var(--line-strong)] bg-[#171714] text-white hover:bg-[#2b2b27]" : ""}`}
          >
            {step === null ? "Сборка по шагам" : "Выйти из сборки по шагам"}
          </button>
          <label className="flex min-w-44 shrink-0 items-center gap-2 text-xs text-[var(--muted)] sm:max-w-72 sm:min-w-48 sm:flex-1 sm:shrink">
            <span className="whitespace-nowrap">Разнести детали</span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(explode * 100)}
              onChange={(event) => {
                stopBuilding();
                cancelAnimationFrame(explodeFrame.current);
                setStep(null);
                setExplode(Number(event.target.value) / 100);
              }}
              className="w-full accent-[#a94730]"
            />
          </label>
        </div>
      )}
      {step !== null && !bare ? (
        <div className="flex flex-wrap items-center gap-2 border border-[color:var(--line-strong)] bg-[var(--surface-strong)] px-3 py-2 text-sm text-[var(--foreground)]">
          <button
            type="button"
            onClick={() => goToStep(step - 1)}
            disabled={step <= 1}
            aria-label="Предыдущий шаг"
            className={buttonClassName}
          >
            ◀
          </button>
          <button
            type="button"
            onClick={() => goToStep(step + 1)}
            disabled={step >= stepTotal}
            aria-label="Следующий шаг"
            className={buttonClassName}
          >
            ▶
          </button>
          <p className="min-w-0 flex-1">
            <span className="font-semibold">
              Шаг {step} из {stepTotal}:
            </span>{" "}
            {info?.name || `деталь ${(scene.buildOrder[step - 1] ?? 0) + 1}`}
            {attachedLabel ? (
              <span className="text-[var(--muted)]">
                {" "}
                · крепится к: {attachedLabel}
              </span>
            ) : null}
            {step >= stepTotal ? (
              <span className="text-[var(--muted)]"> · изделие собрано</span>
            ) : null}
          </p>
          <span className="hidden text-xs text-[var(--muted)] sm:inline">
            Стрелки ← → на клавиатуре листают шаги
          </span>
        </div>
      ) : null}
      {explodedBlock !== null && step === null && !bare ? (
        <div className="flex flex-wrap items-center gap-2 border border-[color:var(--line-strong)] bg-[var(--surface-strong)] px-3 py-2 text-sm text-[var(--foreground)]">
          <p className="min-w-0 flex-1">
            <span className="font-semibold">
              Блок «{scene.blockLabels.get(explodedBlock)}»
            </span>
            <span className="text-[var(--muted)]">
              {" "}
              · {openBlockCount} {pluralParts(openBlockCount)} · нажмите на
              деталь, чтобы увидеть её размеры
            </span>
          </p>
          <button
            type="button"
            onClick={() => animateBlock(null)}
            className={buttonClassName}
          >
            Вернуться к изделию
          </button>
        </div>
      ) : null}
      <div
        className={expanded ? "relative min-h-0 flex-1" : "relative grid gap-2"}
      >
        {/* Свой блок для окна и кнопок: карточка детали на телефоне идёт
            ниже и не сдвигает кнопки с макета. */}
        <div className={expanded ? "relative h-full" : "relative"}>
          <canvas
            ref={canvasRef}
            role="img"
            aria-label="Объёмный вид проекта. Вращайте мышью или пальцем, двигайте правой кнопкой или двумя пальцами."
            className={`${expanded ? "h-full" : heightClassName} block w-full cursor-grab touch-none border border-[color:var(--line)] ${canvasClassName} active:cursor-grabbing`}
            onContextMenu={(event) => event.preventDefault()}
            onPointerDown={(event) => {
              stopAnimation();
              stopSpin();
              // Правая или средняя кнопка мыши, или Shift — сдвиг, а не поворот.
              if (
                pointers.current.size === 0 &&
                event.pointerType === "mouse" &&
                (event.button === 1 || event.button === 2 || event.shiftKey)
              ) {
                panning.current = true;
              }
              tapStart.current =
                pointers.current.size === 0
                  ? { x: event.clientX, y: event.clientY }
                  : null;
              event.currentTarget.setPointerCapture(event.pointerId);
              pointers.current.set(event.pointerId, {
                x: event.clientX,
                y: event.clientY,
              });
            }}
            onPointerMove={(event) => {
              const previous = pointers.current.get(event.pointerId);

              if (!previous) {
                // Мышь без нажатия: подсвечиваем деталь под ней.
                if (event.pointerType === "mouse") {
                  const box = boxAt(event.clientX, event.clientY);

                  if (box !== hovered) setHovered(box);
                }

                return;
              }

              const next = { x: event.clientX, y: event.clientY };

              if (
                tapStart.current &&
                Math.hypot(
                  next.x - tapStart.current.x,
                  next.y - tapStart.current.y,
                ) > TAP_SLOP
              ) {
                tapStart.current = null;
              }

              if (pointers.current.size === 2) {
                // Два пальца: меняем масштаб по изменению расстояния.
                const other = [...pointers.current.entries()].find(
                  ([id]) => id !== event.pointerId,
                )?.[1];

                // Два пальца: щипок приближает к точке между пальцами,
                // движение обоих пальцев сдвигает изделие.
                panning.current = true;

                if (other) {
                  const before = Math.hypot(
                    previous.x - other.x,
                    previous.y - other.y,
                  );
                  const after = Math.hypot(next.x - other.x, next.y - other.y);
                  const center = canvasCenter();
                  // Масштаб вокруг прежней середины между пальцами, затем
                  // сдвиг на то, насколько середина ушла: палец, который
                  // не двигался, остаётся на той же точке изделия.
                  const midX = (previous.x + other.x) / 2 - center.x;
                  const midY = (previous.y + other.y) / 2 - center.y;

                  setView((current) => {
                    const zoomed =
                      before > 0
                        ? zoomAround(current, after / before, midX, midY)
                        : current;

                    return {
                      ...zoomed,
                      panX: zoomed.panX + (next.x - previous.x) / 2,
                      panY: zoomed.panY + (next.y - previous.y) / 2,
                    };
                  });
                }
              } else if (panning.current) {
                setView((current) => ({
                  ...current,
                  panX: current.panX + next.x - previous.x,
                  panY: current.panY + next.y - previous.y,
                }));
              } else {
                const yaw = (next.x - previous.x) * 0.008;
                const pitch = (next.y - previous.y) * 0.008;

                spin.current = { yaw, pitch, at: performance.now() };
                setView((current) => ({
                  ...current,
                  yaw: current.yaw + yaw,
                  pitch: Math.min(
                    Math.PI / 2,
                    Math.max(-Math.PI / 2, current.pitch + pitch),
                  ),
                }));
              }

              pointers.current.set(event.pointerId, next);
            }}
            onPointerUp={(event) => {
              pointers.current.delete(event.pointerId);
              const wasPanning = panning.current;

              if (pointers.current.size === 0) {
                panning.current = false;
              }

              const now = performance.now();
              const previousTap = lastTap.current;
              const doubleTap =
                tapStart.current !== null &&
                previousTap !== null &&
                now - previousTap.at < DOUBLE_TAP_MS &&
                Math.hypot(
                  event.clientX - previousTap.x,
                  event.clientY - previousTap.y,
                ) < 30;

              if (doubleTap) {
                // Двойное нажатие: приближаем в 2 раза к этому месту, деталь
                // под пальцем остаётся выбранной.
                const center = canvasCenter();
                const box = boxAt(event.clientX, event.clientY);

                lastTap.current = null;
                tapStart.current = null;
                setView((current) =>
                  zoomAround(
                    current,
                    2,
                    event.clientX - center.x,
                    event.clientY - center.y,
                  ),
                );
                if (step === null && box !== null) {
                  setSelected(box);
                }
              } else if (tapStart.current) {
                // Нажатие без поворота выбирает деталь, нажатие мимо — снимает выбор.
                const box = boxAt(event.clientX, event.clientY);

                lastTap.current = {
                  at: now,
                  x: event.clientX,
                  y: event.clientY,
                };

                if (step !== null) {
                  // В пошаговой сборке нажатие на поставленную деталь
                  // переходит к её шагу.
                  if (box !== null) {
                    goToStep(scene.buildOrder.indexOf(box) + 1);
                  }
                } else {
                  setSelected(box === selectedBox ? null : box);
                }

                tapStart.current = null;
              } else if (pointers.current.size === 0 && !wasPanning) {
                startSpin();
              }
            }}
            onPointerCancel={(event) => {
              pointers.current.delete(event.pointerId);
              tapStart.current = null;
              if (pointers.current.size === 0) {
                panning.current = false;
              }
            }}
            onPointerLeave={() => setHovered(null)}
            style={{ cursor: hovered !== null ? "pointer" : undefined }}
          />
          <div className="absolute bottom-2 left-2 flex gap-1.5">
            <button
              type="button"
              onClick={() => zoomBy(1.4)}
              aria-label="Приблизить"
              title="Приблизить"
              className={overlayButtonClassName}
            >
              <Plus className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => zoomBy(1 / 1.4)}
              aria-label="Отдалить"
              title="Отдалить"
              className={overlayButtonClassName}
            >
              <Minus className="size-4" />
            </button>
            <button
              type="button"
              onClick={resetView}
              aria-label="Сбросить вид"
              title="Сбросить вид: весь макет по центру"
              className={overlayButtonClassName}
            >
              <RotateCcw className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => setExpanded((current) => !current)}
              aria-label={expanded ? "Свернуть" : "Во весь экран"}
              title={expanded ? "Свернуть (Esc)" : "Во весь экран"}
              className={overlayButtonClassName}
            >
              {expanded ? (
                <Minimize2 className="size-4" />
              ) : (
                <Maximize2 className="size-4" />
              )}
            </button>
          </div>
        </div>
        {selectedBox !== null && !bare ? (
          <aside
            aria-live="polite"
            className={`grid gap-2 border border-[color:var(--line)] bg-[var(--surface-strong)]/95 p-3 text-sm shadow-sm sm:absolute sm:top-3 sm:right-3 sm:w-80 ${expanded ? "absolute top-2 right-2 left-2 max-h-[45%] overflow-y-auto sm:left-auto" : ""}`}
          >
            <div className="flex items-start justify-between gap-3">
              <p className="font-semibold break-words text-[var(--foreground)]">
                {step !== null ? `Шаг ${step}. ` : ""}
                {info?.name || `Деталь ${selectedBox + 1}`}
              </p>
              <button
                type="button"
                onClick={() =>
                  step !== null ? leaveSteps() : setSelected(null)
                }
                aria-label="Закрыть"
                className="-mt-1 -mr-1 px-2 text-lg leading-none text-[var(--muted)] hover:text-[var(--foreground)]"
              >
                ×
              </button>
            </div>
            {facts.length > 0 ? (
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
                {facts.map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="text-[var(--muted)]">{label}</dt>
                    <dd className="break-words text-[var(--foreground)]">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-xs text-[var(--muted)]">
                {`${numberFormatter.format(boxes[selectedBox].sizeX)} × ${numberFormatter.format(boxes[selectedBox].sizeY)} × ${numberFormatter.format(boxes[selectedBox].thickness)} мм`}
              </p>
            )}
            {selectedBlock && step === null ? (
              <button
                type="button"
                onClick={() =>
                  animateBlock(
                    explodedBlock === selectedBlock && blockAmount > 0.5
                      ? null
                      : selectedBlock,
                  )
                }
                className={`${buttonClassName} justify-self-start`}
              >
                {explodedBlock === selectedBlock && blockAmount > 0.5
                  ? `Собрать «${selectedBlockLabel}»`
                  : `Разобрать «${selectedBlockLabel}»`}
              </button>
            ) : null}
          </aside>
        ) : null}
      </div>
      <p
        className={`text-xs leading-5 text-[var(--muted)] ${expanded ? "hidden sm:block" : ""} ${bare ? "hidden" : ""}`}
      >
        <span className="hidden sm:inline">
          Вращать — левой кнопкой мыши, двигать — правой кнопкой или с Shift,
          приближать — колесом или двойным щелчком.
        </span>
        <span className="sm:hidden">
          Вращать — одним пальцем, двигать и приближать — двумя пальцами,
          двойное нажатие — приблизить.
        </span>{" "}
        Нажмите на деталь, чтобы увидеть её размер, материал, присадку и место в
        изделии. Показаны детали из плитных материалов; фурнитура и профили не
        рисуются.
      </p>
    </div>
  );
}
