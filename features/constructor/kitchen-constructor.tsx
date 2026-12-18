"use client";
import { SceneDimensions } from "./scene-dimensions";
import { resizeKitchenModule } from "./linked-dimensions";
import {
  geometryFor,
  review,
  type GeometrySettings,
} from "../services/part-geometry";
import { GeometryPanel } from "./geometry-panel";
import { withFittings } from "./fitting-envelope";
import { checkMotion } from "./motion-check";
import { recalculate } from "./geometry-drilling";
import { ProductionCheck, productionCheck } from "./production-check";
import { resizeModel } from "./geometry-model";
import { OperationsEditor } from "@/features/services/operations-editor";
import { operationsOf } from "@/features/services/part-operations";
import {
  kitchenPieces,
  changeKitchenOps,
  type KitchenPiece,
} from "./kitchen-operations";
import { runnerSummary, punch } from "../services/runner-drilling";

import { kitchenOpeningNotes } from "@/features/services/opening-check";
import {
  kitchenSiteNotes,
  siteQuestions,
} from "@/features/services/site-measure";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  DRAWER_DEPTH_PROBLEM,
  DRAWER_SYSTEMS,
  DRAWER_SYSTEM_ORDER,
  drawerSlide,
  drawerSystem,
  type DrawerSystemId,
} from "@/features/services/hardware-systems";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  DoorClosed,
  DoorOpen,
  FileText,
  Plus,
  Scissors,
  X,
} from "lucide-react";

import {
  KITCHEN_BASE_TYPES,
  KITCHEN_DEFAULTS,
  KITCHEN_LAYOUTS,
  KITCHEN_TOP_TYPES,
  buildKitchen,
  kitchenCutoutNote,
  kitchenDropTarget,
  kitchenPreset,
  kitchenWalls,
  type KitchenBaseType,
  type DrawerOptions,
  type KitchenLayout,
  type KitchenSpec,
  type KitchenTopType,
  type KitchenWall,
} from "@/features/services/kitchen-builder";
import { ExtrasPanel } from "./kitchen-extras-panel";
import { extrasSummary } from "../services/kitchen-extras";
import { Field, inputClass } from "@/features/services/number-field";
import { cn } from "@/lib/utils";
import type {
  ConstructorDecor,
  ConstructorFittingProduct,
} from "@/lib/server/constructor-decors";

import { KitchenFloor } from "./kitchen-floor-view";
import { KitchenPlan } from "./kitchen-plan";
import { companyContacts } from "@/lib/site-config";
import {
  kitchenBatches,
  isKitchenFacade as isFacade,
  moduleCode,
} from "./kitchen-cut";
import { kitchenFittings, needsHandle } from "./assembly";
import {
  EstimateRows,
  More,
  PriceBar,
  QuickSizes,
  Segmented,
  SizeField,
  StepHead,
  StepNav,
  plural,
  primaryButton,
  secondaryButton,
} from "./constructor-shell";
import {
  adoptTabProjectKey,
  ProjectSaveBox,
  resetTabProjectKey,
  tabProjectKey,
  useProjectKey,
  useProjectState,
} from "./project-save";
import {
  clearKitchenDraft,
  draftFor,
  KITCHEN_RETURN_URL,
  readKitchenDraft,
  writeKitchenDraft,
  type KitchenDraft,
} from "./kitchen-draft";
import { OfferBox } from "./offer-box";
import styles from "./constructor.module.css";
import { workshopPackHtml } from "./workshop-pack";
import { RoomFields, SiteNotes, SiteQuestions } from "./room-fields";
import { DecorStep } from "./decor-grid";
import { formatSom } from "./estimate";
import { HardwarePicker } from "./hardware-picker";
import { useEstimate } from "./use-estimate";
import type { MotionModel } from "./front-stop";
import { useFrontMotion } from "./use-front-motion";
import {
  findMyBlock,
  removeMyBlock,
  saveMyBlock,
  useMyBlocks,
} from "./my-blocks";
import {
  BlockCatalog,
  BlockIcon,
  BlockToolbar,
  BlockInterior,
  BlockTray,
  MyBlockList,
} from "./kitchen-blocks";
import { FittingsPanel, matchFittings } from "./assembly-panel";
import {
  TONE_BACK,
  TONE_LED,
  TONE_PLAIN,
  TONE_ROD,
  TONE_SLIDING,
  edgeDescription,
} from "./cabinet-model";
import {
  BACK_COLOR,
  DOOR_ANIMATION_MS,
  FurnitureScene,
  decorTone,
  grooveNote,
  partLabel,
  sendBatchesToCalculator,
  sizeFormatter,
} from "./furniture-constructor";
import type {
  FurnitureSceneApi,
  ScenePick,
  SceneTone,
} from "./furniture-scene";
import {
  TONE_APPLIANCE,
  TONE_BODY,
  TONE_BURNER,
  TONE_GOLA,
  TONE_COUNTERTOP,
  TONE_FACADE,
  TONE_GLASS,
  TONE_STEEL,
  TONE_WALL,
  buildKitchenModel,
  kitchenHandlePlacement,
} from "./kitchen-model";

const COUNTERTOP_COLOR = [92, 84, 78];
const APPLIANCE_COLOR = [196, 199, 204];
const WALL_COLOR = [232, 228, 221];
// Камера: П-образную видно сверху спереди, иначе правый ряд стоит
// спиной к зрителю.
const KITCHEN_VIEWS: Record<KitchenLayout, [number, number, number]> = {
  line: [0.45, 0.3, 1],
  corner: [0.6, 0.45, 1],
  u: [0, 0.75, 1],
};
const WALL_NAMES = ["Задняя стена", "Левая стена", "Правая стена"];

const KITCHEN_STEPS = [
  "layout",
  "blocks",
  "decor",
  "hardware",
  "summary",
] as const;
type KitchenStep = (typeof KITCHEN_STEPS)[number];
const KITCHEN_LABELS: Record<KitchenStep, string> = {
  layout: "Стены",
  blocks: "Блоки",
  decor: "Цвет",
  hardware: "Фурнитура",
  summary: "Итог",
};

const handleNote =
  "Отверстия под ручку сверлить по месту по шаблону выбранной ручки.";

function hdfSheets(parts: KitchenPiece[]) {
  const sheets = new Map<string, number>();
  for (const part of parts) {
    const key = `${sizeFormatter.format(part.length)} × ${sizeFormatter.format(part.width)}`;
    sheets.set(key, (sheets.get(key) ?? 0) + part.quantity);
  }
  return [...sheets].map(([size, count]) => ({ size, count }));
}

// Предупреждение касается блока, если называет его код («В1 висит над
// … (Н1)») или не называет ни одного блока (высота навесных, стена
// переполнена) — тогда оно про всю кухню.
const BLOCK_CODE = /(?:^|[^\d-])((?:\d+-)?[НВ]\d+)(?!\d)/g;
function problemConcerns(problem: string, code: string) {
  const codes = [...problem.matchAll(BLOCK_CODE)].map((match) => match[1]);
  return codes.length === 0 || codes.includes(code);
}

// Код блока, как в деталях: «Н3», «2-В1».
const blockCode = (wall: number, row: "base" | "top", index: number) =>
  `${wall > 0 ? `${wall + 1}-` : ""}${row === "base" ? "Н" : "В"}${index + 1}`;

function ModuleRow<T extends string>({
  row,
  code,
  types,
  type,
  width,
  selected,
  first,
  last,
  onSelect,
  onChange,
  onMove,
  onRemove,
}: {
  row: "base" | "top";
  code: string;
  types: Record<T, { label: string; width: number; hint: string }>;
  type: T;
  width: number;
  selected: boolean;
  first: boolean;
  last: boolean;
  onSelect: () => void;
  onChange: (patch: { type?: T; width?: number }) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const iconButton =
    "inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-[color:var(--line)] disabled:opacity-30";
  return (
    <div
      className={cn(
        "grid gap-1 rounded-xl border p-2",
        selected
          ? "border-[var(--accent)] bg-[var(--accent)]/5"
          : "border-[color:var(--line)]",
      )}
    >
      <div className="flex items-end gap-1.5">
        <button
          type="button"
          onClick={onSelect}
          className="grid h-14 w-12 shrink-0 justify-items-center rounded-lg bg-[var(--surface-strong)] pt-0.5 text-[11px] leading-3 font-semibold"
          title="Показать блок, его детали и фурнитуру"
        >
          <BlockIcon row={row} type={type} className="size-9" />
          {code}
        </button>
        <label className="grid min-w-0 flex-1 gap-1 text-[12px] text-[var(--muted)]">
          Модуль
          <select
            className={inputClass}
            value={type}
            onChange={(event) => {
              const next = event.target.value as T;
              onChange({ type: next, width: types[next].width });
            }}
          >
            {(Object.keys(types) as T[]).map((key) => (
              <option key={key} value={key}>
                {types[key].label}
              </option>
            ))}
          </select>
        </label>
        <div className="w-20 shrink-0">
          <Field
            label="Шир., мм"
            value={width}
            onChange={(next) => onChange({ width: next })}
          />
        </div>
      </div>
      <div className="flex items-center gap-1.5">
        <p className="min-w-0 flex-1 text-[11px] leading-4 text-[var(--muted)]">
          {types[type].hint}
        </p>
        <button
          type="button"
          className={iconButton}
          disabled={first}
          onClick={() => onMove(-1)}
          aria-label="Левее"
        >
          <ArrowUp className="size-4 -rotate-90" />
        </button>
        <button
          type="button"
          className={iconButton}
          disabled={last}
          onClick={() => onMove(1)}
          aria-label="Правее"
        >
          <ArrowDown className="size-4 -rotate-90" />
        </button>
        <button
          type="button"
          className={iconButton}
          onClick={onRemove}
          aria-label="Убрать"
        >
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}

const draftTimeFormatter = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
});
const draftTime = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : draftTimeFormatter.format(date);
};

export function KitchenConstructor({
  decors,
  fittingProducts,
  initial,
}: {
  decors: ConstructorDecor[];
  fittingProducts: ConstructorFittingProduct[];
  // Проект из «Моих проектов»: стены, блоки и плиты.
  initial?: { spec: KitchenSpec; bodyId: string; facadeId: string } | null;
}) {
  // Кухня, отправленная в распил с этого устройства: «Назад» из
  // калькулятора возвращает её, а не стандартную прямую кухню. У проекта
  // из кабинета — только черновик этого же проекта.
  const projectState = useProjectState();
  const projectId = projectState?.id || null;
  const [restored, setRestored] = useState<KitchenDraft | null>(() =>
    draftFor(readKitchenDraft(), projectId),
  );
  const start = restored ?? initial;
  const [spec, setSpec] = useState<KitchenSpec>(() =>
    start?.spec
      ? { ...KITCHEN_DEFAULTS, ...start.spec }
      : {
          ...KITCHEN_DEFAULTS,
          walls: kitchenPreset("line"),
        },
  );
  const defaultDecor =
    decors.find((decor) => /бел/i.test(decor.name) && decor.thickness === 16) ??
    decors.find((decor) => decor.thickness === 16) ??
    decors[0];
  // Плиту из проекта могли убрать из каталога: тогда берём плиту по умолчанию.
  const knownDecor = (id: string | undefined) =>
    id && decors.some((decor) => decor.id === id) ? id : undefined;
  const [bodyId, setBodyId] = useState(
    knownDecor(start?.bodyId) ?? defaultDecor?.id ?? "",
  );
  const [facadeId, setFacadeId] = useState(
    knownDecor(start?.facadeId) ?? defaultDecor?.id ?? "",
  );
  // Гость в новой вкладке: ключ из черновика, чтобы повторный перенос
  // заменил прежнюю кухню в калькуляторе.
  useEffect(() => {
    if (restored && !projectId && restored.tabKey) {
      adoptTabProjectKey("kitchen", restored.tabKey);
    }
    // Только при открытии конструктора.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Двери, ящики и фасад посудомойки открываются все сразу кнопкой или
  // каждый отдельно нажатием в макете — как у шкафа.

  const [selected, setSelected] = useState<string | null>(null);
  // Ряд, у которого открыт каталог блоков: «0-base».
  const [adding, setAdding] = useState<string | null>(null);
  // Полка блоков в макете: ряд и блок, который сейчас ставят.
  const [trayRow, setTrayRow] = useState<"base" | "top">("base");
  const [armed, setArmed] = useState<string | null>(null);
  const myBlocks = useMyBlocks();
  // Полка или перегородка, которую сейчас тянут пальцем в макете.
  const [dragging, setDragging] = useState<{
    kind: "shelf" | "partition";
    index: number;
  } | null>(null);
  const dragRef = useRef<{
    kind: "shelf" | "partition";
    index: number;
    from: number;
    heights: number[];
  } | null>(null);
  const sceneApi = useRef<FurnitureSceneApi | null>(null);
  const blockCard = useRef<HTMLElement>(null);
  const [error, setError] = useState("");

  const bodyDecor = decors.find((decor) => decor.id === bodyId);
  const facadeDecor =
    decors.find((decor) => decor.id === facadeId) ?? bodyDecor;
  const sameDecor = !facadeDecor || facadeDecor.id === bodyDecor?.id;
  const thickness = bodyDecor?.thickness ?? 16;
  const facadeThickness = facadeDecor?.thickness ?? thickness;

  // Детали проверяются по листу выбранных плит за вычетом торцовки.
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
    () => buildKitchen({ ...spec, sheets }, thickness, facadeThickness),
    [spec, sheets, thickness, facadeThickness],
  );
  const rawWork = useMemo(
    () => kitchenPieces(spec, result, thickness, facadeThickness),
    [spec, result, thickness, facadeThickness],
  );

  const { geo, work, settings } = useMemo(() => {
    const walls = kitchenWalls(spec);
    const settings: Record<string, GeometrySettings> = { "": spec };
    for (const m of result.modules)
      settings[m.code] = walls[m.wall][m.row][m.index];
    const geo = geometryFor(rawWork.all, settings, (p) => p.module?.code ?? "");
    const drilling = recalculate(
      geo,
      result.modules,
      thickness,
      facadeThickness,
      new Set(
        rawWork.parts.filter((p) => operationsOf(p).length).map((p) => p.title),
      ),
    );
    const fitResult = {
      ...result,
      modules: result.modules.map((m) => ({
        ...m,
        result: m.result ? drilling.forFittings(m.result) : null,
      })),
    };
    return {
      settings,
      geo: { ...geo, drilling, fitResult },
      work: {
        ...rawWork,
        all: geo.parts,
        parts: geo.parts.filter((p) => !p.hdf),
        backs: geo.parts.filter((p) => p.hdf),
      },
    };
  }, [spec, result, rawWork, thickness, facadeThickness]);
  const check = useMemo(
    () =>
      productionCheck(
        checkMotion((doorOpen) =>
          withFittings(
            geo.drilling.display(
              resizeModel(
                buildKitchenModel(spec, thickness, result, {
                  doorOpen,
                  facadeThickness,
                  fullTravel: true,
                  walls: true,
                  bodyMaterial: "",
                  facadeMaterial: "",
                }),
                geo.changes,
                { all: doorOpen, parts: {} },
              ),
            ),
            kitchenHandlePlacement,
          ),
        ),
        geo.drilling.errors,
        geo.drilling.resolved.size,
      ),
    [spec, thickness, result, facadeThickness, geo],
  );
  const needsReview = (code?: string) =>
    code
      ? [
          ...geo.changes.filter((c) => !geo.drilling.resolved.has(c)),
          ...geo.stale,
        ].some((x) => x.scope === code)
      : geo.review;
  const [editPart, setEditPart] = useState<KitchenPiece | null>(null);
  const walls = kitchenWalls(spec);
  const sceneModel = useMemo<MotionModel>(
    () => (position) =>
      resizeModel(
        buildKitchenModel(spec, thickness, result, {
          doorOpen: position.all,
          frontOpen: position.parts,
          fullTravel: true,
          walls: true,
          bodyMaterial: bodyDecor?.label ?? "ЛДСП " + thickness + " мм",
          facadeMaterial: facadeDecor?.label ?? "ЛДСП " + thickness + " мм",
          facadeThickness,
        }),
        geo.changes,
        position,
      ),
    [spec, thickness, result, bodyDecor, facadeDecor, facadeThickness, geo],
  );
  const interactive = useMemo<MotionModel>(
    () => (position) =>
      withFittings(
        geo.drilling.display(sceneModel(position)),
        kitchenHandlePlacement,
      ),
    [geo, sceneModel],
  );
  const {
    pose,
    target: frontTarget,
    setDoorsOpen,
    toggleFront,
    contacts,
  } = useFrontMotion(DOOR_ANIMATION_MS, interactive);
  const boxes = useMemo(
    () => geo.drilling.display(sceneModel(pose)),
    [sceneModel, geo, pose],
  );
  const doorsOpen = boxes.some(
    (box) =>
      box.motionKey &&
      (frontTarget.parts[box.motionKey] ?? frontTarget.all) > 0,
  );
  const highlight = useMemo(
    () =>
      selected
        ? boxes.map((box) => moduleCode(box.info?.name ?? "") === selected)
        : undefined,
    [boxes, selected],
  );
  const extras = extrasSummary(result.runs, result.extras);
  const golaModules = new Set(
    result.modules.filter((m) => m.spec?.gola).map((m) => m.code),
  );
  const tones = useMemo(() => {
    const list: SceneTone[] = [];
    list[TONE_BODY] = decorTone(bodyDecor);
    list[TONE_FACADE] = decorTone(facadeDecor);
    list[TONE_BACK] = { color: BACK_COLOR };
    list[TONE_LED] = {
      color:
        result.extras.kelvin === 6000
          ? [215, 235, 255]
          : result.extras.kelvin === 4000
            ? [255, 242, 210]
            : [255, 190, 80],
      glow: true,
    };
    list[TONE_GOLA] = {
      color:
        result.extras.finish === "Бронза"
          ? [164, 110, 64]
          : result.extras.finish === "Алюминий"
            ? [196, 199, 204]
            : [45, 45, 46],
      metal: true,
    };
    list[TONE_SLIDING] = list[TONE_FACADE];
    list[TONE_ROD] = { color: [200, 202, 206], metal: true };
    list[TONE_COUNTERTOP] = { color: COUNTERTOP_COLOR };
    list[TONE_APPLIANCE] = { color: APPLIANCE_COLOR, metal: true };
    list[TONE_PLAIN] = list[TONE_FACADE];
    list[TONE_WALL] = { color: WALL_COLOR };
    list[TONE_STEEL] = { color: [196, 199, 204], metal: true };
    list[TONE_GLASS] = { color: [22, 22, 24] };
    list[TONE_BURNER] = { color: [78, 78, 82] };
    return list;
  }, [bodyDecor, facadeDecor, result.extras]);
  const fittings = useMemo(
    () => kitchenFittings(geo.fitResult, thickness),
    [geo, thickness],
  );

  const set = (patch: Partial<KitchenSpec>) =>
    setSpec((current) => ({ ...current, ...patch }));
  const setWall = (index: number, patch: Partial<KitchenWall>) =>
    set({
      walls: walls.map((wall, at) =>
        at === index ? { ...wall, ...patch } : wall,
      ),
    });
  const chooseLayout = (layout: KitchenLayout) => {
    setSelected(null);
    set({ layout, walls: kitchenPreset(layout) });
  };
  // Пустые стены той же планировки: блоки ставятся по одному.
  const clearWalls = () => {
    setSelected(null);
    setAdding("0-base");
    set({
      walls: walls.map((wall) => ({ ...wall, base: [], top: [] })),
    });
  };

  // Задние стенки и дно ящиков — ХДФ, отдельным материалом.
  const hdf = useMemo(() => hdfSheets(work.backs), [work]);
  const blockFittings = useMemo(
    () => (selected ? kitchenFittings(geo.fitResult, thickness, selected) : []),
    [geo, thickness, selected],
  );
  const selectedModule = result.modules.find((item) => item.code === selected);

  const selectedCutout = result.cutouts.find(
    (cut) => cut.code === selectedModule?.code,
  );
  const selectedProblems = selected
    ? result.problems.filter((problem) => problemConcerns(problem, selected))
    : [];
  const selectedParts = selected
    ? work.all.filter((part) => moduleCode(part.title) === selected)
    : [];
  // Детали по блокам: сначала блоки по порядку, в конце общие (цоколь,
  // фальшпанели).
  const partGroups = useMemo(() => {
    const groups = new Map<string, KitchenPiece[]>();
    for (const part of work.all) {
      const code = moduleCode(part.title) ?? "";
      groups.set(code, [...(groups.get(code) ?? []), part]);
    }
    const order = result.modules.map((item) => item.code);
    return [...groups].sort(
      ([a], [b]) =>
        (a ? order.indexOf(a) : Infinity) - (b ? order.indexOf(b) : Infinity),
    );
  }, [result, work]);
  const countertopNote = result.countertops.length
    ? `Столешница ${spec.countertop} мм (покупная, в распил не входит): ${result.countertops
        .map(
          (piece) =>
            `${Math.round(piece.to - piece.from)} × ${spec.countertopDepth} мм`,
        )
        .join(", ")}. ${kitchenCutoutNote(spec, result)}`.trim()
    : "";
  const partCount =
    work.parts.reduce((sum, part) => sum + part.quantity, 0) +
    hdf.reduce((sum, sheet) => sum + sheet.count, 0);
  const bodies = result.modules.filter((item) => item.spec).length;

  // В распил вся кухня или один блок («Н3»): у блока свои ХДФ и
  // фурнитура, столешница — только у всей кухни.
  const projectKeyFor = useProjectKey("kitchen");
  const runnerNotes = (block?: string) =>
    result.modules.flatMap((m) => {
      const d = m.result?.drawers;
      return (!block || m.code === block) && d?.drilling
        ? [`${m.code} · ${runnerSummary(d)}`]
        : [];
    });
  const incomplete = result.modules
    .filter((m) => m.result?.drawers?.drilling?.warning)
    .map((m) => m.code);
  const send = (block?: string) => {
    if (
      blocked ||
      needsReview(block) ||
      !result.parts.length ||
      (block ? golaModules.has(block) : golaModules.size > 0)
    )
      return;
    const kitchen = spec.name.trim() || "Кухня";
    const name = block ? `${kitchen}, блок ${block}` : kitchen;
    const sheets = block
      ? hdfSheets(work.backs.filter((p) => p.module?.code === block))
      : hdf;
    const lines = block
      ? kitchenFittings(geo.fitResult, thickness, block)
      : fittings;
    const hdfNote = sheets.length
      ? `ХДФ (задние стенки и дно ящиков): ${sheets.map((sheet) => `${sheet.size} мм — ${sheet.count} шт`).join(", ")}.`
      : "";
    const fittingsNote = lines.length
      ? `Фурнитура: ${lines.map((item) => `${item.label.toLowerCase()} ${item.note} — ${item.count} ${item.unit ?? "шт."}`).join(", ")}.`
      : "";
    const scope = block ?? "";
    const projectKey = projectKeyFor(`all:${scope}`);
    const group = {
      id: `constructor-${crypto.randomUUID()}`,
      label: incomplete.some((code) => !block || block === code)
        ? `Только расчёт · ${name} · без присадки направляющих`
        : name,
      ...(projectKey ? { projectKey } : {}),
      returnTo: projectId
        ? `/konstruktor?project=${encodeURIComponent(projectId)}#kitchen`
        : KITCHEN_RETURN_URL,
      note: [
        check.note,
        ...runnerNotes(block),
        block
          ? selectedCutout
            ? kitchenCutoutNote(spec, { ...result, cutouts: [selectedCutout] })
            : ""
          : countertopNote,
        hdfNote,
        lines.some((line) => line.key === "handle") ? handleNote : "",
        ...extrasSummary(
          result.runs.filter((r) => !block || r.code === block),
          result.extras,
        ).notes,
        fittingsNote,
      ]
        .filter(Boolean)
        .join(" "),
    };
    try {
      if (!projectKey) throw new Error("Project key unavailable");
      const batches = kitchenBatches(
        { ...result, parts: work.parts },
        kitchen,
        group,
        bodyDecor?.id,
        facadeDecor?.id,
        block,
        work.backs,
      );
      if (!batches.length) return;
      // Кухня остаётся в браузере до перехода: «Назад» вернёт её.
      saveDraft();
      sendBatchesToCalculator(
        batches,
        [projectKeyFor(`body:${scope}`), projectKeyFor(`facade:${scope}`)],
        // Вся кухня заменяет и прежнюю кухню, и отдельно отправленные
        // блоки этой кухни.
        block ? undefined : projectKeyFor(),
      );
    } catch {
      setError(
        "Браузер не дал передать детали в калькулятор. Разрешите сохранение данных сайта или откройте страницу в другом браузере.",
      );
    }
  };

  // «Комплект для цеха»: все детали с чертежами присадки, ХДФ, фурнитура
  // и столешница с вырезами — одной страницей на печать.
  const printWorkshop = () => {
    const tab = window.open("", "_blank");
    if (!tab) {
      setError("Браузер не дал открыть вкладку. Разрешите всплывающие окна.");
      return;
    }
    const bodyName = bodyDecor?.name ?? `ЛДСП ${thickness} мм`;
    const facadeName = facadeDecor?.name ?? bodyName;
    const html = workshopPackHtml({
      title: `${spec.name.trim() || "Кухня"}: ${KITCHEN_LAYOUTS[spec.layout].toLowerCase()}, ${walls
        .map((wall) => sizeFormatter.format(wall.length))
        .join(" + ")} мм`,
      subtitle: [
        geo.review ? review : "",
        check.note,
        golaModules.size
          ? "Только расчёт GOLA · вырезы и присадка царг не подтверждены"
          : "",
        incomplete.length
          ? `Только расчёт · без присадки направляющих в блоках ${incomplete.join(", ")}`
          : "",
        `Корпуса: ${bodyName}`,
        sameDecor ? "" : `Фасады: ${facadeName}`,
      ]
        .filter(Boolean)
        .join(" · "),
      parts: work.all
        .filter((p) => !p.hdf || operationsOf(p).length)
        .map((part) => {
          const facade = isFacade(part);
          const code = moduleCode(part.title);
          return {
            name: `${code ? `${code} ` : ""}${partLabel(part.title)}`,
            length: part.length,
            width: part.width,
            thickness: part.t,
            quantity: part.quantity,
            edgedSides: part.edgedSides,
            manual: geo.manual.has(part)
              ? review
              : golaModules.has(code ?? "")
                ? "GOLA · проверить вырезы и присадку по схеме производителя. Без накладных ручек."
                : needsHandle(part.title)
                  ? handleNote
                  : undefined,
            edgeText: edgeDescription(part.edgedSides),
            material: part.hdf ? "ХДФ 3 мм" : facade ? facadeName : bodyName,
            hardware: part.hardware,
            milling: part.milling,
            fixedGrain: part.fixedGrain,
          };
        }),
      sheets: work.backs
        .filter((p) => !operationsOf(p).length)
        .map((part) => ({
          name: `${moduleCode(part.title)} · ${partLabel(part.title)}, ХДФ 3 мм`,
          size: `${sizeFormatter.format(part.length)} × ${sizeFormatter.format(part.width)} мм`,
          count: part.quantity,
        })),
      fittings,
      steps: [],
      notes: [
        ...extras.notes,
        ...runnerNotes(),
        ...(countertopNote ? [countertopNote] : []),
      ],
    });
    tab.document.open();
    tab.document.write(html);
    tab.document.close();
  };

  // Блок с полки ставится в точку макета: к стене и между соседями.
  const placeBlock = (key: string, pick: ScenePick | null) => {
    if (!pick?.point) return;
    const mine = findMyBlock(key);
    const type = mine ? mine.item.type : key;
    const hitCode =
      pick.index === null
        ? null
        : moduleCode(boxes[pick.index]?.info?.name ?? "");
    const row = trayRow;
    const { wall, index } = kitchenDropTarget(
      spec,
      result,
      row,
      pick.point,
      hitCode,
      type,
    );
    const types = row === "base" ? KITCHEN_BASE_TYPES : KITCHEN_TOP_TYPES;
    if (mine ? mine.row !== row : !(type in types)) return;
    const item = mine
      ? { ...mine.item }
      : { type, width: types[type as keyof typeof types].width };
    const list = row === "base" ? walls[wall].base : walls[wall].top;
    const next = [...list.slice(0, index), item, ...list.slice(index)];
    setWall(
      wall,
      row === "base"
        ? { base: next as KitchenWall["base"] }
        : { top: next as KitchenWall["top"] },
    );
    setArmed(null);
    setSelected(blockCode(wall, row, index));
  };
  // Правка выбранного блока из панели в макете.
  const editSelected = (
    change: (
      list: Array<{ type: string; width: number }>,
      index: number,
    ) => Array<{ type: string; width: number }>,
    nextIndex?: number | null,
  ) => {
    if (!selectedModule) return;
    const { wall, row, index } = selectedModule;
    const list = row === "base" ? walls[wall].base : walls[wall].top;
    const next = change(list, index);
    setWall(
      wall,
      row === "base"
        ? { base: next as KitchenWall["base"] }
        : { top: next as KitchenWall["top"] },
    );
    if (nextIndex === null) setSelected(null);
    else if (nextIndex !== undefined)
      setSelected(blockCode(wall, row, nextIndex));
  };
  // «Внутри» выбранного блока: полки, их высоты, перегородка.
  const interior =
    selectedModule?.spec && selectedModule.result
      ? {
          spec: selectedModule.spec,
          result: selectedModule.result,
        }
      : null;
  const editInterior = (patch: {
    shelves?: number;
    shelfHeights?: number[] | undefined;
    partition?: number | undefined;
  }) =>
    editSelected((list, index) =>
      list.map((item, at) => {
        if (at !== index) return item;
        const next: Record<string, unknown> = { ...item, ...patch };
        for (const key of ["shelves", "shelfHeights", "partition"])
          if (next[key] === undefined) delete next[key];
        return next as typeof item;
      }),
    );
  const onHandleDrag = (
    boxIndex: number,
    delta: number,
    phase: "start" | "move" | "end",
  ) => {
    if (phase === "start") {
      const box = boxes[boxIndex];
      const code = moduleCode(box?.info?.name ?? "");
      if (!box?.handle || armed || !code || code !== selected || !interior)
        return false;
      const from =
        box.handle.kind === "shelf"
          ? interior.result.shelvesAt[box.handle.index]
          : interior.result.partitionAt;
      if (from === undefined) return false;
      dragRef.current = {
        kind: box.handle.kind,
        index: box.handle.index,
        from,
        heights: [...interior.result.shelvesAt],
      };
      setDragging({ kind: box.handle.kind, index: box.handle.index });
      return true;
    }
    const current = dragRef.current;
    if (!current) return;
    const value = Math.round(current.from + delta);
    if (current.kind === "shelf") {
      const heights = [...current.heights];
      heights[current.index] = value;
      editInterior({ shelves: heights.length, shelfHeights: heights });
    } else {
      editInterior({ partition: value });
    }
    if (phase === "end") {
      dragRef.current = null;
      setDragging(null);
    }
  };
  const interiorGaps = (() => {
    if (!interior) return "";
    const { result: r, spec: c } = interior;
    const t = thickness;
    const [from, roof] = r.shelfSpace ?? [0, c.height];
    const at = r.shelvesAt;
    const mm = (value: number) =>
      `${sizeFormatter.format(Math.round(value))} мм`;
    const below = (i: number) => at[i] - (i === 0 ? from : at[i - 1] + t);
    const above = (i: number) =>
      (i === at.length - 1 ? roof : at[i + 1]) - (at[i] + t);
    const p = r.partitionAt;
    if (dragging?.kind === "shelf" && at[dragging.index] !== undefined) {
      return `Полка ${dragging.index + 1}: снизу ${mm(below(dragging.index))} · сверху ${mm(above(dragging.index))}`;
    }
    if (dragging?.kind === "partition" && p !== undefined) {
      return `Перегородка: слева ${mm(p - t)} · справа ${mm(c.width - t - p - t)}`;
    }
    const gaps = at.length
      ? [...at.map((_, i) => below(i)), above(at.length - 1)]
      : [roof - from];
    return [
      `Проёмы снизу вверх: ${gaps.map((g) => sizeFormatter.format(Math.round(g))).join(" · ")} мм`,
      p !== undefined
        ? `секции ${sizeFormatter.format(Math.round(p - t))} и ${sizeFormatter.format(Math.round(c.width - 2 * t - p))} мм`
        : "",
      "выберите блок и потяните полку или перегородку пальцем",
    ]
      .filter(Boolean)
      .join(" · ");
  })();
  const selectedRowLength = selectedModule
    ? (selectedModule.row === "base"
        ? walls[selectedModule.wall].base
        : walls[selectedModule.wall].top
      ).length
    : 0;

  const block =
    selectedModule?.row === "base"
      ? walls[selectedModule.wall].base[selectedModule.index]
      : undefined;
  const drawer = selectedModule?.result?.drawers;
  const systemId = drawer?.system;
  const depth = selectedModule?.depth ?? 0;
  const system = drawerSystem(systemId);
  const maxSlide = drawerSlide(system, depth);
  // Проверяем обе стороны по тем же правилам, что смета и корзина.
  const availableLengths = useMemo(() => {
    const lines = blockFittings.filter(
      (l) => l.key === "slide" || l.key === "slideRight",
    );
    if (!lines.length) return [];
    const item = result.modules.find((m) => m.code === selected);
    const active = drawerSystem(item?.result?.drawers?.system);
    const limit = drawerSlide(active, item?.depth ?? 0);
    return active.lengths.filter(
      (length) =>
        length <= limit &&
        matchFittings(
          lines.map((line) => ({ ...line, slideLength: length })),
          fittingProducts,
        ).matched.every((m) => !!m.product),
    );
  }, [blockFittings, result, selected, fittingProducts]);
  const patchBlock = (
    patch: GeometrySettings &
      DrawerOptions & { width?: number; gola?: boolean },
  ) =>
    editSelected((list, index) =>
      list.map((it, i) => (i === index ? { ...it, ...patch } : it)),
    );

  const [dimensionPick, pickDimension] = useState<string | null>(null);
  const dimModule = selectedModule?.spec
    ? selectedModule
    : result.modules.find((b) => b.spec && b.result);
  const clickBox = (index: number) => {
    // Блок с полки ставится через onScenePick.
    if (armed) return;
    const box = boxes[index];
    const code = moduleCode(box?.info?.name ?? "");

    if (dimensionPick !== null && dimModule) {
      if (code && result.modules.some((b) => b.code === code && b.spec)) {
        setSelected(code);
        pickDimension(box.info?.name ?? "");
      }
      return;
    }
    if (box?.motionKey) {
      // Фасад или ящик: открыть или закрыть его, блок остаётся выбранным.
      toggleFront(box.motionKey);
      if (code) setSelected(code);
    } else if (box?.handle && code) {
      setSelected(code);
    } else {
      setSelected((current) => (code && current !== code ? code : null));
    }
    // На широком экране карточка блока может быть выше прокрутки.
    if (code && window.matchMedia("(min-width: 1024px)").matches) {
      setTimeout(
        () =>
          blockCard.current?.scrollIntoView({
            block: "start",
            behavior: "smooth",
          }),
        50,
      );
    }
  };

  const estimate = useEstimate({
    parts: work.parts,
    isFacade,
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
  const blocked =
    check.blocked ||
    result.problems.length > 0 ||
    work.errors.length > 0 ||
    work.stale.length > 0;
  const editButton = (p: KitchenPiece) => {
    if (geo.drilling.updated.has(p.title))
      return <span className="block text-green-800">Присадка пересчитана</span>;
    if (geo.manual.has(p))
      return <span className="block text-amber-800">Размер задан вручную</span>;
    const count = operationsOf(p).length;
    return (
      <button
        type="button"
        aria-label={"Обработка · " + p.title}
        className="mt-1 block rounded-lg border border-[var(--line)] bg-white px-2 py-1.5 text-xs font-medium text-[var(--accent)] hover:border-[var(--accent)]"
        onClick={() => setEditPart(p)}
      >
        Обработка{count ? " · " + count : " +"}
      </button>
    );
  };
  // Ящики не входят по глубине: системы из магазина, которые встанут в
  // эту глубину, — одной кнопкой (как у шкафа).
  const depthFixes = useMemo(() => {
    if (!result.problems.some((p) => p.includes(DRAWER_DEPTH_PROBLEM))) {
      return [];
    }
    return DRAWER_SYSTEM_ORDER.filter(
      (id) => id !== (spec.hardware?.drawers ?? "ball"),
    )
      .filter(
        (id) =>
          !buildKitchen(
            { ...spec, sheets, hardware: { ...spec.hardware, drawers: id } },
            thickness,
            facadeThickness,
          ).problems.some(
            (p) =>
              p.includes(DRAWER_DEPTH_PROBLEM) ||
              p.includes(DRAWER_SYSTEMS[id].label),
          ),
      )
      .slice(0, 3);
  }, [result.problems, spec, sheets, thickness, facadeThickness]);
  const depthButtons = (problems: string[]) =>
    depthFixes.length &&
    problems.some((p) => p.includes(DRAWER_DEPTH_PROBLEM)) ? (
      <li className="mt-1 flex flex-wrap gap-2">
        {depthFixes.map((id: DrawerSystemId) => (
          <button
            key={id}
            type="button"
            onClick={() => set({ hardware: { ...spec.hardware, drawers: id } })}
            className="rounded-full border border-amber-300 bg-white px-3 py-1 text-[12px] font-semibold text-amber-900 hover:border-amber-700"
          >
            Поставить {DRAWER_SYSTEMS[id].label}
          </button>
        ))}
      </li>
    ) : null;
  // Замер: потолок, вытяжка, техника и то, что есть на стенах.
  const wallLengths = walls.map((wall) => wall.length);
  const siteNotes = [
    ...kitchenSiteNotes(spec, result, wallLengths),
    ...kitchenOpeningNotes(spec, result, wallLengths, facadeThickness),
  ];
  const baseTypes = new Set(
    result.modules
      .filter((item) => item.row === "base")
      .map((item) => item.type),
  );
  const questions = siteQuestions("kitchen", spec.room, {
    corners: walls.length - 1,
    hasSink: baseTypes.has("sink"),
    hasHob: baseTypes.has("hob"),
    hasDishwasher: baseTypes.has("dishwasher"),
    hasOven: baseTypes.has("oven") || baseTypes.has("tallOven"),
    hasFridge: baseTypes.has("fridge"),
  });

  // Шаги для человека: один на экране, цена всегда внизу.
  const wizard = KITCHEN_STEPS.filter((id) => id !== "decor" || decors.length);
  const [plan, setPlan] = useState<"3d" | "2d" | "failed" | "floor">("3d");
  const [view, setView] = useState(() =>
    Math.min(restored?.view ?? 0, wizard.length - 1),
  );
  const viewId = wizard[Math.min(view, wizard.length - 1)];
  const layoutRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const go = (index: number) => {
    const next = Math.max(0, Math.min(wizard.length - 1, index));
    setView(next);
    setSelected(null);
    bodyRef.current?.scrollTo({ top: 0 });
    if (window.innerWidth < 1024) {
      layoutRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  // Черновик кухни: пишем при переносе в распил и дальше, пока он есть,
  // за каждой правкой — «Назад» после повторного переноса вернёт
  // последнюю версию.
  const keepDraft = useRef(Boolean(restored));
  const saveDraft = () => {
    keepDraft.current = true;
    return writeKitchenDraft({
      spec,
      bodyId,
      facadeId,
      view,
      projectId,
      tabKey: projectId ? null : (tabProjectKey("kitchen") ?? null),
    });
  };
  useEffect(() => {
    if (keepDraft.current) saveDraft();
    // saveDraft читает те же значения.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spec, bodyId, facadeId, view, projectId]);
  // «Начать новую кухню»: черновик стираем, планировка по умолчанию.
  const startOver = () => {
    keepDraft.current = false;
    clearKitchenDraft();
    if (!projectId) resetTabProjectKey("kitchen");
    setRestored(null);
    setSelected(null);
    setSpec(
      initial?.spec
        ? { ...KITCHEN_DEFAULTS, ...initial.spec }
        : { ...KITCHEN_DEFAULTS, walls: kitchenPreset("line") },
    );
    setBodyId(knownDecor(initial?.bodyId) ?? defaultDecor?.id ?? "");
    setFacadeId(knownDecor(initial?.facadeId) ?? defaultDecor?.id ?? "");
    go(0);
  };

  const layoutStep = (
    <>
      <StepHead
        title="Планировка"
        hint="Форма кухни и длина стен. Блоки расставим сами — их можно поменять."
      />
      <Segmented
        label="Форма"
        value={spec.layout}
        options={(Object.keys(KITCHEN_LAYOUTS) as KitchenLayout[]).map(
          (layout) => ({ value: layout, label: KITCHEN_LAYOUTS[layout] }),
        )}
        onChange={chooseLayout}
      />
      <button type="button" className={secondaryButton} onClick={() => setPlan("floor")}>
        Вид сверху · расстановка модулей
      </button>
      <div className="grid gap-4">
        {walls.map((wall, w) => (
          <div key={w} className="grid gap-2">
            <SizeField
              label={walls.length > 1 ? WALL_NAMES[w] : "Длина стены"}
              value={wall.length}
              min={300}
              onChange={(length) => setWall(w, { length })}
            />
            <QuickSizes
              values={[1800, 2400, 3000, 3600]}
              value={wall.length}
              onChange={(length) => setWall(w, { length })}
            />
          </div>
        ))}
      </div>
      <More title="Высоты и глубины">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Field
            label="Ножки (цоколь), мм"
            value={spec.legs}
            onChange={(legs) => set({ legs })}
          />
          <Field
            label="Высота тумб, мм"
            value={spec.baseHeight}
            onChange={(baseHeight) => set({ baseHeight })}
          />
          <Field
            label="Глубина тумб, мм"
            value={spec.baseDepth}
            onChange={(baseDepth) => set({ baseDepth })}
          />
          <Field
            label="Столешница, мм"
            value={spec.countertop}
            onChange={(countertop) => set({ countertop })}
          />
          <Field
            label="Глубина столешницы"
            value={spec.countertopDepth}
            onChange={(countertopDepth) => set({ countertopDepth })}
          />
          <Field
            label="Навесные: высота"
            value={spec.topHeight}
            onChange={(topHeight) => set({ topHeight })}
          />
          <Field
            label="Навесные: глубина"
            value={spec.topDepth}
            onChange={(topDepth) => set({ topDepth })}
          />
          <Field
            label="Низ навесных от пола"
            value={spec.topBottom}
            onChange={(topBottom) => set({ topBottom })}
          />
          <Field
            label="Шкаф над вытяжкой"
            value={spec.hoodHeight}
            onChange={(hoodHeight) => set({ hoodHeight })}
          />
        </div>
        <p className="mt-2 text-[12px] leading-5 text-[var(--muted)]">
          Рабочая поверхность на высоте {sizeFormatter.format(result.worktop)}{" "}
          мм от пола. Пеналы — от ножек до верха навесных.
        </p>
      </More>
      <RoomFields
        room={spec.room}
        onChange={(room) => set({ room })}
        walls={walls.map((_, w) =>
          walls.length > 1 ? WALL_NAMES[w] : "Стена",
        )}
      />
      <SiteNotes notes={siteNotes} />
    </>
  );

  const blocksStep = (
    <>
      <StepHead
        title="Блоки"
        hint="Перетащите блок с полки под макетом или добавьте в ряд ниже. Нажмите на блок, чтобы поменять его."
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => chooseLayout(spec.layout)}
          className={secondaryButton}
        >
          Готовый набор
        </button>
        <button type="button" className={secondaryButton} onClick={() => setPlan("floor")}>
          Вид сверху
        </button>
        <button type="button" onClick={clearWalls} className={secondaryButton}>
          С пустых стен
        </button>
      </div>
      {walls.map((wall, w) => {
        const baseStart = result.starts[w]?.base ?? 0;
        const topStart = result.starts[w]?.top ?? 0;
        const baseUsed =
          baseStart + wall.base.reduce((sum, item) => sum + item.width, 0);
        const topUsed =
          topStart + wall.top.reduce((sum, item) => sum + item.width, 0);
        const rows = [
          {
            row: "base" as const,
            title: "Нижние модули и пеналы",
            used: baseUsed,
            start: baseStart,
          },
          {
            row: "top" as const,
            title: "Навесные",
            used: topUsed,
            start: topStart,
          },
        ];
        return (
          <details
            key={w}
            className="rounded-2xl border border-[color:var(--line)] p-3"
            open={w === 0}
          >
            <summary className="cursor-pointer text-sm font-semibold">
              {walls.length > 1 ? WALL_NAMES[w] : "Стена"} ·{" "}
              {sizeFormatter.format(wall.length)} мм
            </summary>
            <div className="mt-3 grid gap-3">
              {rows.map(({ row, title, used, start }) => {
                const free = wall.length - used;
                const list = row === "base" ? wall.base : wall.top;
                const update = (next: typeof list) =>
                  setWall(
                    w,
                    row === "base"
                      ? { base: next as KitchenWall["base"] }
                      : { top: next as KitchenWall["top"] },
                  );
                return (
                  <div key={row} className="grid gap-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-[13px] font-semibold">{title}</p>
                      <p
                        className={cn(
                          "text-[12px] tabular-nums",
                          free < -0.5 ? "text-red-700" : "text-[var(--muted)]",
                        )}
                      >
                        {free < -0.5
                          ? `Не влезает ${sizeFormatter.format(-free)} мм`
                          : `Свободно ${sizeFormatter.format(free)} мм`}
                      </p>
                    </div>
                    {start > 0 ? (
                      <p className="text-[11px] leading-4 text-[var(--muted)]">
                        Ряд начинается в {sizeFormatter.format(start)} мм от
                        угла: там стоит ряд задней стены.
                      </p>
                    ) : null}
                    {list.map((item, index) => {
                      const code = blockCode(w, row, index);
                      const common = {
                        code,
                        width: item.width,
                        selected: selected === code,
                        first: index === 0,
                        last: index === list.length - 1,
                        onSelect: () => {
                          setSelected((current) =>
                            current === code ? null : code,
                          );
                          bodyRef.current?.scrollTo({ top: 0 });
                        },
                        onMove: (by: -1 | 1) => {
                          const next = [...list];
                          const [moved] = next.splice(index, 1);
                          next.splice(index + by, 0, moved);
                          setSelected(null);
                          update(next as typeof list);
                        },
                        onRemove: () => {
                          setSelected(null);
                          update(
                            list.filter((_, at) => at !== index) as typeof list,
                          );
                        },
                      };
                      const change = (patch: {
                        type?: string;
                        width?: number;
                      }) =>
                        update(
                          list.map((item, at) =>
                            at === index
                              ? patch.type
                                ? {
                                    type: patch.type,
                                    width: patch.width ?? item.width,
                                  }
                                : { ...item, ...patch }
                              : item,
                          ) as typeof list,
                        );
                      return row === "base" ? (
                        <ModuleRow<KitchenBaseType>
                          key={`${code}-${item.type}`}
                          row="base"
                          {...common}
                          types={KITCHEN_BASE_TYPES}
                          type={item.type as KitchenBaseType}
                          onChange={change}
                        />
                      ) : (
                        <ModuleRow<KitchenTopType>
                          key={`${code}-${item.type}`}
                          row="top"
                          {...common}
                          types={KITCHEN_TOP_TYPES}
                          type={item.type as KitchenTopType}
                          onChange={change}
                        />
                      );
                    })}
                    {adding === `${w}-${row}` ? (
                      <div className="grid gap-2 rounded-xl border border-dashed border-[color:var(--line-strong)] p-2">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[12px] text-[var(--muted)]">
                            Нажмите на блок — он встанет в конец ряда.
                          </p>
                          <button
                            type="button"
                            onClick={() => setAdding(null)}
                            className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-[color:var(--line)]"
                            aria-label="Закрыть каталог"
                          >
                            <X className="size-4" />
                          </button>
                        </div>
                        {row === "base" ? (
                          <BlockCatalog<KitchenBaseType>
                            row="base"
                            types={KITCHEN_BASE_TYPES}
                            onPick={(type) => {
                              update([
                                ...wall.base,
                                {
                                  type,
                                  width: KITCHEN_BASE_TYPES[type].width,
                                },
                              ] as typeof list);
                              setSelected(blockCode(w, row, wall.base.length));
                            }}
                          />
                        ) : (
                          <BlockCatalog<KitchenTopType>
                            row="top"
                            types={KITCHEN_TOP_TYPES}
                            onPick={(type) => {
                              update([
                                ...wall.top,
                                {
                                  type,
                                  width: KITCHEN_TOP_TYPES[type].width,
                                },
                              ] as typeof list);
                              setSelected(blockCode(w, row, wall.top.length));
                            }}
                          />
                        )}
                        <MyBlockList
                          row={row}
                          blocks={myBlocks}
                          onRemove={removeMyBlock}
                          onPick={(block) => {
                            const length =
                              row === "base"
                                ? wall.base.length
                                : wall.top.length;
                            update([
                              ...(row === "base" ? wall.base : wall.top),
                              { ...block.item },
                            ] as typeof list);
                            setSelected(blockCode(w, row, length));
                          }}
                        />
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setAdding(`${w}-${row}`)}
                        className="inline-flex h-9 items-center justify-center gap-2 rounded-full border border-dashed border-[color:var(--line-strong)] text-[13px] font-medium"
                      >
                        <Plus className="size-4" />
                        Добавить блок
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </details>
        );
      })}
    </>
  );

  const decorStep = (
    <DecorStep
      decors={decors}
      bodyId={bodyId}
      facadeId={facadeDecor?.id ?? ""}
      onBody={setBodyId}
      onFacade={setFacadeId}
      hasFronts
      independent
      facadeLabel="Фасадов и цоколя"
    />
  );

  const hardwareStep = (
    <>
      <StepHead
        title="Фурнитура"
        hint="Общие настройки кухни. В карточке отдельной тумбы можно выбрать свои направляющие."
      />
      <div className="grid gap-3">
        <HardwarePicker
          value={spec.hardware}
          onChange={(hardware) => set({ hardware })}
          drawers={result.modules.some((item) => item.result?.drawers)}
          hinges={result.modules.some((item) => (item.spec?.doors ?? 0) > 0)}
          lift={result.modules.some((item) => item.type === "lift")}
        />
        <GeometryPanel
          global
          settings={spec}
          set={set}
          sources={geo.sources.filter((x) => !x.scope)}
          stale={geo.stale.filter((x) => !x.scope)}
        />{" "}
        <ExtrasPanel spec={spec} result={result} set={set} />
      </div>
    </>
  );

  const priceScope = "Предварительно: материалы, обработка и фурнитура";
  const excluded =
    "Не входит: столешница, ХДФ, техника, сборка и доставка." +
    (extras.l ? " GOLA подбирается отдельно." : "") +
    (extras.meters ? " Комплект LED подбирается отдельно." : "");
  const measurement = [
    "Здравствуйте! Хочу получить расчёт кухни после замера.",
    `${KITCHEN_LAYOUTS[spec.layout]} кухня, стены ${walls.map((w) => w.length).join(" + ")} мм.`,
    ...walls.map(
      (_, i) =>
        `Стена ${i + 1} · ${result.modules
          .filter((m) => m.wall === i)
          .map((m) => m.code + " " + m.label + " " + m.width)
          .join(", ")}`,
    ),
    ...extras.notes.filter((n) => n.startsWith("GOLA") || n.startsWith("LED")),
    bodyDecor && `Корпус · ${bodyDecor.name} ${thickness} мм`,
    facadeDecor && `Фасады · ${facadeDecor.name} ${facadeThickness} мм`,
    total !== null && `${priceScope} ≈ ${formatSom(total)}. ${excluded}`,
    blocked && "Размеры требуют уточнения.",
  ]
    .filter(Boolean)
    .join("\n");
  const summaryStep = (
    <>
      <StepHead
        title="Итог"
        hint={`${KITCHEN_LAYOUTS[spec.layout]} кухня, ${walls
          .map((wall) => sizeFormatter.format(wall.length))
          .join(" + ")} мм, ${plural(bodies, ["блок", "блока", "блоков"])}`}
      />
      {result.runs.length > 0 && (
        <div className="rounded-xl bg-[var(--surface-strong)] p-3 text-sm leading-6">
          {extras.notes
            .filter((n) => n.startsWith("GOLA") || n.startsWith("LED"))
            .map((n) => (
              <p key={n}>{n}</p>
            ))}
          {golaModules.size > 0 && (
            <p className="text-amber-800">
              GOLA · до проверки схемы доступна только предварительная печать.
            </p>
          )}
        </div>
      )}
      {estimate ? (
        <EstimateRows
          estimate={estimate}
          fittings={fittingsCost}
          scope={priceScope}
          excluded={excluded}
        />
      ) : null}
      <div className="grid gap-1.5">
        <a
          className={secondaryButton}
          href={
            companyContacts.whatsapp +
            "?text=" +
            encodeURIComponent(measurement)
          }
          target="_blank"
          rel="noopener noreferrer"
        >
          Получить расчёт после замера
        </a>
        <p className="text-center text-xs text-[var(--muted)]">
          Откроется WhatsApp с параметрами кухни
        </p>
      </div>
      <p className="text-[13px] leading-5 text-[var(--muted)]">
        В смету входит только фурнитура с ценой из каталога. В распиле к плитам
        и обработке добавится ХДФ 3 мм. Фурнитуру заказывают отдельно.
      </p>
      <SiteNotes notes={siteNotes} />
      <SiteQuestions questions={questions} />
      <ProjectSaveBox
        payload={{
          product: "kitchen",
          spec,
          bodyId,
          facadeId: facadeDecor?.id ?? bodyId,
        }}
        summary={[
          `${KITCHEN_LAYOUTS[spec.layout]}, ${walls
            .map((wall) => sizeFormatter.format(wall.length))
            .join(" + ")} мм`,
          plural(bodies, ["блок", "блока", "блоков"]),
          bodyDecor?.name,
          total !== null ? `≈ ${formatSom(total)}` : "",
        ]
          .filter(Boolean)
          .join(" · ")}
        fallbackName={`${KITCHEN_LAYOUTS[spec.layout]} кухня`}
      />
      <OfferBox
        title={spec.name.trim() || `${KITCHEN_LAYOUTS[spec.layout]} кухня`}
        lines={[
          {
            label: "Кухня",
            value: `${KITCHEN_LAYOUTS[spec.layout]}, ${walls
              .map((wall) => sizeFormatter.format(wall.length))
              .join(" + ")} мм`,
          },
          { label: "Блоков", value: String(bodies) },
          ...(bodyDecor ? [{ label: "Корпуса", value: bodyDecor.name }] : []),
          ...(!sameDecor && facadeDecor
            ? [{ label: "Фасады", value: facadeDecor.name }]
            : []),
        ]}
        basePrice={total}
        getImage={() => sceneApi.current?.snapshot({ labels: false }) ?? null}
      />
      <p className="text-[13px] leading-5">
        Одна заявка и общая сумма за распил. Для каждого материала своя карта.
        Повторная передача заменит детали этой кухни и сохранит ручные строки.
      </p>
      <div>
        {fittings.length > 0 ? (
          <More title="Фурнитура в корзину">
            <FittingsPanel lines={fittings} products={fittingProducts} />
          </More>
        ) : null}
        <div className="border-t border-[color:var(--line)] py-3">
          {incomplete.length > 0 && (
            <p className="mb-2 text-xs leading-5 text-amber-800">
              Без присадки направляющих · {incomplete.join(", ")}. В этих блоках
              выберите систему с размерной схемой.
            </p>
          )}
          <button
            type="button"
            disabled={blocked}
            onClick={printWorkshop}
            className={secondaryButton}
          >
            <FileText className="size-4" />
            {geo.review || incomplete.length || golaModules.size
              ? "Распечатать предварительный расчёт"
              : "Комплект для цеха · чертежи и присадка"}
          </button>
        </div>
        <More
          title={`Детали, ${plural(partCount, ["деталь", "детали", "деталей"])}`}
        >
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
              {partGroups.map(([code, parts]) => [
                <tr key={`group-${code}`}>
                  <th
                    colSpan={4}
                    className="pt-3 pb-1 text-left text-[12px] font-semibold"
                  >
                    {code ? (
                      <button
                        type="button"
                        onClick={() => setSelected(code)}
                        className="underline-offset-2 hover:underline"
                      >
                        Блок {code} ·{" "}
                        {result.modules.find((item) => item.code === code)
                          ?.label ?? ""}
                      </button>
                    ) : (
                      "Общие: цоколь и фальшпанели"
                    )}
                  </th>
                </tr>,
                ...parts.map((part, index) => (
                  <tr
                    key={`${part.title}-${index}`}
                    className="border-t border-[color:var(--line)]"
                  >
                    <td className="py-1.5 pr-2">
                      {partLabel(part.title)}
                      {part.hdf ? " · ХДФ" : ""}
                      {editButton(part)}
                      {isFacade(part) && !sameDecor ? (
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
                )),
              ])}
            </tbody>
          </table>
          <p className="text-[12px] leading-5 text-[var(--muted)]">
            Размер: длина (вдоль текстуры) × ширина. Кромка и присадка уже
            стоят: конфирматы корпусов, петли, полкодержатели, направляющие
            ящиков. {countertopNote}
          </p>
        </More>
      </div>
    </>
  );

  const blockCardJsx = selectedModule ? (
    <section ref={blockCard} className="grid scroll-mt-24 gap-3">
      <div className="flex items-start gap-3">
        <BlockIcon
          row={selectedModule.row}
          type={selectedModule.type}
          className="size-12 shrink-0"
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">
            Блок {selectedModule.code} · {selectedModule.label}
          </p>
          <p className="text-[12px] text-[var(--muted)] tabular-nums">
            {sizeFormatter.format(selectedModule.width)} ×{" "}
            {sizeFormatter.format(selectedModule.height)} ×{" "}
            {sizeFormatter.format(selectedModule.depth)} мм (ширина × высота ×
            глубина)
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSelected(null)}
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-[color:var(--line)]"
          aria-label="Закрыть блок"
        >
          <X className="size-4" />
        </button>
      </div>
      <GeometryPanel
        key={selectedModule.code}
        settings={settings[selectedModule.code]}
        inherited={spec.gaps}
        drawerCount={
          selectedModule.spec?.kind === "base" &&
          !selectedModule.spec.doors &&
          !selectedModule.spec.openAbove
            ? drawer?.count
            : undefined
        }
        openLinked={
          selectedModule.spec && plan === "3d"
            ? (title) => {
                setArmed(null);
                pickDimension(title);
                layoutRef.current?.scrollIntoView({ block: "start" });
              }
            : undefined
        }
        set={patchBlock}
        hideGaps={!selectedModule.spec || !!selectedModule.spec.blind}
        sources={geo.sources.filter((x) => x.scope === selectedModule.code)}
        stale={geo.stale.filter((x) => x.scope === selectedModule.code)}
      />
      {block &&
        ["doors", "sink", "bottle", "drawers", "hob"].includes(block.type) && (
          <div className="rounded-xl border border-[var(--line)] px-3">
            <Segmented
              label="Ручки этого блока"
              value={block.gola === undefined ? 0 : block.gola ? 1 : 2}
              options={[
                { value: 0, label: "Как в кухне" },
                { value: 1, label: "GOLA" },
                { value: 2, label: "Ручки" },
              ]}
              onChange={(v) =>
                patchBlock({ gola: v === 0 ? undefined : v === 1 })
              }
            />
            {selectedModule.spec?.gola && (
              <p className="pb-3 text-xs leading-5">
                Высота фасада{" "}
                {drawer?.heights?.join(" / ") ??
                  drawer?.frontHeight ??
                  selectedModule.result?.doorHeight}{" "}
                мм. Зазоры и цвет задаются в разделе «Фурнитура». До проверки
                вырезов доступна предварительная печать.
              </p>
            )}
          </div>
        )}
      {block && drawer && (
        <div
          key={selectedModule.code}
          className="grid min-w-0 gap-3 rounded-xl border border-[color:var(--line)] bg-[var(--surface)] p-3"
        >
          <h3 className="text-sm font-semibold">Ящики этой тумбы</h3>
          <div className="grid grid-cols-2 gap-2">
            <Field
              label="Ширина тумбы, мм"
              value={block.width}
              onChange={(width) => patchBlock({ width })}
            />
            {block.type === "drawers" || block.type === "hob" ? (
              <label className="grid gap-1 text-xs text-[var(--muted)]">
                Количество ящиков
                <select
                  className={inputClass}
                  value={drawer.count}
                  onChange={(e) =>
                    patchBlock({
                      drawers: Number(e.target.value),
                      boxHeight: undefined,
                    })
                  }
                >
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <p className="self-center text-xs">
                Ящиков под техникой · {drawer.count}
              </p>
            )}
          </div>
          <label className="grid min-w-0 gap-1 text-xs text-[var(--muted)]">
            Направляющие
            <select
              className={inputClass}
              value={block.drawerSystem ?? ""}
              onChange={(e) =>
                patchBlock({
                  drawerSystem: (e.target.value || undefined) as
                    | DrawerSystemId
                    | undefined,
                  runnerTools: undefined,
                  youthSetup: undefined,
                  slideLength: undefined,
                })
              }
            >
              <option value="">
                По умолчанию · {drawerSystem(spec.hardware?.drawers).label}
              </option>
              {DRAWER_SYSTEM_ORDER.map((id) => (
                <option key={id} value={id}>
                  {DRAWER_SYSTEMS[id].label}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="grid content-start gap-1 text-xs text-[var(--muted)]">
              Длина, мм
              <select
                className={inputClass}
                aria-label="Длина направляющей, мм"
                value={block.slideLength ?? ""}
                onChange={(e) =>
                  patchBlock({
                    youthSetup: undefined,
                    slideLength: Number(e.target.value) || undefined,
                  })
                }
              >
                <option value="">Авто{maxSlide ? " · " + maxSlide : ""}</option>
                {block.slideLength !== undefined &&
                  !system.lengths.includes(block.slideLength) && (
                    <option disabled value={block.slideLength}>
                      {block.slideLength} · не подходит
                    </option>
                  )}
                {system.lengths.map((n) => (
                  <option key={n} value={n} disabled={n > maxSlide}>
                    {n}
                    {n > maxSlide ? " · не входит" : ""}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid min-w-0 content-start gap-1">
              <Field
                label="Высота короба, мм"
                value={block.boxHeight ?? drawer.boxHeight}
                onChange={(boxHeight) => patchBlock({ boxHeight })}
              />
              {block.boxHeight !== undefined && (
                <button
                  type="button"
                  onClick={() => patchBlock({ boxHeight: undefined })}
                  className="text-left text-xs underline"
                >
                  Высота по фасаду
                </button>
              )}
            </div>
          </div>
          <div className="text-xs leading-5 text-[var(--muted)] tabular-nums">
            <p>
              Фасад · {drawer.frontWidth} ×{" "}
              {drawer.heights?.join(" / ") ?? drawer.frontHeight} мм
            </p>
            {drawer.slide > 0 && drawer.boxHeight >= 60 && (
              <p>
                Короб · {drawer.boxWidth} × {drawer.boxLength} ×{" "}
                {drawer.boxHeight} мм (Ш × Г × В)
              </p>
            )}
            {drawer.slide > 0 && !availableLengths.includes(drawer.slide) && (
              <p className="mt-1 text-amber-800">
                В каталоге нет точного совпадения для {drawer.slide} мм.{" "}
                {availableLengths.length
                  ? `Найдены длины ${availableLengths.join(", ")} мм.`
                  : "Выберите другую систему или уточните у менеджера."}
              </p>
            )}
            {drawer.drilling && (
              <div className="mt-2 border-t border-[color:var(--line)] pt-2">
                {drawer.drilling.warning && (
                  <p className="text-amber-800">{drawer.drilling.warning}</p>
                )}
                {drawer.drilling.youth && (
                  <div className="my-2 grid gap-2">
                    <Field
                      label="Отступ обеих шин от передней кромки, мм"
                      value={drawer.drilling.youth.offset}
                      onChange={(offset) =>
                        patchBlock({ youthSetup: { offset } })
                      }
                    />
                    {drawer.drilling.youth.valid && (
                      <>
                        <p>
                          Проверка YOUTH · {drawer.drilling.skus.join(" / ")}.
                          От передней кромки детали, мм. Корпус —{" "}
                          {drawer.drilling.cabinet.join(", ")}. Ящик —{" "}
                          {drawer.drilling.side.join(", ")}. Под демпфером не
                          сверлим.
                        </p>
                        <label className="flex items-start gap-2 text-[var(--foreground)]">
                          <input
                            type="checkbox"
                            className="mt-1"
                            checked={
                              drawer.drilling.youth.key ===
                              block.youthSetup?.checked
                            }
                            onChange={(e) =>
                              patchBlock({
                                youthSetup: {
                                  offset: drawer.drilling?.youth?.offset ?? 0,
                                  checked: e.target.checked
                                    ? drawer.drilling?.youth?.key
                                    : undefined,
                                },
                              })
                            }
                          />
                          Сверил отступ, зазор 13 мм и центры с обеими шинами{" "}
                          {drawer.slide} мм
                        </label>
                      </>
                    )}
                  </div>
                )}
                {!drawer.drilling.warning && <p>{runnerSummary(drawer)}</p>}
                {drawer.drilling.source && (
                  <a
                    href={drawer.drilling.source}
                    target="_blank"
                    rel="noreferrer"
                    className="underline"
                  >
                    Схема производителя ↗
                  </a>
                )}
                {!!drawer.drilling.cabinet.length && drawer.tools && (
                  <details className="mt-2">
                    <summary className="cursor-pointer font-medium text-[var(--foreground)]">
                      Под саморезы ·{" "}
                      {block.runnerTools
                        ? "глухие отверстия"
                        : "кернение Ø2 × 2"}
                    </summary>
                    <p>
                      Настройки цеха в мм. Сверьте с крепежом до запуска.{" "}
                      {drawer.system === "samet-smart"
                        ? "Для фиксатора SMART нужен Ø2."
                        : ""}
                    </p>
                    {(["cabinet", "drawer"] as const).map((target) => {
                      const tool = drawer.tools?.[target] ?? punch;
                      const title =
                        target === "cabinet"
                          ? "Корпус"
                          : drawer.drilling?.catches
                            ? "Фиксатор"
                            : "Ящик";
                      return (
                        <div
                          key={target}
                          className="mt-2 grid grid-cols-2 gap-2"
                        >
                          {(["diameter", "depth"] as const).map((prop) => (
                            <Field
                              key={prop}
                              label={
                                title +
                                (prop === "diameter" ? " · Ø" : " · глубина")
                              }
                              value={tool[prop]}
                              onChange={(v) =>
                                patchBlock({
                                  runnerTools: {
                                    cabinet: drawer.tools?.cabinet ?? punch,
                                    drawer: drawer.tools?.drawer ?? punch,
                                    [target]: { ...tool, [prop]: v },
                                  },
                                })
                              }
                            />
                          ))}
                        </div>
                      );
                    })}
                    {block.runnerTools && (
                      <button
                        type="button"
                        onClick={() => patchBlock({ runnerTools: undefined })}
                        className="mt-2 underline"
                      >
                        Вернуть кернение Ø2 × 2
                      </button>
                    )}
                  </details>
                )}
              </div>
            )}
          </div>
        </div>
      )}
      {selectedProblems.length > 0 ? (
        <ul className="grid gap-1 rounded-xl border border-amber-200 bg-amber-50 p-2 text-[12px] leading-5 text-amber-900">
          {selectedProblems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
          {!block?.drawerSystem && depthButtons(selectedProblems)}
        </ul>
      ) : null}
      {selectedParts.length > 0 ? (
        <table className="w-full text-[12px]">
          <tbody>
            {selectedParts.map((part, index) => (
              <tr
                key={`${part.title}-${index}`}
                className="border-t border-[color:var(--line)] first:border-t-0"
              >
                <td className="py-1 pr-2">
                  {partLabel(part.title)}
                  {part.hdf ? " · ХДФ" : ""}
                  {editButton(part)}
                  {isFacade(part) && !sameDecor ? (
                    <span className="text-[var(--muted)]"> · фасад</span>
                  ) : null}
                </td>
                <td className="py-1 whitespace-nowrap tabular-nums">
                  {sizeFormatter.format(part.length)} ×{" "}
                  {sizeFormatter.format(part.width)}
                </td>
                <td className="py-1 text-right tabular-nums">
                  {part.quantity}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-[12px] text-[var(--muted)]">
          Без деталей ЛДСП: место под технику.
        </p>
      )}
      {selectedCutout ? (
        <p className="text-[12px] leading-5 text-[var(--muted)]">
          Вырез в столешнице под{" "}
          {selectedCutout.kind === "sink" ? "мойку" : "варочную панель"}:{" "}
          {sizeFormatter.format(selectedCutout.width)} ×{" "}
          {sizeFormatter.format(selectedCutout.depth)} мм по центру тумбы (
          {selectedCutout.kind === "sink" ? "мойка" : "панель"}{" "}
          {sizeFormatter.format(selectedCutout.outer.width)} ×{" "}
          {sizeFormatter.format(selectedCutout.outer.depth)} мм, сверьте с
          паспортом).
        </p>
      ) : null}

      {blockFittings.length > 0 ? (
        <FittingsPanel
          key={selectedModule.code}
          lines={blockFittings}
          products={fittingProducts}
        />
      ) : null}
      {selectedParts.length > 0 ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            disabled={
              blocked ||
              needsReview(selectedModule.code) ||
              golaModules.has(selectedModule.code)
            }
            onClick={() => send(selectedModule.code)}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-[var(--accent)] px-4 text-[13px] font-semibold text-[var(--accent-ink)] disabled:opacity-40 sm:col-span-2"
          >
            <Scissors className="size-4" />
            Блок {selectedModule.code} в распил
          </button>
        </div>
      ) : null}
    </section>
  ) : null;

  const stepContent = blockCardJsx
    ? blockCardJsx
    : viewId === "layout"
      ? layoutStep
      : viewId === "blocks"
        ? blocksStep
        : viewId === "decor"
          ? decorStep
          : viewId === "hardware"
            ? hardwareStep
            : summaryStep;

  const last = view >= wizard.length - 1;
  const next = last ? (
    <button
      type="button"
      disabled={
        blocked || geo.review || !result.parts.length || golaModules.size > 0
      }
      onClick={() => send()}
      className={cn(primaryButton, "px-3 text-[14px]")}
    >
      <Scissors className="size-4" />
      Вся кухня в распил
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
      {editPart && (
        <OperationsEditor
          title={editPart.title}
          part={editPart}
          length={editPart.length}
          width={editPart.width}
          thickness={editPart.t}
          initial={operationsOf(editPart)}
          copies={editPart.quantity}
          quantity={editPart.quantity}
          onClose={() => setEditPart(null)}
          onApply={(ops, copy) => {
            set(
              changeKitchenOps(spec, editPart, ops, copy, crypto.randomUUID()),
            );
            setEditPart(null);
          }}
        />
      )}
      <div className={cn(styles.stage, styles.stageTall)}>
        {plan === "floor" ? (
          <KitchenFloor
            walls={walls}
            result={result}
            selected={selected}
            room={spec.room}
            select={setSelected}
            change={(next) => {
              set({ walls: next.walls });
              setSelected(next.selected);
            }}
            views={<>
              <button type="button" onClick={() => setPlan("2d")}>Спереди</button>
              <button type="button" onClick={() => setPlan("3d")}>3D</button>
            </>}
          />
        ) : plan !== "3d" ? (
          <KitchenPlan
            runs={result.runs}
            walls={walls}
            modules={result.modules}
            selected={selected}
            failed={plan === "failed"}
            onFloor={() => setPlan("floor")}
            onReturn={() => setPlan("3d")}
            onSelect={(code) => {
              setSelected(code);
              bodyRef.current?.scrollTo({ top: 0 });
            }}
          />
        ) : (
          <>
            <FurnitureScene
              onPlan={() => {
                setArmed(null);
                pickDimension(null);
                setPlan("2d");
              }}
              onUnavailable={() => setPlan("failed")}
              backWall={false}
              boxes={boxes}
              highlight={highlight}
              contacts={contacts}
              onResetMotion={() => setDoorsOpen(false)}
              onBoxClick={clickBox}
              inspection
              // Открытые двери не должны отодвигать камеру: кадр по стенам.
              framingKey={`${spec.layout}/${walls.map((wall) => wall.length).join("x")}/${spec.topBottom + spec.topHeight}`}
              onScenePick={(pick) => {
                if (armed) placeBlock(armed, pick);
              }}
              onHandleDrag={dimensionPick === null ? onHandleDrag : undefined}
              dimensionTool={
                dimModule?.spec && dimModule.result ? (
                  <SceneDimensions
                    module={{
                      code: dimModule.code,
                      spec: dimModule.spec,
                      result: dimModule.result,
                    }}
                    thickness={thickness}
                    selected={dimensionPick}
                    setSelected={(title) => {
                      setArmed(null);
                      pickDimension(title);
                      if (title !== null) setSelected(dimModule.code);
                    }}
                    hint={
                      dimModule.type === "hood"
                        ? "Высота общая для вытяжек, глубина для навесных."
                        : dimModule.row === "top"
                          ? "Высота и глубина общие для навесных. Верх пеналов выровняется."
                          : dimModule.type === "tallOven" ||
                              dimModule.type === "tallPantry"
                            ? "Высота меняет уровень навесных. Глубина общая для нижнего ряда."
                            : "Высота и глубина общие для нижних тумб. Свес столешницы сохраняется."
                    }
                    apply={(size, fromPart) => {
                      const next = resizeKitchenModule(
                        spec,
                        dimModule,
                        size,
                        thickness,
                        facadeThickness,
                        geo.sources,
                      );
                      if (fromPart) {
                        const updated = buildKitchen(
                          next,
                          thickness,
                          facadeThickness,
                        ).modules.find((b) => b.code === dimModule.code);
                        if (updated?.spec?.doors !== dimModule.spec?.doors)
                          return "Меняется число дверей. Задайте новый размер через габариты корпуса.";
                      }
                      setSpec(next);
                    }}
                  />
                ) : null
              }
              apiRef={sceneApi}
              overlay={
                dimensionPick !== null && dimModule ? null : (
                  <>
                    {interior &&
                    !armed &&
                    !(interior.result.drawers && interior.spec.doors === 0) &&
                    selectedModule?.type !== "dishwasher" &&
                    selectedModule?.type !== "hood" ? (
                      <BlockInterior
                        shelves={interior.result.shelvesAt.length}
                        partition={interior.result.partitionAt !== undefined}
                        canPartition={
                          !interior.result.drawers &&
                          !interior.spec.openAbove &&
                          interior.spec.width - 3 * thickness >= 300
                        }
                        gaps={interiorGaps}
                        dragging={dragging !== null}
                        onShelves={(count) =>
                          editInterior({
                            shelves: count,
                            shelfHeights: undefined,
                          })
                        }
                        onPartition={(on) =>
                          editInterior({
                            partition: on
                              ? Math.round(
                                  (interior.spec.width - thickness) / 2,
                                )
                              : undefined,
                          })
                        }
                        onEven={() =>
                          editInterior({
                            shelfHeights: undefined,
                            ...(interior.result.partitionAt !== undefined
                              ? {
                                  partition: Math.round(
                                    (interior.spec.width - thickness) / 2,
                                  ),
                                }
                              : {}),
                          })
                        }
                      />
                    ) : null}
                    {selectedModule && !armed ? (
                      <BlockToolbar
                        row={selectedModule.row}
                        type={selectedModule.type}
                        code={selectedModule.code}
                        label={selectedModule.label}
                        width={selectedModule.width}
                        first={selectedModule.index === 0}
                        last={selectedModule.index === selectedRowLength - 1}
                        onMove={(by) =>
                          editSelected((list, index) => {
                            const next = [...list];
                            const [moved] = next.splice(index, 1);
                            next.splice(index + by, 0, moved);
                            return next;
                          }, selectedModule.index + by)
                        }
                        onWidth={(width) =>
                          editSelected((list, index) =>
                            list.map((item, at) =>
                              at === index ? { ...item, width } : item,
                            ),
                          )
                        }
                        onRemove={() =>
                          editSelected(
                            (list, index) =>
                              list.filter((_, at) => at !== index),
                            null,
                          )
                        }
                        onClose={() => setSelected(null)}
                        saveKey={JSON.stringify(
                          selectedModule.row === "base"
                            ? walls[selectedModule.wall].base[
                                selectedModule.index
                              ]
                            : walls[selectedModule.wall].top[
                                selectedModule.index
                              ],
                        )}
                        onSave={() => {
                          const { wall, row, index } = selectedModule;
                          const raw =
                            row === "base"
                              ? walls[wall].base[index]
                              : walls[wall].top[index];
                          if (!raw) return;
                          // Направляющие «как у всей кухни» запоминаем явно:
                          // в другом проекте общая система может быть другой.
                          const effective =
                            selectedModule.result?.drawers?.system;
                          const item =
                            !raw.drawerSystem && effective
                              ? { ...raw, drawerSystem: effective }
                              : raw;
                          const runners = item.drawerSystem
                            ? `, ${drawerSystem(item.drawerSystem).label}`
                            : "";
                          saveMyBlock(
                            row,
                            item,
                            `${selectedModule.label} ${item.width}${runners}`,
                          );
                        }}
                      />
                    ) : null}
                    <BlockTray
                      row={trayRow}
                      onRowChange={setTrayRow}
                      armed={armed}
                      onArm={setArmed}
                      mine={myBlocks}
                      onDrop={(type, x, y) =>
                        placeBlock(
                          type,
                          sceneApi.current?.pickAt?.(x, y) ?? null,
                        )
                      }
                    />
                  </>
                )
              }
              tones={tones}
              handleTone={TONE_FACADE}
              handlePlacement={kitchenHandlePlacement}
              viewDirection={KITCHEN_VIEWS[spec.layout]}
              className="h-full"
            />
            <button
              type="button"
              onClick={() => setDoorsOpen(!doorsOpen)}
              aria-label={doorsOpen ? "Закрыть все двери" : "Открыть все двери"}
              className="absolute top-3 right-14 inline-flex h-9 items-center gap-1.5 rounded-full bg-white/90 px-3 text-[13px] font-medium shadow-sm"
            >
              {doorsOpen ? (
                <DoorClosed className="size-4" />
              ) : (
                <DoorOpen className="size-4" />
              )}
              <span className="max-sm:sr-only">
                {doorsOpen ? "Закрыть всё" : "Открыть всё"}
              </span>
            </button>
          </>
        )}
      </div>

      <div className={styles.panel}>
        <StepNav
          steps={wizard.map((id) => KITCHEN_LABELS[id])}
          current={view}
          onStep={go}
        />
        <div ref={bodyRef} className={cn(styles.body, styles.kitchenBody)}>
          {(work.errors.length > 0 || work.stale.length > 0) && (
            <div
              role="alert"
              className="grid gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900"
            >
              {work.errors.map((e, i) => (
                <p key={i}>{e}</p>
              ))}
              {work.stale.length > 0 && (
                <>
                  <p>
                    Изменились детали с обработкой. Восстановите размеры или
                    удалите прежние операции, чтобы продолжить.
                  </p>
                  {work.stale.map((k) => (
                    <button
                      type="button"
                      key={k}
                      className="underline"
                      onClick={() => {
                        const operations = { ...spec.operations };
                        delete operations[k];
                        set({ operations });
                      }}
                    >
                      Удалить операции ·{" "}
                      {spec.operations?.[k]?.name ?? "Деталь"}
                    </button>
                  ))}
                </>
              )}
            </div>
          )}
          <ProductionCheck check={check} />
          {geo.review && (
            <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
              {review}{" "}
              {geo.stale.length > 0 &&
                "Проверьте привязку размеров в блоках " +
                  geo.stale.map((x) => x.scope || "общие детали").join(", ")}
            </p>
          )}
          {result.problems.length > 0 && !selectedModule ? (
            <ul className="grid gap-1 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[13px] leading-5 text-amber-900">
              {result.problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
              {depthButtons(result.problems)}
            </ul>
          ) : null}
          {error ? (
            <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-[13px] leading-5 text-red-800">
              {error}
            </p>
          ) : null}
          {restored ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[color:var(--line)] bg-[var(--surface-strong)] px-3 py-2 text-[12px] leading-5 text-[var(--muted)]">
              <span>
                Это ваша кухня, отправленная в распил
                {restored.savedAt ? ` ${draftTime(restored.savedAt)}` : ""}.
                Правки сохраняются, повторный перенос заменит её в калькуляторе.
              </span>
              <button
                type="button"
                onClick={startOver}
                className="text-[var(--foreground)] underline underline-offset-2"
              >
                Начать новую кухню
              </button>
            </div>
          ) : null}
          {stepContent}
        </div>
        <PriceBar
          scope={estimate ? priceScope : undefined}
          excluded={estimate ? excluded : undefined}
          price={total !== null ? `≈ ${formatSom(total)}` : "Цена в распиле"}
          meta={[
            estimate
              ? plural(estimate.sheets, ["лист", "листа", "листов"])
              : "",
            plural(bodies, ["блок", "блока", "блоков"]),
          ]
            .filter(Boolean)
            .join(" · ")}
          onBack={view > 0 ? () => go(view - 1) : undefined}
          next={next}
        />
      </div>
    </div>
  );
}
