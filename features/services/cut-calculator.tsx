"use client";

import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";

import {
  Check,
  FileDown,
  Layers3,
  LayoutPanelTop,
  Paperclip,
  Plus,
  Search,
  ShoppingCart,
  TriangleAlert,
  X,
} from "lucide-react";

import { useCart } from "@/components/providers/cart-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { CutRequestSent } from "@/features/services/cut-request-sent";
import { Textarea } from "@/components/ui/textarea";
import {
  submitCuttingRequestAction,
  type SubmitCuttingRequestInput,
} from "@/app/(public)/calculator/actions";
import type { CalculatorProductContext } from "@/features/catalog/data";
import { CALCULATOR_PRESET_HANDOFF_KEY } from "@/features/bazis/project-view";
import type { ImportedDetail } from "@/features/services/cut-list-import";
import { CutDetailTable } from "@/features/services/cut-detail-table";
import { CutVoicePanel } from "@/features/services/cut-voice-panel";
import type { VoiceDetail } from "@/features/services/cut-voice";
import {
  NUMBER_COLUMNS,
  gridCellValue,
  type NumberColumn,
} from "@/features/services/cut-table-input";
import { CutMapView } from "@/features/services/cut-map-view";
import { LiveSheetCard } from "@/features/services/live-sheet-card";
import { decorFromLabel } from "@/features/services/sheet-board";
import {
  CutListImportPanel,
  type ImportMaterialMatching,
  type ImportSheetEstimate,
} from "@/features/services/cut-list-import-panel";
import {
  matchMaterialToPreset,
  rankPresetsForMaterial,
} from "@/features/services/bazis-material-match";
import { optimizeCutting } from "@/features/services/cut-optimizer";
import type { DetailGroup } from "@/features/services/cut-list-import";
import { routeProgram } from "./part-operations";
import { DrillingEditor } from "@/features/services/drilling-editor";
import { cloneItems, copyOnto } from "@/features/services/drilling-pro";
import { OrderReview } from "@/features/services/order-review";
import {
  drillingWarnings,
  isDrillingError,
} from "@/features/services/drilling-insights";
import { connectorModel } from "@/features/services/connector-models";
import { hingeModel, hingeModelLabel } from "@/features/services/hinge-models";
import {
  PART_ROLE_LABELS,
  isPartRole,
  type PartRole,
} from "@/features/services/drilling-templates";
import {
  HARDWARE,
  SIDE_LABELS,
  buildBackDrillingProgram,
  buildDrillingProgram,
  hardwareHoles,
  hardwareWorkHoles,
  holesToDrillCounts,
  mergeDrillCounts,
  linkSources,
  partnerRow,
  placesAlong,
  plateForHinge,
  syncLinkedRows,
  withPartnerRow,
  samePlaces,
  syncLinkedPlates,
  rotateHoles,
  sanitizeHardware,
  type HardwareItem,
} from "@/features/services/drilling-hardware";
import {
  HDF_PRESET_ID,
  MAIN_MATERIAL_GROUP,
  splitDecor,
  withDecor,
  groupLetter,
  materialGroupLabel,
  planMaterialGroups,
} from "@/features/services/cut-material-groups";
import { fitsSheet } from "@/features/services/sheet-fit";
import { isBatchRow, replaceBatchRows } from "@/features/services/import-batch";
import {
  applyOperations,
  contourMillingProgram,
  grooveMillingProgram,
  describeBevels,
  describeChamfers,
  hasCutEdge,
  notchProblem,
  describeMilling,
  hasMilling,
  mergePrograms,
  millingMeters,
  workProblem,
  rotateMilling,
  sanitizeMilling,
  type PartMilling,
} from "@/features/services/part-milling";
import type {
  CalculatorMaterialDto,
  CalculatorPresetDto,
  CalculatorSheetFormatDto,
} from "@/lib/server/calculator-config";
import { formatPrice } from "@/lib/commerce";
import type { RequestSnapshot } from "@/features/cutting/request-snapshot";
import {
  priceDrilling,
  type DrillCounts,
  type HardwareWorkHoles,
} from "@/lib/drilling-price";
import {
  buildCuttingSiteIncentive,
  formatSitePrice,
} from "@/features/cutting/site-prices";
import { useSiteCuttingPrices } from "@/features/cutting/site-prices-context";
import { cn } from "@/lib/utils";
import { presetPricePerSqM } from "@/lib/calculator-preset-price";
import { pickEdgeTape } from "@/lib/calculator-edge-tape";
import { withBazisAccept, withBazisExtensions } from "@/lib/bazis-file";
import {
  isAccountContactComplete,
  type AccountContact,
} from "@/lib/account-contact";

type EdgeSide = "top" | "right" | "bottom" | "left";
type BasisFirstCutDirection = "auto" | "vertical" | "horizontal";
type CutStageDirection = Exclude<BasisFirstCutDirection, "auto">;
type OrientationMode = "free" | "fixed" | "rotated";
type RequestMessengerType = "" | "WHATSAPP" | "TELEGRAM";

// Ключ одной отправки заявки (повтор с ним не создаёт дубль на сервере).
function createSubmitKey() {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
  return `cut-${random}`;
}

// Ответные ряды на боковинах встают за крепежом соседних деталей.
function syncRowLinks<
  Row extends { hardware?: HardwareItem[]; width: string; height: string },
>(rows: Row[]): Row[] {
  const sources = linkSources(
    rows.map((row) => ({
      hardware: row.hardware,
      length: parsePositive(row.width),
      width: parsePositive(row.height),
    })),
  );
  if (!sources.size) return rows;
  let changed = false;
  const next = rows.map((row) => {
    const synced = syncLinkedRows(row.hardware, sources);
    if (synced === row.hardware) return row;
    changed = true;
    return { ...row, hardware: synced };
  });
  return changed ? next : rows;
}

type DetailRow = {
  id: string;
  title: string;
  width: string;
  height: string;
  quantity: string;
  edgedSides: EdgeSide[];
  // Стороны со второй кромкой (другой толщины, например 2 мм при
  // основной 1 мм). Только из edgedSides; без второй кромки — пусто.
  edgeSides2?: EdgeSide[];
  orientationMode: OrientationMode;
  // Присадка одной детали из проекта Базиса: диаметр → отверстий.
  drill?: DrillCounts;
  // Фурнитура, поставленная на детали в калькуляторе.
  hardware?: HardwareItem[];
  // Скругления углов и скосы торцов.
  milling?: PartMilling;
  // Что это за деталь (боковина, крыша…): типовая присадка и названия краёв.
  partRole?: PartRole;
  // Мебель из конструктора: деталировку видит только менеджер.
  group?: DetailGroup;
  // Отпечаток присадки, поставленной конструктором, и конфликт ручной
  // присадки после пересчёта мебели (drilling-manual.ts).
  drillSource?: string;
  millSource?: string;
  drillConflict?: string;
  // Свой материал детали (плита из каталога). Нет — основной материал
  // с шага «Материал».
  presetId?: string;
  // Из какого файла и материала файла пришла строка (import-batch.ts).
  // У строк, введённых вручную, нет.
  importBatch?: string;
};

// Отверстие строкой для снимка: место, диаметр, глубина.
function holeKey(hole: ReturnType<typeof hardwareHoles>[number]) {
  const r = (value: number) => Math.round(value * 10) / 10;
  return hole.kind === "face"
    ? `${hole.back ? "обр." : "лиц."} Ø${r(hole.diameter)} гл.${r(hole.depth)} ${r(hole.x)};${r(hole.y)}`
    : `торец ${SIDE_LABELS[hole.side]} Ø${r(hole.diameter)} гл.${r(hole.depth)} ${r(hole.position)}${hole.z !== undefined ? ` z${r(hole.z)}` : ""}`;
}

// Фрезеровка для снимка: срезы и вырезы углов тоже меняют контур.
function millingNote(milling: PartMilling | undefined) {
  const text = [describeChamfers(milling), describeMilling(milling)]
    .filter(Boolean)
    .join("; ");
  return text ? { milling: text } : {};
}

// Снимок деталей заявки для ревизий: размеры, кромка, присадка, материал.
// Ревизии ведём для одного проекта конструктора: если в калькуляторе
// детали нескольких проектов, заявка уходит без ревизии, чтобы не
// пометить чужой проект устаревшим.
function buildRequestSnapshot(
  rows: Array<{
    title: string;
    groupKey: string;
    width: number;
    height: number;
    quantity: number;
    edgedSides: EdgeSide[];
    edgeSides2?: EdgeSide[];
    hardware?: HardwareItem[];
    milling?: PartMilling;
    group?: DetailGroup;
  }>,
  groups: Array<{
    key: string;
    label: string;
    material?: { thicknessMm?: number | null };
  }>,
  mainLabel: string,
  mainThickness: number,
  secondEdgeThickness: number | null = null,
): RequestSnapshot | undefined {
  const labels = new Map(groups.map((group) => [group.key, group.label]));
  const thicknesses = new Map(
    groups.map((group) => [group.key, group.material?.thicknessMm ?? null]),
  );
  const projectKeys = new Set(
    rows.flatMap((row) =>
      row.group?.projectKey ? [row.group.projectKey] : [],
    ),
  );
  const projectKey = projectKeys.size === 1 ? [...projectKeys][0] : null;
  const parts = rows
    .filter((row) => row.width > 0 && row.height > 0 && row.quantity > 0)
    .map((row) => ({
      title: row.title.trim() || "Деталь",
      material: labels.get(row.groupKey) ?? mainLabel,
      length: row.width,
      width: row.height,
      quantity: row.quantity,
      edges: row.edgedSides.map((side) =>
        secondEdgeThickness && row.edgeSides2?.includes(side)
          ? `${side}:${secondEdgeThickness}`
          : side,
      ),
      holes: (row.hardware ?? []).map(
        (item) =>
          `${HARDWARE[item.kind].label} ×${item.kind === "handle" ? 1 : item.count} ${SIDE_LABELS[item.side]}`,
      ),
      drill: hardwareHoles(
        row.hardware,
        row.width,
        row.height,
        thicknesses.get(row.groupKey) ?? mainThickness,
      )
        .map(holeKey)
        .sort(),
      ...millingNote(row.milling),
    }));
  if (parts.length === 0) return undefined;
  const grouped = projectKey
    ? rows.find((row) => row.group?.projectKey === projectKey)?.group
    : undefined;
  return {
    projectKey,
    ...(grouped ? { label: grouped.label } : {}),
    parts,
  };
}

// Состояние присадки строк: ошибка в фурнитуре (с текстами для заявки)
// или «не нужна» — полка без отверстий.
function drillingStateOf(
  details: DetailRow[],
  thicknessById: Map<string, number>,
) {
  const status: Record<string, "error" | "none"> = {};
  const problemsById: Record<string, string[]> = {};
  for (const row of details) {
    const length = parsePositive(row.width);
    const width = parsePositive(row.height);
    const items = row.hardware ?? [];
    const notchError =
      length > 0 && width > 0 ? notchProblem(row.milling, length, width) : "";
    if (notchError) {
      status[row.id] = "error";
      problemsById[row.id] = [`Вырез угла: ${notchError}`];
    }
    const issue = workProblem(
      row,
      length,
      width,
      thicknessById.get(row.id) ?? 16,
    );
    if (issue) {
      status[row.id] = "error";
      problemsById[row.id] = [...(problemsById[row.id] ?? []), issue];
    }
    if (row.drillConflict) {
      status[row.id] = "error";
      problemsById[row.id] = [
        ...(problemsById[row.id] ?? []),
        row.drillConflict,
      ];
    }
    if (items.length === 0) {
      if (row.partRole === "shelf" && !hasMilling(row.milling)) {
        status[row.id] = "none";
      }
      continue;
    }
    if (!(length > 0 && width > 0)) continue;
    const materialThickness = thicknessById.get(row.id) ?? 16;
    const problems = drillingWarnings(
      items,
      (id) =>
        hardwareHoles(
          items.filter((item) => item.id === id),
          length,
          width,
          materialThickness,
        ),
      length,
      width,
      (item) => HARDWARE[item.kind].label,
      materialThickness,
    ).filter(isDrillingError);
    if (problems.length > 0) {
      status[row.id] = "error";
      problemsById[row.id] = [
        ...(problemsById[row.id] ?? []),
        ...problems.map((problem) => {
          const item = items.find((entry) => entry.id === problem.itemId);
          return item
            ? `${HARDWARE[item.kind].label}: ${problem.text}`
            : problem.text;
        }),
      ];
    }
  }
  return { drillingStatus: status, drillingProblems: problemsById };
}

type CalculatedDetailRow = Omit<DetailRow, "width" | "height" | "quantity"> & {
  // Группа раскроя: основной материал или свой материал детали.
  groupKey: string;
  width: number;
  height: number;
  quantity: number;
  areaSqM: number;
  perimeterMeters: number;
  edgeMeters: number;
  // Метры второй кромки (входят в edgeMeters) и её стороны.
  edgeMeters2: number;
  lineTotal: number;
  // Отверстия фурнитуры со своей ценой (минификс, конфирмат, шкант).
  work?: HardwareWorkHoles[];
};

type CutMapPiece = {
  id: string;
  title: string;
  width: number;
  height: number;
  edgedSides: EdgeSide[];
  orientationMode: OrientationMode;
};

type PlacedCutMapPiece = CutMapPiece & {
  x: number;
  y: number;
  rotated: boolean;
  sheetIndex: number;
  level: number;
};

type CutMapCut = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  orientation: CutStageDirection;
  level: number;
};

type CutMapSheet = {
  index: number;
  pieces: PlacedCutMapPiece[];
  cuts: CutMapCut[];
  offcuts: Array<{
    id: string;
    // Место остатка на листе — для карты.
    x: number;
    y: number;
    width: number;
    height: number;
    area: number;
  }>;
  offcutArea: number;
  largestOffcut: {
    width: number;
    height: number;
    area: number;
  } | null;
  usedArea: number;
  usableArea: number;
  cutLength: number;
  cutCount: number;
  workingArea: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
};

type CutMapResult = {
  sheets: CutMapSheet[];
  unplacedPieces: CutMapPiece[];
  totalPieces: number;
  placedPieces: number;
  utilization: number;
  cutLength: number;
  cutCount: number;
  rotatedPieces: number;
  offcutArea: number;
  largestOffcut: {
    width: number;
    height: number;
    area: number;
  } | null;
  firstCutDirection: CutStageDirection;
};

type BasisMapSettings = {
  kerf: number;
  edgeTrim: number;
  minStrip: number;
  firstCutDirection: BasisFirstCutDirection;
};

type WorkshopRow = {
  id: string;
  sequence: number;
  // Материал детали: буква группы и название, когда материалов несколько.
  groupLetter: string;
  groupLabel: string;
  title: string;
  sizeLabel: string;
  quantity: number;
  edgeLabel: string;
  orientationLabel: string;
  sheetsLabel: string;
  statusLabel: string;
};

type CuttingRequestDraft = {
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  messengerType: RequestMessengerType;
  messengerHandle: string;
  comment: string;
};

type FreeCutRect = {
  id: string;
  sheetIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  stage: CutStageDirection;
  level: number;
};

const edgeSideOrder: EdgeSide[] = ["top", "right", "bottom", "left"];
const allEdgeSides = [...edgeSideOrder];

const edgeSideMeta: Record<
  EdgeSide,
  { label: string; compactLabel: string; axis: "width" | "height" }
> = {
  top: { label: "Верх", compactLabel: "В", axis: "width" },
  right: { label: "Правая", compactLabel: "П", axis: "height" },
  bottom: { label: "Низ", compactLabel: "Н", axis: "width" },
  left: { label: "Левая", compactLabel: "Л", axis: "height" },
};

const orientationModeMeta: Record<
  OrientationMode,
  { label: string; description: string }
> = {
  free: {
    label: "Свободно",
    description:
      "Калькулятор может развернуть деталь, чтобы на лист вошло больше.",
  },
  fixed: {
    label: "Как введено",
    description:
      "Сохраняет ориентацию размеров. Удобно для текстуры и фасадов.",
  },
  rotated: {
    label: "Повернуть 90°",
    description: "Жестко меняет ориентацию детали на листе.",
  },
};

// Как на станке цеха (настройки раскроя в GibLab): пила 4,4 мм,
// торцовка листа 5 мм с каждой стороны.
const defaultBasisSettings: BasisMapSettings = {
  kerf: 4.4,
  edgeTrim: 5,
  minStrip: 60,
  firstCutDirection: "auto",
};

const cutMapPalette = [
  "#d66c3a",
  "#c88f52",
  "#8f9d80",
  "#5e8f9e",
  "#7f6d9f",
  "#a67c63",
];

type MaterialOption = CalculatorMaterialDto;
type SheetFormat = CalculatorSheetFormatDto;

function pluralParts(count: number) {
  const mod10 = count % 10;
  const mod100 = count % 100;

  if (mod10 === 1 && mod100 !== 11) return "деталь";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "детали";
  return "деталей";
}

function pluralSheets(count: number) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return "лист";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "листа";
  return "листов";
}
type CalculatorPreset = CalculatorPresetDto;
type CalculatorPresetId = string;
type MaterialPresetScope = "all" | "cart";

const giblabEdgeAttributeBySide: Record<EdgeSide, string> = {
  top: "elt",
  right: "elr",
  bottom: "elb",
  left: "ell",
};

const rotatedEdgeSideMap: Record<EdgeSide, EdgeSide> = {
  top: "right",
  right: "bottom",
  bottom: "left",
  left: "top",
};

function escapeXml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function getMaterialThickness(label: string) {
  const match = label.match(/(\d+(?:[.,]\d+)?)\s*мм/i);

  if (!match) {
    return 18;
  }

  return Number(match[1].replace(",", ".")) || 18;
}

function getBandWidthForGibLab(material: MaterialOption) {
  return Math.max(Math.ceil(getMaterialThickness(material.label)) + 3, 15);
}

function rotateEdgeSides(sides: EdgeSide[]) {
  return normalizeEdgeSides(sides.map((side) => rotatedEdgeSideMap[side]));
}

function getGibLabPartGeometry(row: CalculatedDetailRow) {
  if (row.orientationMode !== "rotated") {
    return {
      length: row.width,
      width: row.height,
      edgedSides: normalizeEdgeSides(row.edgedSides),
      edgeSides2: normalizeEdgeSides(row.edgeSides2 ?? []),
      textured: row.orientationMode !== "free",
      name: row.title,
    };
  }

  return {
    length: row.height,
    width: row.width,
    edgedSides: rotateEdgeSides(row.edgedSides),
    edgeSides2: rotateEdgeSides(row.edgeSides2 ?? []),
    textured: true,
    name: `${row.title} 90`,
  };
}

function getGibLabFileName(date: Date, projectReference?: string | null) {
  if (projectReference) {
    const safeReference = projectReference.replace(/[^a-zA-Z0-9_-]+/g, "-");
    return `${safeReference}-giblab.project`;
  }

  const stamp = new Intl.DateTimeFormat("sv-SE", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  })
    .format(date)
    .replace(",", "")
    .replaceAll(" ", "-")
    .replaceAll(":", "");

  return `artisan-giblab-${stamp}.project`;
}

// Материал заказа для файла GibLab: свой лист и свой раскрой (операция
// CS) на каждую группу.
type GibLabMaterialGroup = {
  material: MaterialOption;
  sheet: SheetFormat;
  rows: CalculatedDetailRow[];
  sheetCount: number;
};

// Кромка по срезу угла: у детали в GibLab кромка задаётся только на
// четырёх сторонах, поэтому срез с кромкой идёт цеху отдельной строкой.
// Скос торца пилой под углом тоже не задать в GibLab — тоже строкой.
function chamferWorkshopLines(rows: CalculatedDetailRow[]) {
  return rows.flatMap((row) => {
    const note = describeChamfers(row.milling);
    const bevels = describeBevels(row.milling);
    return [
      ...(note && hasCutEdge(row.milling)
        ? [
            `${row.title} × ${row.quantity}: ${note} (кромку по срезу/вырезу — вручную)`,
          ]
        : []),
      ...(bevels
        ? [`${row.title} × ${row.quantity}: ${bevels} (пила под углом)`]
        : []),
    ];
  });
}

function buildGibLabProjectXml({
  groups,
  basisSettings,
  edgeThicknessMm,
  edgeWidthMm,
  edgeThickness2Mm = null,
  projectReference,
}: {
  groups: GibLabMaterialGroup[];
  basisSettings: BasisMapSettings;
  edgeThicknessMm: number;
  edgeWidthMm: number;
  // Вторая кромка (другой толщины) на отдельных сторонах деталей.
  edgeThickness2Mm?: number | null;
  projectReference?: string | null;
}) {
  const filled = groups
    .map((group) => ({
      ...group,
      rows: group.rows.filter(
        (row) => row.width > 0 && row.height > 0 && row.quantity > 0,
      ),
    }))
    .filter((group) => group.rows.length > 0);

  const productGoodId = 1;
  const cutToolGoodId = 2;
  const edgeToolGoodId = 4;
  const bandGoodId = 5;
  const edgeOperationId = 2;
  // Вторая лента — свой товар и своя операция кромкования.
  const band2GoodId = 6;
  const edgeOperation2Id = 3;
  const bandWidth = edgeWidthMm;
  // Цена кромки — у первого материала с кромкой.
  const edgeRate =
    filled.find((group) => group.material.edgeRatePerMeter > 0)?.material
      .edgeRatePerMeter ?? 0;
  // Присадка с чертежа детали: программа станка (XNC) на каждую деталь.
  const drillingOperations: string[] = [];
  // Листы групп — части 1…N, детали — дальше.
  let nextPartId = filled.length + 1;
  let nextProgram = 0;

  const groupEntries = filled.map((group, groupIndex) => {
    const thickness = group.material.thicknessMm ?? 16;
    const parts = group.rows.map((row) => {
      const partId = nextPartId;
      nextPartId += 1;
      const geometry = getGibLabPartGeometry(row);
      const holes = hardwareHoles(
        row.hardware,
        row.width,
        row.height,
        thickness,
      );
      const rotated = row.orientationMode === "rotated";
      const milling =
        row.milling && rotated
          ? rotateMilling(row.milling, row.width)
          : row.milling;
      const placedHoles = rotated ? rotateHoles(holes, row.width) : holes;
      // Отверстия с обратной стороны (из Базиса) — своя программа side="2".
      const backProgram = mergePrograms(
        routeProgram(
          milling?.routes,
          geometry.length,
          geometry.width,
          thickness,
          true,
        ),
        buildBackDrillingProgram(
          placedHoles,
          geometry.length,
          geometry.width,
          thickness,
        ),
      );
      const hasFrontHoles = placedHoles.some(
        (hole) => hole.kind !== "face" || !hole.back,
      );
      // Скругления и срезы углов — программа контура, пазы — своя.
      const program = mergePrograms(
        hasFrontHoles
          ? buildDrillingProgram(
              placedHoles,
              geometry.length,
              geometry.width,
              thickness,
            )
          : null,
        mergePrograms(
          contourMillingProgram(
            geometry.length,
            geometry.width,
            thickness,
            milling,
          ),
          mergePrograms(
            routeProgram(
              milling?.routes,
              geometry.length,
              geometry.width,
              thickness,
            ),
            grooveMillingProgram(
              geometry.length,
              geometry.width,
              thickness,
              milling,
            ),
          ),
        ),
      );
      // Скос торца станок не делает: он виден в названии детали.
      const millingNote = [
        describeMilling(milling ? { ...milling, routes: undefined } : milling),
        milling?.routes?.length
          ? `Фрезеровка XNC · ${milling.routes.length}`
          : "",
      ]
        .filter(Boolean)
        .join(", ");
      if (millingNote) geometry.name = `${geometry.name} (${millingNote})`;

      if (program) {
        const operationId = 100 + nextProgram;
        nextProgram += 1;
        drillingOperations.push(
          `\t<operation id="${operationId}" typeId="XNC" side="1" bySizeDetail="true" code="${String(partId).padStart(4, "0")}x${String(operationId).padStart(3, "0")}x1" typeName="${escapeXml(geometry.name)}" program="${escapeXml(program)}">\n\t\t<part id="${partId}" />\n\t</operation>`,
        );
      }
      if (backProgram) {
        const operationId = 100 + nextProgram;
        nextProgram += 1;
        drillingOperations.push(
          `\t<operation id="${operationId}" typeId="XNC" side="2" bySizeDetail="true" code="${String(partId).padStart(4, "0")}x${String(operationId).padStart(3, "0")}x2" typeName="${escapeXml(geometry.name)}" program="${escapeXml(backProgram)}">\n\t\t<part id="${partId}" />\n\t</operation>`,
        );
      }
      const hasEdging =
        group.material.edgeRatePerMeter > 0 && geometry.edgedSides.length > 0;
      const secondSides = edgeThickness2Mm ? geometry.edgeSides2 : [];
      const edgeAttributes = hasEdging
        ? geometry.edgedSides
            .map(
              (side) =>
                `${giblabEdgeAttributeBySide[side]}="@operation#${secondSides.includes(side) ? edgeOperation2Id : edgeOperationId}"`,
            )
            .join(" ")
        : "";

      return {
        id: partId,
        xml: `\t\t<part id="${partId}" l="${geometry.length}" w="${geometry.width}" count="${row.quantity}" txt="${geometry.textured ? "true" : "false"}" name="${escapeXml(geometry.name)}"${edgeAttributes ? ` ${edgeAttributes}` : ""} />`,
        hasEdging:
          hasEdging &&
          geometry.edgedSides.some((side) => !secondSides.includes(side)),
        hasEdging2: hasEdging && secondSides.length > 0,
      };
    });
    const sheetPartId = groupIndex + 1;
    const sheetGoodId = 10 + groupIndex;
    const cutOperationId = groupIndex === 0 ? 1 : 10 + groupIndex;
    const { material, sheet } = group;
    const sheetXml = `\t<good id="${sheetGoodId}" typeId="sheet" name="${escapeXml(material.label)}" code="${escapeXml(`${material.id}-${sheet.id}`)}" unit="м2" cost="${material.pricePerSqM.toFixed(2)}" t="${thickness}">\n\t\t<part id="${sheetPartId}" l="${sheet.width}" w="${sheet.height}" count="${Math.max(group.sheetCount + 2, 10)}" usedCount="${Math.max(group.sheetCount, 0)}" />\n\t</good>`;
    const cutXml = `\t<operation id="${cutOperationId}" typeId="CS" tool1="${cutToolGoodId}" cSizeMode="0">\n${[
      ...parts.map((part) => `\t\t<part id="${part.id}" />`),
      `\t\t<part id="${sheetPartId}" />`,
    ].join("\n")}\n\t\t<material id="${sheetGoodId}" />\n\t</operation>`;

    return { parts, sheetXml, cutXml };
  });

  const allParts = groupEntries.flatMap((entry) => entry.parts);
  const edgeOperationParts = allParts
    .filter((part) => part.hasEdging)
    .map((part) => `\t\t<part id="${part.id}" />`)
    .join("\n");
  const edgeOperation2Parts = allParts
    .filter((part) => part.hasEdging2)
    .map((part) => `\t\t<part id="${part.id}" />`)
    .join("\n");
  const workshopOnly = filled.flatMap((group) =>
    chamferWorkshopLines(group.rows),
  );

  const comments = [
    `\t<!-- Artisan export for GibLab -->`,
    projectReference
      ? `\t<!-- Request: ${escapeXml(projectReference)} -->`
      : null,
    filled.length > 1
      ? `\t<!-- Materials: ${filled.length}, separate cutting per material -->`
      : null,
    `\t<!-- Kerf: ${basisSettings.kerf.toFixed(1)} mm -->`,
    `\t<!-- Edge trim: ${basisSettings.edgeTrim.toFixed(0)} mm -->`,
    `\t<!-- Min strip: ${basisSettings.minStrip.toFixed(0)} mm -->`,
    `\t<!-- First cut: ${basisSettings.firstCutDirection} -->`,
    ...workshopOnly.map(
      (line) =>
        `\t<!-- Для цеха, вне GibLab: ${escapeXml(line).replaceAll("--", "—")} -->`,
    ),
  ]
    .filter(Boolean)
    .join("\n");

  const projectName = projectReference
    ? `Artisan ${projectReference}`
    : "Artisan Cut Project";

  const edgeBlock =
    edgeOperationParts.length > 0
      ? `\n\t<good id="${edgeToolGoodId}" typeId="tool.edgeline" />\n\t<good id="${bandGoodId}" typeId="band" name="${escapeXml(`Кромка ${edgeThicknessMm} мм ${bandWidth}x${edgeThicknessMm}`)}" code="${escapeXml(`ARTISAN-EDGE-${String(edgeThicknessMm).replace(".", "_")}MM`)}" unit="м" cost="${edgeRate.toFixed(2)}" t="${edgeThicknessMm}" w="${bandWidth}" />\n\t<operation id="${edgeOperationId}" typeId="EL" tool1="${edgeToolGoodId}">\n${edgeOperationParts}\n\t\t<material id="${bandGoodId}" />\n\t</operation>`
      : "";
  const edge2Thickness = edgeThickness2Mm ?? 0;
  const edgeBlock2 =
    edgeOperation2Parts.length > 0
      ? `${edgeOperationParts.length > 0 ? "" : `\n\t<good id="${edgeToolGoodId}" typeId="tool.edgeline" />`}\n\t<good id="${band2GoodId}" typeId="band" name="${escapeXml(`Кромка ${edge2Thickness} мм ${bandWidth}x${edge2Thickness}`)}" code="${escapeXml(`ARTISAN-EDGE-${String(edge2Thickness).replace(".", "_")}MM`)}" unit="м" cost="${edgeRate.toFixed(2)}" t="${edge2Thickness}" w="${bandWidth}" />\n\t<operation id="${edgeOperation2Id}" typeId="EL" tool1="${edgeToolGoodId}">\n${edgeOperation2Parts}\n\t\t<material id="${band2GoodId}" />\n\t</operation>`
      : "";

  return `<?xml version="1.0" encoding="UTF-8"?>\n<project currency="сом" version="1">\n${comments}\n\t<good id="${productGoodId}" typeId="product" count="1" name="${escapeXml(projectName)}">\n${allParts.map((part) => part.xml).join("\n")}\n\t</good>\n\t<good id="${cutToolGoodId}" typeId="tool.cutting" />\n${groupEntries.map((entry) => entry.sheetXml).join("\n")}\n${groupEntries.map((entry) => entry.cutXml).join("\n")}${edgeBlock}${edgeBlock2}${drillingOperations.length > 0 ? `\n${drillingOperations.join("\n")}` : ""}\n</project>\n`;
}

function createDetailId(seed: number | string) {
  return `detail-${seed}-${Math.random().toString(36).slice(2, 7)}`;
}

function createRow(index: number): DetailRow {
  return {
    id: createDetailId(index),
    title: `Деталь ${index}`,
    width: "",
    height: "",
    quantity: "1",
    edgedSides: [...allEdgeSides],
    orientationMode: "free",
  };
}

// Калькулятор открывается с одной пустой строкой: пример с готовыми
// размерами новички принимали за свой расчёт.
function createInitialRows(): DetailRow[] {
  return [createRow(1)];
}

const calculatorSteps: Array<{ step: 1 | 2 | 3 | 4; label: string }> = [
  { step: 1, label: "Материал" },
  { step: 2, label: "Детали" },
  { step: 3, label: "Раскрой" },
  { step: 4, label: "Заявка" },
];

const DRAFT_STORAGE_KEY = "artisan:cut-calculator:draft:v1";
const MAX_REQUEST_ATTACHMENTS = 5;
// Vercel принимает запрос до 4,5 МБ, оставляем запас на данные заявки.
const MAX_REQUEST_ATTACHMENTS_BYTES = 4 * 1024 * 1024;
const requestAttachmentAccept = withBazisAccept(
  ".jpg,.jpeg,.png,.webp,.heic,.pdf,.xls,.xlsx,.csv,.txt,.doc,.docx,.zip,.rar,.b3d,.bpr,.sto,.project,.xml,.dxf,.dwg,.skp,.obj,.mtl,.dae,.3ds,.fbx,.glb,.gltf",
);

type CalculatorDraft = {
  details: DetailRow[];
  contact: Pick<
    CuttingRequestDraft,
    | "contactName"
    | "contactPhone"
    | "contactEmail"
    | "messengerType"
    | "messengerHandle"
  >;
  // Материал, лист, кромка и комментарий. Черновик из Базиса или
  // конструктора приходит без них, тогда остаются значения по умолчанию.
  settings?: CalculatorDraftSettings;
  savedAt: string;
};

type CalculatorDraftSettings = {
  presetId: string | null;
  // Плита, по которой на самом деле считались детали без своего материала:
  // с карточки товара — эта плита, иначе выбранная на шаге «Материал».
  // В старых черновиках её нет — тогда детали никуда не переносим.
  mainPresetId: string | null;
  manualThicknessMm: string;
  manualSheetWidthMm: string;
  manualSheetHeightMm: string;
  edgeThicknessMm: string;
  edgeWidthMm: string;
  // Вторая кромка на отдельных сторонах деталей; "" — нет.
  edgeThickness2Mm?: string;
  comment: string;
  // Добавленные материалы заказа (плиты из каталога).
  extraPresetIds: string[];
};

// Где клиент был на странице: шаг, открытая присадка, прокрутка. Живёт в
// sessionStorage этой вкладки, чтобы после сворачивания телефон, выгрузивший
// страницу из памяти, вернул клиента туда же, а не на начало.
const UI_STORAGE_KEY = "artisan:cut-calculator:ui:v1";

type CalculatorUiState = {
  step: 1 | 2 | 3 | 4;
  drillingRowId: string | null;
  scrollY: number;
  // Совпадает с savedAt черновика: если черновик подменили (Базис,
  // конструктор), старое положение не применяем.
  draftSavedAt: string;
};

function readCalculatorUi(): CalculatorUiState | null {
  try {
    const raw = window.sessionStorage.getItem(UI_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CalculatorUiState>;
    const step = parsed.step;
    return {
      step: step === 1 || step === 2 || step === 3 || step === 4 ? step : 2,
      drillingRowId:
        typeof parsed.drillingRowId === "string" ? parsed.drillingRowId : null,
      scrollY:
        typeof parsed.scrollY === "number" && parsed.scrollY > 0
          ? parsed.scrollY
          : 0,
      draftSavedAt: String(parsed.draftSavedAt ?? ""),
    };
  } catch {
    return null;
  }
}

function writeCalculatorUi(state: CalculatorUiState | null) {
  try {
    if (state) {
      window.sessionStorage.setItem(UI_STORAGE_KEY, JSON.stringify(state));
    } else {
      window.sessionStorage.removeItem(UI_STORAGE_KEY);
    }
  } catch {
    // Хранилище недоступно: положение на странице просто не запоминаем.
  }
}

function readDraftSettings(
  value: unknown,
): CalculatorDraftSettings | undefined {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as Record<string, unknown>;
  const text = (key: string, fallback = "") =>
    typeof raw[key] === "string" ? (raw[key] as string) : fallback;

  return {
    presetId: typeof raw.presetId === "string" ? raw.presetId : null,
    mainPresetId:
      typeof raw.mainPresetId === "string" ? raw.mainPresetId : null,
    manualThicknessMm: text("manualThicknessMm"),
    manualSheetWidthMm: text("manualSheetWidthMm"),
    manualSheetHeightMm: text("manualSheetHeightMm"),
    edgeThicknessMm: text("edgeThicknessMm", "1"),
    edgeWidthMm: text("edgeWidthMm"),
    edgeThickness2Mm: text("edgeThickness2Mm"),
    comment: text("comment"),
    extraPresetIds: Array.isArray(raw.extraPresetIds)
      ? raw.extraPresetIds
          .filter((item): item is string => typeof item === "string")
          .slice(0, 20)
      : [],
  };
}

function isDetailRow(value: unknown): value is DetailRow {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;

  return (
    typeof row.id === "string" &&
    typeof row.title === "string" &&
    typeof row.width === "string" &&
    typeof row.height === "string" &&
    typeof row.quantity === "string" &&
    Array.isArray(row.edgedSides) &&
    row.edgedSides.every((side) => allEdgeSides.includes(side as EdgeSide)) &&
    (row.orientationMode === "free" ||
      row.orientationMode === "fixed" ||
      row.orientationMode === "rotated")
  );
}

function isSampleRows(rows: DetailRow[]) {
  const sample = createInitialRows();

  return (
    rows.length === sample.length &&
    rows.every(
      (row, index) =>
        row.title === sample[index].title &&
        row.width === sample[index].width &&
        row.height === sample[index].height &&
        row.quantity === sample[index].quantity,
    )
  );
}

function readCalculatorDraft(): CalculatorDraft | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CalculatorDraft>;
    const details = Array.isArray(parsed.details)
      ? parsed.details.filter(isDetailRow).map((row) => {
          const hardware = sanitizeHardware(row.hardware);
          const milling = sanitizeMilling(row.milling);
          const partRole = isPartRole(row.partRole) ? row.partRole : undefined;
          const presetId =
            typeof row.presetId === "string" && row.presetId
              ? row.presetId
              : undefined;
          const edgeSides2 = Array.isArray(row.edgeSides2)
            ? normalizeEdgeSides(
                row.edgeSides2.filter((side) => row.edgedSides.includes(side)),
              )
            : [];
          return {
            ...row,
            edgeSides2: edgeSides2.length ? edgeSides2 : undefined,
            hardware,
            milling,
            partRole,
            presetId,
          };
        })
      : [];

    if (details.length === 0) return null;

    return {
      details,
      contact: {
        contactName: String(parsed.contact?.contactName ?? ""),
        contactPhone: String(parsed.contact?.contactPhone ?? ""),
        contactEmail: String(parsed.contact?.contactEmail ?? ""),
        messengerType:
          parsed.contact?.messengerType === "WHATSAPP" ||
          parsed.contact?.messengerType === "TELEGRAM"
            ? parsed.contact.messengerType
            : "",
        messengerHandle: String(parsed.contact?.messengerHandle ?? ""),
      },
      settings: readDraftSettings(parsed.settings),
      savedAt: String(parsed.savedAt ?? ""),
    };
  } catch {
    return null;
  }
}

function writeCalculatorDraft(draft: CalculatorDraft | null) {
  try {
    if (draft) {
      window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
    } else {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    }
  } catch {
    // Хранилище недоступно (приватный режим), черновик просто не сохраняем.
  }
}

function importedDetailToRow(detail: ImportedDetail, index: number): DetailRow {
  return {
    ...createRow(index),
    title: detail.title,
    width: String(detail.length),
    height: String(detail.width),
    quantity: String(detail.quantity),
    edgedSides: normalizeEdgeSides(detail.edgedSides),
    orientationMode: detail.fixedGrain ? "fixed" : "free",
    ...(detail.drill ? { drill: detail.drill } : {}),
    ...(detail.hardware?.length ? { hardware: detail.hardware } : {}),
    ...(detail.group ? { group: detail.group } : {}),
  };
}

async function compressImageAttachment(file: File): Promise<File> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 600_000) {
    return file;
  }

  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas
      .getContext("2d")
      ?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.82),
    );

    if (!blob || blob.size >= file.size) return file;

    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", {
      type: "image/jpeg",
    });
  } catch {
    return file;
  }
}

function formatFileSize(bytes: number) {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} МБ`
    : `${Math.max(1, Math.round(bytes / 1024))} КБ`;
}

function getCutMapColor(index: number) {
  return cutMapPalette[index % cutMapPalette.length];
}

function parsePositive(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function parseManualSize(value: string) {
  const parsed = Number(value.trim().replace(",", "."));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function formatManualSize(value: number) {
  return Number.isInteger(value)
    ? value.toFixed(0)
    : value.toString().replace(".", ",");
}

function isManualSizingMaterial(material: MaterialOption | null | undefined) {
  const materialId = material?.id.toLowerCase() ?? "";
  return materialId.startsWith("countertop-") || materialId.startsWith("hpl-");
}

function getManualMaterialLabel(material: MaterialOption, thicknessMm: number) {
  const baseLabel = material.label
    .replace(/\s*\d+(?:[.,]\d+)?\s*(?:мм|mm)\b/i, "")
    .trim();

  return `${baseLabel || material.label} ${formatManualSize(thicknessMm)} мм`;
}

function getManualSheetLabel(width: number, height: number) {
  return `${formatManualSize(width)} × ${formatManualSize(height)} мм`;
}

function normalizeEdgeSides(sides: EdgeSide[]) {
  return edgeSideOrder.filter((side) => sides.includes(side));
}

function hasSameSides(left: EdgeSide[], right: EdgeSide[]) {
  if (left.length !== right.length) {
    return false;
  }

  return normalizeEdgeSides(left).every((side) => right.includes(side));
}

function getEdgeMeters(
  width: number,
  height: number,
  quantity: number,
  edgedSides: EdgeSide[],
) {
  const totalMillimeters = edgedSides.reduce((sum, side) => {
    return sum + (edgeSideMeta[side].axis === "width" ? width : height);
  }, 0);

  return (totalMillimeters * quantity) / 1000;
}

function getReadableEdgeSelection(
  edgedSides: EdgeSide[],
  edgeThicknessLabel: string,
  second?: { sides: EdgeSide[]; label: string },
) {
  if (edgedSides.length === 0) {
    return `Кромка ${edgeThicknessLabel} не выбрана`;
  }

  const secondSides = second?.sides ?? [];
  const mainSides = normalizeEdgeSides(edgedSides).filter(
    (side) => !secondSides.includes(side),
  );
  const parts = [
    mainSides.length
      ? `Кромка ${edgeThicknessLabel}: ${mainSides.map((side) => edgeSideMeta[side].label).join(", ")}`
      : "",
    second && secondSides.length
      ? `Кромка ${second.label}: ${normalizeEdgeSides(secondSides)
          .map((side) => edgeSideMeta[side].label)
          .join(", ")}`
      : "",
  ].filter(Boolean);
  return parts.join("; ");
}

// Подпись кромки детали для цеха: «Периметр» или «Верх, Низ», а стороны
// второй кромки — отдельно: «Периметр; 2 мм: Верх».
function getWorkshopEdgeLabel(
  edgedSides: EdgeSide[],
  secondSides: EdgeSide[] | undefined,
  secondLabel: string,
) {
  const compact = getCompactEdgeLabel(edgedSides);
  if (!secondSides?.length) return compact;
  return `${compact}; ${secondLabel}: ${normalizeEdgeSides(secondSides)
    .map((side) => edgeSideMeta[side].label)
    .join(", ")}`;
}

function getCompactEdgeLabel(edgedSides: EdgeSide[]) {
  const normalizedSides = normalizeEdgeSides(edgedSides);

  if (normalizedSides.length === 0) {
    return "Без кромки";
  }

  if (hasSameSides(normalizedSides, allEdgeSides)) {
    return "Периметр";
  }

  if (hasSameSides(normalizedSides, ["top", "bottom"])) {
    return "2 длинные";
  }

  if (hasSameSides(normalizedSides, ["left", "right"])) {
    return "2 короткие";
  }

  return normalizedSides.map((side) => edgeSideMeta[side].label).join(", ");
}

function getSourceRowId(pieceId: string) {
  return pieceId.replace(/-\d+$/, "");
}

function getOrientationModeLabel(mode: OrientationMode) {
  return orientationModeMeta[mode].label;
}

function findPresetById(
  presets: CalculatorPreset[],
  presetId: CalculatorPresetId,
): CalculatorPreset | null {
  return presets.find((preset) => preset.id === presetId) ?? null;
}

function findPresetByContext(
  presets: CalculatorPreset[],
  productContext: CalculatorProductContext | null,
): CalculatorPreset | null {
  if (!productContext) return null;

  // Сначала сам товар (id пресета = slug товара): у него своя цена листа.
  return (
    presets.find((preset) => preset.id === productContext.slug) ??
    presets.find(
      (preset) =>
        preset.materialId === productContext.calculatorMaterialId &&
        preset.sheetPresetId === productContext.sheetPresetId,
    ) ??
    null
  );
}

function normalizeMaterialSearch(value: string) {
  return value
    .toLocaleLowerCase("ru-RU")
    .replaceAll("ё", "е")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function normalizeArticle(value: string) {
  return value.toLocaleLowerCase("ru-RU").replace(/[^\p{L}\p{N}]+/gu, "");
}

function matchesMaterialSearch(
  preset: CalculatorPreset,
  query: string,
  materials: MaterialOption[],
  sheets: SheetFormat[],
) {
  const normalizedQuery = normalizeMaterialSearch(query);

  if (!normalizedQuery) {
    return true;
  }

  const normalizedArticleQuery = normalizeArticle(query);
  const normalizedSku = normalizeArticle(preset.sku);

  if (
    normalizedArticleQuery.length >= 3 &&
    normalizedSku.includes(normalizedArticleQuery)
  ) {
    return true;
  }

  const material = materials.find((item) => item.id === preset.materialId);
  const sheet = sheets.find((item) => item.id === preset.sheetPresetId);
  const searchableText = normalizeMaterialSearch(
    [
      preset.label,
      preset.brand,
      preset.sku,
      preset.materialName,
      material?.label,
      material?.thicknessMm ? `${material.thicknessMm} мм` : "",
      sheet?.label,
    ].join(" "),
  );
  const searchableTerms = searchableText.split(/\s+/);

  return normalizedQuery
    .split(/\s+/)
    .every((term) =>
      /^\d+$/.test(term)
        ? searchableTerms.includes(term)
        : searchableText.includes(term),
    );
}

type CutMapRow = Pick<
  CalculatedDetailRow,
  | "id"
  | "title"
  | "width"
  | "height"
  | "quantity"
  | "edgedSides"
  | "orientationMode"
>;

function buildCutMap(
  rows: CutMapRow[],
  sheet: SheetFormat,
  settings: BasisMapSettings,
): CutMapResult {
  const pieces: CutMapPiece[] = rows.flatMap((row) => {
    if (!row.width || !row.height || !row.quantity) {
      return [];
    }

    return Array.from({ length: row.quantity }, (_, index) => ({
      id: `${row.id}-${index + 1}`,
      title: row.quantity > 1 ? `${row.title} ${index + 1}` : row.title,
      width: row.width,
      height: row.height,
      edgedSides: row.edgedSides,
      orientationMode: row.orientationMode,
    }));
  });

  const fallbackDirection: CutStageDirection =
    settings.firstCutDirection === "auto"
      ? "vertical"
      : settings.firstCutDirection;

  if (pieces.length === 0) {
    return {
      sheets: [],
      unplacedPieces: [],
      totalPieces: 0,
      placedPieces: 0,
      utilization: 0,
      cutLength: 0,
      cutCount: 0,
      rotatedPieces: 0,
      offcutArea: 0,
      largestOffcut: null,
      firstCutDirection: fallbackDirection,
    };
  }

  const sortedPieces = [...pieces].sort((left, right) => {
    const areaDelta = right.width * right.height - left.width * left.height;

    if (areaDelta !== 0) {
      return areaDelta;
    }

    return (
      Math.max(right.width, right.height) - Math.max(left.width, left.height)
    );
  });

  const workingArea = {
    x: settings.edgeTrim,
    y: settings.edgeTrim,
    width: Math.max(sheet.width - settings.edgeTrim * 2, 0),
    height: Math.max(sheet.height - settings.edgeTrim * 2, 0),
  };

  const getOrientations = (piece: CutMapPiece) => {
    if (piece.orientationMode === "fixed" || piece.width === piece.height) {
      return [{ width: piece.width, height: piece.height, rotated: false }];
    }

    if (piece.orientationMode === "rotated") {
      return [{ width: piece.height, height: piece.width, rotated: true }];
    }

    return [
      { width: piece.width, height: piece.height, rotated: false },
      { width: piece.height, height: piece.width, rotated: true },
    ];
  };

  const isPrimaryStripAllowed = (
    stage: CutStageDirection,
    width: number,
    height: number,
  ) => {
    const primarySize = stage === "vertical" ? width : height;
    return primarySize >= settings.minStrip;
  };

  const canKeepRect = (rect: FreeCutRect) => {
    if (rect.width <= 0 || rect.height <= 0) {
      return false;
    }

    const primarySize = rect.stage === "vertical" ? rect.width : rect.height;
    return primarySize >= settings.minStrip;
  };

  const canFitFreshSheet = (
    piece: CutMapPiece,
    firstCutDirection: CutStageDirection,
  ) => {
    return getOrientations(piece).some((orientation) => {
      return (
        orientation.width <= workingArea.width &&
        orientation.height <= workingArea.height &&
        isPrimaryStripAllowed(
          firstCutDirection,
          orientation.width,
          orientation.height,
        )
      );
    });
  };

  const buildByDirection = (firstCutDirection: CutStageDirection) => {
    if (workingArea.width <= 0 || workingArea.height <= 0) {
      return {
        sheets: [],
        unplacedPieces: pieces,
        totalPieces: pieces.length,
        placedPieces: 0,
        utilization: 0,
        cutLength: 0,
        cutCount: 0,
        rotatedPieces: 0,
        offcutArea: 0,
        largestOffcut: null,
        firstCutDirection,
      } satisfies CutMapResult;
    }

    const sheetStates = new Map<
      number,
      {
        index: number;
        pieces: PlacedCutMapPiece[];
        cuts: CutMapCut[];
        usedArea: number;
        cutLength: number;
        cutCount: number;
        workingArea: CutMapSheet["workingArea"];
      }
    >();
    const freeRects: FreeCutRect[] = [];
    const unplacedPieces: CutMapPiece[] = [];
    let rotatedPieces = 0;
    let cutLineIndex = 0;
    let nextSheetIndex = 1;

    const createSheetState = (index: number) => {
      sheetStates.set(index, {
        index,
        pieces: [],
        cuts: [],
        usedArea: 0,
        cutLength: 0,
        cutCount: 0,
        workingArea: { ...workingArea },
      });
      freeRects.push({
        id: `sheet-${index}-root`,
        sheetIndex: index,
        x: workingArea.x,
        y: workingArea.y,
        width: workingArea.width,
        height: workingArea.height,
        stage: firstCutDirection,
        level: 0,
      });
    };

    const findBestPlacement = (piece: CutMapPiece) => {
      let bestPlacement: {
        rectIndex: number;
        width: number;
        height: number;
        rotated: boolean;
        score: number;
      } | null = null;

      for (const [rectIndex, rect] of freeRects.entries()) {
        for (const orientation of getOrientations(piece)) {
          if (
            orientation.width > rect.width ||
            orientation.height > rect.height ||
            !isPrimaryStripAllowed(
              rect.stage,
              orientation.width,
              orientation.height,
            )
          ) {
            continue;
          }

          const pieceArea = orientation.width * orientation.height;
          const rectArea = rect.width * rect.height;
          const primaryWaste =
            rect.stage === "vertical"
              ? rect.width - orientation.width
              : rect.height - orientation.height;
          const secondaryWaste =
            rect.stage === "vertical"
              ? rect.height - orientation.height
              : rect.width - orientation.width;
          const stripFillRatio =
            rect.stage === "vertical"
              ? orientation.height / rect.height
              : orientation.width / rect.width;
          const score =
            rectArea -
            pieceArea -
            stripFillRatio * 1200 +
            secondaryWaste * 0.85 +
            primaryWaste * 0.35 +
            rect.level * 18 +
            rect.sheetIndex * 2 +
            (orientation.rotated ? 4 : 0);

          if (!bestPlacement || score < bestPlacement.score) {
            bestPlacement = {
              rectIndex,
              width: orientation.width,
              height: orientation.height,
              rotated: orientation.rotated,
              score,
            };
          }
        }
      }

      return bestPlacement;
    };

    createSheetState(nextSheetIndex);

    for (const piece of sortedPieces) {
      let isPlaced = false;

      while (!isPlaced) {
        const placement = findBestPlacement(piece);

        if (!placement) {
          if (!canFitFreshSheet(piece, firstCutDirection)) {
            unplacedPieces.push(piece);
            break;
          }

          nextSheetIndex += 1;
          createSheetState(nextSheetIndex);
          continue;
        }

        const targetRect = freeRects.splice(placement.rectIndex, 1)[0];
        const sheetState = sheetStates.get(targetRect.sheetIndex);

        if (!sheetState) {
          break;
        }

        const placedPiece: PlacedCutMapPiece = {
          ...piece,
          x: targetRect.x,
          y: targetRect.y,
          width: placement.width,
          height: placement.height,
          rotated: placement.rotated,
          sheetIndex: targetRect.sheetIndex,
          level: targetRect.level,
        };

        sheetState.pieces.push(placedPiece);
        sheetState.usedArea += placement.width * placement.height;
        if (placement.rotated) {
          rotatedPieces += 1;
        }

        if (targetRect.stage === "vertical") {
          const rightRect: FreeCutRect = {
            id: `${targetRect.id}-right`,
            sheetIndex: targetRect.sheetIndex,
            x: targetRect.x + placement.width + settings.kerf,
            y: targetRect.y,
            width: targetRect.width - placement.width - settings.kerf,
            height: targetRect.height,
            stage: "vertical",
            level: targetRect.level,
          };
          const bottomRect: FreeCutRect = {
            id: `${targetRect.id}-bottom`,
            sheetIndex: targetRect.sheetIndex,
            x: targetRect.x,
            y: targetRect.y + placement.height + settings.kerf,
            width: placement.width,
            height: targetRect.height - placement.height - settings.kerf,
            stage: "horizontal",
            level: targetRect.level + 1,
          };

          if (canKeepRect(rightRect)) {
            sheetState.cuts.push({
              id: `cut-${cutLineIndex + 1}`,
              x: targetRect.x + placement.width,
              y: targetRect.y,
              width: settings.kerf,
              height: targetRect.height,
              orientation: "vertical",
              level: targetRect.level,
            });
            cutLineIndex += 1;
            sheetState.cutLength += targetRect.height;
            sheetState.cutCount += 1;
            freeRects.push(rightRect);
          }

          if (canKeepRect(bottomRect)) {
            sheetState.cuts.push({
              id: `cut-${cutLineIndex + 1}`,
              x: targetRect.x,
              y: targetRect.y + placement.height,
              width: placement.width,
              height: settings.kerf,
              orientation: "horizontal",
              level: targetRect.level + 1,
            });
            cutLineIndex += 1;
            sheetState.cutLength += placement.width;
            sheetState.cutCount += 1;
            freeRects.push(bottomRect);
          }
        } else {
          const bottomRect: FreeCutRect = {
            id: `${targetRect.id}-bottom`,
            sheetIndex: targetRect.sheetIndex,
            x: targetRect.x,
            y: targetRect.y + placement.height + settings.kerf,
            width: targetRect.width,
            height: targetRect.height - placement.height - settings.kerf,
            stage: "horizontal",
            level: targetRect.level,
          };
          const rightRect: FreeCutRect = {
            id: `${targetRect.id}-right`,
            sheetIndex: targetRect.sheetIndex,
            x: targetRect.x + placement.width + settings.kerf,
            y: targetRect.y,
            width: targetRect.width - placement.width - settings.kerf,
            height: placement.height,
            stage: "vertical",
            level: targetRect.level + 1,
          };

          if (canKeepRect(bottomRect)) {
            sheetState.cuts.push({
              id: `cut-${cutLineIndex + 1}`,
              x: targetRect.x,
              y: targetRect.y + placement.height,
              width: targetRect.width,
              height: settings.kerf,
              orientation: "horizontal",
              level: targetRect.level,
            });
            cutLineIndex += 1;
            sheetState.cutLength += targetRect.width;
            sheetState.cutCount += 1;
            freeRects.push(bottomRect);
          }

          if (canKeepRect(rightRect)) {
            sheetState.cuts.push({
              id: `cut-${cutLineIndex + 1}`,
              x: targetRect.x + placement.width,
              y: targetRect.y,
              width: settings.kerf,
              height: placement.height,
              orientation: "vertical",
              level: targetRect.level + 1,
            });
            cutLineIndex += 1;
            sheetState.cutLength += placement.height;
            sheetState.cutCount += 1;
            freeRects.push(rightRect);
          }
        }

        isPlaced = true;
      }
    }

    const sheets = Array.from(sheetStates.values())
      .sort((left, right) => left.index - right.index)
      .map((sheetState) => {
        const offcuts = freeRects
          .filter((rect) => rect.sheetIndex === sheetState.index)
          .map((rect) => ({
            id: rect.id,
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
            area: rect.width * rect.height,
          }))
          .sort((left, right) => right.area - left.area);
        const offcutArea = offcuts.reduce((sum, item) => sum + item.area, 0);
        const largestOffcut = offcuts[0]
          ? {
              width: offcuts[0].width,
              height: offcuts[0].height,
              area: offcuts[0].area,
            }
          : null;

        return {
          index: sheetState.index,
          pieces: sheetState.pieces,
          cuts: sheetState.cuts,
          offcuts,
          offcutArea,
          largestOffcut,
          usedArea: sheetState.usedArea,
          usableArea: workingArea.width * workingArea.height,
          cutLength: sheetState.cutLength,
          cutCount: sheetState.cutCount,
          workingArea: sheetState.workingArea,
        };
      });
    const totalUsedArea = sheets.reduce(
      (sum, sheetState) => sum + sheetState.usedArea,
      0,
    );
    const totalUsableArea =
      sheets.length * workingArea.width * workingArea.height;
    const totalCutLength = sheets.reduce(
      (sum, sheetState) => sum + sheetState.cutLength,
      0,
    );
    const totalCutCount = sheets.reduce(
      (sum, sheetState) => sum + sheetState.cutCount,
      0,
    );
    const totalOffcutArea = sheets.reduce(
      (sum, sheetState) => sum + sheetState.offcutArea,
      0,
    );
    const largestOffcut =
      sheets
        .map((sheetState) => sheetState.largestOffcut)
        .filter(
          (item): item is NonNullable<CutMapSheet["largestOffcut"]> =>
            item !== null,
        )
        .sort((left, right) => right.area - left.area)[0] ?? null;

    return {
      sheets,
      unplacedPieces,
      totalPieces: pieces.length,
      placedPieces: pieces.length - unplacedPieces.length,
      utilization: totalUsableArea > 0 ? totalUsedArea / totalUsableArea : 0,
      cutLength: totalCutLength,
      cutCount: totalCutCount,
      rotatedPieces,
      offcutArea: totalOffcutArea,
      largestOffcut,
      firstCutDirection,
    } satisfies CutMapResult;
  };

  // Раскрой полосами, как в GibLab: обычно на лист-два меньше прежнего
  // пораздельного размещения. Прежний остаётся запасным вариантом.
  const buildByStrips = (): CutMapResult => {
    const byId = new Map(pieces.map((piece) => [piece.id, piece]));
    const optimized = optimizeCutting(
      pieces,
      workingArea.width,
      workingArea.height,
      settings.kerf,
      settings.firstCutDirection === "auto"
        ? ["vertical", "horizontal"]
        : [settings.firstCutDirection],
    );
    let cutLineIndex = 0;
    const sheets: CutMapSheet[] = optimized.sheets.map((layout, index) => {
      const sheetIndex = index + 1;
      const offcuts = layout.offcuts
        .filter((rect) => rect.width >= 1 && rect.height >= 1)
        .map((rect, offcutIndex) => ({
          id: `sheet-${sheetIndex}-offcut-${offcutIndex + 1}`,
          x: workingArea.x + rect.x,
          y: workingArea.y + rect.y,
          width: rect.width,
          height: rect.height,
          area: rect.width * rect.height,
        }))
        .sort((left, right) => right.area - left.area);

      return {
        index: sheetIndex,
        pieces: layout.placements.flatMap((placement) => {
          const piece = byId.get(placement.id);
          return piece
            ? [
                {
                  ...piece,
                  x: workingArea.x + placement.x,
                  y: workingArea.y + placement.y,
                  width: placement.width,
                  height: placement.height,
                  rotated: placement.rotated,
                  sheetIndex,
                  level: placement.level,
                },
              ]
            : [];
        }),
        cuts: layout.cuts.map((cut) => {
          cutLineIndex += 1;
          return {
            id: `cut-${cutLineIndex}`,
            x: workingArea.x + cut.x,
            y: workingArea.y + cut.y,
            width: cut.width,
            height: cut.height,
            orientation: cut.orientation,
            level: cut.level,
          };
        }),
        offcuts,
        offcutArea: offcuts.reduce((sum, item) => sum + item.area, 0),
        largestOffcut: offcuts[0]
          ? {
              width: offcuts[0].width,
              height: offcuts[0].height,
              area: offcuts[0].area,
            }
          : null,
        usedArea: layout.usedArea,
        usableArea: workingArea.width * workingArea.height,
        cutLength: layout.cuts.reduce((sum, cut) => sum + cut.length, 0),
        cutCount: layout.cuts.length,
        workingArea: { ...workingArea },
      };
    });
    const unplacedIds = new Set(optimized.unplacedIds);
    const usedArea = sheets.reduce((sum, item) => sum + item.usedArea, 0);
    const usableArea = sheets.length * workingArea.width * workingArea.height;
    const largestOffcut =
      sheets
        .map((item) => item.largestOffcut)
        .filter(
          (item): item is NonNullable<CutMapSheet["largestOffcut"]> =>
            item !== null,
        )
        .sort((left, right) => right.area - left.area)[0] ?? null;

    return {
      sheets,
      unplacedPieces: pieces.filter((piece) => unplacedIds.has(piece.id)),
      totalPieces: pieces.length,
      placedPieces: pieces.length - unplacedIds.size,
      utilization: usableArea > 0 ? usedArea / usableArea : 0,
      cutLength: sheets.reduce((sum, item) => sum + item.cutLength, 0),
      cutCount: sheets.reduce((sum, item) => sum + item.cutCount, 0),
      rotatedPieces: sheets.reduce(
        (sum, item) =>
          sum + item.pieces.filter((piece) => piece.rotated).length,
        0,
      ),
      offcutArea: sheets.reduce((sum, item) => sum + item.offcutArea, 0),
      largestOffcut,
      firstCutDirection: optimized.sheets[0]?.direction ?? fallbackDirection,
    };
  };

  const candidates = [
    ...(workingArea.width > 0 && workingArea.height > 0
      ? [buildByStrips()]
      : []),
    ...(settings.firstCutDirection === "auto"
      ? [buildByDirection("vertical"), buildByDirection("horizontal")]
      : [buildByDirection(settings.firstCutDirection)]),
  ];

  return candidates.reduce((bestResult, candidate) => {
    if (candidate.unplacedPieces.length !== bestResult.unplacedPieces.length) {
      return candidate.unplacedPieces.length < bestResult.unplacedPieces.length
        ? candidate
        : bestResult;
    }

    if (candidate.sheets.length !== bestResult.sheets.length) {
      return candidate.sheets.length < bestResult.sheets.length
        ? candidate
        : bestResult;
    }

    if (Math.abs(candidate.utilization - bestResult.utilization) > 0.0001) {
      return candidate.utilization > bestResult.utilization
        ? candidate
        : bestResult;
    }

    if (candidate.cutCount !== bestResult.cutCount) {
      return candidate.cutCount < bestResult.cutCount ? candidate : bestResult;
    }

    if (Math.abs(candidate.cutLength - bestResult.cutLength) > 0.5) {
      return candidate.cutLength < bestResult.cutLength
        ? candidate
        : bestResult;
    }

    if (candidate.rotatedPieces !== bestResult.rotatedPieces) {
      return candidate.rotatedPieces < bestResult.rotatedPieces
        ? candidate
        : bestResult;
    }

    return bestResult;
  });
}

function MetricTile({
  label,
  value,
  muted = false,
}: {
  label: string;
  value: string;
  muted?: boolean;
}) {
  return (
    <div
      className={cn(
        "min-w-0 overflow-hidden rounded-[14px] border px-3 py-2.5",
        muted
          ? "border-[color:var(--line)] bg-[var(--surface-strong)]"
          : "border-white/10 bg-white/6",
      )}
    >
      <p
        className={cn(
          "truncate text-xs font-medium",
          muted ? "text-[var(--muted)]" : "text-white/54",
        )}
      >
        {label}
      </p>
      <p
        className={cn(
          "mt-1 text-[13px] leading-5 font-semibold break-words",
          muted ? "text-[var(--foreground)]" : "text-white",
        )}
      >
        {value}
      </p>
    </div>
  );
}

function ContextField({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail?: string;
}) {
  return (
    <div className="min-w-0 rounded-[14px] border border-[color:var(--line)] bg-[var(--surface-strong)] px-3 py-2.5 sm:px-4 sm:py-3">
      <p className="truncate text-xs font-medium text-[var(--muted)]">
        {label}
      </p>
      <p className="mt-1 truncate text-[13px] font-medium text-[var(--foreground)] sm:text-sm">
        {value}
      </p>
      {detail ? (
        <p className="mt-1 truncate text-[11px] text-[var(--muted)] sm:text-[12px]">
          {detail}
        </p>
      ) : null}
    </div>
  );
}

// Строка «Материал: …» над деталями. Пока клиент не выбрал материал сам,
// она жёлтая и просит проверить: первая плита списка подставляется сама.
function MaterialCheckBar({
  label,
  needsCheck,
  locked,
  onChange,
  onConfirm,
}: {
  label: string;
  needsCheck: boolean;
  locked: boolean;
  onChange: () => void;
  onConfirm: () => void;
}) {
  if (needsCheck) {
    return (
      <div
        role="alert"
        className="mt-4 grid gap-2 rounded-2xl border border-[#e8b45a]/60 bg-[#fdf3dc] p-3 text-[#5c3a06] sm:flex sm:items-center sm:justify-between sm:gap-3"
      >
        <p className="flex min-w-0 items-start gap-2 text-[13px] leading-5 sm:text-sm">
          <TriangleAlert
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0"
          />
          <span className="min-w-0">
            Материал выбран сам: <span className="font-semibold">{label}</span>.
            Это ваша плита?
          </span>
        </p>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={onChange}
            className="inline-flex min-h-10 flex-1 items-center justify-center rounded-full bg-[#5c3a06] px-4 text-[13px] font-semibold text-white sm:flex-none"
          >
            Выбрать плиту
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="inline-flex min-h-10 flex-1 items-center justify-center rounded-full border border-[#5c3a06]/40 px-4 text-[13px] font-semibold sm:flex-none"
          >
            Да, эта
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="mt-4 flex min-w-0 items-center justify-between gap-3 rounded-2xl border border-[color:var(--line)] bg-[var(--surface-strong)] px-3 py-2 text-[13px] sm:text-sm">
      <p className="min-w-0 truncate text-[var(--muted)]">
        Материал:{" "}
        <span className="font-medium text-[var(--foreground)]">{label}</span>
      </p>
      {locked ? null : (
        <button
          type="button"
          onClick={onChange}
          className="shrink-0 text-[var(--accent)] underline underline-offset-2"
        >
          Сменить
        </button>
      )}
    </div>
  );
}

const initialCuttingRequestDraft: CuttingRequestDraft = {
  contactName: "",
  contactPhone: "",
  contactEmail: "",
  messengerType: "",
  messengerHandle: "",
  comment: "",
};

function getCuttingRequestMaterialLabel({
  productContext,
  activePreset,
  material,
  sheet,
}: {
  productContext: CalculatorProductContext | null;
  activePreset: CalculatorPreset | null;
  material: MaterialOption;
  sheet: SheetFormat;
}) {
  const usesPresetValues = Boolean(
    activePreset &&
    activePreset.materialId === material.id &&
    activePreset.sheetPresetId === sheet.id,
  );

  if (productContext) {
    const productLabel = `${productContext.brand} · ${productContext.name}`;
    return usesPresetValues
      ? `${productLabel} · ${sheet.label}`
      : `${productLabel} · ${material.label} · ${sheet.label}`;
  }

  if (activePreset && usesPresetValues) {
    // Подпись готового материала уже «Материал: ЛДСП 16 мм · 2800 × 2070 мм»:
    // без приставки и без второго размера листа.
    const label = activePreset.label.replace(/^Материал:\s*/, "");
    return label.includes(sheet.label) ? label : `${label} · ${sheet.label}`;
  }

  return `${material.label} · ${sheet.label}`;
}

function buildCuttingRequestMessage({
  materialLabel,
  sheetLabel,
  groupLines,
  workshopOnly,
  multiMaterial,
  edgeThicknessLabel,
  edgeThickness2Label = "",
  calculation,
  cutMap,
  estimate,
  workshopRows,
  comment,
  drillingNotes = [],
}: {
  materialLabel: string;
  sheetLabel: string;
  // Раскрой по материалам: «А. ЛДСП … : 18 дет., 2 листа, ≈ 9 800 сом».
  groupLines: string[];
  // Операции, которых нет в файле GibLab (кромка по срезу угла).
  workshopOnly: string[];
  multiMaterial: boolean;
  edgeThicknessLabel: string;
  // Вторая кромка другой толщины; "" — нет.
  edgeThickness2Label?: string;
  calculation: {
    totalPieces: number;
    totalAreaSqM: number;
    totalContourCutMeters: number;
    totalEdgeMeters: number;
    totalEdgeMeters2?: number;
  };
  cutMap: {
    sheets: Array<{ index: number }>;
    placedPieces: number;
    totalPieces: number;
    cutLength: number;
    utilization: number;
  };
  estimate: {
    totalEstimate: number;
    edgeTapes: Array<{
      name: string;
      meters: number;
      price: number;
      cost: number;
    }>;
    drilling: ReturnType<typeof priceDrilling>;
    milling: { curve: number; bevel: number; groove: number; chamfer: number };
    millingCost: number;
  };
  workshopRows: WorkshopRow[];
  comment: string;
  drillingNotes?: string[];
}) {
  const lines = [
    `Материал: ${materialLabel}`,
    `Формат листа: ${sheetLabel}`,
    ...(groupLines.length > 0 ? ["Раскрой по материалам:", ...groupLines] : []),
    `Позиций: ${workshopRows.length}`,
    `Деталей: ${calculation.totalPieces}`,
    `Площадь деталей: ${calculation.totalAreaSqM.toFixed(2)} м²`,
    `Рез по карте: ${(cutMap.cutLength / 1000).toFixed(1)} м`,
    `Контур деталей: ${calculation.totalContourCutMeters.toFixed(1)} м`,
    ...(edgeThickness2Label && (calculation.totalEdgeMeters2 ?? 0) > 0
      ? [
          `Кромка ${edgeThicknessLabel}: ${(calculation.totalEdgeMeters - (calculation.totalEdgeMeters2 ?? 0)).toFixed(1)} м`,
          `Кромка ${edgeThickness2Label}: ${(calculation.totalEdgeMeters2 ?? 0).toFixed(1)} м (отдельные стороны — см. детали)`,
        ]
      : [
          `Кромка ${edgeThicknessLabel}: ${calculation.totalEdgeMeters.toFixed(1)} м`,
        ]),
    ...estimate.edgeTapes.map(
      (tape) =>
        `Лента ${tape.name}: ${tape.meters.toFixed(1)} м × ${formatPrice(tape.price)} — ${formatPrice(Math.round(tape.cost))}`,
    ),
    `Листов по карте: ${cutMap.sheets.length}`,
    `Размещено: ${cutMap.placedPieces} из ${cutMap.totalPieces}`,
    ...(multiMaterial
      ? []
      : [`КИМ: ${(cutMap.utilization * 100).toFixed(0)}%`]),
    ...(estimate.drilling.holes > 0
      ? [
          `Присадка: ${estimate.drilling.holes} отв. — ${formatPrice(Math.round(estimate.drilling.cost))} (${estimate.drilling.rows
            .map(
              (row) =>
                `Ø${row.diameter} × ${row.holes}${row.price === null ? ", без цены" : ""}`,
            )
            .concat(
              estimate.drilling.workRows.map(
                (row) => `${row.label} × ${row.holes}`,
              ),
            )
            .join("; ")})`,
        ]
      : []),
    ...(estimate.millingCost > 0
      ? [
          `Фрезеровка: ${[
            estimate.milling.curve > 0
              ? `скругления ${estimate.milling.curve.toFixed(2)} м`
              : "",
            estimate.milling.bevel > 0
              ? `скосы ${estimate.milling.bevel.toFixed(2)} м`
              : "",
            estimate.milling.groove > 0
              ? `пазы ${estimate.milling.groove.toFixed(2)} м`
              : "",
            estimate.milling.chamfer > 0
              ? `срезы и вырезы углов ${estimate.milling.chamfer.toFixed(2)} м`
              : "",
          ]
            .filter(Boolean)
            .join(", ")} — ${formatPrice(Math.round(estimate.millingCost))}`,
        ]
      : []),
    `Ориентир: ${formatPrice(Math.round(estimate.totalEstimate))}`,
    "",
    "Детали:",
    ...workshopRows.flatMap((row, index) => [
      ...(multiMaterial &&
      row.groupLetter !== workshopRows[index - 1]?.groupLetter
        ? [`${row.groupLetter}. ${row.groupLabel}`]
        : []),
      `${row.sequence}. ${row.title} — ${row.sizeLabel} · ${row.quantity} шт. · ${row.edgeLabel} · ${row.orientationLabel} · ${row.sheetsLabel}`,
    ]),
  ];

  if (workshopOnly.length > 0) {
    lines.push(
      "",
      "Для цеха отдельно (GibLab не ставит кромку на срез угла):",
      ...workshopOnly,
    );
  }

  if (drillingNotes.length > 0) {
    lines.push(
      "",
      "Присадка и фрезеровка с чертежа (программа в файле GibLab):",
      ...drillingNotes,
    );
  }

  if (comment.trim()) {
    lines.push("", "Комментарий клиента:", comment.trim());
  }

  return lines.join("\n");
}

type CutCalculatorProps = {
  productContext?: CalculatorProductContext | null;
  materials: MaterialOption[];
  sheets: SheetFormat[];
  presets: CalculatorPreset[];
  /** Вошедший клиент: имя и телефон берём из кабинета, не спрашиваем. */
  account?: AccountContact | null;
};

export function CutCalculator({
  productContext = null,
  materials,
  sheets,
  presets,
  account = null,
}: CutCalculatorProps) {
  const { items: cartItems } = useCart();
  // Цены сайта из «Прайс работ» в админке.
  const sitePrices = useSiteCuttingPrices();
  const cuttingSiteIncentive = useMemo(
    () => buildCuttingSiteIncentive(sitePrices),
    [sitePrices],
  );
  const fallbackMaterial = materials[0];
  const fallbackSheet = sheets[0];
  const defaultPresetId = presets[0]?.id ?? null;

  const [manualPresetId, setManualPresetId] =
    useState<CalculatorPresetId | null>(defaultPresetId);
  // Клиент сам выбрал или подтвердил материал. Первая плита списка
  // подставляется сама — без подтверждения заявка могла уйти не на ту плиту.
  const [defaultMaterialConfirmed, setDefaultMaterialConfirmed] =
    useState(false);
  const [materialPresetScope, setMaterialPresetScope] =
    useState<MaterialPresetScope>("all");
  const [materialSearch, setMaterialSearch] = useState("");
  const [manualThicknessMm, setManualThicknessMm] = useState("");
  const [manualSheetWidthMm, setManualSheetWidthMm] = useState("");
  const [manualSheetHeightMm, setManualSheetHeightMm] = useState("");
  const [edgeThicknessMm, setEdgeThicknessMm] = useState("1");
  const [edgeWidthMm, setEdgeWidthMm] = useState("");
  // Вторая кромка другой толщины на отдельных сторонах деталей.
  const [edgeThickness2Mm, setEdgeThickness2Mm] = useState("");
  const [details, setDetails] = useState<DetailRow[]>(createInitialRows);
  // Другие материалы заказа: фасады из МДФ, ХДФ задних стенок и т. п.
  const [extraPresetIds, setExtraPresetIds] = useState<string[]>([]);
  // Название нового декора, если его нет в списке плит сайта.
  const [newDecorName, setNewDecorName] = useState("");
  const [requestDraft, setRequestDraft] = useState<CuttingRequestDraft>(() => ({
    ...initialCuttingRequestDraft,
    contactName: account?.name ?? "",
    contactPhone: account?.phone ?? "",
    contactEmail: account?.email ?? "",
  }));
  // Клиент вошёл в кабинет и там есть имя и телефон — форму контактов не
  // показываем, заявка уходит с данными кабинета. «Изменить» открывает поля.
  const accountContactComplete = isAccountContactComplete(account);
  const [contactFromAccount, setContactFromAccount] = useState(
    accountContactComplete,
  );
  const usesAccountContact = accountContactComplete && contactFromAccount;
  const contactDraft = useMemo<CuttingRequestDraft>(
    () =>
      usesAccountContact && account
        ? {
            ...requestDraft,
            contactName: account.name.trim(),
            contactPhone: account.phone.trim(),
            contactEmail: account.email || requestDraft.contactEmail,
            // Поля мессенджера скрыты: связь — звонком на номер кабинета.
            messengerType: "",
            messengerHandle: "",
          }
        : requestDraft,
    [account, requestDraft, usesAccountContact],
  );
  const [requestFeedback, setRequestFeedback] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);
  // Заявка принята: вместо формы — экран «Заявка принята» с номером.
  const [sentRequest, setSentRequest] = useState<{
    number: string | null;
    inAccount: boolean;
    phone: string;
    // Раскрой на момент отправки: изменили детали — экран «принята» уходит.
    signature: string;
  } | null>(null);
  // Подсветка пустых обязательных полей после нажатия «Отправить».
  const [contactErrors, setContactErrors] = useState<{
    name?: boolean;
    phone?: boolean;
    messenger?: boolean;
  }>({});
  const [submittedProjectReference, setSubmittedProjectReference] = useState<{
    number: string;
    signature: string;
  } | null>(null);
  // Отправка заявки: замок от двойного нажатия и ключ этой отправки.
  // Пока ответ не пришёл, кнопка заблокирована; повтор с тем же ключом
  // сервер не превращает во вторую заявку.
  const [isSubmittingRequest, setIsSubmittingRequest] = useState(false);
  const submitLockRef = useRef(false);
  // Ключ живёт, пока отправляется то же самое; другой проект — новый ключ.
  const submitKeyRef = useRef<{ key: string; signature: string } | null>(null);
  const [attachments, setAttachments] = useState<File[]>([]);
  const [isPreparingAttachments, setIsPreparingAttachments] = useState(false);
  const [restoredDraftAt, setRestoredDraftAt] = useState<string | null>(null);
  // Плита, на которой остались детали черновика после перехода с карточки
  // другой плиты.
  const [keptDraftPreset, setKeptDraftPreset] = useState<{
    id: string;
    label: string;
  } | null>(null);
  const draftReadyRef = useRef(false);
  // savedAt черновика, который подняли при открытии: по нему сверяем,
  // относится ли сохранённое положение на странице к этому раскрою.
  const restoredSavedAtRef = useRef("");
  const persistRef = useRef<() => void>(() => {});
  const attachmentInputRef = useRef<HTMLInputElement>(null);
  const calculatorSectionRef = useRef<HTMLElement>(null);
  const [showStickySummary, setShowStickySummary] = useState(false);

  useEffect(() => {
    const section = calculatorSectionRef.current;
    const requestForm = document.getElementById("cut-request-form");

    if (!section || !requestForm || !("IntersectionObserver" in window)) {
      return;
    }

    let sectionVisible = false;
    let formVisible = false;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === section) sectionVisible = entry.isIntersecting;
        if (entry.target === requestForm) formVisible = entry.isIntersecting;
      }
      setShowStickySummary(sectionVisible && !formVisible);
    });

    observer.observe(section);
    observer.observe(requestForm);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const draft = readCalculatorDraft();

    if (draft) {
      // Пришли с карточки другой плиты: детали черновика были на прошлой
      // основной плите. Оставляем их на ней (отдельный материал заказа), а
      // новая плита — для новых деталей. Перенести их можно одной кнопкой.
      const openedPreset = findPresetByContext(presets, productContext);
      const previousMainId = draft.settings?.mainPresetId ?? null;
      const previousMain =
        openedPreset && previousMainId && previousMainId !== openedPreset.id
          ? findPresetById(presets, previousMainId)
          : null;
      const keepOnPrevious = (row: DetailRow) =>
        !row.presetId && Boolean(row.width || row.height);
      const pinToPrevious =
        previousMain !== null && draft.details.some(keepOnPrevious);
      const restoredDetails = pinToPrevious
        ? draft.details.map((row) =>
            keepOnPrevious(row) ? { ...row, presetId: previousMain.id } : row,
          )
        : draft.details;

      // Черновик живёт в localStorage и доступен только после гидратации.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDetails(restoredDetails);
      if (pinToPrevious) {
        setKeptDraftPreset({ id: previousMain.id, label: previousMain.label });
      }
      setRequestDraft((current) => ({
        ...current,
        ...Object.fromEntries(
          Object.entries(draft.contact).filter(
            ([key, value]) => value || key === "messengerType",
          ),
        ),
        comment: draft.settings?.comment ?? current.comment,
      }));
      setRestoredDraftAt(draft.savedAt || null);
      restoredSavedAtRef.current = draft.savedAt;

      const settings = draft.settings;
      if (settings) {
        if (
          settings.presetId &&
          presets.some((preset) => preset.id === settings.presetId)
        ) {
          setManualPresetId(settings.presetId);
        }
        setManualThicknessMm(settings.manualThicknessMm);
        setManualSheetWidthMm(settings.manualSheetWidthMm);
        setManualSheetHeightMm(settings.manualSheetHeightMm);
        setEdgeThicknessMm(settings.edgeThicknessMm);
        setEdgeWidthMm(settings.edgeWidthMm);
        setEdgeThickness2Mm(settings.edgeThickness2Mm ?? "");
        setExtraPresetIds(
          pinToPrevious && !settings.extraPresetIds.includes(previousMain.id)
            ? [...settings.extraPresetIds, previousMain.id]
            : settings.extraPresetIds,
        );
      }
    }

    try {
      const handedPresetId = window.localStorage.getItem(
        CALCULATOR_PRESET_HANDOFF_KEY,
      );

      if (handedPresetId) {
        window.localStorage.removeItem(CALCULATOR_PRESET_HANDOFF_KEY);

        if (presets.some((preset) => preset.id === handedPresetId)) {
          setManualPresetId(handedPresetId);
        }
      }
    } catch {
      // Хранилище недоступно: материал клиент выберет сам.
    }

    draftReadyRef.current = true;
    // Читаем один раз при открытии страницы.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cartProductSlugs = useMemo(
    () => new Set(cartItems.map((item) => item.productSlug)),
    [cartItems],
  );
  const cartPresets = useMemo(
    () => presets.filter((preset) => cartProductSlugs.has(preset.id)),
    [cartProductSlugs, presets],
  );
  const scopedPresets = materialPresetScope === "cart" ? cartPresets : presets;
  const visiblePresets = useMemo(
    () =>
      scopedPresets.filter((preset) =>
        matchesMaterialSearch(preset, materialSearch, materials, sheets),
      ),
    [materialSearch, materials, scopedPresets, sheets],
  );

  const lockedPreset = findPresetByContext(presets, productContext);
  const importMaterialMatching = useMemo<
    Omit<ImportMaterialMatching, "suggest"> & {
      matchable: Array<CalculatorPreset & { thicknessMm: number | null }>;
    }
  >(() => {
    const materialById = new Map(materials.map((item) => [item.id, item]));
    const sheetById = new Map(sheets.map((item) => [item.id, item]));
    const matchable = presets
      .filter((preset) => materialById.has(preset.materialId))
      .map((preset) => ({
        ...preset,
        thicknessMm: materialById.get(preset.materialId)?.thicknessMm ?? null,
      }));
    const labelById = new Map(
      presets.map((preset) => {
        const sheetLabel = sheetById.get(preset.sheetPresetId)?.label ?? "";
        const label = preset.label.replace(/^Материал:\s*/, "");
        return [
          preset.id,
          sheetLabel && !label.includes(sheetLabel)
            ? `${label} · ${sheetLabel}`
            : label,
        ];
      }),
    );
    const toOption = (preset: CalculatorPreset) => ({
      thicknessMm: materialById.get(preset.materialId)?.thicknessMm ?? null,
      id: preset.id,
      label: labelById.get(preset.id) ?? preset.label,
      sheetLabel: sheetById.get(preset.sheetPresetId)?.label ?? "",
    });

    return {
      matchable,
      all: matchable.map(toOption),
      ranked: (group) =>
        rankPresetsForMaterial(group.material, group.thickness, matchable).map(
          (item) => toOption(item.preset),
        ),
    };
  }, [materials, presets, sheets]);
  const activePreset =
    lockedPreset ??
    (manualPresetId ? findPresetById(presets, manualPresetId) : null);
  const baseSheet =
    (activePreset
      ? sheets.find((item) => item.id === activePreset.sheetPresetId)
      : null) ?? fallbackSheet;
  const presetMaterial = activePreset
    ? materials.find((item) => item.id === activePreset.materialId)
    : null;
  // Сколько листов уйдёт на материал загруженного файла — тот же раскрой,
  // что на шаге «Раскрой», ещё до переноса деталей в таблицу.
  const estimateImportSheets = useCallback(
    (
      details: ImportedDetail[],
      presetId: string | null,
      thickness: number,
    ): ImportSheetEstimate | null => {
      const preset =
        (presetId ? findPresetById(presets, presetId) : null) ??
        (thickness > 0 && thickness <= 5
          ? findPresetById(presets, HDF_PRESET_ID)
          : null);
      const sheet =
        (preset
          ? sheets.find((item) => item.id === preset.sheetPresetId)
          : null) ?? baseSheet;
      if (!sheet) return null;
      const rows: CutMapRow[] = details.map((detail, index) => ({
        id: `import-${index}`,
        title: detail.title,
        width: detail.length,
        height: detail.width,
        quantity: detail.quantity,
        edgedSides: normalizeEdgeSides(detail.edgedSides),
        orientationMode: detail.fixedGrain ? "fixed" : "free",
      }));
      const cutMap = buildCutMap(rows, sheet, defaultBasisSettings);
      return {
        sheets: cutMap.sheets.length,
        sheetLabel: sheet.label,
        unplaced: cutMap.unplacedPieces.length,
      };
    },
    [baseSheet, presets, sheets],
  );
  const presetSheetPrice = activePreset?.sheetPrice ?? null;
  // У товара из каталога материал считается по цене листа из его карточки
  // («Материалы» в админке): поменяли цену там — меняется и здесь.
  const baseMaterial = useMemo<MaterialOption>(() => {
    if (!presetMaterial) return fallbackMaterial;
    if (!presetSheetPrice) return presetMaterial;
    return {
      ...presetMaterial,
      pricePerSqM: presetPricePerSqM(
        presetSheetPrice,
        baseSheet,
        presetMaterial.pricePerSqM,
      ),
    };
  }, [baseSheet, fallbackMaterial, presetMaterial, presetSheetPrice]);
  const manualSizingAvailable = isManualSizingMaterial(baseMaterial);
  const manualThicknessValue = manualSizingAvailable
    ? parseManualSize(manualThicknessMm)
    : null;
  const manualSheetWidthValue = manualSizingAvailable
    ? parseManualSize(manualSheetWidthMm)
    : null;
  const manualSheetHeightValue = manualSizingAvailable
    ? parseManualSize(manualSheetHeightMm)
    : null;
  const manualSizingCustomized = Boolean(
    manualThicknessValue || manualSheetWidthValue || manualSheetHeightValue,
  );
  const material = useMemo<MaterialOption>(() => {
    if (!manualThicknessValue) {
      return baseMaterial;
    }

    return {
      ...baseMaterial,
      id: `${baseMaterial.id}-manual-${formatManualSize(manualThicknessValue)}`,
      label: getManualMaterialLabel(baseMaterial, manualThicknessValue),
      thicknessMm: manualThicknessValue,
    };
  }, [baseMaterial, manualThicknessValue]);
  const sheet = useMemo<SheetFormat>(() => {
    const width = manualSheetWidthValue ?? baseSheet.width;
    const height = manualSheetHeightValue ?? baseSheet.height;

    if (!manualSheetWidthValue && !manualSheetHeightValue) {
      return baseSheet;
    }

    return {
      ...baseSheet,
      id: `${baseSheet.id}-manual-${formatManualSize(width)}x${formatManualSize(
        height,
      )}`,
      label: getManualSheetLabel(width, height),
      width,
      height,
    };
  }, [baseSheet, manualSheetHeightValue, manualSheetWidthValue]);
  const isProductMode = Boolean(lockedPreset && productContext);
  const edgingAvailable = material ? material.edgeRatePerMeter > 0 : false;
  const edgeThicknessValue = parseManualSize(edgeThicknessMm) ?? 1;
  const edgeWidthValue =
    parseManualSize(edgeWidthMm) ?? getBandWidthForGibLab(material);
  const edgeThicknessLabel = `${formatManualSize(edgeThicknessValue)} мм`;
  const edgeWidthLabel = `${formatManualSize(edgeWidthValue)} мм`;
  const edgeSizeLabel = `${edgeThicknessLabel} × ${edgeWidthLabel}`;
  // Вторая кромка: своя толщина, ширина та же. Совпадает с основной —
  // значит её нет.
  const edgeThickness2Parsed = parseManualSize(edgeThickness2Mm);
  const edgeThickness2Value =
    edgeThickness2Parsed && edgeThickness2Parsed !== edgeThicknessValue
      ? edgeThickness2Parsed
      : null;
  const edgeThickness2Label = edgeThickness2Value
    ? `${formatManualSize(edgeThickness2Value)} мм`
    : "";
  const edgeSize2Label = edgeThickness2Value
    ? `${edgeThickness2Label} × ${edgeWidthLabel}`
    : "";

  const basisSettings = defaultBasisSettings;

  // Материалы заказа: основной с шага «Материал» и плиты, назначенные
  // деталям (фасады МДФ, ХДФ задних стенок…). Одинаковые по артикулу,
  // толщине и листу сливаются в одну группу раскроя.
  const materialGroups = useMemo(() => {
    const mainUsesPreset = Boolean(activePreset && !manualSizingCustomized);
    return planMaterialGroups({
      main: {
        material,
        sheet,
        article: mainUsesPreset
          ? activePreset!.sku || activePreset!.id
          : material.id,
        label: materialGroupLabel(
          getCuttingRequestMaterialLabel({
            productContext,
            activePreset,
            material,
            sheet,
          }),
          sheet.label,
        ),
        presetId: activePreset?.id ?? null,
      },
      wanted: [
        ...extraPresetIds,
        ...details.flatMap((row) => (row.presetId ? [row.presetId] : [])),
      ],
      presets,
      materials,
      sheets,
      fallbackMaterial,
      fallbackSheet,
      // У товара из каталога плита считается по цене листа из карточки.
      plateFor: (preset, own, sheetFormat) =>
        preset.sheetPrice
          ? {
              ...own,
              pricePerSqM: presetPricePerSqM(
                preset.sheetPrice,
                sheetFormat,
                own.pricePerSqM,
              ),
            }
          : own,
    });
  }, [
    activePreset,
    details,
    extraPresetIds,
    fallbackMaterial,
    fallbackSheet,
    manualSizingCustomized,
    material,
    materials,
    presets,
    productContext,
    sheet,
    sheets,
  ]);
  const calculation = useMemo(() => {
    const groupByKey = new Map(
      materialGroups.groups.map((group) => [group.key, group]),
    );
    const rows = details.map((detail) => {
      const groupKey = detail.presetId
        ? (materialGroups.keyByPreset.get(detail.presetId) ??
          MAIN_MATERIAL_GROUP)
        : MAIN_MATERIAL_GROUP;
      const rowMaterial = groupByKey.get(groupKey)?.material ?? material;
      const width = parsePositive(detail.width);
      const height = parsePositive(detail.height);
      const quantity = parsePositive(detail.quantity);
      const areaSqM = (width * height * quantity) / 1_000_000;
      const perimeterMeters = ((width + height) * 2 * quantity) / 1000;
      // Кромка по срезу угла считается метрами, как обычная кромка.
      const chamferEdge =
        millingMeters(width, height, detail.milling).chamferEdge * quantity;
      const edgeMeters =
        getEdgeMeters(width, height, quantity, detail.edgedSides) + chamferEdge;
      // Стороны второй кромки — только если она задана.
      const edgeSides2 = edgeThickness2Value
        ? normalizeEdgeSides(
            (detail.edgeSides2 ?? []).filter((side) =>
              detail.edgedSides.includes(side),
            ),
          )
        : [];
      const edgeMeters2 = getEdgeMeters(width, height, quantity, edgeSides2);
      const materialCost = areaSqM * rowMaterial.pricePerSqM;
      // По ценам сайта распил считается за лист и в строку детали не входит.
      const edgeCost = edgeMeters * sitePrices.edge;
      const hardwareDrill = detail.hardware?.length
        ? holesToDrillCounts(
            hardwareHoles(
              detail.hardware,
              width,
              height,
              rowMaterial.thicknessMm ?? 16,
            ),
          )
        : undefined;
      // Минификс, конфирмат и шкант в торец — по своей цене из прайса.
      const work = detail.hardware?.length
        ? hardwareWorkHoles(
            detail.hardware,
            width,
            height,
            rowMaterial.thicknessMm ?? 16,
          )
        : undefined;

      return {
        ...detail,
        groupKey,
        ...(hardwareDrill
          ? { drill: mergeDrillCounts(detail.drill, hardwareDrill) }
          : {}),
        ...(work?.length ? { work } : {}),
        width,
        height,
        quantity,
        areaSqM,
        perimeterMeters,
        edgeMeters,
        edgeSides2,
        edgeMeters2,
        lineTotal: materialCost + edgeCost,
      };
    });

    return {
      rows,
      totalPieces: rows.reduce((sum, row) => sum + row.quantity, 0),
      totalAreaSqM: rows.reduce((sum, row) => sum + row.areaSqM, 0),
      totalContourCutMeters: rows.reduce(
        (sum, row) => sum + row.perimeterMeters,
        0,
      ),
      totalEdgeMeters: rows.reduce((sum, row) => sum + row.edgeMeters, 0),
      totalEdgeMeters2: rows.reduce((sum, row) => sum + row.edgeMeters2, 0),
      sheetAreaSqM: (sheet.width * sheet.height) / 1_000_000,
    };
  }, [
    details,
    edgeThickness2Value,
    material,
    materialGroups,
    sheet,
    sitePrices,
  ]);

  // Раскрой большого проекта считается заметное время: поля ввода
  // обновляются сразу, карта листов — следом. Каждый материал — своя
  // карта, свои листы и своя стоимость.
  const deferredRows = useDeferredValue(calculation.rows);
  const cutGroups = useMemo(() => {
    const groups = materialGroups.groups
      .map((group) => {
        const rows = deferredRows.filter((row) => row.groupKey === group.key);
        const liveRows = calculation.rows.filter(
          (row) => row.groupKey === group.key,
        );
        return { ...group, rows, liveRows };
      })
      .filter(
        (group) =>
          group.key === MAIN_MATERIAL_GROUP ||
          group.liveRows.length > 0 ||
          extraPresetIds.includes(group.presetId ?? ""),
      );
    // Основной материал без деталей при других материалах не показываем.
    const visible =
      groups.length > 1 &&
      groups[0].liveRows.every((row) => !row.width || !row.height)
        ? groups.slice(1)
        : groups;
    return visible.map((group, index) => {
      const cutMap = buildCutMap(group.rows, group.sheet, basisSettings);
      // Деталь больше листа (за вычетом торцовки, с учётом текстуры) не
      // добавляет лишний лист: заявку с ней не отправить.
      const oversized = group.liveRows.filter(
        (row) =>
          row.width > 0 &&
          row.height > 0 &&
          row.quantity > 0 &&
          !fitsSheet(
            {
              length: row.width,
              width: row.height,
              grain: row.orientationMode,
            },
            { length: group.sheet.width, width: group.sheet.height },
            basisSettings.edgeTrim,
          ),
      );
      const sheetCount = cutMap.sheets.length;
      const sheetAreaSqM = (group.sheet.width * group.sheet.height) / 1_000_000;
      const materialCost =
        sheetCount * sheetAreaSqM * group.material.pricePerSqM;
      // ХДФ режется по своей цене за лист («Другие материалы»).
      const cuttingCost =
        sheetCount * (group.hdf ? sitePrices.hdfSheet : sitePrices.sheet);
      const edgeMeters = group.liveRows.reduce(
        (sum, row) => sum + row.edgeMeters,
        0,
      );
      const edgeMeters2 = group.liveRows.reduce(
        (sum, row) => sum + row.edgeMeters2,
        0,
      );
      // Кромочная лента в тон плите (товар из «Кромки»): метры × цена.
      // Вторая кромка — своя лента своей толщины.
      const groupTapes = group.presetId
        ? findPresetById(presets, group.presetId)?.edgeTapes
        : null;
      const edgeTapeLines = [
        { meters: edgeMeters - edgeMeters2, thickness: edgeThicknessValue },
        { meters: edgeMeters2, thickness: edgeThickness2Value ?? 0 },
      ]
        .filter((line) => line.meters > 0.0001)
        .map((line) => {
          const tape = pickEdgeTape(groupTapes, line.thickness, edgeWidthValue);
          return {
            meters: line.meters,
            tape,
            cost: tape ? line.meters * tape.price : 0,
          };
        });
      const edgeTapeCost = edgeTapeLines.reduce(
        (sum, line) => sum + line.cost,
        0,
      );
      const drilling = priceDrilling(
        group.liveRows,
        sitePrices.drilling,
        sitePrices,
      );
      const milling = group.liveRows.reduce((sum, row) => {
        const meters = millingMeters(row.width, row.height, row.milling);
        return (
          sum +
          (meters.curve * sitePrices.milling +
            meters.bevel * sitePrices.bevel +
            meters.groove * sitePrices.groove +
            meters.chamfer * sitePrices.cornerCut) *
            row.quantity
        );
      }, 0);
      return {
        ...group,
        letter: groupLetter(index),
        cutMap,
        oversized,
        sheetCount,
        materialCost,
        cuttingCost,
        edgeMeters,
        edgeMeters2,
        edgeTapeLines,
        edgeTapeCost,
        total:
          materialCost +
          cuttingCost +
          edgeMeters * sitePrices.edge +
          edgeTapeCost +
          drilling.cost +
          milling,
      };
    });
  }, [
    basisSettings,
    calculation.rows,
    deferredRows,
    edgeThickness2Value,
    edgeThicknessValue,
    edgeWidthValue,
    extraPresetIds,
    materialGroups,
    presets,
    sitePrices,
  ]);
  const multiMaterial = cutGroups.length > 1;
  // Показываем поправку только при расхождении из-за округления по группам.
  const rounding =
    Math.round(cutGroups.reduce((sum, g) => sum + g.total, 0)) -
    cutGroups.reduce((sum, g) => sum + Math.round(g.total), 0);
  const roundingNote = rounding
    ? `Округление общей суммы по материалам ${rounding > 0 ? "+" : ""}${formatPrice(rounding)}`
    : "";
  const [mapGroupKey, setMapGroupKey] = useState(MAIN_MATERIAL_GROUP);
  const mapGroup =
    cutGroups.find((group) => group.key === mapGroupKey) ?? cutGroups[0];
  // Карта на экране — выбранного материала.
  const cutMap = mapGroup.cutMap;
  const mapSheet = mapGroup.sheet;
  const placedPieces = cutGroups.reduce(
    (sum, group) => sum + group.cutMap.placedPieces,
    0,
  );
  // Детали, которые не помещаются в свой лист: заявка не уходит, пока их
  // не уменьшат или не выберут другой лист.
  const sheetBlockers = cutGroups.flatMap((group) => {
    const oversizedIds = new Set(group.oversized.map((row) => row.id));
    const unplaced = [
      ...new Map(
        group.cutMap.unplacedPieces
          .filter((piece) => !oversizedIds.has(getSourceRowId(piece.id)))
          .map((piece) => [getSourceRowId(piece.id), piece]),
      ).values(),
    ];
    return [
      ...group.oversized.map((row) => ({
        id: row.id,
        groupLabel: group.label,
        sheetLabel: group.sheet.label,
        title: row.group ? `${row.group.label}: ${row.title}` : row.title,
        size: `${row.width} × ${row.height} мм`,
        grain: row.orientationMode,
      })),
      ...unplaced.map((piece) => {
        const row = group.liveRows.find(
          (item) => item.id === getSourceRowId(piece.id),
        );
        return {
          id: getSourceRowId(piece.id),
          groupLabel: group.label,
          sheetLabel: group.sheet.label,
          title: row?.group
            ? `${row.group.label}: ${row.title}`
            : (row?.title ?? piece.title),
          size: `${piece.width} × ${piece.height} мм`,
          grain: piece.orientationMode,
        };
      }),
    ];
  });
  // Деталь с плитой, которой нет в калькуляторе (например, ХДФ из
  // конструктора убрали из материалов): не режем её из основного материала.
  const missingMaterialRows = details.filter(
    (row) => row.presetId && materialGroups.missing.includes(row.presetId),
  );
  const missingMaterialText =
    missingMaterialRows.length > 0
      ? `Нет материала для деталей: ${missingMaterialRows
          .map((row) =>
            row.group ? `${row.group.label}: ${row.title}` : row.title,
          )
          .join(
            ", ",
          )}. Выберите им материал в таблице деталей или напишите менеджеру.`
      : "";
  const workErrors = cutGroups.flatMap((g) =>
    g.liveRows.flatMap((row) => {
      const problem = workProblem(
        row,
        row.width,
        row.height,
        g.material.thicknessMm ?? 16,
      );
      return problem ? [row.title + " · " + problem] : [];
    }),
  );
  const sheetBlockerText = [
    ...workErrors,
    missingMaterialText,
    sheetBlockers.length > 0
      ? `Не помещается в лист: ${sheetBlockers
          .map(
            (item) =>
              `${item.title} ${item.size} — лист ${item.sheetLabel}${multiMaterial ? ` (${item.groupLabel})` : ""}`,
          )
          .join(
            "; ",
          )}. С каждого края листа срезают ${basisSettings.edgeTrim} мм${sheetBlockers.some((item) => item.grain !== "free") ? ", а деталь с текстурой нельзя повернуть" : ""}. Уменьшите деталь, разрешите поворот или выберите материал с листом побольше.`
      : "",
  ]
    .filter(Boolean)
    .join(" ");

  const estimate = useMemo(() => {
    const sheetCount = cutGroups.reduce(
      (sum, group) => sum + group.sheetCount,
      0,
    );
    const cutMeters =
      cutGroups.reduce((sum, group) => sum + group.cutMap.cutLength, 0) / 1000;
    const materialCost = cutGroups.reduce(
      (sum, group) => sum + group.materialCost,
      0,
    );
    // Раскрой, собранный на сайте, считается по ценам сайта из
    // «Прайс работ»: распил за лист (ХДФ — своя цена) и кромка за метр.
    const cuttingCost = cutGroups.reduce(
      (sum, group) => sum + group.cuttingCost,
      0,
    );
    const hdfSheets = cutGroups
      .filter((group) => group.hdf)
      .reduce((sum, group) => sum + group.sheetCount, 0);
    const edgeCost = calculation.totalEdgeMeters * sitePrices.edge;
    // Сама лента — материал, как листы: по цене товара из «Кромки».
    const edgeTapeCost = cutGroups.reduce(
      (sum, group) => sum + group.edgeTapeCost,
      0,
    );
    const edgeTapes = cutGroups.flatMap((group) =>
      group.edgeTapeLines.flatMap((line) =>
        line.tape && line.cost > 0
          ? [
              {
                name: line.tape.name,
                meters: line.meters,
                price: line.tape.price,
                cost: line.cost,
              },
            ]
          : [],
      ),
    );
    const edgeTapeMissing = cutGroups.some((group) =>
      group.edgeTapeLines.some((line) => !line.tape),
    );
    const setupFee = 0;
    // Присадка по прайсу: отверстия приходят из проекта Базиса.
    const drilling = priceDrilling(
      calculation.rows,
      sitePrices.drilling,
      sitePrices,
    );
    // Скругления, скосы, пазы и срезы углов с чертежа детали, за метр.
    const milling = calculation.rows.reduce(
      (sum, row) => {
        const meters = millingMeters(row.width, row.height, row.milling);
        return {
          curve: sum.curve + meters.curve * row.quantity,
          bevel: sum.bevel + meters.bevel * row.quantity,
          groove: sum.groove + meters.groove * row.quantity,
          chamfer: sum.chamfer + meters.chamfer * row.quantity,
          chamferEdge: sum.chamferEdge + meters.chamferEdge * row.quantity,
        };
      },
      { curve: 0, bevel: 0, groove: 0, chamfer: 0, chamferEdge: 0 },
    );
    const millingCost =
      milling.curve * sitePrices.milling +
      milling.bevel * sitePrices.bevel +
      milling.groove * sitePrices.groove +
      milling.chamfer * sitePrices.cornerCut;

    return {
      sheetCount,
      hdfSheets,
      cutMeters,
      materialCost,
      cuttingCost,
      edgeCost,
      edgeTapeCost,
      edgeTapes,
      edgeTapeMissing,
      setupFee,
      drilling,
      milling,
      millingCost,
      totalEstimate:
        materialCost +
        cuttingCost +
        edgeCost +
        edgeTapeCost +
        setupFee +
        drilling.cost +
        millingCost,
    };
  }, [calculation.rows, calculation.totalEdgeMeters, cutGroups, sitePrices]);

  const workshopRows = useMemo<WorkshopRow[]>(() => {
    const groupByKey = new Map(cutGroups.map((group) => [group.key, group]));
    const placedByRow = new Map<
      string,
      Array<{ sheetIndex: number; rotated: boolean }>
    >();
    const unplacedCountByRowId: Record<string, number> = {};
    for (const group of cutGroups) {
      for (const cutSheet of group.cutMap.sheets) {
        for (const piece of cutSheet.pieces) {
          const rowId = getSourceRowId(piece.id);
          placedByRow.set(rowId, [
            ...(placedByRow.get(rowId) ?? []),
            { sheetIndex: cutSheet.index, rotated: piece.rotated },
          ]);
        }
      }
      for (const piece of group.cutMap.unplacedPieces) {
        const rowId = getSourceRowId(piece.id);
        unplacedCountByRowId[rowId] = (unplacedCountByRowId[rowId] ?? 0) + 1;
      }
    }

    // Детали по материалам: сначала все детали группы А, потом Б…
    const ordered = cutGroups.flatMap((group) =>
      calculation.rows.filter((row) => row.groupKey === group.key),
    );

    return ordered.map((row, index) => {
      const group = groupByKey.get(row.groupKey);
      const prefix = multiMaterial && group ? `${group.letter}-` : "";
      const rowPlacements = placedByRow.get(row.id) ?? [];
      const sheetCountByIndex = rowPlacements.reduce<Record<number, number>>(
        (accumulator, entry) => {
          accumulator[entry.sheetIndex] =
            (accumulator[entry.sheetIndex] ?? 0) + 1;

          return accumulator;
        },
        {},
      );
      const sheetIndexes = Object.keys(sheetCountByIndex)
        .map((value) => Number(value))
        .sort((left, right) => left - right);
      const rotatedCount = rowPlacements.filter(
        (entry) => entry.rotated,
      ).length;
      const placedCount = rowPlacements.length;
      const unplacedCount = unplacedCountByRowId[row.id] ?? 0;
      const sheetsLabel =
        sheetIndexes.length > 0
          ? sheetIndexes
              .map(
                (sheetIndex) =>
                  `${prefix}Л${sheetIndex} ×${sheetCountByIndex[sheetIndex]}`,
              )
              .join(", ")
          : "Не разложено";
      const orientationLabel =
        row.orientationMode === "free" && placedCount > 0
          ? rotatedCount > 0
            ? `Свободно · повернуто ${rotatedCount}/${placedCount}`
            : "Свободно"
          : getOrientationModeLabel(row.orientationMode);
      const statusLabel =
        unplacedCount > 0
          ? `В карте ${placedCount}/${row.quantity}, вне карты ${unplacedCount}`
          : placedCount > 0
            ? `В карте ${placedCount}/${row.quantity}`
            : "Ждет раскладки";
      const chamfers = describeChamfers(row.milling);

      return {
        id: row.id,
        sequence: index + 1,
        groupLetter: group?.letter ?? "",
        groupLabel: group?.label ?? "",
        title: row.title,
        sizeLabel: `${row.width} × ${row.height} мм`,
        quantity: row.quantity,
        edgeLabel: `${getWorkshopEdgeLabel(row.edgedSides, row.edgeSides2, edgeThickness2Label)}${chamfers ? `; ${chamfers}` : ""}`,
        orientationLabel,
        sheetsLabel,
        statusLabel,
      };
    });
  }, [calculation.rows, cutGroups, edgeThickness2Label, multiMaterial]);

  // Состояние присадки строки: ошибка в фурнитуре или «не нужна» (полка
  // без отверстий). Иначе кнопка показывает отверстия или «+ Присадка».
  // Тексты ошибок идут в заявку, чтобы менеджер увидел их сразу.
  const materialThickness = material.thicknessMm ?? 16;
  const thicknessById = useMemo(() => {
    const byGroup = new Map(
      materialGroups.groups.map((g) => [g.key, g.material.thicknessMm ?? 16]),
    );
    return new Map(
      calculation.rows.map((row) => [
        row.id,
        byGroup.get(row.groupKey) ?? materialThickness,
      ]),
    );
  }, [calculation.rows, materialGroups, materialThickness]);
  const { drillingStatus, drillingProblems } = useMemo(
    () => drillingStateOf(details, thicknessById),
    [details, thicknessById],
  );

  const exportableRows = useMemo(
    () =>
      calculation.rows.filter(
        (row) => row.width > 0 && row.height > 0 && row.quantity > 0,
      ),
    [calculation.rows],
  );
  // Файл GibLab: на каждый материал свой лист и свой раскрой.
  const gibLabGroups = useMemo<GibLabMaterialGroup[]>(
    () =>
      cutGroups.map((group) => ({
        material: group.material,
        sheet: group.sheet,
        rows: exportableRows.filter((row) => row.groupKey === group.key),
        sheetCount: group.sheetCount,
      })),
    [cutGroups, exportableRows],
  );

  const gibLabProjectSignature = useMemo(
    () =>
      JSON.stringify({
        groups: gibLabGroups.map((group) => ({
          material: {
            id: group.material.id,
            label: group.material.label,
            thicknessMm: group.material.thicknessMm,
          },
          sheet: {
            id: group.sheet.id,
            width: group.sheet.width,
            height: group.sheet.height,
          },
          rows: group.rows.map((row) => ({
            title: row.title,
            width: row.width,
            height: row.height,
            quantity: row.quantity,
            edgedSides: row.edgedSides,
            edgeSides2: row.edgeSides2,
            orientationMode: row.orientationMode,
            hardware: row.hardware ?? [],
            milling: row.milling ?? null,
          })),
        })),
        edgeThicknessValue,
        edgeWidthValue,
        edgeThickness2Value,
      }),
    [edgeThickness2Value, edgeThicknessValue, edgeWidthValue, gibLabGroups],
  );

  const edgeOptionLabel = useMemo(() => {
    if (calculation.totalEdgeMeters <= 0) {
      return "Без кромки";
    }

    const second = calculation.totalEdgeMeters2;
    const main = calculation.totalEdgeMeters - second;
    const text =
      second > 0
        ? [
            main > 0 ? `${edgeSizeLabel} · ${main.toFixed(1)} м` : "",
            `${edgeSize2Label} · ${second.toFixed(1)} м`,
          ]
            .filter(Boolean)
            .join(" + ")
        : `${edgeSizeLabel} · ${calculation.totalEdgeMeters.toFixed(1)} м`;
    return edgingAvailable ? `Кромка ${text}` : `Разметка кромки ${text}`;
  }, [
    calculation.totalEdgeMeters,
    calculation.totalEdgeMeters2,
    edgeSize2Label,
    edgeSizeLabel,
    edgingAvailable,
  ]);

  const requestPayload = useMemo<SubmitCuttingRequestInput>(() => {
    // Все детали ушли на другой материал: заявка — про него, а не про
    // основной выбор.
    const onlyGroup =
      cutGroups.length === 1 && cutGroups[0].key !== MAIN_MATERIAL_GROUP
        ? cutGroups[0]
        : null;
    const mainLabel = onlyGroup
      ? onlyGroup.label
      : getCuttingRequestMaterialLabel({
          productContext,
          activePreset,
          material,
          sheet,
        });
    // ЛДСП и МДФ — «Листов» заявки по цене распила, ХДФ — «Распил ХДФ».
    const plateSheets = cutGroups
      .filter((group) => !group.hdf)
      .reduce((sum, group) => sum + group.sheetCount, 0);
    return {
      subject: multiMaterial
        ? `Распил: ${cutGroups.length} материала — ${cutGroups.map((group) => group.material.label).join(", ")}`
        : onlyGroup
          ? `Распил: ${onlyGroup.material.label}`
          : productContext
            ? `Распил: ${productContext.name}`
            : activePreset && !manualSizingCustomized
              ? `Распил: ${activePreset.label}`
              : `Распил: ${material.label}`,
      message: buildCuttingRequestMessage({
        materialLabel: multiMaterial
          ? cutGroups.map((group) => group.label).join("; ")
          : mainLabel,
        sheetLabel: multiMaterial
          ? cutGroups
              .map((group) => `${group.letter} — ${group.sheet.label}`)
              .join(", ")
          : mapSheet.label,
        groupLines: multiMaterial
          ? cutGroups.map(
              (group) =>
                `${group.letter}. ${group.label}: ${group.liveRows.reduce((sum, row) => sum + row.quantity, 0)} дет., ${group.sheetCount} ${pluralSheets(group.sheetCount)}, КИМ ${(group.cutMap.utilization * 100).toFixed(0)}%, ≈ ${formatPrice(Math.round(group.total))}`,
            )
          : [],
        workshopOnly: chamferWorkshopLines(exportableRows),
        calculation,
        cutMap: {
          sheets: cutGroups.flatMap((group) => group.cutMap.sheets),
          placedPieces,
          totalPieces: cutGroups.reduce(
            (sum, group) => sum + group.cutMap.totalPieces,
            0,
          ),
          cutLength: estimate.cutMeters * 1000,
          utilization: cutMap.utilization,
        },
        estimate,
        edgeThicknessLabel: edgeSizeLabel,
        edgeThickness2Label: edgeSize2Label,
        workshopRows,
        multiMaterial,
        comment: requestDraft.comment,
        drillingNotes: [
          // Мебель из конструктора: клиент видел только габариты.
          ...new Map(
            calculation.rows
              .filter((row) => row.group)
              .map((row) => [
                row.group!.id,
                `Из конструктора: ${row.group!.label}${row.group!.note ? `. ${row.group!.note}` : ""}`,
              ]),
          ).values(),
        ].concat(
          calculation.rows
            .filter((row) => row.hardware?.length || hasMilling(row.milling))
            .map(
              (row) =>
                `${row.title}${row.partRole ? ` (${PART_ROLE_LABELS[row.partRole].toLowerCase()})` : ""}: ${[
                  ...(row.hardware ?? []),
                ]
                  .map(
                    (item) =>
                      `${HARDWARE[item.kind].label}${hingeModel(item.model) ? ` ${hingeModelLabel(hingeModel(item.model)!)}` : connectorModel(item.model) ? ` ${connectorModel(item.model)!.name}` : ""} ×${item.kind === "handle" ? 1 : item.count} (${SIDE_LABELS[item.side]}${item.mirror ? " и напротив" : ""}${item.back ? ", пласть B" : ""}${item.partner === "made" ? ", боковина уже есть" : item.partner === "self" ? ", планки клиент сверлит сам" : item.partner === "later" ? ", боковину добавит позже" : ""})`,
                  )
                  .concat(describeMilling(row.milling) || [])
                  .concat(describeChamfers(row.milling) || [])
                  .join(
                    "; ",
                  )}${drillingProblems[row.id]?.length ? `. ⚠ ОШИБКА В ПРИСАДКЕ: ${drillingProblems[row.id].join(" ")}` : ""}`,
            ),
        ),
      }),
      contactName: contactDraft.contactName,
      contactPhone: contactDraft.contactPhone,
      contactEmail: contactDraft.contactEmail,
      messengerType: contactDraft.messengerType,
      // WhatsApp — на тот же номер, ник только для Telegram, для звонка
      // ничего (старый ник из Telegram не должен уйти как WhatsApp).
      messengerHandle:
        contactDraft.messengerType === "WHATSAPP"
          ? contactDraft.contactPhone.trim()
          : contactDraft.messengerType === "TELEGRAM"
            ? contactDraft.messengerHandle.trim()
            : "",
      material: multiMaterial
        ? cutGroups.map((group) => group.label).join("; ")
        : mainLabel,
      cuttingSheetCount: plateSheets || null,
      cuttingEdgeMeters: calculation.totalEdgeMeters || null,
      edgeOption: edgeOptionLabel,
      estimatedBudget: Math.round(estimate.totalEstimate),
      // Присадка и фрезеровка идут в «Итог» заявки по прайсу сервера.
      cuttingExtras: {
        drilling: Object.fromEntries(
          estimate.drilling.rows.map((row) => [
            String(row.diameter),
            row.holes,
          ]),
        ),
        curveMeters: Math.round(estimate.milling.curve * 100) / 100,
        bevelMeters: Math.round(estimate.milling.bevel * 100) / 100,
        grooveMeters: Math.round(estimate.milling.groove * 100) / 100,
        ...(estimate.milling.chamfer > 0
          ? {
              cornerCutMeters: Math.round(estimate.milling.chamfer * 100) / 100,
            }
          : {}),
        ...(estimate.hdfSheets > 0 ? { hdfSheets: estimate.hdfSheets } : {}),
        ...Object.fromEntries(
          estimate.drilling.workRows.map((row) => [row.key, row.holes]),
        ),
        source: "calculator",
      },
      // Снимок деталей: тот же проект конструктора ещё раз — ревизия.
      snapshot: buildRequestSnapshot(
        calculation.rows,
        cutGroups,
        mainLabel,
        material.thicknessMm ?? 16,
        edgeThickness2Value,
      ),
    };
  }, [
    drillingProblems,
    activePreset,
    calculation,
    cutGroups,
    cutMap.utilization,
    edgeOptionLabel,
    edgeSize2Label,
    edgeSizeLabel,
    edgeThickness2Value,
    estimate,
    exportableRows,
    mapSheet.label,
    material,
    manualSizingCustomized,
    multiMaterial,
    placedPieces,
    productContext,
    requestDraft.comment,
    contactDraft.contactEmail,
    contactDraft.contactName,
    contactDraft.contactPhone,
    contactDraft.messengerHandle,
    contactDraft.messengerType,
    sheet,
    workshopRows,
  ]);

  const exportToGibLab = () => {
    if (workErrors.length) {
      setRequestFeedback({ tone: "error", message: workErrors.join(" ") });
      return;
    }
    if (exportableRows.length === 0 || drillingErrorCount > 0) {
      return;
    }

    const projectReference =
      submittedProjectReference?.signature === gibLabProjectSignature
        ? submittedProjectReference.number
        : null;
    const projectXml = buildGibLabProjectXml({
      groups: gibLabGroups,
      basisSettings,
      edgeThicknessMm: edgeThicknessValue,
      edgeWidthMm: edgeWidthValue,
      edgeThickness2Mm: edgeThickness2Value,
      projectReference,
    });
    const blob = new Blob([projectXml], {
      type: "application/xml;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = getGibLabFileName(new Date(), projectReference);
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  // Новая деталь после указанной (или в конце). Кромку и текстуру берём
  // у соседней детали: обычно у соседних деталей они одинаковые.
  const addRowAfter = (anchorId?: string) => {
    const id = createDetailId(Date.now());

    setDetails((current) => {
      const anchorIndex = anchorId
        ? current.findIndex((row) => row.id === anchorId)
        : -1;
      const own = current.filter((row) => !row.group);
      const source =
        anchorIndex >= 0 ? current[anchorIndex] : own[own.length - 1];
      const row: DetailRow = {
        ...createRow(own.length + 1),
        id,
        ...(source && !source.group
          ? {
              edgedSides: [...source.edgedSides],
              ...(source.edgeSides2?.length
                ? { edgeSides2: [...source.edgeSides2] }
                : {}),
              orientationMode: source.orientationMode,
              ...(source.presetId ? { presetId: source.presetId } : {}),
            }
          : {}),
      };

      return anchorIndex >= 0
        ? [
            ...current.slice(0, anchorIndex + 1),
            row,
            ...current.slice(anchorIndex + 1),
          ]
        : [...current, row];
    });

    return id;
  };

  const addRow = () => {
    addRowAfter();
  };

  // Столбцы чисел из Excel: заполняем с этой детали вниз и с этой колонки
  // вправо, недостающие детали добавляем.
  const fillGrid = (rowId: string, column: NumberColumn, grid: string[][]) => {
    setDetails((current) => {
      const next = [...current];
      const ownIndexes = next
        .map((row, index) => (row.group ? -1 : index))
        .filter((index) => index >= 0);
      let position = ownIndexes.findIndex((index) => next[index].id === rowId);

      if (position === -1) return current;

      const startColumn = NUMBER_COLUMNS.indexOf(column);

      for (const cells of grid) {
        let index = ownIndexes[position];

        if (index === undefined) {
          const previous = next[ownIndexes[ownIndexes.length - 1]];
          next.push({
            ...createRow(ownIndexes.length + 1),
            id: createDetailId(`${ownIndexes.length + 1}-paste`),
            edgedSides: [...previous.edgedSides],
            ...(previous.edgeSides2?.length
              ? { edgeSides2: [...previous.edgeSides2] }
              : {}),
            orientationMode: previous.orientationMode,
          });
          index = next.length - 1;
          ownIndexes.push(index);
        }

        const patch: Partial<DetailRow> = {};
        cells.forEach((cell, offset) => {
          const field = NUMBER_COLUMNS[startColumn + offset];
          const value = field ? gridCellValue(cell, field) : null;
          if (field && value) patch[field] = value;
        });
        next[index] = { ...next[index], ...patch };
        position += 1;
      }

      return next;
    });
  };

  // Строки деталей из буфера: пустую деталь заменяют, иначе встают после
  // неё.
  const insertDetails = (rowId: string, imported: ImportedDetail[]) => {
    setDetails((current) => {
      const anchorIndex = current.findIndex((row) => row.id === rowId);
      if (anchorIndex === -1) return current;

      const anchor = current[anchorIndex];
      const replaceAnchor =
        !parsePositive(anchor.width) && !parsePositive(anchor.height);
      const before = current.slice(
        0,
        replaceAnchor ? anchorIndex : anchorIndex + 1,
      );
      const after = current.slice(anchorIndex + 1);
      const ownBefore = before.filter((row) => !row.group).length;
      const inserted = imported.map((detail, offset) => {
        const row = importedDetailToRow(detail, ownBefore + offset + 1);
        // «Деталь 1» из буфера переименовываем по месту в таблице.
        return /^Деталь \d+$/.test(row.title)
          ? { ...row, title: `Деталь ${ownBefore + offset + 1}` }
          : row;
      });

      return [...before, ...inserted, ...after];
    });
    setRestoredDraftAt(null);
  };

  const applyImportedPreset = (presetId: string) => {
    if (lockedPreset || !findPresetById(presets, presetId)) return;

    setMaterialPresetScope("all");
    setMaterialSearch("");
    handlePresetChange(presetId);
    // Свои размеры листа от прошлого материала не должны перебить формат
    // подобранного материала.
    setManualThicknessMm("");
    setManualSheetWidthMm("");
    setManualSheetHeightMm("");
  };

  const filledRow = (row: DetailRow) =>
    Boolean(parsePositive(row.width) && parsePositive(row.height));

  // batch — пачка этого файла и материала файла. Её повторное применение
  // (сменили материал в сопоставлении и снова «Раскроить») заменяет
  // прежние строки пачки и не трогает строки, введённые вручную.
  const importDetails = (
    imported: ImportedDetail[],
    mode: "append" | "replace",
    presetId?: string | null,
    batch?: string,
  ) => {
    const isOld = (row: DetailRow) =>
      Boolean(batch) && row.importBatch === batch;
    const again = details.some(isOld);
    const othersFilled = details.some((row) => !isOld(row) && filledRow(row));
    const keepOthers = (again || mode === "append") && othersFilled;
    const separate = Boolean(presetId) && keepOthers;
    if (presetId && !separate) applyImportedPreset(presetId);

    setDetails((current) => {
      const others = current.filter((row) => !isOld(row));
      const keep = (again || mode === "append") && others.some(filledRow);
      const ownBefore = keep ? others.length : 0;
      const rows = imported.map((detail, index) => ({
        ...importedDetailToRow(detail, ownBefore + index + 1),
        ...(separate ? { presetId: presetId! } : {}),
        ...(batch ? { importBatch: batch } : {}),
      }));
      if (!keep) return rows;
      return again
        ? replaceBatchRows(current, isOld, rows)
        : [...current, ...rows];
    });
    setRestoredDraftAt(null);
  };

  // Все материалы файла одной заявкой. При замене списка первый материал
  // становится основным, остальные — материалами деталей. При добавлении
  // к списку основной материал не меняем: у старых деталей он остаётся.
  // Повторное «Раскроить все» того же файла заменяет его строки (все
  // материалы файла), ручные строки остаются.
  const importAllDetails = (
    groups: Array<{
      details: ImportedDetail[];
      presetId: string;
      decor?: string;
      batch?: string;
    }>,
    mode: "append" | "replace",
    batch?: string,
  ) => {
    const usable = groups
      .filter(
        (group) =>
          group.details.length > 0 && findPresetById(presets, group.presetId),
      )
      .map((group) => ({
        ...group,
        basePresetId: group.presetId,
        presetId: withDecor(group.presetId, group.decor),
      }));
    if (usable.length === 0) return;
    const isOld = (row: DetailRow) => isBatchRow(row, batch);
    const oldRows = details.filter(isOld);
    const again = oldRows.length > 0;
    const keepCurrent =
      (again || mode === "append") &&
      details.some((row) => !isOld(row) && filledRow(row));
    // Основным становится плита первого материала; с декором его детали
    // всё равно идут своей группой, чтобы декор был виден в заявке.
    const mainPresetId = keepCurrent ? null : usable[0].basePresetId;
    if (mainPresetId) applyImportedPreset(mainPresetId);
    const ownPresetIds = usable
      .map((group) => group.presetId)
      .filter((id) => id !== mainPresetId);
    const remaining = details.filter((row) => !isOld(row));
    setExtraPresetIds((current) =>
      [
        ...(keepCurrent
          ? current.filter(
              // Материал, который был только у прежних строк этого файла,
              // уходит вместе с ними.
              (id) =>
                !oldRows.some((row) => row.presetId === id) ||
                remaining.some((row) => row.presetId === id),
            )
          : []),
        ...ownPresetIds,
      ].filter((id, index, all) => all.indexOf(id) === index),
    );
    setDetails((current) => {
      const others = current.filter((row) => !isOld(row));
      const base = keepCurrent ? others : [];
      const rows: DetailRow[] = [];
      for (const group of usable) {
        for (const detail of group.details) {
          const row = {
            ...importedDetailToRow(detail, base.length + rows.length + 1),
            ...(group.batch ? { importBatch: group.batch } : {}),
          };
          rows.push(
            group.presetId === mainPresetId
              ? row
              : { ...row, presetId: group.presetId },
          );
        }
      }
      if (!keepCurrent) return rows;
      return again
        ? replaceBatchRows(current, isOld, rows)
        : [...current, ...rows];
    });
    setRestoredDraftAt(null);
  };

  // Детали, продиктованные голосом: встают в конец таблицы, пустые
  // строки заменяют.
  const addVoiceDetails = (spoken: VoiceDetail[]) => {
    setDetails((current) => {
      const base = current.filter(
        (row) =>
          row.group || parsePositive(row.width) || parsePositive(row.height),
      );
      const ownBefore = base.filter((row) => !row.group).length;

      return [
        ...base,
        ...spoken.map((detail, index) => {
          const position = ownBefore + index + 1;
          return importedDetailToRow(
            detail.autoTitle
              ? { ...detail, title: `Деталь ${position}` }
              : detail,
            position,
          );
        }),
      ];
    });
    setRestoredDraftAt(null);
  };

  const addAttachments = async (fileList: FileList | File[] | null) => {
    const picked = Array.from(fileList ?? []);
    if (attachmentInputRef.current) {
      attachmentInputRef.current.value = "";
    }
    if (picked.length === 0) return;

    setIsPreparingAttachments(true);
    const prepared = await Promise.all(
      (await withBazisExtensions(picked)).map(compressImageAttachment),
    );
    setIsPreparingAttachments(false);

    const next = [...attachments, ...prepared].slice(
      0,
      MAX_REQUEST_ATTACHMENTS,
    );
    const totalBytes = next.reduce((sum, file) => sum + file.size, 0);

    if (totalBytes > MAX_REQUEST_ATTACHMENTS_BYTES) {
      setRequestFeedback({
        tone: "error",
        message:
          "Файлы больше 4 МБ вместе. Прикрепите меньше файлов или отправьте большой проект менеджеру в WhatsApp.",
      });
      return;
    }

    if (attachments.length + prepared.length > MAX_REQUEST_ATTACHMENTS) {
      setRequestFeedback({
        tone: "error",
        message: `Можно прикрепить до ${MAX_REQUEST_ATTACHMENTS} файлов.`,
      });
    } else {
      setRequestFeedback(null);
    }

    setAttachments(next);
  };

  const removeAttachment = (index: number) => {
    setAttachments((current) => current.filter((_, i) => i !== index));
  };

  const [drillingRowId, setDrillingRowId] = useState<string | null>(null);
  const [removedRow, setRemovedRow] = useState<{
    row: DetailRow;
    index: number;
  } | null>(null);
  // Калькулятор по шагам: на экране один шаг, а не всё сразу.
  const [step, setStep] = useState<1 | 2 | 3 | 4>(2);
  const goToStep = (next: 1 | 2 | 3 | 4) => {
    setStep(next);
    window.requestAnimationFrame(() =>
      calculatorSectionRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      }),
    );
  };
  useEffect(() => {
    const stepByHash: Record<string, 1 | 2 | 3 | 4> = {
      "#cut-request-form": 4,
      "#cut-import": 2,
      "#cut-calculator": 2,
    };
    const fromHash = () => {
      const target = stepByHash[window.location.hash];
      if (!target) return;
      setStep(target);
      window.requestAnimationFrame(() =>
        document
          .getElementById(window.location.hash.slice(1))
          ?.scrollIntoView({ behavior: "smooth", block: "start" }),
      );
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);

  // Сохраняем раскрой, материал и место на странице. Телефон при сворачивании
  // браузера или приложения может выгрузить страницу, и без этого клиент
  // начинал заново.
  useEffect(() => {
    persistRef.current = () => {
      if (!draftReadyRef.current) return;

      const savedAt = new Date().toISOString();

      // Пустой черновик не храним: детали как в образце, телефона нет,
      // материал, лист, кромка и комментарий по умолчанию.
      const settingsUntouched =
        (lockedPreset || manualPresetId === defaultPresetId) &&
        !manualThicknessMm &&
        !manualSheetWidthMm &&
        !manualSheetHeightMm &&
        edgeThicknessMm === "1" &&
        !edgeWidthMm &&
        !edgeThickness2Mm &&
        extraPresetIds.length === 0 &&
        !requestDraft.comment.trim();

      if (
        isSampleRows(details) &&
        !requestDraft.contactPhone.trim() &&
        settingsUntouched
      ) {
        writeCalculatorDraft(null);
      } else {
        writeCalculatorDraft({
          details,
          contact: {
            contactName: requestDraft.contactName,
            contactPhone: requestDraft.contactPhone,
            contactEmail: requestDraft.contactEmail,
            messengerType: requestDraft.messengerType,
            messengerHandle: requestDraft.messengerHandle,
          },
          settings: {
            presetId: manualPresetId,
            mainPresetId: activePreset?.id ?? null,
            manualThicknessMm,
            manualSheetWidthMm,
            manualSheetHeightMm,
            edgeThicknessMm,
            edgeWidthMm,
            edgeThickness2Mm,
            comment: requestDraft.comment,
            extraPresetIds,
          },
          savedAt,
        });
      }

      writeCalculatorUi({
        step,
        drillingRowId,
        scrollY: Math.round(window.scrollY),
        draftSavedAt: savedAt,
      });
      restoredSavedAtRef.current = savedAt;
    };
  });

  useEffect(() => {
    if (!draftReadyRef.current) return;

    const timer = window.setTimeout(() => persistRef.current(), 400);
    return () => window.clearTimeout(timer);
  }, [
    details,
    requestDraft,
    manualPresetId,
    manualThicknessMm,
    manualSheetWidthMm,
    manualSheetHeightMm,
    edgeThicknessMm,
    edgeWidthMm,
    edgeThickness2Mm,
    extraPresetIds,
    step,
    drillingRowId,
  ]);

  // Сворачивание, переключение на другое приложение, закрытие вкладки:
  // сохраняем сразу, не дожидаясь паузы после ввода.
  useEffect(() => {
    const flush = () => persistRef.current();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
    };
  }, []);

  // Страницу перезагрузили после сворачивания: возвращаем тот же шаг,
  // открытую присадку и прокрутку.
  useEffect(() => {
    const ui = readCalculatorUi();
    if (!ui || ui.draftSavedAt !== restoredSavedAtRef.current) return;
    // Ссылка ведёт прямо на заявку или импорт: туда и идём, а не на
    // сохранённый шаг.
    if (
      window.location.hash === "#cut-request-form" ||
      window.location.hash === "#cut-import"
    ) {
      return;
    }

    // Положение на странице живёт в sessionStorage и доступно только после
    // гидратации.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStep(ui.step);
    if (ui.drillingRowId) setDrillingRowId(ui.drillingRowId);
    if (ui.scrollY > 0) {
      const timer = window.setTimeout(
        () => window.scrollTo({ top: ui.scrollY, behavior: "instant" }),
        80,
      );
      return () => window.clearTimeout(timer);
    }
  }, []);
  // Мебель из конструктора: строки скрыты, в карте — без размеров.
  const lockedRowIds = new Set(
    details.filter((row) => row.group).map((row) => row.id),
  );
  const ownDetails = details.filter((row) => !row.group);
  const detailGroups = [
    ...new Map(
      details
        .filter((row) => row.group)
        .map((row) => [row.group!.id, row.group!]),
    ).values(),
  ].map((group) => {
    const rows = calculation.rows.filter((row) => row.group?.id === group.id);
    const byMaterial = new Map<string, number>();
    for (const row of rows) {
      const label =
        materialGroups.groups.find((item) => item.key === row.groupKey)
          ?.material.label ?? material.label;
      byMaterial.set(label, (byMaterial.get(label) ?? 0) + row.quantity);
    }
    return {
      ...group,
      materials: [...byMaterial.entries()].map(
        ([label, count]) => `${label} — ${count}`,
      ),
      pieces: rows.reduce((sum, row) => sum + row.quantity, 0),
      holes: Math.round(
        rows.reduce(
          (sum, row) =>
            sum +
            Object.values(row.drill ?? {}).reduce((a, b) => a + b, 0) *
              row.quantity,
          0,
        ),
      ),
    };
  });
  const visibleWorkshopRows = workshopRows.filter(
    (row) => !lockedRowIds.has(row.id),
  );

  // Старые ссылки /calculator#cabinet ведут в конструктор мебели: шкаф
  // собирается там, с 3D и ценой.
  useEffect(() => {
    if (window.location.hash === "#cabinet") {
      window.location.replace("/konstruktor#wardrobe");
    }
  }, []);
  const drillingRow =
    details.find(
      (row) =>
        row.id === drillingRowId &&
        parsePositive(row.width) > 0 &&
        parsePositive(row.height) > 0,
    ) ?? null;
  // Детали, у которых можно открыть присадку: для ◀ ▶ и «Копировать на…».
  const drillableRows = details.filter(
    (row) =>
      !row.group &&
      parsePositive(row.width) > 0 &&
      parsePositive(row.height) > 0,
  );
  const drillingIndex = drillingRow
    ? drillableRows.findIndex((row) => row.id === drillingRow.id)
    : -1;
  // Материал открытой в присадке детали: у неё может быть свой (ХДФ,
  // другой декор) — толщина и цвет в 3D по нему.
  const drillingGroupKey = drillingRow
    ? calculation.rows.find((row) => row.id === drillingRow.id)?.groupKey
    : undefined;
  const drillingMaterial =
    materialGroups.groups.find((group) => group.key === drillingGroupKey)
      ?.material ?? material;
  // Подпись на кнопке присадки: все отверстия на все штуки и цена по прайсу,
  // как в итоге окна присадки («28 отв.» и ниже «212 сом»).
  const drillingLabels = Object.fromEntries(
    calculation.rows.map((row) => {
      const price = priceDrilling([row], sitePrices.drilling, sitePrices);
      const what = [
        price.holes > 0 ? `${price.holes} отв.` : "",
        hasMilling(row.milling) ? "фрез." : "",
      ]
        .filter(Boolean)
        .join(" + ");
      // Вторая строка на кнопке — цена отверстий.
      return [
        row.id,
        what && price.cost > 0
          ? `${what}\n${formatPrice(Math.round(price.cost))}`
          : what,
      ];
    }),
  );

  // Счётчик присадки по проекту: сколько деталей настроено и где ошибки.
  const sizedRows = details.filter(
    (row) => parsePositive(row.width) > 0 && parsePositive(row.height) > 0,
  );
  const drillingDoneCount = sizedRows.filter(
    (row) =>
      (row.hardware?.length ?? 0) > 0 ||
      hasMilling(row.milling) ||
      drillingStatus[row.id] === "none",
  ).length;
  const drillingErrorRows = sizedRows.filter(
    (row) => drillingStatus[row.id] === "error",
  );
  const drillingErrorCount = drillingErrorRows.length;
  // Модели из каталога, у которых схема крепежа ещё не сверена.
  const unverifiedModels = [
    ...new Set(
      sizedRows.flatMap((row) =>
        (row.hardware ?? []).flatMap((item) => {
          const hinge = item.kind === "hinge" ? hingeModel(item.model) : null;
          if (hinge && !hinge.verified) return [`петель ${hinge.brand}`];
          const connector =
            item.kind === "minifix" ? connectorModel(item.model) : null;
          if (connector && !connector.verified) return [connector.name];
          return [];
        }),
      ),
    ),
  ];

  const duplicateRow = (id: string) => {
    setDetails((current) => {
      const targetIndex = current.findIndex((row) => row.id === id);

      if (targetIndex === -1) {
        return current;
      }

      const targetRow = current[targetIndex];
      // У копии своя фурнитура (новые id): поменяли крепёж на копии —
      // ответные отверстия оригинала на боковине не трогаются.
      const duplicate: DetailRow = {
        ...targetRow,
        id: createDetailId(`${targetIndex + 1}-copy`),
        title: `${targetRow.title} копия`,
        // Копию сделали вручную: повторный импорт файла её не уберёт.
        importBatch: undefined,
        ...(targetRow.hardware
          ? { hardware: cloneItems(targetRow.hardware) }
          : {}),
      };

      return [
        ...current.slice(0, targetIndex + 1),
        duplicate,
        ...current.slice(targetIndex + 1),
      ];
    });
  };

  const updateRow = (id: string, patch: Partial<DetailRow>) => {
    setDetails((current) => {
      const next = current.map((row) =>
        row.id === id ? { ...row, ...patch } : row,
      );
      // Поменяли размер детали — её крепёж мог встать на другие места,
      // ответные ряды на боковинах встают за ним.
      return "width" in patch || "height" in patch ? syncRowLinks(next) : next;
    });
  };

  const updateRequestDraft = <Key extends keyof CuttingRequestDraft>(
    key: Key,
    value: CuttingRequestDraft[Key],
  ) => {
    setRequestDraft((current) => ({
      ...current,
      [key]: value,
    }));
  };

  const handlePresetChange = (presetId: string) => {
    const nextPresetId = presetId || null;
    const nextPreset = nextPresetId
      ? findPresetById(presets, nextPresetId)
      : null;
    const nextMaterial =
      (nextPreset
        ? materials.find((item) => item.id === nextPreset.materialId)
        : null) ?? fallbackMaterial;

    setManualPresetId(nextPresetId);
    setDefaultMaterialConfirmed(true);

    if (!isManualSizingMaterial(nextMaterial)) {
      setManualThicknessMm("");
      setManualSheetWidthMm("");
      setManualSheetHeightMm("");
    }
  };

  const handleMaterialScopeChange = (scope: MaterialPresetScope) => {
    const nextPresets = scope === "cart" ? cartPresets : presets;

    setMaterialPresetScope(scope);
    setMaterialSearch("");

    if (
      nextPresets.length > 0 &&
      !nextPresets.some((preset) => preset.id === manualPresetId)
    ) {
      handlePresetChange(nextPresets[0].id);
    }
  };

  const handleMaterialSearchChange = (query: string) => {
    const nextVisiblePresets = scopedPresets.filter((preset) =>
      matchesMaterialSearch(preset, query, materials, sheets),
    );

    setMaterialSearch(query);

    if (
      nextVisiblePresets.length > 0 &&
      !nextVisiblePresets.some((preset) => preset.id === manualPresetId)
    ) {
      handlePresetChange(nextVisiblePresets[0].id);
    }
  };

  // Материалы заказа кроме основного: у каждого свой лист и раскрой.
  const extraGroups = materialGroups.groups.filter(
    (group) => group.key !== MAIN_MATERIAL_GROUP,
  );
  const keyOfPreset = (presetId: string | undefined) =>
    presetId
      ? (materialGroups.keyByPreset.get(presetId) ?? MAIN_MATERIAL_GROUP)
      : MAIN_MATERIAL_GROUP;
  const addExtraMaterial = (presetId: string) => {
    if (!presetId) return;
    setExtraPresetIds((current) =>
      current.includes(presetId) ? current : [...current, presetId],
    );
  };
  // Другой материал для всей группы: её детали переходят на него.
  const changeExtraMaterial = (groupKey: string, presetId: string) => {
    if (!presetId) return;
    setDetails((current) =>
      current.map((row) =>
        keyOfPreset(row.presetId) === groupKey && row.presetId
          ? { ...row, presetId }
          : row,
      ),
    );
    setExtraPresetIds((current) => [
      ...current.filter((id) => keyOfPreset(id) !== groupKey),
      presetId,
    ]);
  };
  // Убрать материал: его детали режутся из основного материала.
  const removeExtraMaterial = (groupKey: string) => {
    setDetails((current) =>
      current.map((row) =>
        row.presetId && keyOfPreset(row.presetId) === groupKey
          ? { ...row, presetId: undefined }
          : row,
      ),
    );
    setExtraPresetIds((current) =>
      current.filter((id) => keyOfPreset(id) !== groupKey),
    );
  };
  // Подпись материала в таблице деталей и значение в выборе: "" —
  // основной материал.
  const materialOptions =
    extraGroups.length > 0
      ? [
          { value: "", label: `Основной: ${material.label}` },
          ...extraGroups.map((group) => ({
            value: group.presetId ?? "",
            label: group.label,
          })),
        ]
      : undefined;
  const materialValues = Object.fromEntries(
    details.map((row) => {
      const key = keyOfPreset(row.presetId);
      return [
        row.id,
        key === MAIN_MATERIAL_GROUP
          ? ""
          : (extraGroups.find((group) => group.key === key)?.presetId ?? ""),
      ];
    }),
  );

  const removeRow = (id: string) => {
    const index = details.findIndex((row) => row.id === id);

    if (index === -1 || details.length === 1) return;

    setRemovedRow({ row: details[index], index });
    setDetails((current) => current.filter((row) => row.id !== id));
  };

  // Удалили по ошибке — возвращаем на прежнее место, без окна «Вы уверены?».
  const restoreRemovedRow = () => {
    if (!removedRow) return;

    const { row, index } = removedRow;
    setDetails((current) =>
      current.some((item) => item.id === row.id)
        ? current
        : [...current.slice(0, index), row, ...current.slice(index)],
    );
    setRemovedRow(null);
  };

  const toggleEdgeSide = (id: string, side: EdgeSide) => {
    setDetails((current) =>
      current.map((row) => {
        if (row.id !== id) {
          return row;
        }

        const second = row.edgeSides2 ?? [];
        // Есть вторая кромка: нажатие — основная, ещё нажатие — вторая,
        // третье — без кромки.
        if (edgeThickness2Value && row.edgedSides.includes(side)) {
          if (!second.includes(side)) {
            return {
              ...row,
              edgeSides2: normalizeEdgeSides([...second, side]),
            };
          }
          const rest = second.filter((item) => item !== side);
          return {
            ...row,
            edgedSides: row.edgedSides.filter((item) => item !== side),
            edgeSides2: rest.length ? rest : undefined,
          };
        }

        const nextSides = row.edgedSides.includes(side)
          ? row.edgedSides.filter((currentSide) => currentSide !== side)
          : [...row.edgedSides, side];
        const rest = second.filter((item) => nextSides.includes(item));

        return {
          ...row,
          edgedSides: normalizeEdgeSides(nextSides),
          edgeSides2: rest.length ? rest : undefined,
        };
      }),
    );
  };

  // «Очистить» можно отменить: держим, что было, до следующей правки.
  const [clearedSnapshot, setClearedSnapshot] = useState<{
    details: DetailRow[];
    extraPresetIds: string[];
    manualPresetId: typeof manualPresetId;
    manualThicknessMm: string;
    manualSheetWidthMm: string;
    manualSheetHeightMm: string;
    edgeThicknessMm: string;
    edgeWidthMm: string;
    edgeThickness2Mm: string;
    comment: string;
    attachments: File[];
  } | null>(null);
  const restoreCleared = () => {
    if (!clearedSnapshot) return;
    const snap = clearedSnapshot;
    if (!lockedPreset) setManualPresetId(snap.manualPresetId);
    setManualThicknessMm(snap.manualThicknessMm);
    setManualSheetWidthMm(snap.manualSheetWidthMm);
    setManualSheetHeightMm(snap.manualSheetHeightMm);
    setEdgeThicknessMm(snap.edgeThicknessMm);
    setEdgeWidthMm(snap.edgeWidthMm);
    setEdgeThickness2Mm(snap.edgeThickness2Mm);
    setRequestDraft((current) => ({ ...current, comment: snap.comment }));
    setDetails(snap.details);
    setExtraPresetIds(snap.extraPresetIds);
    setAttachments(snap.attachments);
    setClearedSnapshot(null);
  };
  // Детали черновика — на плиту, открытую из каталога (основной материал).
  const moveKeptDraftToMain = () => {
    if (!keptDraftPreset) return;
    const keptId = keptDraftPreset.id;
    setDetails((current) =>
      current.map((row) =>
        row.presetId === keptId ? { ...row, presetId: undefined } : row,
      ),
    );
    setExtraPresetIds((current) => current.filter((id) => id !== keptId));
    setKeptDraftPreset(null);
  };

  const resetCalculator = () => {
    setKeptDraftPreset(null);
    const hasWork =
      details.some((row) => row.width || row.height || row.title) ||
      attachments.length > 0;
    setClearedSnapshot(
      hasWork
        ? {
            details,
            extraPresetIds,
            manualPresetId,
            manualThicknessMm,
            manualSheetWidthMm,
            manualSheetHeightMm,
            edgeThicknessMm,
            edgeWidthMm,
            edgeThickness2Mm,
            comment: requestDraft.comment,
            attachments,
          }
        : null,
    );
    if (!lockedPreset) {
      setManualPresetId(defaultPresetId);
      setDefaultMaterialConfirmed(false);
    }
    setSentRequest(null);
    setManualThicknessMm("");
    setManualSheetWidthMm("");
    setManualSheetHeightMm("");
    setEdgeThicknessMm("1");
    setEdgeWidthMm("");
    setEdgeThickness2Mm("");
    setRequestDraft((current) => ({ ...current, comment: "" }));
    setDrillingRowId(null);
    setDetails(createInitialRows());
    setExtraPresetIds([]);
    setMapGroupKey(MAIN_MATERIAL_GROUP);
    setRemovedRow(null);
    setRequestFeedback(null);
    setSubmittedProjectReference(null);
    setAttachments([]);
    setRestoredDraftAt(null);
  };

  const handleRequestSubmit = () => {
    const hasDetails = exportableRows.length > 0;

    if (!hasDetails && attachments.length === 0) {
      setRequestFeedback({
        tone: "error",
        message:
          "Добавьте детали с размерами или прикрепите проект, Excel или фото списка.",
      });

      return;
    }

    if (hasDetails && sheetBlockerText) {
      setRequestFeedback({ tone: "error", message: sheetBlockerText });

      return;
    }

    const missing = {
      name: !contactDraft.contactName.trim(),
      phone: contactDraft.contactPhone.replace(/\D/g, "").length < 9,
      messenger:
        contactDraft.messengerType === "TELEGRAM" &&
        !contactDraft.messengerHandle.trim(),
    };
    if (missing.name || missing.phone || missing.messenger) {
      setContactErrors(missing);
      setRequestFeedback({
        tone: "error",
        message: missing.name
          ? contactDraft.contactPhone.trim()
            ? "Напишите, как к вам обращаться."
            : "Укажите имя и телефон — менеджер позвонит по заявке."
          : missing.phone
            ? "Проверьте телефон: нужен номер целиком, например 0700 123 456."
            : "Напишите ник или номер в Telegram.",
      });
      const firstId = missing.name
        ? "cut-contact-name"
        : missing.phone
          ? "cut-contact-phone"
          : "cut-contact-messenger";
      window.requestAnimationFrame(() => {
        const field = document.getElementById(firstId);
        field?.scrollIntoView({ behavior: "smooth", block: "center" });
        field?.focus({ preventScroll: true });
      });

      return;
    }
    setContactErrors({});

    if (submitLockRef.current) {
      return;
    }
    submitLockRef.current = true;
    setIsSubmittingRequest(true);
    setRequestFeedback(null);

    void (async () => {
      try {
        const formData = new FormData();
        const attachmentNames = attachments.map((file) => file.name);

        attachments.forEach((file) => formData.append("files", file));

        if (hasDetails) {
          const projectXml = buildGibLabProjectXml({
            groups: gibLabGroups,
            basisSettings,
            edgeThicknessMm: edgeThicknessValue,
            edgeWidthMm: edgeWidthValue,
            edgeThickness2Mm: edgeThickness2Value,
            projectReference: null,
          });
          formData.append(
            "files",
            new File([projectXml], getGibLabFileName(new Date()), {
              type: "application/xml",
            }),
          );
        }

        const payload: SubmitCuttingRequestInput = hasDetails
          ? {
              ...requestPayload,
              message:
                attachmentNames.length > 0
                  ? `${requestPayload.message}\n\nВложения клиента: ${attachmentNames.join(", ")}`
                  : requestPayload.message,
            }
          : {
              ...requestPayload,
              subject: `Распил по файлу: ${requestPayload.material}`,
              message: [
                `Материал: ${requestPayload.material}`,
                `Детали в файлах клиента: ${attachmentNames.join(", ")}`,
                requestDraft.comment.trim()
                  ? `\nКомментарий клиента:\n${requestDraft.comment.trim()}`
                  : "",
              ]
                .filter(Boolean)
                .join("\n"),
              cuttingSheetCount: null,
              cuttingEdgeMeters: null,
              estimatedBudget: null,
            };
        if (cuttingSiteIncentive) {
          payload.message = `${payload.message}\n\n${cuttingSiteIncentive.managerNote}`;
        }
        // Повтор той же отправки — прежний ключ (сервер не создаст дубль),
        // изменённый или новый проект — новый ключ.
        const signature = JSON.stringify([
          payload,
          attachments.map((file) => [file.name, file.size, file.lastModified]),
        ]);
        if (submitKeyRef.current?.signature !== signature) {
          submitKeyRef.current = { key: createSubmitKey(), signature };
        }
        payload.clientKey = submitKeyRef.current.key;

        const result = await submitCuttingRequestAction(payload, formData);

        if (!result.ok) {
          setRequestFeedback({
            tone: "error",
            message: result.message,
          });
          return;
        }

        // Заявка принята: следующая отправка — уже новая заявка.
        submitKeyRef.current = null;
        setRequestFeedback(null);
        setSentRequest({
          number: result.number,
          inAccount: Boolean(result.inAccount),
          phone: contactDraft.contactPhone.trim(),
          signature: gibLabProjectSignature,
        });
        window.requestAnimationFrame(() =>
          document
            .getElementById("cut-request-form")
            ?.scrollIntoView({ behavior: "smooth", block: "start" }),
        );
        if (result.number) {
          setSubmittedProjectReference({
            number: result.number,
            signature: gibLabProjectSignature,
          });
        }
        setRequestDraft((current) => ({
          ...current,
          comment: "",
        }));
        setAttachments([]);
      } catch (error) {
        console.error("[cutting:submit]", error);
        setRequestFeedback({
          tone: "error",
          message:
            "Связь прервалась. Нажмите «Отправить заявку» ещё раз — вторая заявка не появится.",
        });
      } finally {
        submitLockRef.current = false;
        setIsSubmittingRequest(false);
      }
    })();
  };

  // Материал подставился сам (первая плита списка), а клиент его не
  // выбирал: просим проверить, иначе заявка уйдёт не на ту плиту.
  const materialNeedsCheck =
    !lockedPreset &&
    !defaultMaterialConfirmed &&
    manualPresetId === defaultPresetId &&
    details.some((row) => !row.presetId);
  // Экран «Заявка принята» — только пока раскрой тот же, что отправлен.
  const sentShown =
    sentRequest && sentRequest.signature === gibLabProjectSignature
      ? sentRequest
      : null;
  const mainMaterialLabel =
    activePreset?.label.replace(/^Материал:\s*/, "") ?? material.label;

  const detailColors = Object.fromEntries(
    details.map((detail, index) => [detail.id, getCutMapColor(index)]),
  );
  // Номер и название детали на карте — те же, что в таблице.
  const detailNumbers: Record<string, number> = Object.fromEntries(
    ownDetails.map((detail, index) => [detail.id, index + 1]),
  );
  const detailTitles: Record<string, string> = Object.fromEntries(
    details.map((detail) => [detail.id, detail.title]),
  );
  const detailLineTotals = Object.fromEntries(
    calculation.rows.map((row) => [
      row.id,
      row.lineTotal > 0 ? formatPrice(Math.round(row.lineTotal)) : "—",
    ]),
  );
  const detailEdgeLabels = Object.fromEntries(
    details.map((detail) => [
      detail.id,
      getReadableEdgeSelection(
        detail.edgedSides,
        edgeSizeLabel,
        edgeThickness2Value
          ? { sides: detail.edgeSides2 ?? [], label: edgeSize2Label }
          : undefined,
      ),
    ]),
  );
  const orientationOptions = (
    Object.keys(orientationModeMeta) as OrientationMode[]
  ).map((mode) => ({ value: mode, label: orientationModeMeta[mode].label }));

  const summaryCards = [
    {
      label: "Площадь деталей",
      value: `${calculation.totalAreaSqM.toFixed(2)} м²`,
    },
    {
      label: "Длина реза",
      value: `${estimate.cutMeters.toFixed(1)} м`,
    },
    {
      label: `Кромка ${edgeSizeLabel}`,
      value: `${calculation.totalEdgeMeters.toFixed(1)} м`,
    },
    {
      label: "Листов",
      value: `${estimate.sheetCount} шт.`,
    },
    {
      label: "Листы заняты на",
      value: `${(cutMap.utilization * 100).toFixed(0)}%`,
    },
    {
      label: "Останется материала",
      value: `${(cutMap.offcutArea / 1_000_000).toFixed(2)} м²`,
    },
  ];

  return (
    <section
      id="cut-calculator"
      ref={calculatorSectionRef}
      className="overflow-clip rounded-[24px] border border-[color:var(--line)] bg-[var(--surface-strong)]"
    >
      <div className="grid gap-0 xl:grid-cols-[minmax(0,1fr)_340px] 2xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="p-3 sm:p-6 lg:p-7 xl:p-8">
          <nav
            aria-label="Шаги расчёта"
            className="sticky top-0 z-20 -mx-3 bg-[var(--surface-strong)] px-3 pt-2 sm:-mx-6 sm:px-6 lg:-mx-7 lg:px-7 xl:-mx-8 xl:px-8"
          >
            <ol className="grid grid-cols-4 border-b border-[color:var(--line)]">
              {calculatorSteps.map((item) => {
                const current = step === item.step;
                const done =
                  step > item.step && !(item.step === 1 && materialNeedsCheck);
                return (
                  <li key={item.step}>
                    <button
                      type="button"
                      onClick={() => goToStep(item.step)}
                      aria-current={current ? "step" : undefined}
                      className={cn(
                        "relative flex min-h-12 w-full flex-col items-center justify-center gap-1 pb-2 text-[12px] leading-tight transition-colors sm:flex-row sm:justify-start sm:gap-2.5 sm:pb-0 sm:text-[15px]",
                        current
                          ? "font-semibold text-[var(--foreground)] after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:bg-[var(--accent)]"
                          : done
                            ? "text-[var(--foreground)]"
                            : "text-[var(--muted)] hover:text-[var(--foreground)]",
                      )}
                    >
                      <span
                        className={cn(
                          "grid size-6 shrink-0 place-items-center rounded-full text-[12px] font-semibold tabular-nums",
                          current
                            ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                            : done
                              ? "bg-[var(--foreground)] text-[var(--background)]"
                              : "border border-[color:var(--line-strong)]",
                        )}
                      >
                        {done ? <Check className="size-3.5" /> : item.step}
                      </span>
                      <span>{item.label}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>

          <div className={step === 1 ? "mt-4" : "hidden"}>
            <div className="mt-3 border-y border-[color:var(--line-strong)]/10 py-2.5 sm:mt-5 sm:py-4">
              {isProductMode && productContext ? (
                <div className="grid grid-cols-1 gap-2 sm:gap-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,0.9fr)_minmax(0,0.8fr)]">
                  <ContextField
                    label="Товар"
                    value={productContext.name}
                    detail={productContext.brand}
                  />
                  <ContextField label="Материал" value={material.label} />
                  <ContextField label="Формат листа" value={sheet.label} />
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:gap-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(220px,0.85fr)]">
                  <div className="min-w-0 space-y-2.5">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <label
                        htmlFor="calculator-material-search"
                        className="min-w-0 text-[12px] font-medium text-[var(--foreground)] sm:text-sm"
                      >
                        Материал из каталога
                      </label>

                      <div
                        className="grid h-8 grid-cols-2 overflow-hidden rounded-full border border-[color:var(--line)] bg-[var(--surface-strong)]"
                        role="group"
                        aria-label="Источник материалов"
                      >
                        <button
                          type="button"
                          className={cn(
                            "inline-flex min-w-0 items-center justify-center gap-1.5 px-2.5 text-[10px] font-semibold text-[var(--muted)] transition sm:px-3 sm:text-xs",
                            materialPresetScope === "all" &&
                              "bg-[var(--foreground)] text-[var(--background)]",
                          )}
                          aria-pressed={materialPresetScope === "all"}
                          onClick={() => handleMaterialScopeChange("all")}
                        >
                          <Layers3 aria-hidden="true" className="size-3.5" />
                          Все плиты
                        </button>
                        <button
                          type="button"
                          className={cn(
                            "inline-flex min-w-0 items-center justify-center gap-1.5 border-l border-[color:var(--line)] px-2.5 text-[10px] font-semibold text-[var(--muted)] transition sm:px-3 sm:text-xs",
                            materialPresetScope === "cart" &&
                              "border-l-transparent bg-[var(--foreground)] text-[var(--background)]",
                          )}
                          aria-pressed={materialPresetScope === "cart"}
                          onClick={() => handleMaterialScopeChange("cart")}
                        >
                          <ShoppingCart
                            aria-hidden="true"
                            className="size-3.5"
                          />
                          В корзине {cartPresets.length}
                        </button>
                      </div>
                    </div>

                    <div className="relative">
                      <Search
                        aria-hidden="true"
                        className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-[var(--muted)]"
                      />
                      <Input
                        id="calculator-material-search"
                        type="search"
                        className="h-9 min-w-0 pl-10 text-[13px] sm:h-10 sm:pl-10 sm:text-sm"
                        placeholder="Название, артикул, бренд, толщина или формат"
                        value={materialSearch}
                        onChange={(event) =>
                          handleMaterialSearchChange(event.target.value)
                        }
                      />
                    </div>

                    <Select
                      className="h-9 min-w-0 text-[13px] sm:h-11 sm:text-sm"
                      value={
                        visiblePresets.some(
                          (preset) => preset.id === manualPresetId,
                        )
                          ? (manualPresetId ?? "")
                          : ""
                      }
                      disabled={visiblePresets.length === 0}
                      onChange={(event) =>
                        handlePresetChange(event.target.value)
                      }
                    >
                      {visiblePresets.length === 0 ? (
                        <option value="">
                          {materialPresetScope === "cart"
                            ? cartPresets.length === 0
                              ? "В корзине нет плитных материалов"
                              : "По запросу ничего не найдено"
                            : presets.length === 0
                              ? "Подбор появится после публикации товаров"
                              : "По запросу ничего не найдено"}
                        </option>
                      ) : (
                        <>
                          {!visiblePresets.some(
                            (preset) => preset.id === manualPresetId,
                          ) ? (
                            <option value="" disabled>
                              Выберите найденный материал
                            </option>
                          ) : null}
                          {visiblePresets.map((preset) => (
                            <option key={preset.id} value={preset.id}>
                              {preset.sku
                                ? `${preset.label} · арт. ${preset.sku}`
                                : preset.label}
                            </option>
                          ))}
                        </>
                      )}
                    </Select>

                    <p className="text-[10px] leading-4 text-[var(--muted)] sm:text-xs">
                      {materialPresetScope === "cart"
                        ? cartPresets.length > 0
                          ? `Доступно плит из корзины: ${cartPresets.length}.`
                          : "Добавьте плитный материал в корзину, и он появится здесь."
                        : materialSearch
                          ? `Найдено: ${visiblePresets.length}.`
                          : `Доступно материалов: ${presets.length}.`}
                    </p>
                  </div>

                  <ContextField label="Формат листа" value={sheet.label} />
                </div>
              )}

              {manualSizingAvailable ? (
                <div className="mt-3 grid grid-cols-1 gap-2 border-t border-[color:var(--line-strong)]/10 pt-3 sm:grid-cols-3 sm:gap-3">
                  <label className="grid min-w-0 gap-1.5 text-[12px] font-medium text-[var(--foreground)] sm:text-sm">
                    Толщина материала, мм
                    <Input
                      className="h-9 text-[13px] sm:h-10 sm:text-sm"
                      inputMode="decimal"
                      placeholder={
                        baseMaterial.thicknessMm
                          ? formatManualSize(baseMaterial.thicknessMm)
                          : "18"
                      }
                      value={manualThicknessMm}
                      onChange={(event) =>
                        setManualThicknessMm(event.target.value)
                      }
                    />
                  </label>

                  <label className="grid min-w-0 gap-1.5 text-[12px] font-medium text-[var(--foreground)] sm:text-sm">
                    Длина листа, мм
                    <Input
                      className="h-9 text-[13px] sm:h-10 sm:text-sm"
                      inputMode="numeric"
                      placeholder={formatManualSize(baseSheet.width)}
                      value={manualSheetWidthMm}
                      onChange={(event) =>
                        setManualSheetWidthMm(event.target.value)
                      }
                    />
                  </label>

                  <label className="grid min-w-0 gap-1.5 text-[12px] font-medium text-[var(--foreground)] sm:text-sm">
                    Ширина листа, мм
                    <Input
                      className="h-9 text-[13px] sm:h-10 sm:text-sm"
                      inputMode="numeric"
                      placeholder={formatManualSize(baseSheet.height)}
                      value={manualSheetHeightMm}
                      onChange={(event) =>
                        setManualSheetHeightMm(event.target.value)
                      }
                    />
                  </label>
                </div>
              ) : null}

              <div className="mt-3 grid grid-cols-1 gap-2 border-t border-[color:var(--line-strong)]/10 pt-3 sm:grid-cols-[minmax(0,150px)_minmax(0,150px)_minmax(0,1fr)] sm:gap-3">
                <label className="grid min-w-0 gap-1.5 text-[12px] font-medium text-[var(--foreground)] sm:text-sm">
                  Толщина кромки, мм
                  <Input
                    className="h-9 text-[13px] sm:h-10 sm:text-sm"
                    inputMode="decimal"
                    placeholder="0.8"
                    value={edgeThicknessMm}
                    disabled={!edgingAvailable}
                    onChange={(event) => setEdgeThicknessMm(event.target.value)}
                  />
                </label>
                <label className="grid min-w-0 gap-1.5 text-[12px] font-medium text-[var(--foreground)] sm:text-sm">
                  Ширина кромки, мм
                  <Input
                    className="h-9 text-[13px] sm:h-10 sm:text-sm"
                    inputMode="decimal"
                    placeholder={formatManualSize(
                      getBandWidthForGibLab(material),
                    )}
                    value={edgeWidthMm}
                    disabled={!edgingAvailable}
                    onChange={(event) => setEdgeWidthMm(event.target.value)}
                  />
                </label>
                <div className="min-w-0 rounded-xl border border-[color:var(--line)] bg-[var(--surface-strong)] px-3 py-2 text-[11px] leading-4 text-[var(--muted)]">
                  {edgingAvailable
                    ? `В заявке и расчете будет указана кромка ${edgeSizeLabel}.`
                    : "Для выбранного материала кромка отмечается только как разметка."}
                </div>
              </div>
            </div>
            <div className="mt-3 grid gap-2 border-b border-[color:var(--line-strong)]/10 pb-3">
              <div>
                <p className="text-[12px] font-medium text-[var(--foreground)] sm:text-sm">
                  Другие материалы и декоры в этой заявке
                </p>
                <p className="mt-0.5 text-[11px] leading-4 text-[var(--muted)] sm:text-xs">
                  Второй декор, фасады из МДФ, задние стенки из ХДФ и т. п.
                  Каждый материал раскраивается на своём листе, заявка и сумма —
                  одна. Материал детали выбирается в таблице деталей.
                </p>
              </div>
              {extraGroups.map((group) => {
                const count = calculation.rows
                  .filter((row) => row.groupKey === group.key)
                  .reduce((sum, row) => sum + row.quantity, 0);
                return (
                  <div
                    key={group.key}
                    className="grid gap-2 rounded-xl border border-[color:var(--line)] bg-[var(--surface-strong)] p-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
                  >
                    <Select
                      aria-label={`Материал: ${group.label}`}
                      className="h-9 text-[13px]"
                      value={splitDecor(group.presetId ?? "").presetId}
                      onChange={(event) =>
                        changeExtraMaterial(
                          group.key,
                          withDecor(
                            event.target.value,
                            splitDecor(group.presetId ?? "").decor,
                          ),
                        )
                      }
                    >
                      {presets.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.label.replace(/^Материал:\s*/, "")}
                        </option>
                      ))}
                    </Select>
                    <div className="flex items-center justify-between gap-3 text-[12px] text-[var(--muted)]">
                      <span>
                        {count} дет. · лист {group.sheet.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeExtraMaterial(group.key)}
                        className="inline-flex items-center gap-1 underline underline-offset-2 hover:text-[var(--accent)]"
                      >
                        <X className="size-3.5" />
                        Убрать
                      </button>
                    </div>
                  </div>
                );
              })}
              <Select
                aria-label="Добавить материал в заявку"
                className="h-9 text-[13px]"
                value=""
                onChange={(event) => addExtraMaterial(event.target.value)}
              >
                <option value="">+ Добавить материал…</option>
                {presets
                  .filter(
                    (preset) =>
                      !extraGroups.some(
                        (group) => group.presetId === preset.id,
                      ),
                  )
                  .map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label.replace(/^Материал:\s*/, "")}
                    </option>
                  ))}
              </Select>
            </div>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[color:var(--line)] pt-4">
              <span />
              <button
                type="button"
                onClick={() => {
                  setDefaultMaterialConfirmed(true);
                  goToStep(2);
                }}
                className="inline-flex min-h-11 items-center rounded-full bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-strong)]"
              >
                Дальше: детали →
              </button>
            </div>
          </div>

          {/* На шаге «Раскрой» ниже идёт большая карта: маленькая не нужна. */}
          <div className={cn("mt-4 xl:hidden", step === 3 && "hidden")}>
            <LiveSheetCard
              compact
              sheetWidth={mapSheet.width}
              sheetHeight={mapSheet.height}
              sheets={cutMap.sheets}
              materialLabel={mapGroup.material.label}
              total={formatPrice(Math.round(estimate.totalEstimate))}
              meta={`${estimate.sheetCount} ${pluralSheets(estimate.sheetCount)} · ${placedPieces} дет. · кромка ${calculation.totalEdgeMeters.toFixed(1)} м`}
              onSend={() => goToStep(4)}
            />
          </div>

          <div
            id="cut-import"
            className={step === 2 ? "scroll-mt-24" : "hidden"}
          >
            <MaterialCheckBar
              label={mainMaterialLabel}
              needsCheck={materialNeedsCheck}
              locked={Boolean(lockedPreset)}
              onChange={() => goToStep(1)}
              onConfirm={() => setDefaultMaterialConfirmed(true)}
            />
            <CutListImportPanel
              onImport={importDetails}
              estimateSheets={estimateImportSheets}
              fixedThickness={
                lockedPreset ? (material.thicknessMm ?? null) : undefined
              }
              onImportAll={lockedPreset ? undefined : importAllDetails}
              materialMatching={
                lockedPreset
                  ? undefined
                  : {
                      ...importMaterialMatching,
                      suggest: (group) =>
                        matchMaterialToPreset(
                          group.material,
                          group.thickness,
                          importMaterialMatching.matchable,
                          manualPresetId,
                        ),
                    }
              }
              onProjectFile={(file) => {
                // Проект Базиса уходит менеджеру вместе с заявкой.
                if (!attachments.some((item) => item.name === file.name)) {
                  void addAttachments([file]);
                }
              }}
            />

            <CutVoicePanel
              edgingAvailable={edgingAvailable}
              onAdd={addVoiceDetails}
            />

            {keptDraftPreset && lockedPreset ? (
              <div
                role="status"
                className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[color:var(--accent)] bg-[var(--surface-strong)] px-3 py-2 text-[12px] leading-5 text-[var(--foreground)]"
              >
                <span>
                  Детали из черновика остались на плите «{keptDraftPreset.label}
                  ». Новая плита «{lockedPreset.label}» — для новых деталей.
                </span>
                <span className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={moveKeptDraftToMain}
                    className="font-medium underline underline-offset-2"
                  >
                    Перенести их на «{lockedPreset.label}»
                  </button>
                  <button
                    type="button"
                    onClick={() => setKeptDraftPreset(null)}
                    className="text-[var(--muted)] underline underline-offset-2"
                  >
                    Оставить как есть
                  </button>
                </span>
              </div>
            ) : null}

            {restoredDraftAt ? (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[color:var(--line)] bg-[var(--surface-strong)] px-3 py-2 text-[12px] leading-5 text-[var(--muted)]">
                <span>
                  Восстановили ваш прошлый раскрой на этом устройстве.
                </span>
                <button
                  type="button"
                  onClick={resetCalculator}
                  className="text-[var(--foreground)] underline underline-offset-2"
                >
                  Начать заново
                </button>
              </div>
            ) : null}

            {detailGroups.map((group) => (
              <div
                key={group.id}
                className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[color:var(--line)] bg-[var(--surface)] px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--foreground)]">
                    {group.label}
                  </p>
                  <p className="text-xs text-[var(--muted)]">
                    Из конструктора: {group.pieces} дет.
                    {group.holes > 0 ? `, ${group.holes} отв.` : ""}
                    {group.materials.length > 1
                      ? ` (${group.materials.join(", ")})`
                      : ""}
                    . Деталировку получит менеджер вместе с заявкой.
                  </p>
                </div>
                {group.returnTo?.startsWith("/konstruktor") ? (
                  <a
                    href={group.returnTo}
                    className="text-sm font-medium text-[var(--foreground)] underline underline-offset-2 hover:text-[var(--accent)]"
                  >
                    {group.returnTo.endsWith("#kitchen")
                      ? "Вернуться к этой кухне"
                      : "Вернуться в конструктор"}
                  </a>
                ) : null}
                <button
                  type="button"
                  onClick={() =>
                    setDetails((current) => {
                      const rest = current.filter(
                        (row) => row.group?.id !== group.id,
                      );
                      return rest.length > 0 ? rest : createInitialRows();
                    })
                  }
                  className="text-sm text-[var(--muted)] underline underline-offset-2 hover:text-[var(--accent)]"
                >
                  Удалить
                </button>
              </div>
            ))}

            {/* Несколько декоров в одной заявке: у каждой детали свой
                декор, листы и раскрой считаются по каждому отдельно. */}
            <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-[color:var(--line)] bg-[var(--surface-strong)] px-3 py-2 text-[12px] leading-5 text-[var(--muted)] sm:text-[13px]">
              <span className="font-medium text-[var(--foreground)]">
                Декоры в заявке:
              </span>
              {extraGroups.length === 0 ||
              details.some(
                (row) => keyOfPreset(row.presetId) === MAIN_MATERIAL_GROUP,
              ) ? (
                <span className="rounded-full border border-[color:var(--line)] bg-[var(--surface)] px-2 py-0.5 text-[var(--foreground)]">
                  {material.label.replace(/^Материал:\s*/, "")}
                </span>
              ) : null}
              {extraGroups.map((group) => (
                <span
                  key={group.key}
                  className="inline-flex items-center gap-1 rounded-full border border-[color:var(--line)] bg-[var(--surface)] px-2 py-0.5 text-[var(--foreground)]"
                >
                  {group.label}
                  <button
                    type="button"
                    aria-label={`Убрать декор ${group.label}`}
                    onClick={() => removeExtraMaterial(group.key)}
                    className="text-[var(--muted)] hover:text-[var(--accent)]"
                  >
                    <X className="size-3.5" />
                  </button>
                </span>
              ))}
              <div className="grid basis-full gap-2 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
                <Input
                  aria-label="Название декора"
                  className="h-8 text-[12px]"
                  placeholder="Декор, например «Дуб сонома»"
                  value={newDecorName}
                  onChange={(event) => setNewDecorName(event.target.value)}
                />
                <Select
                  aria-label="Добавить декор в заявку"
                  className="h-8 min-w-0 text-[12px]"
                  value=""
                  onChange={(event) => {
                    if (!event.target.value) return;
                    addExtraMaterial(
                      withDecor(event.target.value, newDecorName),
                    );
                    setNewDecorName("");
                  }}
                >
                  <option value="">
                    {newDecorName.trim()
                      ? `+ «${newDecorName.trim()}»: выберите плиту…`
                      : "+ Ещё декор / цвет…"}
                  </option>
                  {presets
                    .filter(
                      (preset) =>
                        Boolean(newDecorName.trim()) ||
                        (preset.id !== activePreset?.id &&
                          !extraGroups.some(
                            (group) => group.presetId === preset.id,
                          )),
                    )
                    .map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.label.replace(/^Материал:\s*/, "")}
                      </option>
                    ))}
                </Select>
              </div>
              {extraGroups.length > 0 ? (
                <span className="basis-full text-[11px] sm:text-xs">
                  Декор каждой детали выберите под её названием. Каждый декор
                  раскраивается на своих листах, заявка одна. Декора нет в
                  списке — впишите название и выберите плиту той же толщины.
                </span>
              ) : null}
            </div>

            {edgingAvailable ? (
              <p className="mb-2 rounded-xl border border-[color:var(--accent)]/40 bg-[var(--surface-strong)] px-3 py-2 text-[12px] leading-5 text-[var(--muted)] sm:text-[13px]">
                <strong className="font-semibold text-[var(--foreground)]">
                  Размеры — готовые, с кромкой.
                </strong>{" "}
                У нас прифуговка 1 мм: перед кромлением станок снимает 1 мм с
                каждой кромленой стороны. Толщину кромки и прифуговку мы учтём
                сами — деталь выйдет ровно в ваш размер.
              </p>
            ) : null}

            {edgingAvailable ? (
              <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-[color:var(--line)] bg-[var(--surface-strong)] px-3 py-2 text-[12px] text-[var(--muted)] sm:text-[13px]">
                <label className="flex items-center gap-2 font-medium text-[var(--foreground)]">
                  Разная кромка на сторонах: вторая
                  <Input
                    aria-label="Толщина второй кромки, мм"
                    className="h-8 w-16 text-[13px]"
                    inputMode="decimal"
                    placeholder="2"
                    value={edgeThickness2Mm}
                    onChange={(event) =>
                      setEdgeThickness2Mm(event.target.value)
                    }
                  />
                  мм
                </label>
                {edgeThickness2Value ? (
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="flex items-center gap-1.5">
                      <span className="block h-[4px] w-5 rounded-full bg-[var(--accent)]" />
                      {edgeThicknessLabel} — одно нажатие на сторону
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="block h-[8px] w-5 rounded-full bg-[#1f2b25]" />
                      {edgeThickness2Label} — второе нажатие
                    </span>
                    <span>третье — без кромки</span>
                  </span>
                ) : (
                  <span>
                    Нужно, например, 1 мм с одной стороны и 2 мм с другой —
                    впишите толщину второй кромки.
                  </span>
                )}
              </div>
            ) : null}

            <CutDetailTable
              rows={ownDetails}
              colors={detailColors}
              lineTotals={detailLineTotals}
              edgeLabels={detailEdgeLabels}
              orientationOptions={orientationOptions}
              edgingAvailable={edgingAvailable}
              onChange={updateRow}
              onToggleEdge={toggleEdgeSide}
              onSetEdges={(id, sides) =>
                updateRow(id, {
                  edgedSides: normalizeEdgeSides(sides),
                  edgeSides2: undefined,
                })
              }
              secondEdgeLabel={edgeThickness2Label}
              onDuplicate={duplicateRow}
              onRemove={removeRow}
              onAddRowAfter={addRowAfter}
              onFillGrid={fillGrid}
              onInsertDetails={insertDetails}
              drillingLabels={drillingLabels}
              drillingStatus={drillingStatus}
              onDrilling={setDrillingRowId}
              materialOptions={materialOptions}
              materialValues={materialValues}
              onMaterial={(id, presetId) =>
                updateRow(id, { presetId: presetId || undefined })
              }
            />

            {drillingDoneCount > 0 || drillingErrorCount > 0 ? (
              <div
                className={`mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border px-3 py-2 text-[13px] ${
                  drillingErrorCount > 0
                    ? "border-[#f3c7c1] bg-[#fef3f2] text-[#b42318]"
                    : "border-[color:var(--line)] bg-[var(--surface)] text-[var(--muted)]"
                }`}
              >
                <span>
                  Присадка: настроено{" "}
                  <b className="text-[var(--foreground)]">
                    {drillingDoneCount} из {sizedRows.length}
                  </b>{" "}
                  {sizedRows.length === 1 ? "детали" : "деталей"}
                  {drillingErrorCount > 0
                    ? `, с ошибками — ${drillingErrorCount}`
                    : ""}
                  .
                </span>
                {drillingErrorRows.slice(0, 4).map((row) => (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => setDrillingRowId(row.id)}
                    className="font-semibold underline underline-offset-2"
                  >
                    Исправить:{" "}
                    {row.title.trim() || `деталь ${details.indexOf(row) + 1}`}
                  </button>
                ))}
                {drillingErrorCount > 0 ? (
                  <span className="basis-full text-[12px]">
                    Пока есть ошибки, файл для GibLab не скачивается. Заявку
                    отправить можно — технолог проверит и позвонит.
                  </span>
                ) : null}
              </div>
            ) : null}

            {clearedSnapshot ? (
              <div
                role="status"
                className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[color:var(--line)] bg-[var(--surface)] px-3 py-2 text-[13px] text-[var(--foreground)]"
              >
                <span>
                  Очистили {clearedSnapshot.details.length}{" "}
                  {clearedSnapshot.details.length === 1
                    ? "деталь"
                    : clearedSnapshot.details.length < 5
                      ? "детали"
                      : "деталей"}{" "}
                  и настройки.
                </span>
                <span className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={restoreCleared}
                    className="font-semibold text-[var(--accent)] underline underline-offset-2"
                  >
                    Вернуть всё
                  </button>
                  <button
                    type="button"
                    onClick={() => setClearedSnapshot(null)}
                    aria-label="Скрыть"
                    className="text-[var(--muted)] hover:text-[var(--foreground)]"
                  >
                    ×
                  </button>
                </span>
              </div>
            ) : null}

            {removedRow ? (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[color:var(--line)] bg-[var(--surface)] px-3 py-2 text-[13px] text-[var(--foreground)]">
                <span>
                  Удалили «{removedRow.row.title || "деталь"}» (
                  {removedRow.row.width || "?"} × {removedRow.row.height || "?"}
                  ).
                </span>
                <span className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={restoreRemovedRow}
                    className="font-semibold text-[var(--accent)] underline underline-offset-2"
                  >
                    Вернуть
                  </button>
                  <button
                    type="button"
                    onClick={() => setRemovedRow(null)}
                    aria-label="Скрыть"
                    className="text-[var(--muted)] hover:text-[var(--foreground)]"
                  >
                    ×
                  </button>
                </span>
              </div>
            ) : null}

            {drillingRow ? (
              <DrillingEditor
                // Другая деталь — свежий редактор (сторона, выбор, копирование).
                key={drillingRow.id}
                partNotice={drillingRow.drillConflict}
                position={
                  drillingIndex >= 0
                    ? { index: drillingIndex, total: drillableRows.length }
                    : undefined
                }
                onPrev={
                  drillingIndex > 0
                    ? () =>
                        setDrillingRowId(drillableRows[drillingIndex - 1].id)
                    : undefined
                }
                onNext={
                  drillingIndex >= 0 && drillingIndex < drillableRows.length - 1
                    ? () =>
                        setDrillingRowId(drillableRows[drillingIndex + 1].id)
                    : undefined
                }
                parts={drillableRows.map((row) => ({
                  id: row.id,
                  title: row.title,
                  size: `${row.width}×${row.height}`,
                  state:
                    drillingStatus[row.id] === "error"
                      ? "error"
                      : drillingStatus[row.id] === "none"
                        ? "none"
                        : (row.hardware?.length ?? 0) > 0 ||
                            hasMilling(row.milling)
                          ? "ok"
                          : "empty",
                }))}
                onOpenPart={setDrillingRowId}
                copyTargets={drillableRows
                  .filter((row) => row.id !== drillingRow.id)
                  .map((row) => ({
                    id: row.id,
                    title: row.title,
                    size: `${row.width} × ${row.height}`,
                    role: row.partRole,
                    length: parsePositive(row.width),
                    width: parsePositive(row.height),
                    // Только точное совпадение: у повёрнутой детали те же
                    // стороны оказались бы на других краях.
                    sameSize:
                      parsePositive(row.width) ===
                        parsePositive(drillingRow.width) &&
                      parsePositive(row.height) ===
                        parsePositive(drillingRow.height),
                    holes: Math.round(
                      Object.values(
                        calculation.rows.find((item) => item.id === row.id)
                          ?.drill ?? {},
                      ).reduce((sum, count) => sum + count, 0),
                    ),
                  }))}
                onCopyTo={(ids, options) => {
                  const source = drillingRow.hardware ?? [];
                  setDetails((current) =>
                    current.map((row) =>
                      ids.includes(row.id)
                        ? {
                            ...row,
                            partRole:
                              options.mode === "add" && row.partRole
                                ? row.partRole
                                : drillingRow.partRole,
                            hardware: copyOnto(
                              row.hardware,
                              source,
                              options,
                              parsePositive(row.height),
                            ),
                          }
                        : row,
                    ),
                  );
                }}
                title={drillingRow.title}
                length={parsePositive(drillingRow.width)}
                width={parsePositive(drillingRow.height)}
                thickness={drillingMaterial.thicknessMm ?? 16}
                edgedSides={drillingRow.edgedSides}
                edgeThickness={edgeThicknessValue}
                edgeThickness2={edgeThickness2Value}
                edgeSides2={drillingRow.edgeSides2}
                grain={drillingRow.orientationMode === "fixed"}
                quantity={parsePositive(drillingRow.quantity) || 1}
                value={drillingRow.hardware ?? []}
                onChange={(hardware) => {
                  // Планку на боковине сдвинули (например, от полки) —
                  // петля на двери и другие её планки встают так же.
                  const previous = drillingRow.hardware ?? [];
                  const movedPlates = hardware.filter((item) => {
                    if (item.kind !== "hingePlate" || !item.linkedFrom) {
                      return false;
                    }
                    const old = previous.find((entry) => entry.id === item.id);
                    return Boolean(
                      old &&
                      (old.count !== item.count ||
                        old.offset !== item.offset ||
                        !samePlaces(old.places, item.places)),
                    );
                  });
                  const followHinge = (item: HardwareItem): HardwareItem => {
                    const plate = movedPlates.find(
                      (entry) => entry.linkedFrom === item.id,
                    );
                    if (item.kind !== "hinge" || !plate) return item;
                    const { places: _old, ...rest } = item;
                    void _old;
                    return {
                      ...rest,
                      count: plate.count,
                      offset: plate.offset,
                      ...(plate.places ? { places: plate.places.slice() } : {}),
                    };
                  };
                  setDetails((current) => {
                    const withHinges = current.map((row) =>
                      row.id === drillingRow.id
                        ? {
                            ...row,
                            hardware: hardware.length ? hardware : undefined,
                            // Мебельщик поправил отверстия — конфликт снят.
                            drillConflict: undefined,
                          }
                        : movedPlates.length && row.hardware
                          ? { ...row, hardware: row.hardware.map(followHinge) }
                          : row,
                    );
                    const hinges = withHinges.flatMap((row) =>
                      (row.hardware ?? []).filter(
                        (item) => item.kind === "hinge",
                      ),
                    );
                    // Крепёж в торец на полках и крышах — ответные ряды
                    // на боковинах встают так же.
                    const sources = linkSources(
                      withHinges.map((row) => ({
                        hardware: row.hardware,
                        length: parsePositive(row.width),
                        width: parsePositive(row.height),
                      })),
                    );
                    return withHinges.map((row) => {
                      const plates = hinges.length
                        ? syncLinkedPlates(row.hardware, hinges)
                        : row.hardware;
                      const synced = sources.size
                        ? syncLinkedRows(plates, sources)
                        : plates;
                      return synced === row.hardware
                        ? row
                        : { ...row, hardware: synced };
                    });
                  });
                }}
                onLinkPlates={(ids, hinge) => {
                  setDetails((current) =>
                    current.map((row) =>
                      ids.includes(row.id)
                        ? {
                            ...row,
                            partRole: row.partRole ?? "side",
                            hardware: [
                              ...(row.hardware ?? []).filter(
                                (item) => item.linkedFrom !== hinge.id,
                              ),
                              plateForHinge(hinge),
                            ],
                          }
                        : row,
                    ),
                  );
                }}
                onLinkConnectors={(ids, item, link) => {
                  const places = placesAlong(
                    item,
                    parsePositive(drillingRow.width),
                    parsePositive(drillingRow.height),
                  );
                  const partner = partnerRow(
                    item,
                    places,
                    link,
                    drillingMaterial.thicknessMm ?? 16,
                  );
                  setDetails((current) =>
                    current.map((row) =>
                      ids.includes(row.id)
                        ? {
                            ...row,
                            partRole: row.partRole ?? "side",
                            hardware: withPartnerRow(row.hardware, partner),
                          }
                        : row,
                    ),
                  );
                }}
                materialLabel={drillingMaterial.label}
                onOperations={(ops) =>
                  updateRow(drillingRow.id, {
                    ...applyOperations(drillingRow, ops, crypto.randomUUID()),
                    drillConflict: undefined,
                  })
                }
                milling={drillingRow.milling}
                onMillingChange={(milling) =>
                  updateRow(drillingRow.id, { milling })
                }
                role={drillingRow.partRole}
                onRoleChange={(partRole) =>
                  updateRow(drillingRow.id, { partRole })
                }
                onImport={() => {
                  setDrillingRowId(null);
                  window.setTimeout(
                    () =>
                      document.getElementById("cut-import")?.scrollIntoView({
                        behavior: "smooth",
                        block: "start",
                      }),
                    120,
                  );
                }}
                onClose={() => {
                  // Деталь с конфликтом открыли и проверили — снимаем.
                  if (drillingRow.drillConflict) {
                    updateRow(drillingRow.id, { drillConflict: undefined });
                  }
                  setDrillingRowId(null);
                }}
              />
            ) : null}

            <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center sm:gap-6">
              <Button
                variant="accent"
                onClick={addRow}
                className="w-full sm:w-auto"
              >
                <Plus className="size-4" />
                Добавить деталь
              </Button>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-3 text-sm">
                <Link
                  href="/konstruktor#wardrobe"
                  className="inline-flex items-center gap-1.5 border-b border-[color:var(--line-strong)] pb-0.5 font-medium text-[var(--foreground)] transition-colors hover:border-[color:var(--foreground)]"
                >
                  <LayoutPanelTop className="size-4" />
                  Собрать шкаф в конструкторе
                </Link>
                <button
                  type="button"
                  onClick={exportToGibLab}
                  disabled={
                    exportableRows.length === 0 ||
                    lockedRowIds.size > 0 ||
                    drillingErrorCount > 0
                  }
                  title={
                    lockedRowIds.size > 0
                      ? "Файл с мебелью из конструктора получит менеджер вместе с заявкой"
                      : drillingErrorCount > 0
                        ? "Сначала исправьте ошибки в присадке"
                        : undefined
                  }
                  className="inline-flex items-center gap-1.5 border-b border-[color:var(--line-strong)] pb-0.5 font-medium text-[var(--foreground)] transition-colors hover:border-[color:var(--foreground)] disabled:border-transparent disabled:text-[var(--muted)]"
                >
                  <FileDown className="size-4" />
                  Файл для GibLab
                </button>
                <button
                  type="button"
                  onClick={resetCalculator}
                  className="text-[var(--muted)] transition-colors hover:text-[var(--foreground)]"
                >
                  Очистить
                </button>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[color:var(--line)] pt-4">
              <button
                type="button"
                onClick={() => goToStep(1)}
                className="text-sm text-[var(--muted)] underline-offset-2 hover:text-[var(--foreground)] hover:underline"
              >
                ← Материал
              </button>
              <button
                type="button"
                onClick={() => goToStep(3)}
                className="inline-flex min-h-11 items-center rounded-full bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-strong)]"
              >
                Дальше: раскрой →
              </button>
            </div>
          </div>

          <div className={step === 4 ? "" : "hidden"}>
            {sizedRows.length > 0 ? (
              <OrderReview
                rows={sizedRows.map((row) => ({
                  id: row.id,
                  title: row.title.trim() || "Деталь",
                  length: parsePositive(row.width),
                  width: parsePositive(row.height),
                  quantity: parsePositive(row.quantity) || 1,
                  role: row.partRole,
                  hardware: row.hardware ?? [],
                  milling:
                    [
                      describeMilling(row.milling),
                      describeChamfers(row.milling),
                    ]
                      .filter(Boolean)
                      .join("; ") || undefined,
                  thickness: thicknessById.get(row.id),
                  status: drillingStatus[row.id],
                  problems: drillingProblems[row.id],
                }))}
                material={[
                  ...new Set(
                    requestPayload.material
                      .replace(/^Материал:\s*/, "")
                      .split(" · "),
                  ),
                ].join(" · ")}
                edge={edgeOptionLabel}
                thickness={materialThickness}
                materialCheck={
                  materialNeedsCheck
                    ? {
                        onConfirm: () => setDefaultMaterialConfirmed(true),
                        onChange: () => goToStep(1),
                      }
                    : undefined
                }
                onOpenDrilling={(id) => {
                  goToStep(2);
                  setDrillingRowId(id);
                }}
              />
            ) : null}
            <div
              id="cut-request-form"
              className="mt-4 scroll-mt-28 rounded-[20px] border border-[color:var(--line)] bg-[var(--surface)] p-3 sm:p-4"
            >
              {sentShown ? (
                <CutRequestSent
                  number={sentShown.number}
                  phone={sentShown.phone}
                  inAccount={sentShown.inAccount}
                  onEdit={() =>
                    // Форма снова открыта: можно поправить контакты или
                    // вернуться к деталям. Отправка — новая версия заявки.
                    setSentRequest((current) =>
                      current ? { ...current, signature: "" } : current,
                    )
                  }
                  onNew={() => {
                    resetCalculator();
                    goToStep(2);
                  }}
                />
              ) : (
                <>
                  {sentRequest ? (
                    <p className="mb-3 rounded-xl border border-[#e8b45a]/60 bg-[#fdf3dc] px-3 py-2 text-[13px] leading-5 text-[#5c3a06]">
                      Заявка
                      {sentRequest.number ? ` ${sentRequest.number}` : ""} уже у
                      менеджера. Поправьте детали или контакты и отправьте ещё
                      раз — придёт новая версия.
                    </p>
                  ) : null}
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <p className="text-[13px] font-semibold text-[var(--accent)]">
                        Заявка на распил
                      </p>
                      <p className="mt-1 text-sm font-medium text-[var(--foreground)]">
                        Отправьте текущий расчет менеджеру.
                      </p>
                    </div>
                    <div className="text-[11px] leading-4.5 text-[var(--muted)] sm:max-w-[14rem] sm:text-right">
                      <p>{requestPayload.material}</p>
                      <p className="mt-1">
                        {exportableRows.length} поз. ·{" "}
                        {formatPrice(Math.round(estimate.totalEstimate))}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 grid gap-2.5 md:grid-cols-2">
                    {usesAccountContact && account ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[color:var(--line)] bg-[var(--surface-strong)] px-3 py-2.5 md:col-span-2">
                        <div className="min-w-0">
                          <p className="text-[11px] text-[var(--muted)] sm:text-xs">
                            Заявка от вашего кабинета — менеджер позвонит по
                            этому номеру
                          </p>
                          <p className="mt-0.5 truncate text-[14px] font-semibold text-[var(--foreground)]">
                            {account.name} · {account.phone}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setRequestDraft((current) => ({
                              ...current,
                              contactName:
                                current.contactName.trim() || account.name,
                              contactPhone:
                                current.contactPhone.trim() || account.phone,
                              contactEmail:
                                current.contactEmail.trim() || account.email,
                            }));
                            setContactFromAccount(false);
                          }}
                          className="text-[13px] text-[var(--muted)] underline underline-offset-2 hover:text-[var(--foreground)]"
                        >
                          Изменить
                        </button>
                      </div>
                    ) : (
                      <>
                        <label className="grid gap-1.5 text-[12px] font-medium text-[var(--foreground)] sm:text-sm">
                          Имя
                          <Input
                            id="cut-contact-name"
                            autoComplete="name"
                            aria-invalid={contactErrors.name || undefined}
                            className={cn(
                              "h-11 text-[15px] sm:text-sm",
                              contactErrors.name &&
                                "border-[#b42318] ring-2 ring-[#b42318]/15",
                            )}
                            value={requestDraft.contactName}
                            onChange={(event) => {
                              updateRequestDraft(
                                "contactName",
                                event.target.value,
                              );
                              if (contactErrors.name) {
                                setContactErrors((current) => ({
                                  ...current,
                                  name: false,
                                }));
                                setRequestFeedback(null);
                              }
                            }}
                            placeholder="Как к вам обращаться"
                          />
                        </label>
                        <label className="grid gap-1.5 text-[12px] font-medium text-[var(--foreground)] sm:text-sm">
                          Телефон
                          <Input
                            id="cut-contact-phone"
                            type="tel"
                            inputMode="tel"
                            autoComplete="tel"
                            aria-invalid={contactErrors.phone || undefined}
                            className={cn(
                              "h-11 text-[15px] sm:text-sm",
                              contactErrors.phone &&
                                "border-[#b42318] ring-2 ring-[#b42318]/15",
                            )}
                            value={requestDraft.contactPhone}
                            onChange={(event) => {
                              updateRequestDraft(
                                "contactPhone",
                                event.target.value,
                              );
                              if (contactErrors.phone) {
                                setContactErrors((current) => ({
                                  ...current,
                                  phone: false,
                                }));
                                setRequestFeedback(null);
                              }
                            }}
                            placeholder="0700 123 456"
                          />
                        </label>
                        <div className="grid gap-1.5 md:col-span-2">
                          <p className="text-[12px] font-medium text-[var(--foreground)] sm:text-sm">
                            Как удобнее связаться
                          </p>
                          <div
                            role="radiogroup"
                            aria-label="Как удобнее связаться"
                            className="grid grid-cols-3 gap-1.5"
                          >
                            {(
                              [
                                ["", "Звонок"],
                                ["WHATSAPP", "WhatsApp"],
                                ["TELEGRAM", "Telegram"],
                              ] as const
                            ).map(([value, label]) => {
                              const active =
                                requestDraft.messengerType === value;
                              return (
                                <button
                                  key={label}
                                  type="button"
                                  role="radio"
                                  aria-checked={active}
                                  onClick={() => {
                                    updateRequestDraft("messengerType", value);
                                    if (value !== "TELEGRAM") {
                                      setContactErrors((current) => ({
                                        ...current,
                                        messenger: false,
                                      }));
                                    }
                                  }}
                                  className={cn(
                                    "min-h-10 rounded-full border px-2 text-[13px] font-semibold transition",
                                    active
                                      ? "border-[var(--foreground)] bg-[var(--foreground)] text-[var(--background)]"
                                      : "border-[color:var(--line-strong)] text-[var(--foreground)] hover:bg-[var(--surface-strong)]",
                                  )}
                                >
                                  {label}
                                </button>
                              );
                            })}
                          </div>
                          {requestDraft.messengerType === "WHATSAPP" ? (
                            <p className="text-[11px] leading-4 text-[var(--muted)] sm:text-xs">
                              Напишем в WhatsApp на этот же номер.
                            </p>
                          ) : null}
                        </div>
                        {requestDraft.messengerType === "TELEGRAM" ? (
                          <label className="grid gap-1.5 text-[12px] font-medium text-[var(--foreground)] sm:text-sm md:col-span-2">
                            Ник или номер в Telegram
                            <Input
                              id="cut-contact-messenger"
                              aria-invalid={
                                contactErrors.messenger || undefined
                              }
                              className={cn(
                                "h-11 text-[15px] sm:text-sm",
                                contactErrors.messenger &&
                                  "border-[#b42318] ring-2 ring-[#b42318]/15",
                              )}
                              value={requestDraft.messengerHandle}
                              onChange={(event) => {
                                updateRequestDraft(
                                  "messengerHandle",
                                  event.target.value,
                                );
                                if (contactErrors.messenger) {
                                  setContactErrors((current) => ({
                                    ...current,
                                    messenger: false,
                                  }));
                                  setRequestFeedback(null);
                                }
                              }}
                              placeholder="@ник или +996…"
                            />
                          </label>
                        ) : null}
                      </>
                    )}
                    <label className="grid gap-1.5 text-[12px] font-medium text-[var(--foreground)] sm:text-sm md:col-span-2">
                      <span>
                        Комментарий{" "}
                        <span className="font-normal text-[var(--muted)]">
                          — если нужно
                        </span>
                      </span>
                      <Textarea
                        className="min-h-[72px] text-[15px] sm:text-sm"
                        value={requestDraft.comment}
                        onChange={(event) =>
                          updateRequestDraft("comment", event.target.value)
                        }
                        placeholder="Например: заберу в пятницу, кромка в цвет плиты"
                      />
                    </label>
                    {usesAccountContact ? null : (
                      <details
                        className="group md:col-span-2"
                        open={Boolean(requestDraft.contactEmail) || undefined}
                      >
                        <summary className="cursor-pointer text-[12px] text-[var(--muted)] underline underline-offset-2 hover:text-[var(--foreground)] sm:text-[13px]">
                          Указать почту — заявка появится в вашем кабинете на
                          сайте
                        </summary>
                        <Input
                          className="mt-2 h-11 text-[15px] sm:text-sm"
                          value={requestDraft.contactEmail}
                          onChange={(event) =>
                            updateRequestDraft(
                              "contactEmail",
                              event.target.value,
                            )
                          }
                          placeholder="mail@example.com"
                          type="email"
                          autoComplete="email"
                        />
                      </details>
                    )}
                  </div>

                  <div className="mt-3 border border-dashed border-[color:var(--line-strong)] bg-[var(--surface-strong)] p-3">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium text-[var(--foreground)]">
                          Проект Базиса, Excel или фото списка
                        </p>
                        <p className="mt-0.5 text-[11px] leading-4.5 text-[var(--muted)]">
                          Не хотите вводить детали? Прикрепите файл, менеджер
                          перенесёт его в раскрой. До {MAX_REQUEST_ATTACHMENTS}{" "}
                          файлов, вместе до 4 МБ.
                        </p>
                      </div>
                      <Button
                        variant="secondary"
                        onClick={() => attachmentInputRef.current?.click()}
                        disabled={
                          isPreparingAttachments ||
                          attachments.length >= MAX_REQUEST_ATTACHMENTS
                        }
                        className="w-full shrink-0 sm:w-auto"
                      >
                        <Paperclip className="size-4" />
                        {isPreparingAttachments ? "Готовим..." : "Прикрепить"}
                      </Button>
                      <input
                        ref={attachmentInputRef}
                        type="file"
                        multiple
                        accept={requestAttachmentAccept}
                        className="hidden"
                        onChange={(event) =>
                          void addAttachments(event.target.files)
                        }
                      />
                    </div>
                    {attachments.length > 0 ? (
                      <ul className="mt-2.5 grid gap-1.5">
                        {attachments.map((file, index) => (
                          <li
                            key={`${file.name}-${index}`}
                            className="flex items-center justify-between gap-2 rounded-xl border border-[color:var(--line)] bg-[var(--surface-strong)] px-2.5 py-1.5 text-[12px]"
                          >
                            <span className="min-w-0 truncate text-[var(--foreground)]">
                              {file.name}
                            </span>
                            <span className="flex shrink-0 items-center gap-2 text-[var(--muted)]">
                              {formatFileSize(file.size)}
                              <button
                                type="button"
                                onClick={() => removeAttachment(index)}
                                aria-label={`Убрать ${file.name}`}
                                className="text-[var(--muted)] hover:text-[var(--foreground)]"
                              >
                                <X className="size-3.5" />
                              </button>
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>

                  <div className="mt-3 flex flex-col gap-2.5 border-t border-[color:var(--line)] pt-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="text-[11px] leading-4.5 text-[var(--muted)]">
                      В заявку уйдут карта, файл для GibLab, кромка и ориентир
                      по стоимости. Точную сумму подтвердит менеджер.
                    </div>
                    <Button
                      variant="accent"
                      onClick={handleRequestSubmit}
                      disabled={
                        isSubmittingRequest ||
                        isPreparingAttachments ||
                        (exportableRows.length === 0 &&
                          attachments.length === 0) ||
                        (exportableRows.length > 0 && Boolean(sheetBlockerText))
                      }
                      className="w-full sm:w-auto"
                    >
                      {isSubmittingRequest ? (
                        <span className="inline-flex items-center gap-2">
                          <span
                            aria-hidden="true"
                            className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent"
                          />
                          Отправляем...
                        </span>
                      ) : (
                        "Отправить заявку"
                      )}
                    </Button>
                  </div>
                  {isSubmittingRequest ? (
                    <p
                      role="status"
                      className="mt-2 text-xs leading-5 text-[var(--muted)]"
                    >
                      Заявка отправляется. Не закрывайте страницу и не нажимайте
                      кнопку ещё раз: с файлами это может занять до минуты.
                    </p>
                  ) : null}

                  {sheetBlockerText && exportableRows.length > 0 ? (
                    <p
                      role="alert"
                      className="mt-3 border border-[rgba(185,88,45,0.18)] bg-[rgba(185,88,45,0.08)] px-3 py-2 text-[12px] leading-5 text-[var(--accent)] sm:text-[13px]"
                    >
                      {sheetBlockerText}
                    </p>
                  ) : null}

                  {requestFeedback ? (
                    <div
                      className={cn(
                        "mt-3 border px-3 py-2 text-[12px] leading-5 sm:text-[13px]",
                        requestFeedback.tone === "success"
                          ? "border-[rgba(55,131,82,0.2)] bg-[rgba(55,131,82,0.08)] text-[#7cc49a]"
                          : "border-[rgba(185,88,45,0.18)] bg-[rgba(185,88,45,0.08)] text-[var(--accent)]",
                      )}
                    >
                      {requestFeedback.message}
                    </div>
                  ) : null}
                </>
              )}
            </div>

            <p className="mt-3 text-[11px] leading-4.5 text-[var(--muted)] sm:text-[12px] sm:leading-5">
              Экспорт собирает файл <span className="font-mono">.project</span>{" "}
              для GibLab по текущим деталям, кромке, формату листа и параметрам
              раскроя.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[color:var(--line)] pt-4">
              <button
                type="button"
                onClick={() => goToStep(3)}
                className="text-sm text-[var(--muted)] underline-offset-2 hover:text-[var(--foreground)] hover:underline"
              >
                ← Раскрой
              </button>
            </div>
          </div>

          <div className={step === 3 ? "" : "hidden"}>
            {multiMaterial ? (
              <div className="mt-5 rounded-2xl border border-[color:var(--line)] bg-[var(--surface)] p-3 sm:p-4">
                <p className="text-[13px] font-semibold text-[var(--accent)]">
                  Раскрой по материалам
                </p>
                <p className="mt-1 text-[12px] leading-5 text-[var(--muted)]">
                  Каждый материал режется на своём листе. Заявка и сумма — одна:{" "}
                  {formatPrice(Math.round(estimate.totalEstimate))}.{" "}
                  {roundingNote}
                </p>
                <div
                  className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3"
                  role="tablist"
                  aria-label="Карта раскроя материала"
                >
                  {cutGroups.map((group) => {
                    const current = group.key === mapGroup.key;
                    return (
                      <button
                        key={group.key}
                        type="button"
                        role="tab"
                        aria-selected={current}
                        onClick={() => setMapGroupKey(group.key)}
                        className={cn(
                          "grid gap-0.5 rounded-xl border px-3 py-2 text-left transition",
                          current
                            ? "border-[var(--accent)] bg-[var(--accent)]/8"
                            : "border-[color:var(--line)] bg-[var(--surface-strong)] hover:border-[var(--line-strong)]",
                          group.oversized.length > 0 &&
                            "border-[rgba(185,88,45,0.5)]",
                        )}
                      >
                        <span className="text-[13px] font-semibold text-[var(--foreground)]">
                          {group.letter}. {group.material.label}
                        </span>
                        <span className="truncate text-[11px] text-[var(--muted)]">
                          {group.label}
                        </span>
                        <span className="text-[12px] text-[var(--foreground)] tabular-nums">
                          {group.liveRows.reduce(
                            (sum, row) => sum + row.quantity,
                            0,
                          )}{" "}
                          дет. · {group.sheetCount}{" "}
                          {pluralSheets(group.sheetCount)} ·{" "}
                          {formatPrice(Math.round(group.total))}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
            {sheetBlockerText ? (
              <p
                role="alert"
                className="mt-4 rounded-xl border border-[rgba(185,88,45,0.3)] bg-[rgba(185,88,45,0.08)] px-3 py-2 text-[13px] leading-5 text-[var(--accent)]"
              >
                {sheetBlockerText}
              </p>
            ) : null}
            <div className="mt-7 overflow-hidden border-t border-[color:var(--line)] pt-4 sm:mt-8 sm:pt-6">
              <p className="text-[13px] font-semibold text-[var(--accent)]">
                Карта раскроя
              </p>
              {cutMap.totalPieces === 0 ? (
                <div className="mt-3 rounded-2xl border border-dashed border-[color:var(--line-strong)] bg-[var(--surface)] px-5 py-7 text-center">
                  <p className="text-base font-semibold text-[var(--foreground)]">
                    Здесь появится ваш лист
                  </p>
                  <p className="mx-auto mt-1 max-w-sm text-sm leading-6 text-[var(--muted)]">
                    Введите размеры деталей — сразу покажем, как они лягут на
                    лист и сколько листов понадобится.
                  </p>
                  <button
                    type="button"
                    onClick={() => goToStep(2)}
                    className="mt-4 inline-flex min-h-11 items-center rounded-full bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-strong)]"
                  >
                    ← Ввести детали
                  </button>
                </div>
              ) : (
                <div className="mt-3 space-y-3.5 sm:space-y-4">
                  {cutMap.unplacedPieces.length === 0 ? (
                    <div className="flex items-start gap-3 rounded-2xl bg-[rgba(55,131,82,0.1)] px-4 py-3.5 sm:items-center sm:px-5">
                      <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-[#378352] text-white sm:mt-0">
                        <Check className="size-5" aria-hidden />
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-[1.05rem] leading-snug font-semibold text-[var(--foreground)] sm:text-xl">
                          Всё поместилось: {cutMap.placedPieces}{" "}
                          {pluralParts(cutMap.placedPieces)} на{" "}
                          {cutMap.sheets.length === 1
                            ? "одном листе"
                            : `${cutMap.sheets.length} листах`}
                        </h3>
                        <p className="mt-0.5 text-[13px] leading-5 text-[var(--muted)] tabular-nums">
                          Лист {mapSheet.label}.{" "}
                          {cutMap.offcutArea >= 50_000
                            ? `Останется ${(cutMap.offcutArea / 1_000_000).toFixed(2).replace(".", ",")} м² материала.`
                            : "Материал уйдёт почти без остатка."}{" "}
                          Ниже видно, где лежит каждая деталь.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div
                      role="alert"
                      className="rounded-2xl bg-[rgba(185,88,45,0.1)] px-4 py-3.5 sm:px-5"
                    >
                      <h3 className="text-[1.05rem] leading-snug font-semibold text-[var(--foreground)] sm:text-xl">
                        {cutMap.unplacedPieces.length}{" "}
                        {pluralParts(cutMap.unplacedPieces.length)} не{" "}
                        {cutMap.unplacedPieces.length === 1
                          ? "поместилась"
                          : "поместились"}{" "}
                        на лист
                      </h3>
                      <p className="mt-0.5 text-[13px] leading-5 text-[var(--muted)]">
                        Проверьте их размеры или выберите материал с листом
                        побольше. Не получается — отправьте заявку как есть,
                        менеджер подскажет.
                      </p>
                      <div className="mt-3 flex flex-wrap gap-1.5 sm:gap-2">
                        {cutMap.unplacedPieces.map((piece) => (
                          <span
                            key={piece.id}
                            className="inline-flex items-center rounded-full bg-[var(--surface-strong)] px-3 py-2 text-xs text-[var(--foreground)] tabular-nums"
                          >
                            {lockedRowIds.has(getSourceRowId(piece.id))
                              ? "Деталь из конструктора"
                              : `${piece.title} · ${piece.width} × ${piece.height} мм`}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid gap-3 sm:gap-4">
                    {cutMap.sheets.map((cutSheet) => (
                      <CutMapView
                        key={cutSheet.index}
                        index={cutSheet.index}
                        sheetCount={cutMap.sheets.length}
                        sheetWidth={mapSheet.width}
                        sheetHeight={mapSheet.height}
                        workingArea={cutSheet.workingArea}
                        decor={decorFromLabel(mapGroup.material.label)}
                        cuts={cutSheet.cuts}
                        pieces={cutSheet.pieces.map((piece, pieceIndex) => {
                          const rowId = getSourceRowId(piece.id);
                          const locked = lockedRowIds.has(rowId);
                          const number = detailNumbers[rowId];

                          return {
                            id: piece.id,
                            rowId,
                            number: locked ? null : (number ?? null),
                            title: detailTitles[rowId] ?? piece.title,
                            x: piece.x,
                            y: piece.y,
                            width: piece.width,
                            height: piece.height,
                            rotated: piece.rotated,
                            edges: piece.edgedSides,
                            color: locked
                              ? "#9a8f80"
                              : (detailColors[rowId] ??
                                getCutMapColor(pieceIndex)),
                            locked,
                          };
                        })}
                        fillPercent={
                          cutSheet.usableArea > 0
                            ? (cutSheet.usedArea / cutSheet.usableArea) * 100
                            : 0
                        }
                        offcuts={cutSheet.offcuts}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>

            <details
              className={cn(
                "mt-6 rounded-2xl border border-[color:var(--line)] px-4 py-3",
                // Пока деталей нет, пустой список только отвлекает.
                cutMap.totalPieces === 0 && "hidden",
              )}
            >
              <summary className="cursor-pointer text-sm font-semibold">
                Список деталей по листам
              </summary>
              <div className="mt-7 overflow-hidden border-t border-[color:var(--line)] pt-4 sm:mt-8 sm:pt-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="max-w-2xl">
                    <p className="text-[13px] font-semibold text-[var(--accent)]">
                      Для мастера
                    </p>
                    <h3 className="mt-2 text-[1.35rem] leading-tight font-semibold text-[var(--foreground)] sm:text-2xl">
                      Все детали: размер, кромка и на каком листе
                    </h3>
                    <p className="mt-2 hidden text-[13px] leading-5 text-[var(--muted)] sm:block">
                      Здесь собраны размеры, кромка, ориентация и распределение
                      по листам. Эту часть уже удобно сверять перед распилом и
                      кромлением.
                    </p>
                  </div>

                  <div className="grid w-full min-w-0 grid-cols-1 gap-2 min-[380px]:grid-cols-2 sm:w-auto sm:min-w-[220px] sm:grid-cols-2">
                    <MetricTile
                      label="Позиций"
                      value={`${visibleWorkshopRows.length} шт.`}
                      muted
                    />
                    <MetricTile
                      label="Деталей в карте"
                      value={`${placedPieces} шт.`}
                      muted
                    />
                  </div>
                </div>

                <div className="mt-4 grid gap-2.5 md:hidden">
                  {visibleWorkshopRows.map((row) => (
                    <article
                      key={row.id}
                      className="rounded-xl border border-[color:var(--line)] bg-[var(--surface-strong)] p-3"
                    >
                      <div className="space-y-2">
                        <div>
                          <p className="text-sm font-semibold text-[var(--foreground)]">
                            {row.sequence}. {row.title}
                          </p>
                          <p className="mt-1 text-[12px] text-[var(--muted)]">
                            {row.sizeLabel} · {row.quantity} шт.
                          </p>
                        </div>
                        <span className="inline-flex w-fit items-center rounded-full border border-[color:var(--line)] bg-[var(--surface-strong)] px-2 py-1 text-[10px] text-[var(--muted)]">
                          {row.statusLabel}
                        </span>
                      </div>
                      <div className="mt-3 grid grid-cols-1 gap-2 text-[12px] leading-5 text-[var(--muted)] min-[380px]:grid-cols-2">
                        <div>
                          <p className="text-xs font-medium">Кромка</p>
                          <p className="mt-0.5 text-[var(--foreground)]">
                            {row.edgeLabel}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs font-medium">Ориентация</p>
                          <p className="mt-0.5 text-[var(--foreground)]">
                            {row.orientationLabel}
                          </p>
                        </div>
                        <div className="min-[380px]:col-span-2">
                          <p className="text-xs font-medium">Листы</p>
                          <p className="mt-0.5 text-[var(--foreground)]">
                            {row.sheetsLabel}
                          </p>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>

                <div className="mt-4 hidden overflow-x-auto rounded-xl border border-[color:var(--line)] bg-[var(--surface-strong)] md:block">
                  <table className="min-w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-[color:var(--line)] bg-[var(--surface-strong)]">
                        <th className="px-3 py-3 text-xs font-semibold text-[var(--muted)]">
                          #
                        </th>
                        <th className="px-3 py-3 text-xs font-semibold text-[var(--muted)]">
                          Деталь
                        </th>
                        <th className="px-3 py-3 text-xs font-semibold text-[var(--muted)]">
                          Размер
                        </th>
                        <th className="px-3 py-3 text-xs font-semibold text-[var(--muted)]">
                          Кол-во
                        </th>
                        <th className="px-3 py-3 text-xs font-semibold text-[var(--muted)]">
                          Кромка
                        </th>
                        <th className="px-3 py-3 text-xs font-semibold text-[var(--muted)]">
                          Ориентация
                        </th>
                        <th className="px-3 py-3 text-xs font-semibold text-[var(--muted)]">
                          Листы
                        </th>
                        <th className="px-3 py-3 text-xs font-semibold text-[var(--muted)]">
                          Статус
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleWorkshopRows.map((row) => (
                        <tr
                          key={row.id}
                          className="border-b border-[color:var(--line)] align-top last:border-b-0"
                        >
                          <td className="px-3 py-3 text-sm text-[var(--muted)]">
                            {row.sequence}
                          </td>
                          <td className="px-3 py-3 text-sm font-medium text-[var(--foreground)]">
                            {row.title}
                          </td>
                          <td className="px-3 py-3 text-sm text-[var(--foreground)]">
                            {row.sizeLabel}
                          </td>
                          <td className="px-3 py-3 text-sm text-[var(--foreground)]">
                            {row.quantity}
                          </td>
                          <td className="px-3 py-3 text-sm text-[var(--foreground)]">
                            {row.edgeLabel}
                          </td>
                          <td className="px-3 py-3 text-sm text-[var(--foreground)]">
                            {row.orientationLabel}
                          </td>
                          <td className="px-3 py-3 text-sm text-[var(--foreground)]">
                            {row.sheetsLabel}
                          </td>
                          <td className="px-3 py-3 text-sm text-[var(--muted)]">
                            {row.statusLabel}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </details>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[color:var(--line)] pt-4">
              <button
                type="button"
                onClick={() => goToStep(2)}
                className="text-sm text-[var(--muted)] underline-offset-2 hover:text-[var(--foreground)] hover:underline"
              >
                ← Детали
              </button>
              <button
                type="button"
                onClick={() => goToStep(4)}
                className="inline-flex min-h-11 items-center rounded-full bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-strong)]"
              >
                Дальше: заявка →
              </button>
            </div>
          </div>
        </div>

        <aside className="hidden border-t border-[color:var(--line-strong)]/10 bg-[var(--surface)] p-4 text-[var(--foreground)] sm:p-5 lg:p-6 xl:sticky xl:top-20 xl:block xl:self-start xl:border-t-0 xl:border-l xl:border-[color:var(--line-strong)]/10">
          <LiveSheetCard
            sheetWidth={mapSheet.width}
            sheetHeight={mapSheet.height}
            sheets={cutMap.sheets}
            materialLabel={mapGroup.material.label}
            total={formatPrice(Math.round(estimate.totalEstimate))}
            meta={`${estimate.sheetCount} ${pluralSheets(estimate.sheetCount)} · ${placedPieces} дет. · кромка ${calculation.totalEdgeMeters.toFixed(1)} м`}
            onSend={() => goToStep(4)}
            sendLabel={
              sentShown
                ? `✓ Заявка ${sentShown.number ?? ""} отправлена`.replace(
                    /\s+отправлена/,
                    " отправлена",
                  )
                : undefined
            }
          />

          <details className="group mt-4 rounded-2xl border border-[color:var(--line)] bg-[var(--surface-strong)] px-4">
            <summary className="flex cursor-pointer list-none items-center justify-between py-3 text-sm font-medium text-[var(--foreground)]">
              Подробнее о раскрое
              <span className="text-[var(--muted)] transition-transform group-open:rotate-45">
                +
              </span>
            </summary>
            <dl className="grid grid-cols-2 gap-x-4 border-t border-[color:var(--line)]">
              {summaryCards.map((card) => (
                <div
                  key={card.label}
                  className="border-b border-[color:var(--line)] py-3 [&:nth-last-child(-n+2)]:border-b-0"
                >
                  <dt className="text-xs text-[var(--muted)]">{card.label}</dt>
                  <dd className="mt-0.5 text-base font-semibold text-[var(--foreground)] tabular-nums">
                    {card.value}
                  </dd>
                </div>
              ))}
            </dl>
          </details>

          <div className="mt-4 space-y-2.5 rounded-2xl border border-[color:var(--line)] bg-[var(--surface-strong)] p-4 tabular-nums sm:mt-5">
            <div className="flex items-center justify-between gap-3 text-sm text-[var(--muted)]">
              <span>Материал</span>
              <span>{formatPrice(Math.round(estimate.materialCost))}</span>
            </div>
            <div className="flex items-center justify-between gap-3 text-sm text-[var(--muted)]">
              <span>
                {estimate.hdfSheets > 0
                  ? `Распил, ${estimate.sheetCount} лист.`
                  : `Распил, ${estimate.sheetCount} × ${formatSitePrice(sitePrices.sheet)} сом`}
              </span>
              <span>{formatPrice(Math.round(estimate.cuttingCost))}</span>
            </div>
            {multiMaterial ? (
              <div className="grid gap-1 border-y border-[color:var(--line)] py-2 text-xs leading-5 text-[var(--muted)]">
                {cutGroups.map((group) => (
                  <div
                    key={group.key}
                    className="flex items-start justify-between gap-3"
                  >
                    <span className="min-w-0">
                      {group.letter}. {group.material.label}, {group.sheetCount}{" "}
                      {pluralSheets(group.sheetCount)}
                    </span>
                    <span className="shrink-0">
                      {formatPrice(Math.round(group.total))}
                    </span>
                  </div>
                ))}
                {roundingNote && <p>{roundingNote}</p>}
              </div>
            ) : null}
            <div className="flex items-center justify-between gap-3 text-sm text-[var(--muted)]">
              <span>
                Кромление {edgeSizeLabel}
                {calculation.totalEdgeMeters2 > 0 ? ` и ${edgeSize2Label}` : ""}
              </span>
              <span>{formatPrice(Math.round(estimate.edgeCost))}</span>
            </div>
            {estimate.edgeTapes.map((tape) => (
              <div
                key={tape.name}
                className="flex items-center justify-between gap-3 text-sm text-[var(--muted)]"
              >
                <span className="min-w-0">
                  Лента {tape.name}, {tape.meters.toFixed(1).replace(".", ",")}{" "}
                  м × {formatSitePrice(tape.price)} сом
                </span>
                <span className="shrink-0">
                  {formatPrice(Math.round(tape.cost))}
                </span>
              </div>
            ))}
            {estimate.edgeTapeMissing ? (
              <p className="text-xs leading-5 text-[var(--muted)]">
                Кромку в тон не нашли в каталоге: её цену добавит менеджер.
              </p>
            ) : null}
            {estimate.millingCost > 0 ? (
              <div className="flex items-center justify-between gap-3 text-sm text-[var(--muted)]">
                <span>
                  Фрезеровка,{" "}
                  {(
                    estimate.milling.curve +
                    estimate.milling.bevel +
                    estimate.milling.groove +
                    estimate.milling.chamfer
                  )
                    .toFixed(2)
                    .replace(".", ",")}{" "}
                  м
                </span>
                <span>{formatPrice(Math.round(estimate.millingCost))}</span>
              </div>
            ) : null}
            {estimate.drilling.holes > 0 ? (
              <div className="grid gap-1 text-sm text-[var(--muted)]">
                <div className="flex items-center justify-between gap-3">
                  <span>Присадка, {estimate.drilling.holes} отв.</span>
                  <span>{formatPrice(Math.round(estimate.drilling.cost))}</span>
                </div>
                <p className="text-xs leading-5 text-[var(--muted)]">
                  {estimate.drilling.rows
                    .map(
                      (row) =>
                        `Ø${row.diameter} — ${row.holes} шт.${row.price === null ? " (цену назовёт менеджер)" : ` × ${row.price} сом`}`,
                    )
                    .concat(
                      estimate.drilling.workRows.map(
                        (row) =>
                          `${row.label} — ${row.holes} шт. × ${row.price} сом`,
                      ),
                    )
                    .join(" · ")}
                </p>
              </div>
            ) : null}
            {drillingErrorCount > 0 || unverifiedModels.length > 0 ? (
              <div className="grid gap-1 rounded-lg bg-[var(--surface)] px-2.5 py-2 text-xs leading-5">
                {drillingErrorCount > 0 ? (
                  <p className="text-[#b42318]">
                    <b>Не рассчитано:</b> присадка на {drillingErrorCount}{" "}
                    {drillingErrorCount === 1 ? "детали" : "деталях"} с ошибками
                    — итог неполный.
                  </p>
                ) : null}
                {unverifiedModels.length > 0 ? (
                  <p className="text-[#7c3a06]">
                    <b>Предварительно:</b> крепёж {unverifiedModels.join(", ")}{" "}
                    — схему сверит технолог.
                  </p>
                ) : null}
              </div>
            ) : null}
            {estimate.drilling.holes > 0 ? (
              <p className="text-xs leading-5 text-[var(--muted)]">
                В цене — только сверление. Петли, эксцентрики и ручки в присадку
                не входят, их можно купить у нас в магазине.
              </p>
            ) : null}
            {estimate.setupFee > 0 ? (
              <div className="flex items-center justify-between gap-3 text-sm text-[var(--muted)]">
                <span>Подготовка</span>
                <span>{formatPrice(estimate.setupFee)}</span>
              </div>
            ) : null}
            <div className="flex items-center justify-between gap-3 border-t border-[color:var(--line-strong)]/10 pt-3 text-[15px] font-semibold text-[var(--foreground)]">
              <span>
                Итого ориентир
                {drillingErrorCount > 0 ? (
                  <span className="ml-1 text-xs font-normal text-[#b42318]">
                    (неполный)
                  </span>
                ) : null}
              </span>
              <span>{formatPrice(Math.round(estimate.totalEstimate))}</span>
            </div>
          </div>
        </aside>
      </div>

      <div
        className={cn(
          "fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-30 flex items-center gap-3 rounded-2xl bg-[#1f2b25] px-4 py-3 text-white shadow-[0_18px_40px_rgba(21,20,17,0.35)] transition duration-300 xl:hidden",
          showStickySummary
            ? "translate-y-0 opacity-100"
            : "pointer-events-none translate-y-4 opacity-0",
        )}
      >
        <div className="min-w-0 flex-1">
          <p className="truncate text-[11px] text-white/60">
            {estimate.sheetCount} {pluralSheets(estimate.sheetCount)} ·{" "}
            {placedPieces} {pluralParts(placedPieces)}
            {multiMaterial ? ` · ${cutGroups.length} материала` : ""}
          </p>
          <p className="text-[1.05rem] leading-tight font-semibold">
            {formatPrice(Math.round(estimate.totalEstimate))}
          </p>
        </div>
        <a
          href="#cut-request-form"
          onClick={(event) => {
            event.preventDefault();
            goToStep(4);
          }}
          className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--accent-ink)]"
        >
          {sentShown ? (
            <>
              <Check aria-hidden="true" className="size-4" />
              Отправлено
            </>
          ) : (
            "Отправить"
          )}
        </a>
      </div>
    </section>
  );
}
