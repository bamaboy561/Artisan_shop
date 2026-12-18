"use client";
import { SceneDimensions } from "./scene-dimensions";
import { resizeWardrobeModule } from "./linked-dimensions";
import { geometryFor, review } from "../services/part-geometry";
import { GeometryPanel } from "./geometry-panel";
import { checkMotion } from "./motion-check";
import { recalculate } from "./geometry-drilling";
import { ProductionCheck, productionCheck } from "./production-check";
import { resizeModel } from "./geometry-model";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  DoorOpen,
  DoorClosed,
  Plus,
  X,
  FileText,
  ListOrdered,
  Scissors,
} from "lucide-react";

import { wardrobeOpeningNotes } from "@/features/services/opening-check";
import {
  siteQuestions,
  wardrobeSiteNotes,
} from "@/features/services/site-measure";
import { guessDecorColor } from "@/features/bazis/decor-color";
import {
  decorPattern,
  PATTERN_COLORS,
} from "@/features/constructor/decor-texture";
import {
  CALCULATOR_DRAFT_KEY,
  CALCULATOR_PRESET_HANDOFF_KEY,
} from "@/features/bazis/project-view";
import {
  CABINET_JOINTS,
  CABINET_KINDS,
  CABINET_LEDS,
  KUPE_DOOR_FLOOR_GAP,
  KUPE_DOOR_OVER_ROOF,
  KUPE_PLINTH_SETBACK,
  KUPE_OVERLAP,
  buildCabinet,
  kupeDoorCount,
  kupeSchemeSections,
  kupeSections,
  slideKupeDoor,
  KUPE_SCHEMES,
  KUPE_SECTION_TEMPLATES,
  ZONE_KINDS,
  cabinetGroupLabel,
  isFacadePart,
  type CabinetJoint,
  type CabinetKind,
  type CabinetLed,
  type CabinetPart,
  type CabinetSpec,
  type DoorStyle,
  type WardrobeCorner,
  WARDROBE_CORNERS,
  type WardrobeModule,
  type WardrobeShape,
  type KupeSection,
  type KupeZone,
  type ZoneKind,
} from "@/features/services/cabinet-builder";
import { Field, inputClass } from "@/features/services/number-field";
import { HDF_PRESET_ID } from "@/features/services/cut-material-groups";
import { describeChamfers } from "@/features/services/part-milling";
import {
  DEFAULT_MODULE,
  ROD_MODULE,
  WARDROBE_MAX_MODULES,
  WARDROBE_MAX_SIDE_MODULES,
  WARDROBE_SHAPES,
  buildWardrobe,
  cornerIndex,
  cornerModuleWidth,
  diagonalModuleWidth,
  resizeRow,
  wardrobeModules,
} from "@/features/services/wardrobe-builder";
import type {
  ConstructorDecor,
  ConstructorFittingProduct,
} from "@/lib/server/constructor-decors";

import { useFrontMotion } from "./use-front-motion";
import { cabinetAssembly, cabinetFittings, partKind } from "./assembly";
import {
  EstimateRows,
  More,
  OptionList,
  PriceBar,
  QuickSizes,
  Segmented,
  SizeField,
  StepHead,
  StepNav,
  Stepper,
  plural,
  primaryButton,
  secondaryButton,
} from "./constructor-shell";
import styles from "./constructor.module.css";
import { DecorStep } from "./decor-grid";
import { formatSom } from "./estimate";
import { useEstimate } from "./use-estimate";
import { HardwarePicker } from "./hardware-picker";
import { workshopPackHtml } from "./workshop-pack";
import { RoomFields, SiteNotes, SiteQuestions } from "./room-fields";
import { ProjectSaveBox, useProjectKey } from "./project-save";
import { isPartOfProject } from "./project-data";
import {
  DRAWER_DEPTH_PROBLEM,
  DRAWER_SYSTEM_ORDER,
  DRAWER_SYSTEMS,
  type DrawerSystemId,
} from "@/features/services/hardware-systems";
import { OfferBox } from "./offer-box";
import {
  carryManualDrilling,
  millingSignature,
  hardwareSignature,
  type DrillRow,
} from "@/features/services/drilling-manual";
import {
  AssemblyStepCard,
  FittingsPanel,
  instructionHtml,
  matchFittings,
} from "./assembly-panel";
import {
  buildCabinetModel,
  edgeDescription,
  TONE_BACK,
  TONE_BODY,
  TONE_FACADE,
  TONE_LED,
  TONE_PLAIN,
  TONE_ROD,
  TONE_SLIDING,
} from "./cabinet-model";
import type { FurnitureSceneApi, SceneTone } from "./furniture-scene";

// three.js тяжёлый: грузим только на странице конструктора и без SSR.
export const FurnitureScene = dynamic(
  () => import("./furniture-scene").then((module) => module.FurnitureScene),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full items-center justify-center text-sm text-[var(--muted)]">
        Загружаем 3D…
      </div>
    ),
  },
);

export const DOOR_ANIMATION_MS = 700;
const FALLBACK_COLOR = [214, 206, 192];
export const BACK_COLOR = [198, 170, 132];
export const sizeFormatter = new Intl.NumberFormat("ru-RU", {
  maximumFractionDigits: 1,
});

export function decorColor(decor: ConstructorDecor | undefined) {
  if (!decor) return FALLBACK_COLOR;
  return (
    guessDecorColor(decor.name) ?? PATTERN_COLORS[decorPattern(decor.name)]
  );
}

// Декор для 3D: фото товара (на шкаф идёт только образец, не интерьер) и
// рисунок с цветом на случай, если образца среди фото нет.
export function decorTone(decor: ConstructorDecor | undefined): SceneTone {
  return {
    name: decor?.name,
    color: decorColor(decor),
    imageUrls: decor
      ? decor.imageUrls?.length
        ? decor.imageUrls
        : decor.imageUrl
          ? [decor.imageUrl]
          : []
      : [],
    pattern: decor ? decorPattern(decor.name) : undefined,
  };
}

// Пазы деталей конструктора всегда вдоль переднего (лицевого) торца.
// Срез угла (диагональный модуль) — с кромкой по срезу.
export function grooveNote(part: CabinetPart) {
  return [
    ...(part.milling?.grooves ?? []).map(
      (groove) =>
        `паз ${groove.width}×${groove.depth} в ${groove.indent} мм от лицевого торца`,
    ),
    describeChamfers(part.milling),
  ]
    .filter(Boolean)
    .join(", ");
}

// Подпись детали с большой буквы: «Боковина левая», «Дно».
export function partLabel(title: string) {
  const kind = title.replace(/^[^:]*: /, "");
  return kind.charAt(0).toUpperCase() + kind.slice(1);
}

function partsToDraftRows(
  parts: CabinetPart[],
  presetId: string | null | undefined,
  batch: number,
) {
  const stamp = Date.now().toString(36);
  return parts.map((part, index) => ({
    id: `constructor-${stamp}-${batch}-${index + 1}`,
    title: part.title,
    width: String(part.length),
    height: String(part.width),
    quantity: String(part.quantity),
    edgedSides: ["top", "right", "bottom", "left"].filter((side) =>
      part.edgedSides.includes(side as CabinetPart["edgedSides"][number]),
    ),
    orientationMode: part.fixedGrain ? "fixed" : "free",
    ...(part.hardware?.length ? { hardware: part.hardware } : {}),
    // Отпечаток присадки конструктора: по нему видно ручные правки.
    drillSource: hardwareSignature(part.hardware),
    millSource: millingSignature(part.milling),
    ...(part.milling ? { milling: part.milling } : {}),
    ...(part.group ? { group: part.group } : {}),
    ...(presetId ? { presetId } : {}),
  }));
}

// Детали одного материала: плита из каталога (id выбора калькулятора).
export type CalculatorBatch = {
  parts: CabinetPart[];
  presetId?: string | null;
};

// Отдаём детали калькулятору распила тем же путём, что страница проекта
// Базиса: черновик калькулятора. Детали, уже введённые в калькуляторе,
// остаются: новые добавляются к ним, у каждой — свой материал. Та же
// мебель, отправленная ещё раз, заменяет свои прежние детали.
export function sendBatchesToCalculator(
  batches: CalculatorBatch[],
  previousKeys: (string | undefined)[] = [],
  // Вся кухня: уходят и её блоки, отправленные по одному (ключи
  // «база-метка»).
  replacedBase?: string,
) {
  const saved = window.localStorage.getItem(CALCULATOR_DRAFT_KEY);
  let draft: {
    details?: unknown;
    contact?: unknown;
    settings?: unknown;
  } = {};
  try {
    draft = saved ? JSON.parse(saved) : {};
  } catch {
    draft = {};
  }
  const groupIds = new Set(
    batches.flatMap((batch) =>
      batch.parts.flatMap((part) => (part.group ? [part.group.id] : [])),
    ),
  );
  // Прежние строки той же мебели: с них переносим ручную присадку.
  const replaced: DrillRow[] = [];
  // Тот же проект после правок: прежняя версия деталей уходит целиком.
  const projectKeys = new Set(
    batches.flatMap((batch) =>
      batch.parts.flatMap((part) =>
        part.group?.projectKey ? [part.group.projectKey] : [],
      ),
    ),
  );
  for (const key of previousKeys) if (key) projectKeys.add(key);
  const kept = (Array.isArray(draft.details) ? draft.details : []).filter(
    (row: unknown) => {
      if (!row || typeof row !== "object") return false;
      const item = row as {
        width?: unknown;
        height?: unknown;
        group?: { id?: unknown; projectKey?: unknown };
      };
      if (
        item.group &&
        (groupIds.has(String(item.group.id)) ||
          (item.group.projectKey &&
            projectKeys.has(String(item.group.projectKey))))
      ) {
        replaced.push(row as DrillRow);
        return false;
      }
      if (
        replacedBase &&
        item.group?.projectKey &&
        isPartOfProject(String(item.group.projectKey), replacedBase)
      ) {
        replaced.push(row as DrillRow);
        return false;
      }
      // Пустая строка калькулятора — не деталь.
      return Boolean(
        item.group ||
        item.width ||
        item.height ||
        (row as { title?: string }).title,
      );
    },
  );
  const added = carryManualDrilling(
    replaced,
    batches.flatMap((batch, index) =>
      partsToDraftRows(batch.parts, batch.presetId, index + 1),
    ),
  );
  window.localStorage.setItem(
    CALCULATOR_DRAFT_KEY,
    JSON.stringify({
      details: [...kept, ...added],
      contact: draft.contact ?? {},
      ...(draft.settings ? { settings: draft.settings } : {}),
      savedAt: new Date().toISOString(),
    }),
  );
  // Основной материал калькулятора меняем, только если других деталей
  // не было: иначе прежние детали без своего материала сменили бы плиту.
  const main = batches.find((batch) => batch.presetId)?.presetId;
  if (kept.length === 0 && main) {
    window.localStorage.setItem(CALCULATOR_PRESET_HANDOFF_KEY, main);
  } else {
    window.localStorage.removeItem(CALCULATOR_PRESET_HANDOFF_KEY);
  }
  window.location.assign("/calculator#cut-calculator");
}

export function sendToCalculator(
  parts: CabinetPart[],
  decor: ConstructorDecor | undefined,
) {
  sendBatchesToCalculator([{ parts, presetId: decor?.id ?? null }]);
}

// Одна и та же мебель — один id группы: повторная отправка заменяет
// прежние детали в калькуляторе, а не добавляет их второй раз.
export function stableGroupId(seed: string) {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `constructor-${(hash >>> 0).toString(36)}`;
}

// Фасады: двери и фасады ящиков — из декора фасадов.
const isDoor = isFacadePart;

// Складная дверь — две створки от 250 мм: в модуле уже 1100 мм одна
// складная дверь вместо двух. Обратно к распашным — снова две.
function withDoorStyle(spec: CabinetSpec, doorStyle: DoorStyle): CabinetSpec {
  const fit = (row: WardrobeModule[] | undefined) =>
    row?.map((item) =>
      item.doors === 0
        ? item
        : {
            ...item,
            doors: (doorStyle === "folding"
              ? item.width >= 1100
                ? 2
                : 1
              : item.width >= 500
                ? 2
                : 1) as 1 | 2,
          },
    );
  return {
    ...spec,
    doorStyle,
    modules: fit(spec.modules),
    sideModules: fit(spec.sideModules),
  };
}

// Шкаф с распашными дверями по умолчанию — из двух модулей: полки и
// штанга.
function initialSpec(kind: CabinetKind): CabinetSpec {
  const spec: CabinetSpec = { kind, ...CABINET_KINDS[kind].defaults };
  if (kind !== "wardrobe") return spec;
  const modules = [{ ...DEFAULT_MODULE }, { ...ROD_MODULE }];
  return {
    ...spec,
    width: modules.reduce((sum, item) => sum + item.width, 0),
    doorStyle: "hinged",
    shape: "line",
    modules,
  };
}

const WIZARD_STEPS = [
  "size",
  "inside",
  "decor",
  "hardware",
  "summary",
] as const;
type WizardStep = (typeof WIZARD_STEPS)[number];
const WIZARD_LABELS: Record<WizardStep, string> = {
  size: "Размер",
  inside: "Внутри",
  decor: "Цвет",
  hardware: "Фурнитура",
  summary: "Итог",
};

// Ходовые размеры кнопками: чаще всего человек выбирает из них.
const QUICK_SIZES: Record<
  CabinetKind,
  { width: number[]; height: number[]; depth: number[] }
> = {
  wardrobe: {
    width: [800, 1200, 1600, 2000, 2400],
    height: [1800, 2000, 2100, 2400],
    depth: [450, 580, 600],
  },
  kupe: {
    width: [1200, 1500, 1800, 2000, 2400],
    height: [2200, 2400, 2600],
    depth: [450, 600],
  },
  base: {
    width: [300, 400, 450, 600, 800],
    height: [720, 820, 900],
    depth: [450, 560],
  },
  wall: {
    width: [300, 400, 600, 800],
    height: [360, 720, 900],
    depth: [300, 350],
  },
};

export function FurnitureConstructor({
  decors,
  fittingProducts,
  kind,
  onKindChange,
  initial,
}: {
  decors: ConstructorDecor[];
  fittingProducts: ConstructorFittingProduct[];
  // Проект из «Моих проектов»: размеры, наполнение и плиты.
  initial?: { spec: CabinetSpec; bodyId: string; facadeId: string } | null;
  // С чего начинаем: шкаф с распашными дверями или купе. Дальше человек
  // меняет это на первом шаге.
  kind: CabinetKind;
  onKindChange?: (kind: CabinetKind) => void;
}) {
  const [spec, setSpec] = useState<CabinetSpec>(() =>
    initial?.spec ? { ...initial.spec } : initialSpec(kind),
  );
  // Модуль шкафа, который настраивают на шаге «Внутри»: «М1», «Б2».
  const [moduleCode, setModuleCode] = useState("М1");
  const defaultDecor =
    decors.find((decor) => /бел/i.test(decor.name) && decor.thickness === 16) ??
    decors.find((decor) => decor.thickness === 16) ??
    decors[0];
  // Плиту из проекта могли убрать из каталога: тогда берём плиту по умолчанию.
  const knownDecor = (id: string | undefined) =>
    id && decors.some((decor) => decor.id === id) ? id : undefined;
  const [bodyId, setBodyId] = useState(
    knownDecor(initial?.bodyId) ?? defaultDecor?.id ?? "",
  );
  const [facadeId, setFacadeId] = useState(
    knownDecor(initial?.facadeId) ?? defaultDecor?.id ?? "",
  );
  const {
    pose,
    target: frontTarget,
    setDoorsOpen,
    toggleFront,
  } = useFrontMotion(DOOR_ANIMATION_MS);
  const [error, setError] = useState("");

  const bodyDecor = decors.find((decor) => decor.id === bodyId);
  const facadeDecor =
    decors.find((decor) => decor.id === facadeId) ?? bodyDecor;
  // Без дверей и ящиков фасадов нет: всё уходит одной заявкой.
  const isKupe = spec.kind === "kupe";
  const isSet = spec.kind === "wardrobe";
  const setModules = isSet ? wardrobeModules(spec) : null;
  const hasFronts =
    isKupe ||
    (setModules
      ? [...setModules.main, ...setModules.side].some(
          (item) => item.doors > 0 || item.drawers > 0,
        ) || setModules.corner
      : spec.doors > 0 || (spec.kind !== "wall" && (spec.drawers ?? 0) > 0));
  const sameDecor =
    !hasFronts || !facadeDecor || facadeDecor.id === bodyDecor?.id;
  const thickness = bodyDecor?.thickness ?? 16;

  // Детали проверяются по листу выбранных плит (за вычетом торцовки), а не
  // по одному размеру на все плиты.
  const sheets = useMemo(() => {
    const size = (decor: ConstructorDecor | undefined) =>
      decor
        ? {
            length: Math.max(decor.sheetWidth, decor.sheetHeight),
            width: Math.min(decor.sheetWidth, decor.sheetHeight),
          }
        : undefined;
    return { body: size(bodyDecor), facade: size(facadeDecor) };
  }, [bodyDecor, facadeDecor]);
  const result = useMemo(
    () =>
      spec.kind === "wardrobe"
        ? buildWardrobe({ ...spec, sheets }, thickness)
        : buildCabinet({ ...spec, sheets }, thickness),
    [spec, sheets, thickness],
  );
  // Ящики не входят по глубине: системы из магазина, которые встанут в
  // эту глубину, — одной кнопкой.
  const depthFixes = useMemo(() => {
    if (!result.problems.some((p) => p.includes(DRAWER_DEPTH_PROBLEM))) {
      return [];
    }
    const build = (drawers: DrawerSystemId) => {
      const next = { ...spec, sheets, hardware: { ...spec.hardware, drawers } };
      return spec.kind === "wardrobe"
        ? buildWardrobe(next, thickness)
        : buildCabinet(next, thickness);
    };
    return DRAWER_SYSTEM_ORDER.filter(
      (id) => id !== (spec.hardware?.drawers ?? "ball"),
    )
      .filter(
        (id) =>
          !build(id).problems.some(
            (p) =>
              p.includes(DRAWER_DEPTH_PROBLEM) ||
              p.includes(DRAWER_SYSTEMS[id].label),
          ),
      )
      .slice(0, 3);
  }, [result.problems, spec, sheets, thickness]);
  // Задние стенки ХДФ: у шкафа из модулей — своя у каждого модуля.

  const faceT = facadeDecor?.thickness ?? thickness;
  const geo = useMemo(() => {
    const modules = result.set?.modules ?? [{ spec, result }];
    const hdf: CabinetPart[] = modules.flatMap(
      ({ spec: module, result: r }) => {
        const prefix = module.name.trim() || "Корпус";
        const backs = r.diagonalBacks ?? (r.back ? [r.back] : []);
        const d = r.drawers;
        const bottoms = d?.slide
          ? (d.bottoms ?? [{ ...d.bottom, count: d.count }])
          : [];
        const sheet = (
          kind: string,
          size: { length: number; width: number },
          quantity: number,
        ): CabinetPart => ({
          title: prefix + ": " + kind,
          length: size.length,
          width: size.width,
          quantity,
          edgedSides: [],
          fixedGrain: false,
        });
        return [
          ...backs.map((b) => sheet("задняя стенка", b, 1)),
          ...bottoms.map((b) => sheet("дно ящика", b, b.count)),
        ];
      },
    );
    const geometry = geometryFor([...result.parts, ...hdf], { "": spec });
    const drilling = recalculate(geometry, modules, thickness, faceT);
    const isHdf = (p: CabinetPart) =>
      /: (задняя стенка|дно ящика)( ·|$)/.test(p.title);
    return {
      ...geometry,
      drilling,
      fitResult: result.set
        ? {
            ...result,
            set: {
              ...result.set,
              modules: result.set.modules.map((m) => ({
                ...m,
                result: drilling.forFittings(m.result),
              })),
            },
          }
        : drilling.forFittings(result),
      boards: geometry.parts.filter((p) => !isHdf(p)),
      sheets: geometry.parts.filter(isHdf),
    };
  }, [result, spec, thickness, faceT]);
  const runnerReview = (result.set?.modules ?? [{ result }]).some(
    (m) =>
      m.result.drawers?.drilling?.warning ||
      (m.result.drawers && !m.result.drawers.drilling),
  );
  const runnerNotice = runnerReview
    ? "Только расчёт · присадка направляющих не подтверждена."
    : "";
  const parts = geo.boards,
    hdf = geo.sheets;
  const sheetsFor = (name: string) =>
    hdf
      .filter((p) => p.title.includes(": " + name))
      .map((p) => ({ ...p, count: p.quantity }));
  const backs = sheetsFor("задняя стенка"),
    drawerBottoms = sheetsFor("дно ящика");
  // Открытый шаг инструкции по сборке.
  const [step, setStep] = useState<number | null>(null);

  // Двери-купе: каждая сдвигается по нажатию на неё, кнопка «Открыть
  // двери» сдвигает передние. Сдвиги сбрасываются, если поменялись
  // число или ширина дверей.
  const kupeDoors = result.kupe?.doors;
  const kupeKey = kupeDoors ? `${kupeDoors.count}:${kupeDoors.width}` : "";
  const [kupeState, setKupeState] = useState({
    key: "",
    shifts: [] as number[],
  });
  const kupeTarget = useMemo(
    () =>
      kupeState.key === kupeKey
        ? kupeState.shifts
        : Array.from({ length: kupeDoors?.count ?? 0 }, () => 0),
    [kupeState, kupeKey, kupeDoors?.count],
  );
  const [kupeShown, setKupeShown] = useState<number[]>([]);
  const kupeShownNow = useRef<{ key: string; shifts: number[] }>({
    key: "",
    shifts: [],
  });
  const kupeFrame = useRef(0);
  useEffect(() => {
    const from =
      kupeShownNow.current.key === kupeKey
        ? kupeShownNow.current.shifts
        : kupeTarget;
    const startedAt = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / DOOR_ANIMATION_MS);
      const eased = 1 - (1 - progress) ** 3;
      const shifts = kupeTarget.map(
        (target, index) =>
          (from[index] ?? 0) + (target - (from[index] ?? 0)) * eased,
      );
      kupeShownNow.current = { key: kupeKey, shifts };
      setKupeShown(shifts);
      if (progress < 1) kupeFrame.current = requestAnimationFrame(tick);
    };
    kupeFrame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(kupeFrame.current);
  }, [kupeTarget, kupeKey]);
  const kupeOpen = kupeTarget.some((shift) => shift !== 0);
  const slideDoor = (index: number) => {
    if (!kupeDoors) return;
    setKupeState({
      key: kupeKey,
      shifts: slideKupeDoor(kupeDoors, kupeTarget, index),
    });
  };
  const toggleKupeDoors = () => {
    if (!kupeDoors) return;
    let shifts = kupeTarget.map(() => 0);
    if (!kupeOpen) {
      for (let index = 1; index < kupeDoors.count; index += 2) {
        shifts = slideKupeDoor(kupeDoors, shifts, index);
      }
    }
    setDoorsOpen(!kupeOpen);
    setKupeState({ key: kupeKey, shifts });
  };
  const check = useMemo(() => {
    const shifts = kupeDoors
      ? Array.from({ length: kupeDoors.count }, (_, i) =>
          slideKupeDoor(kupeDoors, [], i),
        )
      : [undefined];
    const motion = shifts.flatMap((kupeShift) =>
      checkMotion((doorOpen) =>
        resizeModel(
          buildCabinetModel(spec, thickness, result, {
            kupeShift,
            doorOpen,
            fullTravel: true,
            facadeThickness: faceT,
            bodyMaterial: "",
            facadeMaterial: "",
          }),
          geo.changes,
          { all: doorOpen, parts: {} },
        ),
      ),
    );
    return productionCheck(
      motion,
      geo.drilling.errors,
      geo.drilling.resolved.size,
    );
  }, [kupeDoors, geo, spec, thickness, result, faceT]);
  const boxes = useMemo(
    () =>
      geo.drilling.display(
        resizeModel(
          buildCabinetModel(spec, thickness, result, {
            doorOpen: pose.all,
            facadeThickness: faceT,
            frontOpen: step === null ? pose.parts : undefined,
            // В шагах сборки двери-купе открываются кнопкой шага.
            kupeShift:
              isKupe && step === null && kupeShown.length === kupeDoors?.count
                ? kupeShown
                : undefined,
            bodyMaterial: bodyDecor?.label ?? `ЛДСП ${thickness} мм`,
            facadeMaterial: facadeDecor?.label ?? `ЛДСП ${thickness} мм`,
          }),
          geo.changes,
          step === null ? pose : { all: pose.all, parts: {} },
        ),
      ),
    [
      geo,
      faceT,
      spec,
      thickness,
      result,
      pose,
      isKupe,
      step,
      kupeShown,
      kupeDoors?.count,
      bodyDecor,
      facadeDecor,
    ],
  );
  const tones = useMemo(() => {
    const list: SceneTone[] = [];
    list[TONE_BODY] = decorTone(bodyDecor);
    list[TONE_FACADE] = decorTone(facadeDecor);
    list[TONE_BACK] = { color: BACK_COLOR };
    list[TONE_LED] = { color: [255, 190, 80], glow: true };
    list[TONE_SLIDING] = list[TONE_FACADE];
    list[TONE_ROD] = { color: [200, 202, 206], metal: true };
    list[TONE_PLAIN] = list[TONE_FACADE];
    return list;
  }, [bodyDecor, facadeDecor]);
  const fittings = useMemo(
    () => cabinetFittings(spec, geo.fitResult, thickness),
    [spec, geo, thickness],
  );
  const steps = useMemo(
    () => cabinetAssembly(spec, result, fittings),
    [spec, result, fittings],
  );
  // Шаг инструкции сборки; null — обычный просмотр.
  const sceneApi = useRef<FurnitureSceneApi | null>(null);
  const currentStep = step !== null ? steps[step] : null;
  const stepView = useMemo(() => {
    if (!currentStep) return { boxes, highlight: undefined };
    const shown = boxes.filter((box) =>
      currentStep.shown.includes(partKind(box.info?.name ?? "")),
    );
    return {
      boxes: shown,
      highlight: shown.map((box) =>
        currentStep.added.includes(partKind(box.info?.name ?? "")),
      ),
    };
  }, [boxes, currentStep]);
  const shownOpen =
    isKupe && step === null
      ? kupeOpen
      : boxes.some(
          (box) =>
            box.motionKey &&
            (frontTarget.parts[box.motionKey] ?? frontTarget.all) > 0,
        ) ||
        (isKupe && Boolean(frontTarget.all));
  // Нажатие на дверь-купе в макете сдвигает её. Двери-купе — детали
  // TONE_SLIDING, по порядку слева направо.

  const [dimensionPick, pickDimension] = useState<string | null>(null);
  const clickBox = (index: number) => {
    const box = stepView.boxes[index];
    if (dimensionPick !== null) {
      const title = box?.info?.name ?? "";
      const picked = result.set?.modules.find((b) =>
        title.startsWith(b.spec.name + ": "),
      );
      if (result.set && !picked) return;
      if (picked) setModuleCode(picked.code);
      pickDimension(title);
      return;
    }
    if (box?.motionKey) {
      toggleFront(box.motionKey);
      return;
    }
    if (box?.tone !== TONE_SLIDING) return;
    const door = stepView.boxes
      .slice(0, index)
      .filter((item) => item.tone === TONE_SLIDING).length;
    slideDoor(door);
  };
  const goToStep = (next: number | null) => {
    setStep(next);
    const target = next !== null ? steps[next] : null;
    setDoorsOpen(Boolean(target?.doorsOpen));
  };
  const partCount = parts.reduce((sum, part) => sum + part.quantity, 0);
  const set = (patch: Partial<CabinetSpec>) =>
    setSpec((current) => ({ ...current, ...patch }));
  const sections = kupeSections(spec);
  const setSection = (index: number, patch: Partial<KupeSection>) =>
    set({
      sections: sections.map((section, at) =>
        at === index ? { ...section, ...patch } : section,
      ),
    });

  // Шкаф из модулей: ряды модулей главной и боковой стены.
  const mainRow = setModules?.main ?? [];
  const sideRow = setModules?.side ?? [];
  const isCorner = Boolean(setModules?.corner);
  const cornerAt = cornerIndex({ shape: spec.shape, modules: mainRow });
  const isDiagonal = isCorner && spec.cornerType === "diagonal";
  const cornerWidthFor = (type: WardrobeCorner | undefined) =>
    type === "diagonal"
      ? diagonalModuleWidth(spec.depth)
      : cornerModuleWidth(spec.depth, thickness);
  const sum = (row: WardrobeModule[]) =>
    row.reduce((total, item) => total + item.width, 0);
  const setMain = (modules: WardrobeModule[], patch?: Partial<CabinetSpec>) =>
    set({ ...patch, modules, width: sum(modules) });
  const resizeMain = (
    count: number,
    total: number,
    shape: WardrobeShape | undefined = spec.shape,
    cornerType: WardrobeCorner | undefined = spec.cornerType,
    keepCorner = true,
  ) => {
    const corner = shape === "cornerLeft" || shape === "cornerRight";
    const index = shape === "cornerLeft" ? 0 : count - 1;
    const width = corner
      ? keepCorner && cornerAt >= 0
        ? Math.max(cornerWidthFor(cornerType), mainRow[cornerAt]?.width ?? 0)
        : cornerWidthFor(cornerType)
      : 0;
    const next = resizeRow(
      mainRow,
      count,
      corner ? Math.max(total, width + (count - 1) * 300) : total,
      corner ? { index, width } : undefined,
    );
    if (corner && count === 1) next[0].width = Math.max(next[0].width, width);
    setMain(next, { shape, cornerType });
  };
  const switchShape = (shape: WardrobeShape) => {
    const corner = shape !== "line";
    resizeMain(
      Math.max(1, mainRow.length),
      spec.width,
      shape,
      spec.cornerType ?? "blind",
      false,
    );
    if (corner && !spec.sideModules?.length) {
      set({ sideModules: [{ ...DEFAULT_MODULE }] });
    }
    setModuleCode("М1");
  };
  const moduleCodes = [
    ...mainRow.map((_, index) => `М${index + 1}`),
    ...sideRow.map((_, index) => `Б${index + 1}`),
  ];
  const activeCode = moduleCodes.includes(moduleCode)
    ? moduleCode
    : (moduleCodes[0] ?? "М1");
  const dimModule = result.set?.modules.find((b) => b.code === activeCode) ??
    result.set?.modules[0] ?? { code: "Корпус", spec, result };
  const activeSide = activeCode.startsWith("Б");
  const activeIndex = Number(activeCode.slice(1)) - 1;
  const activeModule = (activeSide ? sideRow : mainRow)[activeIndex];
  const activeIsCorner = !activeSide && activeIndex === cornerAt;
  const setModule = (patch: Partial<WardrobeModule>) => {
    const row = (activeSide ? sideRow : mainRow).map((item, index) =>
      index === activeIndex ? { ...item, ...patch } : item,
    );
    if (activeSide) set({ sideModules: row });
    else setMain(row);
  };

  // Днища ящиков ХДФ: у купе — по секциям, они могут быть разной ширины.
  const projectKeyFor = useProjectKey("wardrobe");
  // «Весь шкаф в распил»: корпус, фасады, задние стенки и днища ящиков из
  // ХДФ — одной заявкой, у каждой детали свой материал.
  const send = () => {
    if (blocked || geo.review) return;
    const label =
      (runnerReview ? "Только расчёт · " : "") + cabinetGroupLabel(spec);
    const fittingsNote = fittings.length
      ? `Фурнитура: ${fittings.map((item) => `${item.label.toLowerCase()} ${item.note} — ${item.count} ${item.unit ?? "шт."}`).join(", ")}.`
      : "";
    const projectKey = projectKeyFor();
    const group = {
      ...(projectKey ? { projectKey } : {}),
      id: stableGroupId(
        JSON.stringify({
          spec,
          body: bodyDecor?.id ?? "",
          facade: facadeDecor?.id ?? "",
        }),
      ),
      label,
      note: [runnerNotice, check.note, fittingsNote].filter(Boolean).join(" "),
    };
    const tag = (parts: CabinetPart[]) =>
      parts.map((part) => ({ ...part, group }));
    const batches = [
      {
        parts: tag(parts.filter((part) => sameDecor || !isDoor(part))),
        presetId: bodyDecor?.id ?? null,
      },
      {
        parts: sameDecor ? [] : tag(parts.filter(isDoor)),
        presetId: facadeDecor?.id ?? null,
      },
      { parts: tag(hdf), presetId: HDF_PRESET_ID },
    ].filter((batch) => batch.parts.length > 0);
    try {
      if (batches.length === 0) return;
      sendBatchesToCalculator(batches);
    } catch {
      setError(
        "Браузер не дал передать детали в калькулятор. Разрешите сохранение данных сайта или откройте страницу в другом браузере.",
      );
    }
  };

  // Печатная инструкция: проходим шаги, снимаем макет и открываем
  // страницу для печати. Вкладку открываем сразу по нажатию, иначе
  // браузер её заблокирует.
  const [printing, setPrinting] = useState(false);
  // «Комплект для цеха»: детали с чертежами присадки, ХДФ, фурнитура и
  // шаги сборки — одной страницей на печать. Без картинок 3D: быстро.
  const printWorkshop = () => {
    const tab = window.open("", "_blank");
    if (!tab) {
      setError("Браузер не дал открыть вкладку. Разрешите всплывающие окна.");
      return;
    }
    const bodyName = bodyDecor?.name ?? `ЛДСП ${thickness} мм`;
    const facadeName = facadeDecor?.name ?? bodyName;
    const facadeThickness = facadeDecor?.thickness ?? thickness;
    const html = workshopPackHtml({
      title: cabinetGroupLabel(spec),
      subtitle: [
        geo.review ? review : "",
        check.note,
        runnerNotice,
        `Корпус: ${bodyName}`,
        hasFronts && !sameDecor ? `Фасады: ${facadeName}` : "",
      ]
        .filter(Boolean)
        .join(" · "),
      parts: parts.map((part) => {
        const facade = isFacadePart(part);
        return {
          name: partLabel(part.title),
          length: part.length,
          width: part.width,
          thickness: facade ? facadeThickness : thickness,
          quantity: part.quantity,
          edgedSides: part.edgedSides,
          edgeText: edgeDescription(part.edgedSides),
          material: facade ? facadeName : bodyName,
          manual: geo.manual.has(part) ? review : undefined,
          hardware: part.hardware,
          milling: part.milling,
          fixedGrain: part.fixedGrain,
        };
      }),
      sheets: [
        ...backs.map((back) => ({
          name: back.title + " (ХДФ)",
          size: `${sizeFormatter.format(back.length)} × ${sizeFormatter.format(back.width)} мм`,
          count: back.count,
        })),
        ...drawerBottoms.map((bottom) => ({
          name: bottom.title + " (ХДФ)",
          size: `${sizeFormatter.format(bottom.length)} × ${sizeFormatter.format(bottom.width)} мм`,
          count: bottom.count,
        })),
      ],
      fittings,
      steps,
    });
    tab.document.open();
    tab.document.write(html);
    tab.document.close();
  };

  const printInstruction = async () => {
    const tab = window.open("", "_blank");
    if (!tab) {
      setError("Браузер не дал открыть вкладку. Разрешите всплывающие окна.");
      return;
    }
    tab.document.write(
      "<p style='font-family:sans-serif'>Готовим инструкцию…</p>",
    );
    setPrinting(true);
    const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
    const images: Array<string | null> = [];
    const before = step;
    for (let index = 0; index < steps.length; index += 1) {
      goToStep(index);
      await wait(steps[index].doorsOpen ? 900 : 350);
      images.push(sceneApi.current?.snapshot() ?? null);
    }
    goToStep(before);
    setPrinting(false);
    const html = instructionHtml({
      title: cabinetGroupLabel(spec),
      subtitle: [
        geo.review ? review : "",
        check.note,
        runnerNotice,
        `Корпус: ${bodyDecor?.label ?? `ЛДСП ${thickness} мм`}`,
        hasFronts && facadeDecor && !sameDecor
          ? `Фасады: ${facadeDecor.label}`
          : "",
      ]
        .filter(Boolean)
        .join(" · "),
      steps,
      images,
      fittings,
      parts: [
        ...parts.map((part) => ({
          name: partLabel(part.title),
          size: `${sizeFormatter.format(part.length)} × ${sizeFormatter.format(part.width)} мм, кромка: ${edgeDescription(part.edgedSides)}${part.milling ? `, ${grooveNote(part)}` : ""}`,
          count: part.quantity,
        })),
        ...backs.map((back) => ({
          name: back.title + " (ХДФ)",
          size: `${sizeFormatter.format(back.length)} × ${sizeFormatter.format(back.width)} мм`,
          count: back.count,
        })),
        ...drawerBottoms.map((bottom) => ({
          name: bottom.title + " (ХДФ)",
          size: `${sizeFormatter.format(bottom.length)} × ${sizeFormatter.format(bottom.width)} мм`,
          count: bottom.count,
        })),
      ],
    });
    tab.document.open();
    tab.document.write(html);
    tab.document.close();
  };

  // Шаги для человека: один на экране, цена всегда внизу.
  const wizard = WIZARD_STEPS.filter((id) => id !== "decor" || decors.length);
  const [view, setView] = useState(0);
  const viewId = wizard[Math.min(view, wizard.length - 1)];
  const layoutRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const go = (index: number) => {
    const next = Math.max(0, Math.min(wizard.length - 1, index));
    const nextId = wizard[next];
    setView(next);
    if (step !== null) goToStep(null);
    // На шаге «Внутри» двери открыты: видно полки и ящики.
    if (isKupe) {
      if ((nextId === "inside") !== kupeOpen) toggleKupeDoors();
    } else {
      setDoorsOpen(nextId === "inside" && hasFronts);
    }
    bodyRef.current?.scrollTo({ top: 0 });
    // На телефоне шаг под макетом: возвращаемся к макету и началу шага.
    if (window.innerWidth < 1024) {
      layoutRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const estimate = useEstimate({
    parts,
    isFacade: isDoor,
    thickness,
    bodyDecor,
    facadeDecor,
    sameDecor,
  });
  const fittingsCost = useMemo(
    () => matchFittings(fittings, fittingProducts).total,
    [fittings, fittingProducts],
  );
  const total = estimate ? estimate.total + fittingsCost : null;
  const sheetsText = estimate
    ? plural(estimate.sheets, ["лист", "листа", "листов"])
    : "";
  const partsText = plural(partCount, ["деталь", "детали", "деталей"]);

  const quick = QUICK_SIZES[spec.kind];
  const plinths = [0, 70, 100].includes(spec.plinth)
    ? [0, 70, 100]
    : [0, 70, 100, spec.plinth].sort((a, b) => a - b);
  const [scheme, setScheme] = useState<number | null>(null);
  // Распашные двери или купе: это разные шкафы, размеры и наполнение
  // берём по умолчанию для выбранного.
  const switchKind = (next: CabinetKind) => {
    if (next === spec.kind) return;
    setSpec(initialSpec(next));
    setModuleCode("М1");
    setScheme(null);
    setDoorsOpen(false);
    onKindChange?.(next);
  };
  const blocked = check.blocked || result.problems.length > 0;
  // Замер: потолок и плинтус. Всё шкафу целиком, с угловой частью.
  const siteNotes = [
    ...wardrobeSiteNotes(spec),
    ...wardrobeOpeningNotes(spec, result, thickness),
  ];

  const sizeStep = (
    <>
      <StepHead
        title="Размер"
        hint="В миллиметрах, снаружи. Остальное посчитаем сами."
      />
      {spec.kind === "wardrobe" || spec.kind === "kupe" ? (
        <Segmented
          label="Двери"
          value={isKupe ? "kupe" : (spec.doorStyle ?? "hinged")}
          options={[
            { value: "hinged", label: "Распашные" },
            { value: "folding", label: "Складные" },
            { value: "kupe", label: "Купе" },
          ]}
          onChange={(value) => {
            if (value === "kupe") return switchKind("kupe");
            if (isKupe) switchKind("wardrobe");
            setSpec((current) => withDoorStyle(current, value as DoorStyle));
          }}
        />
      ) : null}
      {isSet ? (
        <>
          <Segmented
            label="Форма"
            value={spec.shape ?? "line"}
            options={(Object.keys(WARDROBE_SHAPES) as WardrobeShape[]).map(
              (shape) => ({
                value: shape,
                label:
                  shape === "line"
                    ? "Прямой"
                    : shape === "cornerLeft"
                      ? "Угол слева"
                      : "Угол справа",
              }),
            )}
            onChange={switchShape}
          />
          {isCorner ? (
            <Segmented
              label="Угол"
              value={spec.cornerType ?? "blind"}
              options={(Object.keys(WARDROBE_CORNERS) as WardrobeCorner[]).map(
                (type) => ({ value: type, label: WARDROBE_CORNERS[type] }),
              )}
              onChange={(type) =>
                resizeMain(mainRow.length, spec.width, spec.shape, type, false)
              }
            />
          ) : null}
          <div className="divide-y divide-[color:var(--line)]">
            <Stepper
              label={isCorner ? "Модулей у главной стены" : "Модулей"}
              value={mainRow.length}
              min={1}
              max={WARDROBE_MAX_MODULES}
              hint={
                isDiagonal
                  ? "Один из них угловой, с дверью наискосок"
                  : isCorner
                    ? "Один из них угловой: у угла глухая часть"
                    : "Каждый модуль — свой корпус"
              }
              onChange={(count) => resizeMain(count, spec.width)}
            />
            {isCorner ? (
              <Stepper
                label="Модулей у боковой стены"
                value={sideRow.length}
                min={1}
                max={WARDROBE_MAX_SIDE_MODULES}
                onChange={(count) =>
                  set({
                    sideModules: resizeRow(
                      sideRow,
                      count,
                      Math.max(sum(sideRow), count * 400),
                    ),
                  })
                }
              />
            ) : null}
          </div>
        </>
      ) : null}
      <div className="grid gap-5">
        {isSet && isCorner ? (
          <SizeField
            label="Ширина у боковой стены (без угла)"
            value={sum(sideRow)}
            min={300}
            onChange={(total) =>
              set({ sideModules: resizeRow(sideRow, sideRow.length, total) })
            }
          />
        ) : null}
        {(
          [
            ["width", isCorner ? "Ширина у главной стены" : "Ширина"],
            ["height", "Высота"],
            ["depth", "Глубина"],
          ] as const
        ).map(([key, label]) => (
          <div key={key} className="grid gap-2">
            <SizeField
              label={label}
              value={spec[key]}
              min={100}
              onChange={(value) =>
                isSet && key === "width"
                  ? resizeMain(mainRow.length, value)
                  : set({ [key]: value })
              }
            />
            <QuickSizes
              values={quick[key]}
              value={spec[key]}
              onChange={(value) =>
                isSet && key === "width"
                  ? resizeMain(mainRow.length, value)
                  : set({ [key]: value })
              }
            />
          </div>
        ))}
      </div>
      {spec.kind !== "wall" ? (
        <Segmented
          label="Цоколь снизу"
          value={spec.plinth}
          options={plinths.map((value) => ({
            value,
            label: value ? `${value} мм` : "Без цоколя",
          }))}
          onChange={(plinth) => set({ plinth })}
        />
      ) : null}
      <RoomFields room={spec.room} onChange={(room) => set({ room })} />
      <SiteNotes notes={siteNotes} />
    </>
  );

  const kupeEditor = (
    <div className="grid gap-2">
      <label className="grid gap-1 text-[12px] text-[var(--muted)]">
        Секций
        <select
          className={inputClass}
          value={sections.length}
          onChange={(event) => {
            const count = Number(event.target.value);
            setScheme(null);
            set({
              sections: Array.from(
                { length: count },
                (_, index) =>
                  sections[index] ?? {
                    zones: KUPE_SECTION_TEMPLATES[0].zones.map((zone) => ({
                      ...zone,
                    })),
                  },
              ),
            });
          }}
        >
          {[1, 2, 3, 4, 5].map((count) => (
            <option key={count} value={count}>
              {count}
            </option>
          ))}
        </select>
      </label>
      {sections.map((section, index) => {
        const built = result.kupe?.sections[index];
        const zones = section.zones ?? [];
        const template = KUPE_SECTION_TEMPLATES.findIndex(
          (entry) => JSON.stringify(entry.zones) === JSON.stringify(zones),
        );
        const setZones = (next: KupeZone[]) => {
          setScheme(null);
          setSection(index, { zones: next });
        };
        const setZone = (at: number, patch: Partial<KupeZone>) =>
          setZones(
            zones.map((zone, place) =>
              place === at ? { ...zone, ...patch } : zone,
            ),
          );
        const moveZone = (at: number, by: number) => {
          const next = [...zones];
          const [zone] = next.splice(at, 1);
          next.splice(at + by, 0, zone);
          setZones(next);
        };
        return (
          <div
            key={index}
            className="grid gap-2 rounded-xl border border-[color:var(--line)] p-2"
          >
            <div className="grid grid-cols-3 items-end gap-2">
              <label className="col-span-2 grid gap-1 text-[12px] text-[var(--muted)]">
                Секция {index + 1}
                <select
                  className={inputClass}
                  value={template}
                  onChange={(event) => {
                    const entry =
                      KUPE_SECTION_TEMPLATES[Number(event.target.value)];
                    if (entry) {
                      setZones(entry.zones.map((zone) => ({ ...zone })));
                    }
                  }}
                >
                  <option value={-1}>Своё (зоны ниже)</option>
                  {KUPE_SECTION_TEMPLATES.map((entry, at) => (
                    <option key={entry.label} value={at}>
                      {entry.label}
                    </option>
                  ))}
                </select>
              </label>
              <Field
                label={`Ширина${section.width ? "" : ` (${Math.round(built?.width ?? 0)})`}`}
                value={section.width ?? 0}
                onChange={(width) => {
                  setScheme(null);
                  setSection(index, { width });
                }}
              />
            </div>
            {zones.map((zone, at) => {
              const limits = ZONE_KINDS[zone.kind].count;
              const placed = built?.zones[at];
              return (
                <div
                  key={at}
                  className="grid grid-cols-[1fr_4.5rem_4.5rem_auto] items-end gap-1.5"
                >
                  <label className="grid gap-1 text-[12px] text-[var(--muted)]">
                    {at + 1}.
                    <select
                      className={inputClass}
                      value={zone.kind}
                      onChange={(event) => {
                        const kind = event.target.value as ZoneKind;
                        setZone(at, {
                          kind,
                          count: ZONE_KINDS[kind].count?.default,
                          height: kind === "antresol" ? 400 : 0,
                        });
                      }}
                    >
                      {(Object.keys(ZONE_KINDS) as ZoneKind[]).map((kind) => (
                        <option key={kind} value={kind}>
                          {ZONE_KINDS[kind].label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {limits ? (
                    <label className="grid gap-1 text-[12px] text-[var(--muted)]">
                      Шт.
                      <select
                        className={inputClass}
                        value={zone.count ?? limits.default}
                        onChange={(event) =>
                          setZone(at, { count: Number(event.target.value) })
                        }
                      >
                        {Array.from(
                          { length: limits.max - limits.min + 1 },
                          (_, offset) => limits.min + offset,
                        ).map((count) => (
                          <option key={count} value={count}>
                            {count}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <span />
                  )}
                  <Field
                    label={`Выс.${zone.height ? "" : ` ${Math.round(placed?.height ?? 0)}`}`}
                    value={zone.height ?? 0}
                    onChange={(height) => setZone(at, { height })}
                  />
                  <div className="flex gap-0.5 pb-1">
                    <button
                      type="button"
                      aria-label="Выше"
                      disabled={at === 0}
                      onClick={() => moveZone(at, -1)}
                      className="grid size-7 place-items-center rounded-full border border-[color:var(--line)] disabled:opacity-30"
                    >
                      <ArrowUp className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Ниже"
                      disabled={at === zones.length - 1}
                      onClick={() => moveZone(at, 1)}
                      className="grid size-7 place-items-center rounded-full border border-[color:var(--line)] disabled:opacity-30"
                    >
                      <ArrowDown className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Убрать зону"
                      disabled={zones.length === 1}
                      onClick={() =>
                        setZones(zones.filter((_, place) => place !== at))
                      }
                      className="grid size-7 place-items-center rounded-full border border-[color:var(--line)] disabled:opacity-30"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
            {zones.length < 8 ? (
              <button
                type="button"
                onClick={() =>
                  setZones([...zones, { kind: "shelves", count: 1, height: 0 }])
                }
                className="inline-flex h-8 w-fit items-center gap-1.5 rounded-full border border-[color:var(--line)] px-3 text-[12px] font-medium"
              >
                <Plus className="size-3.5" />
                Добавить зону
              </button>
            ) : null}
          </div>
        );
      })}
      <p className="text-[11px] leading-4 text-[var(--muted)]">
        Зоны сверху вниз, между зонами полка. Высота 0 — поровну. Ширина секции
        0 — секции делят остаток поровну.
      </p>
      <p className="text-[11px] leading-4 text-[var(--muted)]">
        Двери-купе Hettich TopLine L перед корпусом:{" "}
        {result.kupe
          ? `${sizeFormatter.format(result.kupe.doors.height)} × ${sizeFormatter.format(result.kupe.doors.width)} мм`
          : ""}
        , перехлёст {KUPE_OVERLAP} мм: верх на {KUPE_DOOR_OVER_ROOF} мм выше
        крыши, низ в {KUPE_DOOR_FLOOR_GAP} мм от пола, цоколь отступает на{" "}
        {KUPE_PLINTH_SETBACK} мм под нижнюю направляющую. Ящики с вкладными
        фасадами, направляющие {result.drawers?.slide || "—"} мм.
      </p>
    </div>
  );

  const insideStep = isKupe ? (
    <>
      <StepHead
        title="Что внутри"
        hint="Выберите готовую схему — шкаф перестроится сразу."
      />
      <Segmented
        label="Двери-купе"
        value={kupeDoorCount(spec)}
        options={[2, 3, 4].map((count) => ({
          value: count,
          label: String(count),
        }))}
        onChange={(count) =>
          set({ slidingDoors: count as 2 | 3 | 4, sections })
        }
      />
      <OptionList
        label="Готовые схемы"
        value={scheme}
        options={KUPE_SCHEMES.map((item, index) => ({
          value: index,
          label: item.label,
        }))}
        onChange={(index) => {
          setScheme(index);
          set({
            sections: kupeSchemeSections(
              KUPE_SCHEMES[index],
              spec.width,
              thickness,
            ),
          });
        }}
      />
      <More title="Настроить секции вручную">{kupeEditor}</More>
    </>
  ) : isSet && activeModule ? (
    <>
      <StepHead
        title="Что внутри"
        hint={
          moduleCodes.length > 1
            ? "Выберите модуль и настройте его. Двери открыты."
            : "Двери открыты, чтобы было видно полки и ящики."
        }
      />
      {moduleCodes.length > 1 ? (
        <div className="flex flex-wrap gap-1.5" role="tablist">
          {moduleCodes.map((code) => (
            <button
              key={code}
              type="button"
              role="tab"
              aria-selected={code === activeCode}
              onClick={() => setModuleCode(code)}
              className={
                code === activeCode
                  ? "h-9 rounded-full bg-[var(--foreground)] px-3.5 text-[13px] font-medium text-[var(--background)]"
                  : "h-9 rounded-full border border-[color:var(--line)] px-3.5 text-[13px] font-medium"
              }
            >
              {code.startsWith("Б") ? "Боковой " : "Модуль "}
              {code.slice(1)}
            </button>
          ))}
        </div>
      ) : null}
      <SizeField
        label="Ширина модуля"
        value={activeModule.width}
        min={250}
        onChange={(width) => setModule({ width })}
      />
      {activeIsCorner && isDiagonal ? (
        <p className="rounded-xl bg-[var(--surface)] p-3 text-[13px] leading-5">
          Диагональный угловой модуль: ширина — сторона квадрата в углу, дверь
          наискосок на петлях +45°. Крыша, дно и полки со срезанным углом.
        </p>
      ) : activeIsCorner ? (
        <p className="rounded-xl bg-[var(--surface)] p-3 text-[13px] leading-5">
          Угловой модуль: одна дверь, у угла заглушка — эту часть закрывает
          боковой ряд. Вещи из угла достают через дверь.
        </p>
      ) : (
        <Segmented
          label="Двери"
          value={activeModule.doors}
          options={[
            { value: 0, label: "Без дверей" },
            { value: 1, label: "Одна" },
            { value: 2, label: "Две" },
          ]}
          onChange={(doors) => {
            setModule({ doors: doors as 0 | 1 | 2 });
            setDoorsOpen(true);
          }}
        />
      )}
      {activeIsCorner && isDiagonal ? (
        <Stepper
          label="Полки"
          value={activeModule.shelves}
          min={0}
          max={8}
          onChange={(shelves) => setModule({ shelves, fill: "shelves" })}
        />
      ) : (
        <>
          <Segmented
            label="Наполнение"
            value={activeModule.fill}
            options={[
              { value: "shelves", label: "Полки" },
              { value: "rod", label: "Штанга" },
            ]}
            onChange={(fill) =>
              setModule({
                fill,
                shelves: fill === "rod" ? 0 : activeModule.shelves || 4,
              })
            }
          />
          <div className="divide-y divide-[color:var(--line)]">
            {activeModule.fill === "shelves" ? (
              <Stepper
                label="Полки"
                value={activeModule.shelves}
                min={0}
                max={12}
                onChange={(shelves) => setModule({ shelves })}
              />
            ) : null}
            <Stepper
              label="Ящики"
              value={activeModule.drawers}
              min={0}
              max={5}
              hint={
                activeModule.drawers > 0
                  ? "Внизу, фасады по 180 мм, над ними двери"
                  : "Выдвижные, с направляющими"
              }
              onChange={(drawers) => setModule({ drawers })}
            />
          </div>
          {activeModule.fill === "rod" ? (
            <p className="text-[12px] leading-5 text-[var(--muted)]">
              Сверху шляпная полка, под ней штанга для вешалок.
            </p>
          ) : null}
        </>
      )}
      <More title="Подсветка">
        <OptionList
          label="Паз под LED-профиль 10×10"
          value={spec.led ?? "none"}
          options={(Object.keys(CABINET_LEDS) as CabinetLed[])
            .filter((led) => led !== "bottom")
            .map((led) => ({
              value: led,
              label: CABINET_LEDS[led].label,
              hint: CABINET_LEDS[led].hint || undefined,
            }))}
          onChange={(led) => set({ led })}
        />
      </More>
    </>
  ) : (
    <>
      <StepHead
        title="Что внутри"
        hint="Двери открыты, чтобы было видно полки и ящики."
      />
      <Segmented
        label="Двери"
        value={spec.doors}
        options={[
          { value: 0, label: "Без дверей" },
          { value: 1, label: "Одна" },
          { value: 2, label: "Две" },
        ]}
        onChange={(doors) => {
          set({ doors: doors as 0 | 1 | 2 });
          setDoorsOpen(doors > 0);
        }}
      />
      <div className="divide-y divide-[color:var(--line)]">
        <Stepper
          label="Полки"
          value={spec.shelves}
          min={0}
          max={12}
          onChange={(shelves) => set({ shelves })}
        />
        {spec.kind !== "wall" ? (
          <Stepper
            label="Ящики"
            value={spec.drawers ?? 0}
            min={0}
            max={5}
            hint={
              (spec.drawers ?? 0) > 0
                ? spec.kind === "base" && spec.doors === 0
                  ? "Фасады ящиков на всю высоту тумбы"
                  : "Внизу, фасады по 180 мм, над ними двери"
                : "Выдвижные, с направляющими"
            }
            onChange={(drawers) => set({ drawers })}
          />
        ) : null}
      </div>
      <More title="Подсветка">
        <OptionList
          label="Паз под LED-профиль 10×10"
          value={spec.led ?? "none"}
          options={(Object.keys(CABINET_LEDS) as CabinetLed[])
            .filter((led) => led !== "bottom" || spec.kind === "wall")
            .map((led) => ({
              value: led,
              label: CABINET_LEDS[led].label,
              hint: CABINET_LEDS[led].hint || undefined,
            }))}
          onChange={(led) => set({ led })}
        />
      </More>
    </>
  );

  const decorStep = (
    <DecorStep
      decors={decors}
      bodyId={bodyId}
      facadeId={facadeDecor?.id ?? ""}
      onBody={setBodyId}
      onFacade={setFacadeId}
      hasFronts={hasFronts}
    />
  );

  const hardwareStep = (
    <>
      <StepHead
        title="Фурнитура"
        hint="Уже подобрали надёжный вариант. Меняйте, только если хотите другой."
      />
      <OptionList
        label="Чем собирать корпус"
        value={spec.joint ?? "minifix"}
        options={(Object.keys(CABINET_JOINTS) as CabinetJoint[]).map(
          (joint) => ({
            value: joint,
            label: CABINET_JOINTS[joint].label,
            hint: CABINET_JOINTS[joint].hint,
          }),
        )}
        onChange={(joint) => set({ joint })}
      />
      <div className="grid gap-3">
        <GeometryPanel
          drawerCount={
            spec.kind === "base" && !spec.doors && !spec.openAbove
              ? result.drawers?.count
              : undefined
          }
          settings={spec}
          set={set}
          hideGaps={isKupe || spec.doorStyle === "folding"}
          openLinked={
            step === null
              ? (title) => {
                  const picked = result.set?.modules.find((b) =>
                    title.startsWith(b.spec.name + ": "),
                  );
                  if (picked) setModuleCode(picked.code);
                  pickDimension(title);
                  layoutRef.current?.scrollIntoView({ block: "start" });
                }
              : undefined
          }
          sources={geo.sources}
          stale={geo.stale}
        />{" "}
        <HardwarePicker
          value={spec.hardware}
          onChange={(hardware) => set({ hardware })}
          drawers={Boolean(result.drawers)}
          hinges={
            spec.kind !== "kupe" &&
            (setModules
              ? setModules.corner ||
                [...setModules.main, ...setModules.side].some(
                  (item) => item.doors > 0,
                )
              : spec.doors > 0)
          }
          connector={(spec.joint ?? "minifix") === "minifix"}
          folding={spec.doorStyle === "folding" && !isKupe}
          kupe={isKupe}
        />
      </div>
    </>
  );

  const partsTable = (
    <>
      <table className="w-full text-[13px]">
        <thead className="text-left text-[11px] text-[var(--muted)]">
          <tr>
            <th className="py-1 font-normal">Деталь</th>
            <th className="py-1 font-normal">Размер, мм</th>
            <th className="py-1 font-normal">Кромка</th>
            <th className="py-1 text-right font-normal">Шт.</th>
          </tr>
        </thead>
        <tbody>
          {parts.map((part) => (
            <tr
              key={part.title}
              className="border-t border-[color:var(--line)]"
            >
              <td className="py-1.5 pr-2">
                {partLabel(part.title)}
                {isDoor(part) && !sameDecor ? (
                  <span className="text-[var(--muted)]"> · фасад</span>
                ) : null}
                {part.milling ? (
                  <span className="block text-[11px] text-[var(--muted)]">
                    {grooveNote(part)}
                  </span>
                ) : null}
              </td>
              <td className="py-1.5 whitespace-nowrap tabular-nums">
                {sizeFormatter.format(part.length)} ×{" "}
                {sizeFormatter.format(part.width)}
              </td>
              <td className="py-1.5 pr-2 text-[12px] leading-4">
                {edgeDescription(part.edgedSides)}
              </td>
              <td className="py-1.5 text-right tabular-nums">
                {part.quantity}
              </td>
            </tr>
          ))}
          {backs.map((back, index) => (
            <tr
              key={`back-${index}`}
              className="border-t border-[color:var(--line)] text-[var(--muted)]"
            >
              <td className="py-1.5 pr-2">{back.title}, ХДФ</td>
              <td className="py-1.5 whitespace-nowrap tabular-nums">
                {sizeFormatter.format(back.length)} ×{" "}
                {sizeFormatter.format(back.width)}
              </td>
              <td className="py-1.5 pr-2 text-[12px]">без кромки</td>
              <td className="py-1.5 text-right">{back.count}</td>
            </tr>
          ))}
          {drawerBottoms.map((bottom, index) => (
            <tr
              key={`bottom-${index}`}
              className="border-t border-[color:var(--line)] text-[var(--muted)]"
            >
              <td className="py-1.5 pr-2">{bottom.title}, ХДФ</td>
              <td className="py-1.5 whitespace-nowrap tabular-nums">
                {sizeFormatter.format(bottom.length)} ×{" "}
                {sizeFormatter.format(bottom.width)}
              </td>
              <td className="py-1.5 pr-2 text-[12px]">без кромки</td>
              <td className="py-1.5 text-right">{bottom.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-[12px] leading-5 text-[var(--muted)]">
        Размер: длина (вдоль текстуры) × ширина. Кромка и присадка уже в
        раскрое: крепёж корпуса и ящиков, полкодержатели, петли и их планки.
      </p>
    </>
  );

  // Строка проекта в кабинете: что за шкаф, размер и декор.
  const projectSummary = [
    `${spec.width}×${spec.height}×${spec.depth} мм`,
    bodyDecor?.name,
    total !== null ? `≈ ${formatSom(total)}` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const summaryStep = (
    <>
      <StepHead title="Итог" hint={cabinetGroupLabel(spec)} />
      <SiteNotes notes={siteNotes} />
      {estimate ? (
        <EstimateRows estimate={estimate} fittings={fittingsCost} />
      ) : null}
      <p className="text-[12px] leading-5 text-[var(--muted)]">
        Здесь показана предварительная смета с фурнитурой. Калькулятор распила
        считает плиты и обработку без стоимости фурнитуры.
        {sameDecor
          ? ""
          : " Корпус и фасады раскроятся каждый на своём листе."}{" "}
        ХДФ задних стенок и днищ ящиков уходит в ту же заявку. Детали, уже
        введённые в калькуляторе, сохранятся.
      </p>
      <ProjectSaveBox
        payload={{
          product: "wardrobe",
          spec,
          bodyId,
          facadeId: facadeDecor?.id ?? bodyId,
        }}
        summary={projectSummary}
        fallbackName={cabinetGroupLabel(spec)}
      />
      <OfferBox
        title={spec.name.trim() || cabinetGroupLabel(spec)}
        lines={[
          {
            label: "Размеры",
            value: `${spec.width} × ${spec.height} × ${spec.depth} мм (ширина × высота × глубина)`,
          },
          ...(bodyDecor ? [{ label: "Корпус", value: bodyDecor.name }] : []),
          ...(!sameDecor && facadeDecor
            ? [{ label: "Фасады", value: facadeDecor.name }]
            : []),
        ]}
        basePrice={total}
        getImage={() => sceneApi.current?.snapshot({ labels: false }) ?? null}
      />
      <div>
        {fittings.length > 0 ? (
          <More title="Фурнитура в корзину">
            <FittingsPanel lines={fittings} products={fittingProducts} />
          </More>
        ) : null}
        <More title={`Детали, ${partsText}`}>{partsTable}</More>
        <SiteQuestions questions={siteQuestions("wardrobe", spec.room)} />
        <div className="border-t border-[color:var(--line)] pt-3">
          <button
            type="button"
            onClick={() => goToStep(0)}
            className={secondaryButton}
          >
            <ListOrdered className="size-4" />
            Инструкция по сборке
          </button>
          <button
            type="button"
            disabled={blocked}
            onClick={printWorkshop}
            className={`${secondaryButton} mt-2`}
          >
            <FileText className="size-4" />
            {runnerReview || geo.review
              ? "Распечатать предварительный расчёт"
              : "Комплект для цеха · чертежи и присадка"}
          </button>
        </div>
      </div>
    </>
  );

  const stepContent =
    step !== null ? (
      <AssemblyStepCard
        steps={steps}
        step={Math.min(step, steps.length - 1)}
        onStep={goToStep}
        onClose={() => goToStep(null)}
        onPrint={() => void printInstruction()}
      />
    ) : viewId === "size" ? (
      sizeStep
    ) : viewId === "inside" ? (
      insideStep
    ) : viewId === "decor" ? (
      decorStep
    ) : viewId === "hardware" ? (
      hardwareStep
    ) : (
      summaryStep
    );

  const last = view >= wizard.length - 1;
  const next = last ? (
    <button
      type="button"
      disabled={blocked || geo.review}
      onClick={send}
      className={primaryButton}
    >
      <Scissors className="size-4" />
      Весь шкаф в распил
    </button>
  ) : (
    <button
      type="button"
      onClick={() => go(view + 1)}
      className={primaryButton}
    >
      Далее
      <ArrowRight className="size-4" />
    </button>
  );

  return (
    <div
      ref={layoutRef}
      className={styles.layout}
      style={{ scrollMarginTop: 12 }}
    >
      <div className={styles.stage}>
        <FurnitureScene
          boxes={stepView.boxes}
          highlight={
            dimensionPick !== null && step === null
              ? boxes.map((b) =>
                  dimensionPick
                    ? b.info?.name === dimensionPick
                    : (b.info?.name.startsWith(dimModule.spec.name + ": ") ??
                      false),
                )
              : stepView.highlight
          }
          labels={false}
          showDimensions={
            step === null && !shownOpen
              ? [spec.width, spec.height, spec.depth]
              : null
          }
          apiRef={sceneApi}
          onBoxClick={step === null ? clickBox : undefined}
          dimensionTool={
            step === null && !printing ? (
              <SceneDimensions
                module={dimModule}
                thickness={thickness}
                selected={dimensionPick}
                setSelected={pickDimension}
                hint={
                  result.set
                    ? "Ширина выбранного модуля. Высота и глубина общие для шкафа."
                    : "Пересчитаются связанные детали шкафа."
                }
                apply={(size) => {
                  setSpec(
                    resizeWardrobeModule(
                      spec,
                      dimModule.code,
                      size,
                      thickness,
                      geo.sources,
                    ),
                  );
                }}
              />
            ) : null
          }
          inspection={step === null && !printing}
          framingKey={`${spec.width}/${spec.height}/${spec.depth}`}
          hint={
            printing
              ? "Готовим картинки шагов…"
              : isKupe && step === null
                ? "Сдвиньте дверь нажатием, затем нажмите на ящик"
                : hasFronts && step === null
                  ? "Нажмите на фасад или ящик, чтобы открыть или закрыть"
                  : "Крутите пальцем или мышью"
          }
          tones={tones}
          handleTone={TONE_FACADE}
          handlePlacement={
            spec.kind === "wall"
              ? "bottom"
              : spec.kind === "base"
                ? "top"
                : "middle"
          }
          className="h-full"
        />
        {hasFronts ? (
          <button
            type="button"
            onClick={() =>
              isKupe && step === null
                ? toggleKupeDoors()
                : setDoorsOpen(!shownOpen)
            }
            className="absolute top-3 right-14 inline-flex h-9 items-center gap-1.5 rounded-full bg-white/90 px-3 text-[13px] font-medium shadow-sm"
          >
            {shownOpen ? (
              <DoorClosed className="size-4" />
            ) : (
              <DoorOpen className="size-4" />
            )}
            <span className="max-sm:sr-only">
              {shownOpen ? "Закрыть всё" : "Открыть всё"}
            </span>
          </button>
        ) : null}
      </div>

      <div className={styles.panel}>
        <StepNav
          steps={wizard.map((id) => WIZARD_LABELS[id])}
          current={step !== null ? wizard.length - 1 : view}
          onStep={go}
        />
        <div ref={bodyRef} className={styles.body}>
          <ProductionCheck check={check} />
          {runnerReview && (
            <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
              {runnerNotice}
            </p>
          )}
          {geo.review && (
            <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
              {review}{" "}
              {geo.stale.length > 0 &&
                "Проверьте привязку размеров в разделе фурнитуры."}
            </p>
          )}
          {result.problems.length > 0 ? (
            <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-[13px] leading-5 text-red-800">
              {result.problems.join(" ")}
              {depthFixes.length ? (
                <span className="mt-2 flex flex-wrap gap-2">
                  {depthFixes.map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() =>
                        set({ hardware: { ...spec.hardware, drawers: id } })
                      }
                      className="rounded-full border border-red-300 bg-white px-3 py-1 text-[12px] font-semibold text-red-800 hover:border-red-700"
                    >
                      Поставить {DRAWER_SYSTEMS[id].label}
                    </button>
                  ))}
                </span>
              ) : null}
            </p>
          ) : null}
          {error ? (
            <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-[13px] leading-5 text-red-800">
              {error}
            </p>
          ) : null}
          {stepContent}
        </div>
        <PriceBar
          price={total !== null ? `≈ ${formatSom(total)}` : "Цена в распиле"}
          meta={[sheetsText, partsText].filter(Boolean).join(" · ")}
          onBack={view > 0 ? () => go(view - 1) : undefined}
          next={next}
        />
      </div>
    </div>
  );
}
