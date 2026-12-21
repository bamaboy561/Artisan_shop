"use client";

import { useMemo, useRef, useState } from "react";

import {
  ArrowRight,
  Box,
  Check,
  CircleAlert,
  CircleCheck,
  ClipboardPaste,
  FileSpreadsheet,
  RefreshCw,
  Upload,
} from "lucide-react";

import { BazisFilePreview } from "@/components/bazis/bazis-file-preview";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  cutListTemplateRows,
  parseCutListRows,
  decodeCutListFile,
  parseCutListText,
  type CutListImportResult,
  type ImportedDetail,
} from "@/features/services/cut-list-import";
import {
  groupDetailsByMaterial,
  sumEdgeBands,
  type BazisImportResponse,
  type BazisMaterialGroup,
  type ImportEdgeBand,
} from "@/features/services/bazis-import";
import {
  MODEL_FILE,
  MODEL_FILE_ACCEPT,
  PROGRAM_GUIDES,
  modelReadError,
  nativeProgram,
  type DesignProgram,
} from "@/features/bazis/model-file";
import {
  sameThickness,
  thicknessFromName,
  type MaterialMatch,
} from "@/features/services/bazis-material-match";
import { decorFromLabel } from "@/features/services/sheet-board";
import { batchKey } from "@/features/services/import-batch";
import { cn } from "@/lib/utils";
import {
  isBazisFile,
  withBazisAccept,
  withBazisExtension,
} from "@/lib/bazis-file";

type ImportMode = "append" | "replace";

export type ImportMaterialOption = {
  id: string;
  label: string;
  sheetLabel: string;
  thicknessMm: number | null;
};

function fitsGroup(group: BazisMaterialGroup, option?: ImportMaterialOption) {
  const thickness =
    group.thickness > 0 ? group.thickness : thicknessFromName(group.material);
  return Boolean(option && sameThickness(option, thickness));
}

// Сопоставление материалов файла с материалами сайта. Без него детали
// уходили в калькулятор с материалом и форматом листа по умолчанию.
export type ImportMaterialMatching = {
  suggest: (group: BazisMaterialGroup) => MaterialMatch;
  // Подходящие по толщине и виду, лучшие первыми.
  ranked: (group: BazisMaterialGroup) => ImportMaterialOption[];
  all: ImportMaterialOption[];
};

type CutListImportPanelProps = {
  onImport: (
    details: ImportedDetail[],
    mode: ImportMode,
    presetId?: string | null,
    // Пачка: файл + материал файла. Повторное применение той же пачки
    // заменяет её строки, а не добавляет их ещё раз.
    batch?: string,
  ) => void;
  // Все материалы файла сразу, одной заявкой: у каждой группы свой
  // материал сайта и свой раскрой.
  onImportAll?: (
    groups: Array<{
      details: ImportedDetail[];
      presetId: string;
      // Название декора из файла, если плита сайта его не называет.
      decor?: string;
      batch?: string;
    }>,
    mode: ImportMode,
    batch?: string,
  ) => void;
  onProjectFile?: (file: File) => void;
  materialMatching?: ImportMaterialMatching;
  fixedThickness?: number | null;
  // Раскрой материала файла тем же расчётом, что в калькуляторе: сколько
  // листов уйдёт сразу после загрузки, ещё до «Раскроить». presetId null —
  // плита не выбрана (лист калькулятора, для тонких — лист ДВП/ХДФ).
  estimateSheets?: (
    details: ImportedDetail[],
    presetId: string | null,
    thickness: number,
  ) => ImportSheetEstimate | null;
};

export type ImportSheetEstimate = {
  sheets: number;
  sheetLabel: string;
  // Детали больше листа: на лист не легли.
  unplaced: number;
};

function pluralSheets(count: number) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return "лист";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "листа";
  return "листов";
}

function formatMeters(value: number) {
  return value.toLocaleString("ru-RU", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

function formatBand(band: ImportEdgeBand) {
  const name = band.material || "Кромка";
  return band.thickness && !name.includes(String(band.thickness))
    ? `${name}, ${String(band.thickness).replace(".", ",")} мм`
    : name;
}

const ALL_GROUPS_KEY = "\u0000all";

function pluralMaterials(count: number) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  const word =
    mod10 === 1 && mod100 !== 11
      ? "материал"
      : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
        ? "материала"
        : "материалов";
  return `${count} ${word}`;
}

function groupKey(group: BazisMaterialGroup) {
  return `${group.material}\u0000${group.thickness}`;
}

type GroupMaterialConfidence = MaterialMatch["confidence"] | "manual";

const matchHint: Record<GroupMaterialConfidence, string> = {
  manual: "выбрано вручную",
  code: "нашли по коду декора",
  name: "нашли по названию",
  thickness: "точно не нашли, подобрали по толщине, проверьте",
  none: "на сайте не нашли, выберите материал",
};

// Короткая метка рядом с выбором плиты: зелёная — нашли, янтарная —
// проверьте, красная — на сайте нет.
const matchStatus: Record<
  GroupMaterialConfidence,
  { label: string; ok: boolean; className: string }
> = {
  manual: {
    label: "Выбрано вами",
    ok: true,
    className: "bg-[#eef1f5] text-[#3c4a5c]",
  },
  code: {
    label: "Нашли по коду",
    ok: true,
    className: "bg-[#e8f3ec] text-[#2f7a55]",
  },
  name: {
    label: "Нашли по названию",
    ok: true,
    className: "bg-[#e8f3ec] text-[#2f7a55]",
  },
  thickness: {
    label: "Проверьте",
    ok: false,
    className: "bg-[#fbeee2] text-[#a8521c]",
  },
  none: {
    label: "Нет на сайте",
    ok: false,
    className: "bg-[#fbe7e4] text-[#b0352a]",
  },
};

function projectSourceLabel(
  file: File | null,
  source: "bazis" | "table" | undefined,
) {
  const extension = file?.name.split(".").pop()?.toLowerCase() ?? "";
  if (extension === "b3d" || (file && source === "bazis")) {
    return "Проект Базис-Мебельщик";
  }
  if (extension === "skp") return "Модель SketchUp";
  if (file) return "3D-модель";
  return "Таблица деталей";
}

function ImportFeedback({
  feedback,
  className,
}: {
  feedback: { tone: "success" | "error"; message: string };
  className?: string;
}) {
  const Icon = feedback.tone === "success" ? CircleCheck : CircleAlert;
  return (
    <p
      role="status"
      className={cn(
        "flex items-start gap-2.5 rounded-2xl border px-3.5 py-3 text-[13px] leading-5",
        feedback.tone === "success"
          ? "border-[#cfe3d6] bg-[#eef6f0] text-[#24553b]"
          : "border-[#f0cdbd] bg-[#fcf0ea] text-[#8f3a17]",
        className,
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" />
      <span>{feedback.message}</span>
    </p>
  );
}

const pastePlaceholder = `Боковина\t720\t560\t2\t2Д
Полка\t564\t540\t3\t1Д
Фасад\t716\t396\t2\tкругом`;

async function readSpreadsheet(file: File): Promise<CutListImportResult> {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";

  if (extension === "csv" || extension === "txt") {
    return parseCutListText(
      decodeCutListFile(new Uint8Array(await file.arrayBuffer())),
    );
  }

  const XLSX = await import("xlsx");
  const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];

  if (!firstSheet) {
    return { details: [], skippedLines: 0 };
  }

  const rows = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, {
    header: 1,
    raw: false,
    defval: "",
  });

  return parseCutListRows(
    rows.map((row) => row.map((cell) => String(cell ?? ""))),
  );
}

async function downloadTemplate() {
  const XLSX = await import("xlsx");
  const sheet = XLSX.utils.aoa_to_sheet(cutListTemplateRows);
  sheet["!cols"] = [
    { wch: 22 },
    ...cutListTemplateRows[0].slice(1).map(() => ({ wch: 9 })),
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Детали");
  XLSX.writeFile(workbook, "artisan-raskroy-shablon.xlsx");
}

async function readBazisProject(file: File): Promise<BazisImportResponse> {
  const body = new FormData();
  body.append("file", file);

  try {
    const response = await fetch("/api/bazis/parts", { method: "POST", body });
    return (await response.json()) as BazisImportResponse;
  } catch {
    return {
      ok: false,
      error: "Нет связи с сайтом. Попробуйте ещё раз.",
    };
  }
}

function formatGroupLabel(group: BazisMaterialGroup) {
  return `${group.material}${
    !group.thickness || group.material.includes(String(group.thickness))
      ? ""
      : `, ${group.thickness} мм`
  }`;
}

export function CutListImportPanel({
  onImport,
  onImportAll,
  onProjectFile,
  materialMatching,
  fixedThickness,
  estimateSheets,
}: CutListImportPanelProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [text, setText] = useState("");
  const [mode, setMode] = useState<ImportMode>("replace");
  const [feedback, setFeedback] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);
  const [bazisChoice, setBazisChoice] = useState<{
    orderName: string;
    groups: BazisMaterialGroup[];
    source: "bazis" | "table";
  } | null>(null);
  const [isReadingFile, setIsReadingFile] = useState(false);
  // Какой материал сайта выбран для каждого материала файла.
  const [groupMaterials, setGroupMaterials] = useState<
    Record<string, { presetId: string; confidence: GroupMaterialConfidence }>
  >({});
  const [activeGroupKey, setActiveGroupKey] = useState<string | null>(null);
  const [bazisPreviewFile, setBazisPreviewFile] = useState<File | null>(null);
  // Открытая подсказка «как сохранить файл из программы».
  const [guide, setGuide] = useState<DesignProgram | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Листы по каждому материалу файла: пересчитываются при смене плиты.
  const sheetEstimates = useMemo(() => {
    const result: Record<string, ImportSheetEstimate | null> = {};
    if (!bazisChoice || !estimateSheets) return result;
    for (const group of bazisChoice.groups) {
      const key = groupKey(group);
      result[key] = estimateSheets(
        group.details,
        groupMaterials[key]?.presetId || null,
        group.thickness > 0 ? group.thickness : thicknessFromName(group.material),
      );
    }
    return result;
  }, [bazisChoice, estimateSheets, groupMaterials]);
  const projectTotals = useMemo(() => {
    if (!bazisChoice) return null;
    const estimates = bazisChoice.groups.map(
      (group) => sheetEstimates[groupKey(group)],
    );
    return {
      pieces: bazisChoice.groups.reduce((sum, group) => sum + group.pieces, 0),
      areaM2:
        Math.round(
          bazisChoice.groups.reduce((sum, group) => sum + group.areaM2, 0) * 10,
        ) / 10,
      sheets: estimates.every((item) => item)
        ? estimates.reduce((sum, item) => sum + (item?.sheets ?? 0), 0)
        : null,
      edgeMeters:
        Math.round(
          bazisChoice.groups.reduce((sum, group) => sum + group.edgeMeters, 0) *
            10,
        ) / 10,
      edgeBands: sumEdgeBands(
        bazisChoice.groups.flatMap((group) => group.edgeBands ?? []),
      ),
    };
  }, [bazisChoice, sheetEstimates]);
  // Пачка текущего файла (или вставки): новый файл — новая пачка.
  const batchRef = useRef("");
  const startBatch = () => {
    batchRef.current = `import-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 7)}`;
    return batchRef.current;
  };

  const prepareGroups = (groups: BazisMaterialGroup[]) => {
    startBatch();
    if (!materialMatching) return {};

    const next = Object.fromEntries(
      groups.map((group) => {
        const match = materialMatching.suggest(group);
        return [
          groupKey(group),
          { presetId: match.presetId ?? "", confidence: match.confidence },
        ];
      }),
    );

    setGroupMaterials(next);
    setActiveGroupKey(null);
    return next;
  };

  const applyResult = (result: CutListImportResult) => {
    if (result.details.length === 0) {
      setFeedback({
        tone: "error",
        message:
          "Не нашли размеров. Нужны колонки: название, длина, ширина, количество, кромка.",
      });
      return;
    }

    const groups = groupDetailsByMaterial(result.details);

    if (
      groups.length > 1 ||
      ((materialMatching || fixedThickness !== undefined) &&
        groups.length === 1 &&
        (groups[0].thickness > 0 || thicknessFromName(groups[0].material)))
    ) {
      prepareGroups(groups);
      setBazisChoice({ orderName: "", groups, source: "table" });
      setFeedback(null);
      setText("");
      return;
    }

    onImport(result.details, mode, undefined, batchKey(startBatch()));
    const pieces = result.details.reduce(
      (sum, detail) => sum + detail.quantity,
      0,
    );
    setFeedback({
      tone: "success",
      message: `Добавлено ${result.details.length} поз. (${pieces} дет.)${
        result.skippedLines > 0
          ? `, пропущено строк без размеров: ${result.skippedLines}`
          : ""
      }. Проверьте кромку и ориентацию ниже.`,
    });
    setText("");
  };

  const applyBazisGroup = (
    group: BazisMaterialGroup,
    groups: BazisMaterialGroup[],
    source: "bazis" | "table" = "bazis",
    materials: typeof groupMaterials = groupMaterials,
  ) => {
    if (
      fixedThickness !== undefined &&
      !sameThickness(
        { thicknessMm: fixedThickness },
        group.thickness || thicknessFromName(group.material),
      )
    ) {
      setFeedback({
        tone: "error",
        message:
          "Толщина выбранного товара не подходит. Откройте общий калькулятор и выберите плиту нужной толщины.",
      });
      return;
    }
    const choice = materials[groupKey(group)];
    const presetId = materialMatching ? choice?.presetId || null : undefined;
    const option = materialMatching?.all.find((entry) => entry.id === presetId);
    if (materialMatching && !fitsGroup(group, option)) {
      setFeedback({
        tone: "error",
        message: `Выберите плиту подходящей толщины для «${formatGroupLabel(group)}».`,
      });
      return;
    }
    const presetLabel = option?.label;

    onImport(
      group.details,
      mode,
      presetId,
      batchKey(batchRef.current, groupKey(group)),
    );
    setActiveGroupKey(groupKey(group));
    const others = groups.filter((item) => item !== group);
    const notes = [
      `${source === "bazis" ? "Из проекта Базиса" : "Из таблицы"}: ${formatGroupLabel(group)}, ${group.details.length} поз. (${group.pieces} дет.).`,
      presetLabel
        ? `Считаем на материале сайта: ${presetLabel}.`
        : materialMatching
          ? "Этого материала нет на сайте: выберите ему материал выше. Пока раскрой считается на материале и листе, выбранных в калькуляторе."
          : "",
      group.complexCount > 0
        ? `У ${group.complexCount} дет. вырезы или скругления: размер взят по габариту, проверьте.`
        : "",
      others.length > 0
        ? `Другие материалы проекта (${others
            .map(formatGroupLabel)
            .join(
              "; ",
            )}) считаются отдельно: выберите их выше, когда понадобится.`
        : "",
      onProjectFile && source === "bazis"
        ? "Файл проекта приложен к заявке."
        : "",
      "Проверьте материал, кромку и направление текстуры ниже.",
    ];

    setFeedback({ tone: "success", message: notes.filter(Boolean).join(" ") });
  };

  const applyAllGroups = (
    groups: BazisMaterialGroup[],
    source: "bazis" | "table",
  ) => {
    if (!onImportAll || !materialMatching) return;
    const unmatched = groups.filter(
      (group) =>
        !fitsGroup(
          group,
          materialMatching.all.find(
            (entry) => entry.id === groupMaterials[groupKey(group)]?.presetId,
          ),
        ),
    );
    if (unmatched.length > 0) {
      setFeedback({
        tone: "error",
        message: `Выберите материал сайта для: ${unmatched
          .map(formatGroupLabel)
          .join("; ")}.`,
      });
      return;
    }
    // Два декора на одной плите сайта (или плита подобрана только по
    // толщине) — декор из файла остаётся отдельной группой со своим листом.
    const usage = new Map<string, number>();
    for (const group of groups) {
      const id = groupMaterials[groupKey(group)].presetId;
      usage.set(id, (usage.get(id) ?? 0) + 1);
    }
    onImportAll(
      groups.map((group) => {
        const choice = groupMaterials[groupKey(group)];
        const keepDecor =
          (usage.get(choice.presetId) ?? 0) > 1 ||
          choice.confidence === "thickness" ||
          choice.confidence === "manual";
        return {
          details: group.details,
          presetId: choice.presetId,
          ...(keepDecor ? { decor: group.material } : {}),
          batch: batchKey(batchRef.current, groupKey(group)),
        };
      }),
      mode,
      batchRef.current,
    );
    setActiveGroupKey(ALL_GROUPS_KEY);
    const pieces = groups.reduce((sum, group) => sum + group.pieces, 0);
    setFeedback({
      tone: "success",
      message: [
        `${source === "bazis" ? "Из проекта Базиса" : "Из таблицы"} в одну заявку: ${pluralMaterials(groups.length)}, ${pieces} дет.`,
        "Каждый материал раскраивается на своих листах, декор детали виден под её названием.",
        onProjectFile && source === "bazis"
          ? "Файл проекта приложен к заявке."
          : "",
        "Проверьте кромку и направление текстуры ниже.",
      ]
        .filter(Boolean)
        .join(" "),
    });
  };

  const handleBazisFile = async (file: File) => {
    setIsReadingFile(true);
    const result = await readBazisProject(file);
    setIsReadingFile(false);

    if (!result.ok) {
      setBazisChoice(null);
      setFeedback({ tone: "error", message: result.error });
      return;
    }

    onProjectFile?.(file);
    setBazisPreviewFile(file);
    const materials = prepareGroups(result.groups);

    if (result.groups.length > 1) {
      setBazisChoice({
        orderName: result.orderName,
        groups: result.groups,
        source: "bazis",
      });
      setFeedback(null);
      return;
    }

    // Один материал: при сопоставлении всё равно показываем карточку,
    // чтобы было видно, на каком материале сайта считаем.
    setBazisChoice(
      materialMatching
        ? {
            orderName: result.orderName,
            groups: result.groups,
            source: "bazis",
          }
        : null,
    );
    applyBazisGroup(result.groups[0], result.groups, "bazis", materials);
  };

  // 3D-модель из SketchUp, Pro100 и др.: детали берём из досок модели,
  // показываем тот же вид сборки, что для Базиса.
  const handleModelFile = async (file: File) => {
    setIsReadingFile(true);
    try {
      const { readModelProject, modelProjectDetails } =
        await import("@/features/bazis/model-import");
      const project = await readModelProject(file);
      setBazisPreviewFile(file);
      // Материалы модели сопоставляем с материалами сайта так же, как у
      // Базиса: даже один материал выбирается по названию, а не остаётся
      // прежним.
      const groups = groupDetailsByMaterial(modelProjectDetails(project));
      const materials = prepareGroups(groups);

      if (groups.length > 1) {
        setBazisChoice({
          orderName: project.orderName,
          groups,
          source: "table",
        });
        setFeedback(null);
        return;
      }

      setBazisChoice(
        materialMatching
          ? { orderName: project.orderName, groups, source: "table" }
          : null,
      );
      applyBazisGroup(groups[0], groups, "table", materials);
    } catch (error) {
      // Прежний макет убираем: он от другого файла.
      setBazisPreviewFile(null);
      setBazisChoice(null);
      setFeedback({
        tone: "error",
        message: modelReadError(file.name, error),
      });
    } finally {
      setIsReadingFile(false);
    }
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;

    // Рабочий файл SketchUp или PRO100: сайт его не читает, показываем,
    // как сохранить проект, вместо общей ошибки.
    const native = nativeProgram(file.name);

    if (native) {
      setGuide(native);
      setFeedback({
        tone: "error",
        message: `Файл «${file.name}» открывает только ${PROGRAM_GUIDES[native].title}. Выше написано, что загрузить, чтобы сайт прочитал проект.`,
      });
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      return;
    }

    setGuide(null);

    if (MODEL_FILE.test(file.name)) {
      await handleModelFile(file);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      return;
    }

    if (await isBazisFile(file)) {
      await handleBazisFile(await withBazisExtension(file));
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      return;
    }

    try {
      setBazisChoice(null);
      applyResult(await readSpreadsheet(file));
    } catch {
      setFeedback({
        tone: "error",
        message:
          "Не получилось прочитать файл. Сохраните его как .xlsx или .csv, либо скопируйте строки и вставьте их сюда.",
      });
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  return (
    <div className="mt-3.5 rounded-2xl border border-[color:var(--line)] bg-[var(--surface)] p-3 sm:mt-5 sm:p-4">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-[var(--foreground)]">
            Есть готовый список деталей?
          </p>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Загрузите проект из Базиса, PRO100 или SketchUp либо таблицу Excel —
            детали появятся сами
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[13px]">
            <span className="text-[var(--muted)]">Что загружать из:</span>
            {(Object.keys(PROGRAM_GUIDES) as DesignProgram[]).map((program) => (
              <button
                key={program}
                type="button"
                aria-expanded={guide === program}
                onClick={() =>
                  setGuide((current) => (current === program ? null : program))
                }
                className={cn(
                  "rounded-full border px-3 py-1 font-medium transition",
                  guide === program
                    ? "border-[var(--accent)] bg-[var(--surface-strong)] text-[var(--foreground)]"
                    : "border-[color:var(--line)] text-[var(--foreground)] hover:border-[color:var(--line-strong)]",
                )}
              >
                {PROGRAM_GUIDES[program].title}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
          <Button
            variant="secondary"
            onClick={() => setIsOpen((current) => !current)}
            className="w-full px-3 text-[13px] whitespace-nowrap sm:w-auto sm:px-5 sm:text-sm"
          >
            <ClipboardPaste className="size-4" />
            Вставить список
          </Button>
          <Button
            variant="secondary"
            onClick={() => fileInputRef.current?.click()}
            disabled={isReadingFile}
            className="w-full px-3 text-[13px] whitespace-nowrap sm:w-auto sm:px-5 sm:text-sm"
          >
            <Upload className="size-4" />
            {isReadingFile ? "Читаем файл…" : "Загрузить файл"}
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept={withBazisAccept(
              `.xlsx,.xls,.csv,.txt,.b3d,${MODEL_FILE_ACCEPT}`,
            )}
            className="hidden"
            onChange={(event) => void handleFile(event.target.files?.[0])}
          />
        </div>
      </div>

      {guide ? (
        <div className="mt-3 rounded-2xl border border-[color:var(--line)] bg-[var(--surface-strong)] px-4 py-3 text-[13px] leading-5 text-[var(--foreground)]">
          <p className="font-semibold">
            {PROGRAM_GUIDES[guide].title}: что загружать
          </p>
          <ol className="mt-1 grid list-decimal gap-1 pl-5">
            {PROGRAM_GUIDES[guide].steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <p className="mt-1 text-[var(--muted)]">
            {PROGRAM_GUIDES[guide].note}
          </p>
        </div>
      ) : null}

      {bazisPreviewFile || bazisChoice ? (
        <section
          aria-label="Загруженный проект"
          className="mt-4 overflow-hidden rounded-[20px] border border-[color:var(--line)] bg-white shadow-[0_18px_44px_rgba(27,28,25,0.07)]"
        >
          <div className="flex items-center gap-3 px-4 pt-4 pb-3 sm:px-5">
            <span
              aria-hidden
              className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#f4e7df] text-[var(--accent)]"
            >
              {bazisChoice?.source === "table" && !bazisPreviewFile ? (
                <FileSpreadsheet className="size-5" />
              ) : (
                <Box className="size-5" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[12px] font-semibold text-[var(--accent)]">
                {projectSourceLabel(bazisPreviewFile, bazisChoice?.source)}
              </p>
              <h3 className="truncate text-[17px] leading-6 font-bold text-[var(--foreground)] sm:text-lg">
                {bazisChoice?.orderName ||
                  (bazisPreviewFile
                    ? bazisPreviewFile.name.replace(/\.[^.]+$/, "")
                    : "Список деталей")}
              </h3>
              {bazisPreviewFile ? (
                <p className="truncate text-[12px] text-[var(--muted)]">
                  {bazisPreviewFile.name}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isReadingFile}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-[color:var(--line)] px-3 text-[13px] font-semibold text-[var(--foreground)] transition hover:border-[var(--foreground)]"
            >
              <RefreshCw className="size-3.5" />
              <span className="max-sm:sr-only">Другой файл</span>
            </button>
          </div>

          {projectTotals ? (
            <div className="mx-4 sm:mx-5">
              <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-[color:var(--line)] bg-[color:var(--line)] sm:grid-cols-4">
                {(
                  [
                    [
                      "Листов",
                      projectTotals.sheets === null
                        ? "—"
                        : projectTotals.sheets.toLocaleString("ru-RU"),
                      true,
                    ],
                    [
                      "Кромка",
                      `${formatMeters(projectTotals.edgeMeters)} м`,
                      true,
                    ],
                    [
                      "Деталей",
                      projectTotals.pieces.toLocaleString("ru-RU"),
                      false,
                    ],
                    [
                      "Площадь",
                      `${projectTotals.areaM2.toLocaleString("ru-RU")} м²`,
                      false,
                    ],
                  ] as const
                ).map(([label, value, main]) => (
                  <div
                    key={label}
                    className={cn(
                      "grid gap-0.5 px-3 py-2.5 sm:px-4",
                      main ? "bg-[#fdf3ec]" : "bg-[#faf8f4]",
                    )}
                  >
                    <dt className="text-[11.5px] text-[var(--muted)]">
                      {label}
                    </dt>
                    <dd className="text-[17px] leading-6 font-extrabold text-[var(--foreground)] tabular-nums sm:text-xl">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
              {projectTotals.edgeBands.length > 0 ? (
                <ul className="mt-2 grid gap-0.5 text-[12.5px] leading-5 text-[var(--muted)]">
                  {projectTotals.edgeBands.map((band) => (
                    <li
                      key={`${band.material}-${band.thickness ?? ""}`}
                      className="flex justify-between gap-3"
                    >
                      <span className="min-w-0 truncate">
                        {formatBand(band)}
                      </span>
                      <span className="shrink-0 font-semibold text-[var(--foreground)] tabular-nums">
                        {formatMeters(band.meters)} м
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <p className="mt-1.5 text-[12px] leading-5 text-[var(--muted)]">
                Листы — раскрой каждого материала на выбранной плите (пила
                4,4 мм, торцовка 5 мм). Кромка — по контуру деталей из файла.
              </p>
            </div>
          ) : null}

          {bazisPreviewFile ? (
            <div className="px-2 pt-3 sm:px-5">
              <BazisFilePreview file={bazisPreviewFile} tone="studio" bare />
            </div>
          ) : null}

          {bazisChoice ? (
            <div className="px-4 pt-4 pb-4 sm:px-5 sm:pb-5">
              <h4 className="text-[15px] font-bold text-[var(--foreground)]">
                {bazisChoice.groups.length > 1
                  ? "Материалы проекта"
                  : "Материал проекта"}
              </h4>
              <p className="mt-0.5 text-[13px] leading-5 text-[var(--muted)]">
                Каждый материал раскраивается на своём листе.
                {materialMatching
                  ? " Плиту сайта мы подобрали сами — проверьте отмеченные «Проверьте»."
                  : ""}
              </p>

              <ul className="mt-3 grid gap-2">
                {bazisChoice.groups.map((group) => {
                  const key = groupKey(group);
                  const choice = groupMaterials[key];
                  const isActive =
                    activeGroupKey === key || activeGroupKey === ALL_GROUPS_KEY;
                  const chosenOption = choice?.presetId
                    ? materialMatching?.all.find(
                        (option) => option.id === choice.presetId,
                      )
                    : undefined;
                  const ranked = materialMatching?.ranked(group) ?? [];
                  const rankedIds = new Set(ranked.map((option) => option.id));
                  const rest =
                    materialMatching?.all.filter(
                      (option) =>
                        fitsGroup(group, option) && !rankedIds.has(option.id),
                    ) ?? [];
                  const selectId = `import-material-${key.replace(/[^\p{L}\p{N}]+/gu, "-")}`;
                  const decor = decorFromLabel(group.material);
                  const status = choice ? matchStatus[choice.confidence] : null;
                  const estimate = sheetEstimates[key];

                  return (
                    <li
                      key={key}
                      className={cn(
                        "grid gap-3 rounded-2xl border p-3 transition sm:grid-cols-[minmax(0,1fr)_minmax(0,320px)] sm:items-center sm:p-3.5",
                        isActive
                          ? "border-[var(--accent)] bg-[#fdf8f5]"
                          : "border-[color:var(--line)] bg-white",
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          aria-hidden
                          className="size-12 shrink-0 rounded-xl border shadow-[inset_0_-6px_0_rgba(0,0,0,0.06)]"
                          style={{
                            borderColor: decor.edge,
                            background: `repeating-linear-gradient(100deg, transparent 0 7px, rgba(0,0,0,${(decor.grain * 0.09).toFixed(3)}) 7px 8px), linear-gradient(160deg, ${decor.base}, ${decor.edge})`,
                          }}
                        />
                        <div className="min-w-0">
                          <p className="text-[14.5px] leading-5 font-semibold break-words text-[var(--foreground)]">
                            {formatGroupLabel(group)}
                          </p>
                          <p className="mt-0.5 text-[12.5px] text-[var(--muted)] tabular-nums">
                            {group.pieces} дет. ·{" "}
                            {group.areaM2.toLocaleString("ru-RU")} м²
                            {group.complexCount > 0
                              ? ` · ${group.complexCount} с вырезами`
                              : ""}
                          </p>
                          <p className="mt-0.5 text-[13px] font-semibold text-[var(--foreground)] tabular-nums">
                            {estimate
                              ? `${estimate.sheets} ${pluralSheets(estimate.sheets)}`
                              : "Листы — выберите плиту"}
                            {group.edgeMeters > 0
                              ? ` · кромка ${formatMeters(group.edgeMeters)} м`
                              : " · без кромки"}
                            {estimate && estimate.unplaced > 0 ? (
                              <span className="text-[#b4432a]">
                                {` · больше листа: ${estimate.unplaced} дет.`}
                              </span>
                            ) : null}
                          </p>
                        </div>
                      </div>

                      <div className="grid gap-1.5">
                        {materialMatching ? (
                          <>
                            <div className="flex items-center justify-between gap-2">
                              <label
                                htmlFor={selectId}
                                className="text-[12px] font-medium text-[var(--muted)]"
                              >
                                Считаем на плите сайта
                              </label>
                              {status ? (
                                <span
                                  className={cn(
                                    "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-semibold",
                                    status.className,
                                  )}
                                  title={matchHint[choice!.confidence]}
                                >
                                  {status.ok ? (
                                    <Check className="size-3" strokeWidth={3} />
                                  ) : null}
                                  {status.label}
                                </span>
                              ) : null}
                            </div>
                            <select
                              id={selectId}
                              value={choice?.presetId ?? ""}
                              onChange={(event) => {
                                const presetId = event.target.value;
                                const nextMaterials = {
                                  ...groupMaterials,
                                  [key]: {
                                    presetId,
                                    confidence: presetId
                                      ? ("manual" as const)
                                      : ("none" as const),
                                  },
                                };
                                setGroupMaterials(nextMaterials);
                                // Этот материал уже в калькуляторе: заново
                                // применяем его пачку — строки этого
                                // материала файла меняют плиту, остальные
                                // строки (и основной материал) не трогаем.
                                if (activeGroupKey === key && presetId) {
                                  applyBazisGroup(
                                    group,
                                    bazisChoice.groups,
                                    bazisChoice.source,
                                    nextMaterials,
                                  );
                                }
                                // Материал сменили после «Раскроить все»:
                                // детали нужно отправить в калькулятор заново.
                                if (
                                  activeGroupKey === ALL_GROUPS_KEY ||
                                  (activeGroupKey === key && !presetId)
                                ) {
                                  setActiveGroupKey(null);
                                }
                              }}
                              className={cn(
                                "h-10 w-full min-w-0 rounded-xl border bg-white px-3 text-[13px] text-[var(--foreground)]",
                                choice?.confidence === "none" ||
                                  choice?.confidence === "thickness"
                                  ? "border-[#e0a37f]"
                                  : "border-[color:var(--line)]",
                              )}
                            >
                              <option value="">
                                {ranked.length || rest.length
                                  ? "Не выбрана"
                                  : "Нет плиты нужной толщины"}
                              </option>
                              {ranked.length > 0 ? (
                                <optgroup label="Подходят по толщине">
                                  {ranked.map((option) => (
                                    <option key={option.id} value={option.id}>
                                      {option.label}
                                    </option>
                                  ))}
                                </optgroup>
                              ) : null}
                              {rest.length > 0 ? (
                                <optgroup label="Другие подходящие плиты">
                                  {rest.map((option) => (
                                    <option key={option.id} value={option.id}>
                                      {option.label}
                                    </option>
                                  ))}
                                </optgroup>
                              ) : null}
                            </select>
                          </>
                        ) : null}
                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[12px] text-[var(--muted)]">
                          <span>
                            {chosenOption?.sheetLabel
                              ? `Лист ${chosenOption.sheetLabel}`
                              : estimate?.sheetLabel
                                ? `Лист ${estimate.sheetLabel}`
                                : ""}
                          </span>
                          {bazisChoice.groups.length > 1 ? (
                            <button
                              type="button"
                              onClick={() =>
                                applyBazisGroup(
                                  group,
                                  bazisChoice.groups,
                                  bazisChoice.source,
                                )
                              }
                              className={cn(
                                "inline-flex shrink-0 items-center gap-1 font-semibold underline-offset-2",
                                activeGroupKey === key
                                  ? "text-[#2f7a55]"
                                  : "text-[var(--accent)] hover:underline",
                              )}
                            >
                              {activeGroupKey === key ? (
                                <>
                                  <Check className="size-3.5" strokeWidth={3} />
                                  В расчёте
                                </>
                              ) : (
                                "Раскроить только его"
                              )}
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>

              {bazisChoice.groups.length > 1 &&
              onImportAll &&
              materialMatching ? (
                <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                  <Button
                    variant={
                      activeGroupKey === ALL_GROUPS_KEY ? "secondary" : "accent"
                    }
                    onClick={() =>
                      applyAllGroups(bazisChoice.groups, bazisChoice.source)
                    }
                    className="h-12 w-full px-6 text-[15px] sm:w-auto"
                  >
                    {activeGroupKey === ALL_GROUPS_KEY ? (
                      <>
                        <Check className="size-4" strokeWidth={3} />
                        Все материалы в заявке
                      </>
                    ) : (
                      <>
                        Раскроить все
                        <span className="rounded-full bg-white/20 px-2 py-0.5 text-[13px] tabular-nums">
                          {bazisChoice.groups.length}
                        </span>
                        <ArrowRight className="size-4" />
                      </>
                    )}
                  </Button>
                  <span className="text-[12.5px] leading-5 text-[var(--muted)]">
                    Одной заявкой: детали появятся в таблице ниже, карта раскроя
                    — на шаге «Раскрой».
                  </span>
                </div>
              ) : bazisChoice.groups.length === 1 ? (
                <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                  <Button
                    variant={activeGroupKey ? "secondary" : "accent"}
                    onClick={() =>
                      applyBazisGroup(
                        bazisChoice.groups[0],
                        bazisChoice.groups,
                        bazisChoice.source,
                      )
                    }
                    className="h-12 w-full px-6 text-[15px] sm:w-auto"
                  >
                    {activeGroupKey ? (
                      <>
                        <Check className="size-4" strokeWidth={3} />
                        Детали в расчёте
                      </>
                    ) : (
                      <>
                        Раскроить
                        <ArrowRight className="size-4" />
                      </>
                    )}
                  </Button>
                  <span className="text-[12.5px] leading-5 text-[var(--muted)]">
                    Детали в таблице ниже, карта раскроя — на шаге «Раскрой».
                  </span>
                </div>
              ) : null}
            </div>
          ) : null}

          {feedback ? (
            <ImportFeedback
              feedback={feedback}
              className="mx-4 mb-4 sm:mx-5 sm:mb-5"
            />
          ) : null}
        </section>
      ) : null}

      {isOpen ? (
        <div className="mt-3 grid gap-2.5">
          <Textarea
            className="min-h-[132px] font-mono text-[12px] sm:text-[13px]"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={pastePlaceholder}
            aria-label="Список деталей"
          />
          <p className="text-[11px] leading-4.5 text-[var(--muted)]">
            Порядок колонок: название, длина вдоль текстуры, ширина, количество,
            кромка. Кромку можно писать как «2Д», «1Д 1Ш», «кругом» или четырьмя
            колонками Д1 Д2 Ш1 Ш2 (1 есть, 0 нет).
          </p>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex gap-1.5 text-[12px]">
              {(
                [
                  ["replace", "Заменить список"],
                  ["append", "Добавить к списку"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setMode(value)}
                  aria-pressed={mode === value}
                  className={cn(
                    "border px-2.5 py-1.5 transition",
                    mode === value
                      ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
                      : "border-[color:var(--line)] bg-[var(--surface-strong)] text-[var(--muted)]",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <Button
              variant="accent"
              onClick={() => applyResult(parseCutListText(text))}
              disabled={!text.trim()}
              className="w-full sm:w-auto"
            >
              Разобрать детали
            </Button>
          </div>
        </div>
      ) : null}

      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] leading-4.5 text-[var(--muted)] sm:text-[12px]">
        <button
          type="button"
          onClick={() => void downloadTemplate()}
          className="inline-flex items-center gap-1.5 text-[var(--foreground)] underline underline-offset-2"
        >
          <FileSpreadsheet className="size-3.5" />
          Скачать шаблон Excel
        </button>
        <a
          href="#cut-request-form"
          className="text-[var(--foreground)] underline underline-offset-2"
        >
          Есть фото списка или другой файл? Прикрепите к заявке
        </a>
      </div>

      {feedback && !(bazisPreviewFile || bazisChoice) ? (
        <ImportFeedback feedback={feedback} className="mt-2.5" />
      ) : null}
    </div>
  );
}
